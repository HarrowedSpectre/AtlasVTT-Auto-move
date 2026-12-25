import type { Point } from './geometry';
import { dist } from './geometry';

export type MovementMode = 'speed' | 'step';

export interface MotionTiming {
	mode: MovementMode;
	/** Пикселей в секунду (режим «скорость»). */
	speedPxPerSec: number;
	/** Интервал шага в секундах (режим «шаг»). */
	stepSeconds: number;
}

export interface MotionWaypoint extends Point {
	/** Ожидание в точке, секунд (0/undefined — без ожидания). */
	wait?: number;
}

export interface MotionEntry {
	id: string;
	from: Point;
	waypoints: readonly MotionWaypoint[];
}

/** Фаза временной линии токена: движение or стоянка/мгновенный переход (duration = 0). */
export interface TimedPhase {
	from: Point;
	to: Point;
	duration: number;
	move: boolean;
}

export interface MotionTimeline {
	/** Фазы до выхода на цикл (или весь маршрут без цикла). */
	lead: TimedPhase[];
	/** Периодические фазы цикла. */
	cycle: TimedPhase[];
	leadDuration: number;
	cycleDuration: number;
	looping: boolean;
	/** Полная длительность без цикла (`Infinity` для цикла). */
	duration: number;
}

export interface MotionToken {
	id: string;
	timeline: MotionTimeline;
}

export interface MotionPlan {
	tokens: readonly MotionToken[];
	looping: boolean;
}

export interface MotionPosition {
	point: Point;
	finished: boolean;
	progress: number;
}

function copyPoint(point: Point): Point {
	return { x: point.x, y: point.y };
}

function waitOf(point: MotionWaypoint | undefined): number {
	const wait = point?.wait;
	return typeof wait === 'number' && Number.isFinite(wait) && wait > 0 ? wait : 0;
}

function sumDuration(phases: readonly TimedPhase[]): number {
	return phases.reduce((sum, phase) => sum + phase.duration, 0);
}

function addDwell(phases: TimedPhase[], at: Point, duration: number): void {
	if (duration > 0) phases.push({ from: copyPoint(at), to: copyPoint(at), duration, move: false });
}

function addMove(phases: TimedPhase[], from: Point, to: Point, duration: number): void {
	if (duration > 0) phases.push({ from: copyPoint(from), to: copyPoint(to), duration, move: true });
}

/** Мгновенный переход (режим «шаг»): занимает 0 секунд. */
function addJump(phases: TimedPhase[], from: Point, to: Point): void {
	phases.push({ from: copyPoint(from), to: copyPoint(to), duration: 0, move: false });
}

function ensurePhases(phases: TimedPhase[], at: Point): void {
	if (phases.length === 0) phases.push({ from: copyPoint(at), to: copyPoint(at), duration: 0, move: false });
}

/** Последовательность точек одного круга: обычный цикл (w0…wn-1,w0) или «туда-обратно» (w0…wn-1…w0). */
function cycleSequence(waypoints: readonly MotionWaypoint[], reverse: boolean): MotionWaypoint[] {
	if (!reverse) return [...waypoints, waypoints[0]!];
	return [...waypoints, ...waypoints.slice(0, -1).reverse()];
}

function buildSpeedTimeline(start: Point, waypoints: readonly MotionWaypoint[], loop: boolean, reverse: boolean, speedPxPerSec: number): MotionTimeline {
	const speed = Math.max(0.01, speedPxPerSec);
	const first = waypoints[0]!;
	const lead: TimedPhase[] = [];
	addMove(lead, start, first, dist(start, first) / speed);
	const leadDuration = sumDuration(lead);
	if (!loop) {
		const phases = lead;
		for (let i = 0; i < waypoints.length - 1; i++) {
			const current = waypoints[i]!;
			const next = waypoints[i + 1]!;
			addDwell(phases, current, waitOf(current));
			addMove(phases, current, next, dist(current, next) / speed);
		}
		ensurePhases(phases, waypoints[waypoints.length - 1] ?? start);
		const total = sumDuration(phases);
		return { lead: phases, cycle: [], leadDuration: total, cycleDuration: 0, looping: false, duration: total };
	}
	const cycle: TimedPhase[] = [];
	const sequence = cycleSequence(waypoints, reverse);
	for (let i = 0; i < sequence.length - 1; i++) {
		const current = sequence[i]!;
		const next = sequence[i + 1]!;
		addDwell(cycle, current, waitOf(current));
		addMove(cycle, current, next, dist(current, next) / speed);
	}
	const cycleDuration = sumDuration(cycle);
	if (cycleDuration <= 0) {
		ensurePhases(lead, first);
		const total = sumDuration(lead);
		return { lead, cycle: [], leadDuration: total, cycleDuration: 0, looping: false, duration: total };
	}
	return { lead, cycle, leadDuration, cycleDuration, looping: true, duration: Infinity };
}

function buildStepTimeline(start: Point, waypoints: readonly MotionWaypoint[], loop: boolean, reverse: boolean, stepSeconds: number): MotionTimeline {
	const step = Math.max(0.05, stepSeconds);
	const first = waypoints[0]!;
	const lead: TimedPhase[] = [];
	// Сначала токен стоит на старте один интервал, затем прыгает к первой точке.
	addDwell(lead, start, step);
	addJump(lead, start, first);
	const leadDuration = sumDuration(lead);
	if (!loop) {
		const phases = lead;
		for (let i = 0; i < waypoints.length - 1; i++) {
			const current = waypoints[i]!;
			const next = waypoints[i + 1]!;
			addDwell(phases, current, step + waitOf(current));
			addJump(phases, current, next);
		}
		const total = sumDuration(phases);
		return { lead: phases, cycle: [], leadDuration: total, cycleDuration: 0, looping: false, duration: total };
	}
	const cycle: TimedPhase[] = [];
	const sequence = cycleSequence(waypoints, reverse);
	for (let i = 0; i < sequence.length - 1; i++) {
		const current = sequence[i]!;
		const next = sequence[i + 1]!;
		addDwell(cycle, current, step + waitOf(current));
		addJump(cycle, current, next);
	}
	const cycleDuration = sumDuration(cycle);
	if (cycleDuration <= 0) {
		const total = sumDuration(lead);
		return { lead, cycle: [], leadDuration: total, cycleDuration: 0, looping: false, duration: total };
	}
	return { lead, cycle, leadDuration, cycleDuration, looping: true, duration: Infinity };
}

function buildTimeline(entry: MotionEntry, loop: boolean, reverse: boolean, timing: MotionTiming): MotionTimeline {
	const waypoints = entry.waypoints;
	const start = copyPoint(entry.from);
	if (waypoints.length === 0) {
		const empty: TimedPhase[] = [{ from: start, to: start, duration: 0, move: false }];
		return { lead: empty, cycle: [], leadDuration: 0, cycleDuration: 0, looping: false, duration: 0 };
	}
	if (timing.mode === 'step') return buildStepTimeline(start, waypoints, loop, reverse, timing.stepSeconds);
	return buildSpeedTimeline(start, waypoints, loop, reverse, timing.speedPxPerSec);
}

function positionInPhases(phases: readonly TimedPhase[], time: number): Point {
	let remaining = Math.max(0, time);
	let last: Point | null = null;
	for (const phase of phases) {
		if (phase.duration <= 0) {
			last = phase.to;
			continue;
		}
		if (remaining < phase.duration) {
			if (!phase.move) return { x: phase.from.x, y: phase.from.y };
			const k = remaining / phase.duration;
			return {
				x: phase.from.x + (phase.to.x - phase.from.x) * k,
				y: phase.from.y + (phase.to.y - phase.from.y) * k,
			};
		}
		remaining -= phase.duration;
		last = phase.to;
	}
	if (last) return { x: last.x, y: last.y };
	const first = phases[0];
	if (first) return { x: first.from.x, y: first.from.y };
	return { x: 0, y: 0 };
}

function endPoint(phases: readonly TimedPhase[], fallback: Point = { x: 0, y: 0 }): Point {
	const last = phases[phases.length - 1];
	if (!last) return { x: fallback.x, y: fallback.y };
	return { x: last.to.x, y: last.to.y };
}

/** Полная позиция токена на временной линии в момент `time` (секунды от старта). */
export function timelinePosition(timeline: MotionTimeline, time: number): MotionPosition {
	const t = Math.max(0, time);
	if (!timeline.looping) {
		const total = Math.max(0, timeline.duration);
		if (t >= total) {
			return { point: endPoint(timeline.lead), finished: true, progress: 1 };
		}
		return {
			point: positionInPhases(timeline.lead, t),
			finished: false,
			progress: total > 0 ? t / total : 1,
		};
	}
	if (t < timeline.leadDuration) {
		return {
			point: positionInPhases(timeline.lead, t),
			finished: false,
			progress: timeline.leadDuration > 0 ? t / timeline.leadDuration : 0,
		};
	}
	const cycleDuration = Math.max(timeline.cycleDuration, 1e-6);
	const inCycle = (t - timeline.leadDuration) % cycleDuration;
	return {
		point: positionInPhases(timeline.cycle, inCycle),
		finished: false,
		progress: inCycle / cycleDuration,
	};
}

/**
 * План движения: у каждого токена свой вход (старт + список точек с ожиданиями),
 * общие настройки времени (скорость или шаг) и цикл.
 */
export function makeMotionPlan(
	entries: readonly MotionEntry[],
	loop: boolean,
	timing: MotionTiming,
	reverse = false,
): MotionPlan {
	const cyclic = loop || reverse;
	const tokens: MotionToken[] = entries.map((entry) => ({
		id: entry.id,
		timeline: buildTimeline(entry, cyclic, reverse, timing),
	}));
	return { tokens, looping: cyclic && tokens.some((token) => token.timeline.looping) };
}
