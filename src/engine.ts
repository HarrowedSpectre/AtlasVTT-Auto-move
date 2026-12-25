import type { AtlasApi, AtlasHistoryLike, AtlasMapContext, AtlasTokenMove } from './atlas';
import type { Point } from './geometry';
import { dist } from './geometry';
import type { MotionPlan, MotionTiming } from './motion';
import { nextWaypointTransitionTime, timelinePosition } from './motion';

/** Состояние пошагового режима инициативы Atlas для управления движением. */
export interface TurnGate {
	/** Идёт инициатива (пошаговый режим). */
	active: boolean;
	/** id токенов, у которых сейчас ход. */
	tokenIds: ReadonlySet<string>;
	/** Остановить всё авто-движение (вариант «Остановить всё»). */
	stopAll?: boolean;
	/** Режим «один переход за ход»: токен делает один сегмент за уникальный ход. */
	oneStepPerTurn?: boolean;
	/** Идентификатор текущего хода инициативы (раунд + активные токены). */
	turnKey?: string | null;
}

interface TurnStepState {
	key: string;
	target: number | null;
	completed: boolean;
}

interface ActiveRunBase {
	readonly id: string;
	readonly label: string;
	/** Время последнего тика (мс) для расчёта dt кадра. */
	lastTick: number;
	/** Накопленное активное время каждого токена (сек), пока ему разрешено движение. */
	readonly elapsed: Map<string, number>;
	readonly positions: Map<string, Point>;
	readonly turnSteps: Map<string, TurnStepState>;
	moves: AtlasTokenMove[];
	progress: number;
}

interface PlanRun extends ActiveRunBase {
	readonly kind: 'plan';
	readonly plan: MotionPlan;
}

interface WanderTokenState {
	readonly id: string;
	from: Point;
	target: Point;
	pos: Point;
	phase: 'moving' | 'waiting' | 'done';
	phaseStart: number;
	legDuration: number;
	waitDuration: number;
	/** Индивидуальные скорость/шаг токена. */
	timing: MotionTiming;
	/** Задержка старта токена, секунд. */
	startDelay: number;
}

interface WanderRun extends ActiveRunBase {
	readonly kind: 'wander';
	readonly config: WanderConfig;
	readonly states: WanderTokenState[];
}

type ActiveRun = PlanRun | WanderRun;

export interface RunInfo {
	id: string;
	label: string;
	progress: number;
}

export interface WanderTokenStart {
	id: string;
	from: Point;
	timing?: MotionTiming;
	startDelay?: number;
}

/** Настройки случайного блуждания токенов в области. */
export interface WanderConfig {
	tokens: readonly WanderTokenStart[];
	/** Выбор следующей случайной цели внутри области; `avoid` — точки для разноса. */
	pickTarget: (avoid: readonly Point[]) => Point | null;
	/** Время перехода к цели: «скорость» или «шаг». */
	timing: MotionTiming;
	/** Постоянно выбирать новые цели (цикл). */
	loop: boolean;
	/** Диапазон случайного ожидания на точке прибытия (сек); null — без ожидания. */
	waitRange: readonly [number, number] | null;
	/** id токенов этого прогона (не считаются препятствиями). */
	runIds: ReadonlySet<string>;
	/** Учитывать другие токены карты как препятствия. */
	avoidOtherTokens?: boolean;
}

function legDuration(from: Point, to: Point, timing: MotionTiming): number {
	if (timing.mode === 'step') return Math.max(0.05, timing.stepSeconds);
	return dist(from, to) / Math.max(0.01, timing.speedPxPerSec);
}

function randomWait(range: readonly [number, number] | null): number {
	if (!range) return 0;
	const a = Math.max(0, range[0]);
	const b = Math.max(0, range[1]);
	const min = Math.min(a, b);
	const max = Math.max(a, b);
	if (!(max > 0)) return 0;
	return min + Math.random() * (max - min);
}

/**
 * Движок анимаций, независимый от панели: держит несколько одновременных прогонов
 * (маршруты и разовое/циклическое случайное перемещение) в одном rAF-цикле.
 * Живёт, пока открыт Atlas-вью, поэтому продолжает работать при свёрнутой панели.
 */
const EMPTY_IDS: ReadonlySet<string> = new Set();
/** Максимальный шаг времени за кадр (сек): защищает от прыжков после паузы rAF. */
const MAX_FRAME_DT_SECONDS = 0.25;

export class RouteEngine {
	private readonly api: AtlasApi;
	private readonly getContext: () => AtlasMapContext | null;
	private readonly onChange: () => void;
	private readonly getGate: (() => TurnGate | null) | null;
	private readonly runs = new Map<string, ActiveRun>();
	private rafId: number | null = null;
	/** Общая транзакция истории Atlas на все одновременные прогоны. */
	private history: AtlasHistoryLike | null = null;
	private historyOpen = false;
	private historyRefs = 0;

	constructor(
		api: AtlasApi,
		getContext: () => AtlasMapContext | null,
		onChange: () => void,
		getGate?: () => TurnGate | null,
	) {
		this.api = api;
		this.getContext = getContext;
		this.onChange = onChange;
		this.getGate = getGate ?? null;
	}

	isRunning(id?: string): boolean {
		return id === undefined ? this.runs.size > 0 : this.runs.has(id);
	}

	runningIds(): string[] {
		return [...this.runs.keys()];
	}

	progress(id: string): number {
		return this.runs.get(id)?.progress ?? 0;
	}

	runsInfo(): RunInfo[] {
		return [...this.runs.values()].map((run) => ({ id: run.id, label: run.label, progress: run.progress }));
	}

	start(id: string, plan: MotionPlan, label: string): boolean {
		if (this.runs.has(id) || plan.tokens.length === 0) return false;
		const run: PlanRun = {
			kind: 'plan',
			id,
			label,
			plan,
			lastTick: performance.now(),
			elapsed: new Map(),
			positions: new Map(),
			turnSteps: new Map(),
			moves: [],
			progress: 0,
		};
		for (const token of plan.tokens) {
			const start = timelinePosition(token.timeline, 0).point;
			run.positions.set(token.id, { x: start.x, y: start.y });
		}
		this.beginRunHistory();
		this.runs.set(id, run);
		this.ensureTick();
		this.notify();
		return true;
	}

	/** Запускает случайное блуждание по области (одно перемещение или бесконечный цикл). */
	startWander(id: string, config: WanderConfig, label: string): boolean {
		if (this.runs.has(id) || config.tokens.length === 0) return false;
		const states: WanderTokenState[] = [];
		for (const token of config.tokens) {
			const timing = token.timing ?? config.timing;
			const startDelay = Math.max(0, token.startDelay ?? 0);
			const avoid = this.wanderAvoid(config, states, [token.from]);
			const target = config.pickTarget(avoid);
			if (!target) {
				states.push({
					id: token.id,
					from: { x: token.from.x, y: token.from.y },
					target: { x: token.from.x, y: token.from.y },
					pos: { x: token.from.x, y: token.from.y },
					phase: 'done',
					phaseStart: 0,
					legDuration: 0,
					waitDuration: 0,
					timing,
					startDelay,
				});
				continue;
			}
			states.push({
				id: token.id,
				from: { x: token.from.x, y: token.from.y },
				target: { x: target.x, y: target.y },
				pos: { x: token.from.x, y: token.from.y },
				phase: 'moving',
				phaseStart: 0,
				legDuration: legDuration(token.from, target, timing),
				waitDuration: 0,
				timing,
				startDelay,
			});
		}
		const run: WanderRun = {
			kind: 'wander',
			id,
			label,
			config,
			states,
			lastTick: performance.now(),
			elapsed: new Map(),
			positions: new Map(),
			turnSteps: new Map(),
			moves: [],
			progress: 0,
		};
		for (const state of states) run.positions.set(state.id, { x: state.pos.x, y: state.pos.y });
		this.beginRunHistory();
		this.runs.set(id, run);
		this.ensureTick();
		this.notify();
		return true;
	}

	stop(id: string): void {
		const run = this.runs.get(id);
		if (!run) return;
		this.runs.delete(id);
		this.commit(run);
		this.endRunHistory();
		if (this.runs.size === 0) this.cancelTick();
		this.notify();
	}

	stopAll(): void {
		const runs = [...this.runs.values()];
		if (runs.length === 0) return;
		this.runs.clear();
		this.cancelTick();
		for (const run of runs) {
			this.commit(run);
			this.endRunHistory();
		}
		this.notify();
	}

	dispose(): void {
		const runs = [...this.runs.values()];
		this.runs.clear();
		this.cancelTick();
		for (const run of runs) {
			this.commit(run);
			this.endRunHistory();
		}
	}

	/** Открывает общую транзакцию истории Atlas при первом активном прогоне. */
	private beginRunHistory(): void {
		if (this.historyRefs === 0) {
			const history = this.getContext()?.history ?? null;
			this.history = history;
			this.historyOpen = false;
			if (history?.beginTransaction) {
				try {
					history.beginTransaction();
					this.historyOpen = true;
				} catch (error) {
					console.warn('[atlas-auto-move] Не удалось открыть транзакцию истории Atlas:', error);
				}
			}
		}
		this.historyRefs += 1;
	}

	/** Закрывает общую транзакцию, когда завершился последний прогон. */
	private endRunHistory(): void {
		if (this.historyRefs <= 0) return;
		this.historyRefs -= 1;
		if (this.historyRefs > 0) return;
		const history = this.history;
		const open = this.historyOpen;
		this.history = null;
		this.historyOpen = false;
		if (!open) return;
		try {
			history?.endTransaction?.();
		} catch (error) {
			console.error('[atlas-auto-move] Ошибка закрытия транзакции истории Atlas:', error);
		}
	}

	/** Фиксирует текущие позиции прогона (без `moving`). */
	private commit(run: ActiveRun): void {
		const moves: AtlasTokenMove[] = [];
		for (const [id, pos] of run.positions) moves.push({ id, x: pos.x, y: pos.y });
		try {
			if (moves.length > 0) this.api.tokens.place(moves);
		} catch (error) {
			console.error('[atlas-auto-move] Не удалось зафиксировать позиции:', error);
		}
	}

	private ensureTick(): void {
		if (this.rafId === null) this.rafId = window.requestAnimationFrame(this.tick);
	}

	private cancelTick(): void {
		if (this.rafId !== null) {
			window.cancelAnimationFrame(this.rafId);
			this.rafId = null;
		}
	}

	private tick = (): void => {
		this.rafId = null;
		if (this.runs.size === 0) return;
		const gate = this.getGate?.() ?? null;
		if (gate?.stopAll) {
			const stopped = [...this.runs.values()];
			this.runs.clear();
			this.cancelTick();
			for (const run of stopped) {
				this.commit(run);
				this.endRunHistory();
			}
			if (stopped.length > 0) this.notify();
			return;
		}
		const gateActive = gate?.active === true;
		const gateIds = gate?.tokenIds ?? EMPTY_IDS;
		const now = performance.now();
		const finished: ActiveRun[] = [];
		const failed: ActiveRun[] = [];
		for (const run of [...this.runs.values()]) {
			const dt = Math.min(MAX_FRAME_DT_SECONDS, Math.max(0, (now - run.lastTick) / 1000));
			run.lastTick = now;
			let done = true;
			const moves: AtlasTokenMove[] = [];
			let progress = 0;
			if (run.kind === 'plan') {
				for (const token of run.plan.tokens) {
					const startDelay = Math.max(0, token.startDelay ?? 0);
					const allowed = !gateActive || gateIds.has(token.id);
					let elapsed = run.elapsed.get(token.id) ?? 0;
					if (allowed) {
						if (gate?.oneStepPerTurn === true) {
							const key = gate.turnKey ?? '';
							let step = run.turnSteps.get(token.id);
							if (!step || step.key !== key) {
								const timelineTime = Math.max(0, elapsed - startDelay);
								const boundary = nextWaypointTransitionTime(token.timeline, timelineTime);
								step = {
									key,
									target: boundary === null ? null : startDelay + boundary,
									completed: false,
								};
								run.turnSteps.set(token.id, step);
							}
							if (!step.completed && step.target !== null && elapsed < step.target) {
								elapsed = Math.min(step.target, elapsed + dt);
								if (elapsed >= step.target - 1e-6) {
									step.completed = true;
									step.target = null;
								}
								run.elapsed.set(token.id, elapsed);
							}
						} else {
							elapsed += dt;
							run.elapsed.set(token.id, elapsed);
						}
					}
					const started = elapsed >= startDelay;
					const timelineTime = started ? elapsed - startDelay : 0;
					const position = timelinePosition(token.timeline, timelineTime);
					if (!started || !position.finished) done = false;
					if (position.progress > progress) progress = position.progress;
					const pos: Point = position.point;
					const previous = run.positions.get(token.id);
					run.positions.set(token.id, pos);
					if (!previous || previous.x !== pos.x || previous.y !== pos.y) {
						moves.push({ id: token.id, x: pos.x, y: pos.y });
					}
				}
			} else {
				for (const state of run.states) {
					const allowed = !gateActive || gateIds.has(state.id);
					let elapsed = run.elapsed.get(state.id) ?? 0;
					if (allowed) {
						if (gate?.oneStepPerTurn === true) {
							const key = gate.turnKey ?? '';
							let step = run.turnSteps.get(state.id);
							if (!step || step.key !== key) {
								step = { key, target: null, completed: false };
								run.turnSteps.set(state.id, step);
							}
							if (!step.completed && state.phase !== 'done') {
								elapsed += dt;
								run.elapsed.set(state.id, elapsed);
								const activeTime = elapsed - state.startDelay;
								if (activeTime >= 0 && this.advanceWanderToken(run, state, activeTime, true)) {
									step.completed = true;
								}
							}
						} else {
							elapsed += dt;
							run.elapsed.set(state.id, elapsed);
							const activeTime = elapsed - state.startDelay;
							if (activeTime >= 0) this.advanceWanderToken(run, state, activeTime, false);
						}
					}
					if (state.phase !== 'done') done = false;
					const pos: Point = { x: state.pos.x, y: state.pos.y };
					const previous = run.positions.get(state.id);
					run.positions.set(state.id, pos);
					if (!previous || previous.x !== pos.x || previous.y !== pos.y) {
						moves.push({ id: state.id, x: pos.x, y: pos.y });
					}
					const activeTime = Math.max(0, elapsed - state.startDelay);
					if (state.phase === 'moving') {
						progress = Math.max(progress, state.legDuration > 0 ? Math.min(1, (activeTime - state.phaseStart) / state.legDuration) : 1);
					} else if (state.phase === 'waiting') {
						progress = Math.max(progress, state.waitDuration > 0 ? Math.min(1, (activeTime - state.phaseStart) / state.waitDuration) : 1);
					}
				}
			}
			// В финальном кадре фиксируем позиции всех токенов прогона одной записью истории,
			// даже если часть из них не двигалась в этом кадре (пауза по ходу или ранний финиш).
			const placedMoves = done
				? [...run.positions].map(([id, pos]) => ({ id, x: pos.x, y: pos.y }))
				: moves;
			run.moves = placedMoves;
			run.progress = progress;
			try {
				if (placedMoves.length > 0) {
					if (done) this.api.tokens.place(placedMoves);
					else this.api.tokens.place(placedMoves, { moving: true });
				}
			} catch (error) {
				console.error('[atlas-auto-move] Ошибка анимации:', error);
				failed.push(run);
				continue;
			}
			if (done) finished.push(run);
		}
		let changed = false;
		for (const run of finished) {
			this.runs.delete(run.id);
			this.endRunHistory();
			changed = true;
		}
		for (const run of failed) {
			this.runs.delete(run.id);
			try {
				if (run.moves.length > 0) this.api.tokens.place(run.moves);
			} catch {
				/* ignore */
			}
			this.endRunHistory();
			changed = true;
		}
		if (changed) this.notify();
		if (this.runs.size > 0) this.rafId = window.requestAnimationFrame(this.tick);
	};

	private advanceWanderToken(run: WanderRun, state: WanderTokenState, now: number, singleTransition = false): boolean {
		if (state.phase === 'done') return false;
		const config = run.config;
		let guard = 0;
		while (guard++ < 32) {
			if (state.phase === 'moving') {
				const end = state.phaseStart + state.legDuration;
				if (now < end) {
					if (state.timing.mode === 'step') {
						state.pos = { x: state.from.x, y: state.from.y };
					} else {
						const k = state.legDuration > 0 ? (now - state.phaseStart) / state.legDuration : 1;
						state.pos = {
							x: state.from.x + (state.target.x - state.from.x) * k,
							y: state.from.y + (state.target.y - state.from.y) * k,
						};
					}
					return false;
				}
				state.pos = { x: state.target.x, y: state.target.y };
				if (!config.loop) {
					state.phase = 'done';
					return true;
				}
				const wait = randomWait(config.waitRange);
				state.phase = 'waiting';
				state.phaseStart = end;
				state.waitDuration = wait;
				if (singleTransition) return true;
				if (wait > 0) continue;
				if (!this.pickNextWanderTarget(run, state, end)) return false;
				continue;
			}
			if (state.phase === 'waiting') {
				const end = state.phaseStart + state.waitDuration;
				state.pos = { x: state.target.x, y: state.target.y };
				if (now < end) return false;
				if (!this.pickNextWanderTarget(run, state, end)) return false;
				continue;
			}
			return false;
		}
		return false;
	}

	private pickNextWanderTarget(run: WanderRun, state: WanderTokenState, at: number): boolean {
		const config = run.config;
		const avoid = this.wanderAvoid(config, run.states);
		const target = config.pickTarget(avoid);
		if (!target) {
			state.phase = 'done';
			return false;
		}
		state.from = { x: state.pos.x, y: state.pos.y };
		state.target = { x: target.x, y: target.y };
		state.phase = 'moving';
		state.phaseStart = at;
		state.legDuration = legDuration(state.from, state.target, state.timing);
		state.waitDuration = 0;
		return true;
	}

	private wanderAvoid(config: WanderConfig, states: readonly WanderTokenState[], extra: readonly Point[] = []): Point[] {
		const avoid: Point[] = [];
		if (config.avoidOtherTokens !== false) {
			try {
				for (const token of this.api.tokens.list()) {
					if (config.runIds.has(token.id)) continue;
					avoid.push({ x: token.x, y: token.y });
				}
			} catch {
				/* ignore */
			}
		}
		for (const state of states) {
			avoid.push({ x: state.pos.x, y: state.pos.y });
			avoid.push({ x: state.target.x, y: state.target.y });
		}
		for (const point of extra) avoid.push({ x: point.x, y: point.y });
		return avoid;
	}

	/** Текущие цели активных прогонов — для подсветки на карте. */
	activeTargets(): Array<{ runId: string; tokenId: string; x: number; y: number }> {
		const result: Array<{ runId: string; tokenId: string; x: number; y: number }> = [];
		for (const run of this.runs.values()) {
			if (run.kind === 'wander') {
				for (const state of run.states) {
					if (state.phase === 'done') continue;
					result.push({ runId: run.id, tokenId: state.id, x: state.target.x, y: state.target.y });
				}
				continue;
			}
			for (const token of run.plan.tokens) {
				const startDelay = Math.max(0, token.startDelay ?? 0);
				const elapsed = Math.max(0, (run.elapsed.get(token.id) ?? 0) - startDelay);
				const timeline = token.timeline;
				if (!timeline.looping && elapsed >= timeline.duration) continue;
				const inCycle = timeline.looping && elapsed >= timeline.leadDuration;
				const phases = inCycle ? timeline.cycle : timeline.lead;
				const local = inCycle
					? (elapsed - timeline.leadDuration) % Math.max(timeline.cycleDuration, 1e-6)
					: elapsed;
				let remaining = local;
				let target: Point | null = null;
				for (const phase of phases) {
					if (phase.duration <= 0) {
						if (phase.from.x !== phase.to.x || phase.from.y !== phase.to.y) {
							target = phase.to;
							break;
						}
						continue;
					}
					target = phase.to;
					if (remaining < phase.duration) break;
					remaining -= phase.duration;
				}
				if (target) result.push({ runId: run.id, tokenId: token.id, x: target.x, y: target.y });
			}
		}
		return result;
	}

	private notify(): void {
		try {
			this.onChange();
		} catch (error) {
			console.error('[atlas-auto-move] onChange:', error);
		}
	}
}
