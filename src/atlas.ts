import type { App } from 'obsidian';
import type { Point } from './geometry';
import { snapPointToGrid } from './geometry';

export interface AtlasApiVersion {
	readonly major: number;
	readonly minor: number;
}

export interface AtlasTokenHandle {
	readonly id: string;
	readonly name: string;
	readonly x: number;
	readonly y: number;
	readonly assetId?: string;
	readonly imagePath?: string;
	readonly ringColour?: string | null;
}

export interface AtlasTokenMove {
	readonly id: string;
	readonly x: number;
	readonly y: number;
}

export interface AtlasTokenMenuItem {
	readonly title: string;
	readonly icon?: string;
	readonly onClick: (token: AtlasTokenHandle, tokens: readonly AtlasTokenHandle[]) => void;
}

export interface AtlasOverlayHost {
	readonly el: HTMLElement;
	readonly onGone: (listener: () => void) => () => void;
	readonly setModal: (modal: boolean) => void;
}

export interface AtlasTokensApi {
	addMenuItem?(item: AtlasTokenMenuItem): () => void;
	list(): readonly AtlasTokenHandle[];
	cellSize(): number | null;
	onChange(listener: () => void): () => void;
	place(moves: readonly AtlasTokenMove[], options?: { readonly moving?: boolean }): void;
}

export interface AtlasCompanionNote {
	readonly version: string;
	readonly date?: string;
	readonly title?: string;
	readonly markdown: string;
}

export interface AtlasCompanionSignIn {
	readonly id: string;
	readonly repository: string;
	readonly needsApi: AtlasApiVersion;
	readonly icon?: string;
	readonly notes: readonly AtlasCompanionNote[];
}

export interface AtlasCompanionsApi {
	readonly signIn: (companion: AtlasCompanionSignIn) => () => void;
}

export interface AtlasApi {
	readonly apiVersion: AtlasApiVersion;
	/** Максимальная версия API, доступная в этой сборке Atlas (0.4+). */
	readonly currentApi?: AtlasApiVersion;
	readonly atlasVersion: string;
	readonly companions?: AtlasCompanionsApi;
	readonly tokens: AtlasTokensApi;
	readonly views: { readonly overlayHost: () => Promise<AtlasOverlayHost | null> };
}

/** Версия Atlas VTT и API, с которыми протестирован плагин. */
export const TESTED_ATLAS_VERSION = '0.26.3-beta.0';
export const TESTED_ATLAS_VERSIONS: readonly string[] = Object.freeze(['0.26.2', '0.26.3-beta.0']);
export const EXPECTED_API_VERSION = Object.freeze({ major: 0, minor: 3 });

function readApiVersion(raw: unknown): AtlasApiVersion | null {
	if (!raw || typeof raw !== 'object') return null;
	const version = raw as { major?: unknown; minor?: unknown };
	const major = typeof version.major === 'number' && Number.isFinite(version.major) ? version.major : null;
	const minor = typeof version.minor === 'number' && Number.isFinite(version.minor) ? version.minor : null;
	if (major === null || minor === null) return null;
	return { major, minor };
}

function compareApiVersions(a: AtlasApiVersion, b: AtlasApiVersion): number {
	if (a.major !== b.major) return a.major - b.major;
	return a.minor - b.minor;
}

export function formatApiVersion(version: AtlasApiVersion): string {
	return `${version.major}.${version.minor}`;
}

export interface AtlasCompatibility {
	/** Полностью ли совпадают версия Atlas и версия API с протестированными. */
	tested: boolean;
	/** Совпадает ли публичная версия API Atlas. */
	apiMatches: boolean;
	atlasVersion: string;
	apiVersion: string;
}

/** Сверяет версии Atlas/API с протестированными; не бросает исключений. */
export function checkAtlasCompatibility(api: Pick<AtlasApi, 'apiVersion' | 'atlasVersion'> & { readonly currentApi?: AtlasApiVersion }): AtlasCompatibility {
	const contract = readApiVersion(api.apiVersion);
	const current = readApiVersion(api.currentApi);
	const offered = contract && current
		? (compareApiVersions(current, contract) >= 0 ? current : contract)
		: (current ?? contract);
	// Atlas гарантирует, что API в пределах major только расширяется; нужна версия 0.3 или новее.
	const apiMatches = !!offered && offered.major === EXPECTED_API_VERSION.major && offered.minor >= EXPECTED_API_VERSION.minor;
	const atlasVersion = typeof api.atlasVersion === 'string' && api.atlasVersion !== '' ? api.atlasVersion : 'unknown';
	const apiVersion = offered ? formatApiVersion(offered) : 'unknown';
	return {
		tested: apiMatches && TESTED_ATLAS_VERSIONS.includes(atlasVersion),
		apiMatches,
		atlasVersion,
		apiVersion,
	};
}

/** Публичный API Atlas VTT: `app.plugins.plugins['atlas-vtt'].api`. */
export function getAtlasApi(app: App): AtlasApi | null {
	try {
		const plugins = (app as unknown as { plugins?: { plugins?: Record<string, unknown> } }).plugins?.plugins;
		const atlas = plugins?.['atlas-vtt'] as { api?: AtlasApi } | undefined;
		const api = atlas?.api;
		return api && typeof api === 'object' ? api : null;
	} catch {
		return null;
	}
}

// --- Внутренние (непубличные) части Atlas VTT 0.26.x, к которым обращается плагин ---

export interface AtlasViewportLike {
	toWorld(x: number, y: number): { x: number; y: number };
	toScreen(x: number, y: number): { x: number; y: number };
}

export interface AtlasGridSystemLike {
	snapTokenCenter?(x: number, y: number, tokenSize: number): { x: number; y: number };
}

export interface AtlasHistoryLike {
	beginTransaction?(): void;
	endTransaction?(): void;
	abandonTransaction?(): void;
	discardTransaction?(): void;
	isInTransaction?(): boolean;
}

export interface AtlasGridState {
	size?: number;
	offsetX?: number;
	offsetY?: number;
	type?: string;
}

export interface AtlasInitiativeEntryLike {
	isActive?: boolean;
	tokenId?: string;
	name?: string;
	/** Участник отложил ход — ход ему не принадлежит. */
	delayed?: boolean;
	/** Участник пропускает этот раунд. */
	sitsOut?: boolean;
	/** Участник отряда без токена на карте. */
	partyMemberId?: string;
}

export interface AtlasInitiativeSidesLike {
	/** Сторона, с которой начинается раунд (для порядка по умолчанию). */
	first?: string;
	/** Сторона, которая сейчас ходит; пустая строка — никто не ходит. */
	active?: string;
	/** Порядок сторон боя (включая пользовательские). */
	order?: readonly (string | { id?: string })[];
	/** Формула броска порядка сторон; без неё стороны ходят в порядке `order`. */
	roll?: string;
	/** Броски сторон по раундам: `rolls[round][sideId]`. */
	rolls?: Record<string, Record<string, number>>;
}

export interface AtlasInitiativeStateLike {
	isActive?: boolean;
	round?: number;
	entries?: readonly AtlasInitiativeEntryLike[];
	/** Бой по сторонам: у участников нет личного `isActive`, ходит вся активная сторона. */
	sides?: AtlasInitiativeSidesLike;
}

export interface AtlasTokenEntityLike {
	side?: string;
	vision?: { enabled?: boolean };
	/** Множитель размера токена: диаметр = 2*size-1 клеток (по умолчанию 1). */
	size?: number;
}

export interface AtlasLevelLike {
	id?: string;
}

export interface AtlasStoreStateLike {
	grid?: AtlasGridState;
	/** Путь файла сцены/карты — ключ сохранения данных плагина для конкретной сцены. */
	mapPath?: string | null;
	/** Уровни сцены; их два и больше только у многоуровневых сцен. */
	levels?: readonly AtlasLevelLike[];
	/** Уровень, который сейчас показан (по умолчанию первый). */
	viewedLevel?: string | null;
	/** Инициатива Atlas (пошаговый режим распределения ходов). */
	initiative?: AtlasInitiativeStateLike;
	objects?: { tokens?: Record<string, AtlasTokenEntityLike> };
}

export interface AtlasViewLike {
	getViewType?(): string;
	containerEl?: HTMLElement;
	renderer?: {
		getViewportInstance?(): AtlasViewportLike | null;
		getCanvasElement?(): HTMLCanvasElement | null;
		getGridSystem?(): AtlasGridSystemLike | null;
	} | null;
	store?: {
		getState?: () => AtlasStoreStateLike;
		temporal?: { getState?: () => AtlasHistoryLike };
	};
}

export interface AtlasMapContext {
	view: AtlasViewLike;
	viewport: AtlasViewportLike;
	canvas: HTMLCanvasElement;
	gridSystem: AtlasGridSystemLike | null;
	grid: { size: number; offsetX: number; offsetY: number; type: string };
	history: AtlasHistoryLike | null;
	/** Путь файла сцены/карты Atlas (null — карта ещё не загружена). */
	mapPath: string | null;
	/** Инициатива Atlas (пошаговый режим распределения ходов) или null, если её нет. */
	initiative: AtlasInitiativeStateLike | null;
	/** Сторона каждого токена карты (`players`/`opponents`/пользовательская сторона боя). */
	tokenSides: ReadonlyMap<string, string>;
	/** Размеры токенов (`objects.tokens[id].size`) для подсветки. */
	tokenSizes: ReadonlyMap<string, number>;
}

function sideIdOf(ref: unknown): string | null {
	if (typeof ref === 'string') return ref === '' ? null : ref;
	if (ref && typeof ref === 'object') {
		const id = (ref as { id?: unknown }).id;
		if (typeof id === 'string' && id !== '') return id;
	}
	return null;
}

/** Стороны боя в порядке хода (или встроенные players/opponents без `order`). */
export function knownSideIds(sides: AtlasInitiativeSidesLike | null | undefined): string[] {
	const ordered = Array.isArray(sides?.order)
		? sides.order.map(sideIdOf).filter((id): id is string => id !== null)
		: [];
	if (ordered.length > 0) return ordered;
	return sides?.first === 'opponents' ? ['opponents', 'players'] : ['players', 'opponents'];
}

function rollScore(rolls: Record<string, number>, id: string): number {
	const value = rolls[id];
	return typeof value === 'number' && Number.isFinite(value) ? value : -Infinity;
}

/**
 * Стороны, которые ходят сейчас: при бросках порядка — все стороны с равным лучшим результатом,
 * как `activeSides` в Atlas; без бросков — одна активная сторона.
 */
export function activeSideIds(sides: AtlasInitiativeSidesLike | null | undefined, round: number): string[] {
	const active = typeof sides?.active === 'string' ? sides.active : '';
	if (!sides || active === '') return [];
	const rolls = sides.roll && sides.rolls && typeof sides.rolls === 'object'
		? sides.rolls[String(round)]
		: undefined;
	if (!rolls || typeof rolls !== 'object') return [active];
	const sorted = [...knownSideIds(sides)].sort((a, b) => rollScore(rolls, b) - rollScore(rolls, a));
	const groups: string[][] = [];
	for (const id of sorted) {
		const total = rollScore(rolls, id);
		const last = groups[groups.length - 1];
		if (last && Number.isFinite(total) && rollScore(rolls, last[0]!) === total) last.push(id);
		else groups.push([id]);
	}
	return groups.find((group) => group.includes(active)) ?? [active];
}

function tokenSide(token: AtlasTokenEntityLike | undefined, knownSides: readonly string[]): string {
	if (!token) return 'opponents';
	if (typeof token.side === 'string' && token.side !== '' && knownSides.includes(token.side)) return token.side;
	return token.vision?.enabled === true ? 'players' : 'opponents';
}

export function readInitiative(state: AtlasStoreStateLike | null | undefined): AtlasInitiativeStateLike | null {
	const raw = state?.initiative;
	return raw && typeof raw === 'object' ? raw : null;
}

/** Сторона токена из состояния карты без построения полной карты сторон. */
export function readTokenSide(state: AtlasStoreStateLike | null | undefined, tokenId: string): string | null {
	const entity = state?.objects?.tokens?.[tokenId];
	if (!entity) return null;
	return tokenSide(entity, knownSideIds(readInitiative(state)?.sides));
}

function isAtlasView(view: unknown): view is AtlasViewLike {
	if (!view || typeof view !== 'object') return false;
	const candidate = view as AtlasViewLike;
	return typeof candidate.getViewType === 'function' && candidate.getViewType() === 'atlas-vtt';
}

/** Активная Atlas-вью (вкладка карты на переднем плане) или null, если активна другая вкладка. */
export function getActiveAtlasView(app: App): AtlasViewLike | null {
	try {
		const activeLeaf = (app.workspace as unknown as { activeLeaf?: { view?: unknown } | null }).activeLeaf;
		if (isAtlasView(activeLeaf?.view)) return activeLeaf.view;
	} catch {
		/* ignore */
	}
	return null;
}

/** Путь файла карты Atlas-вью или null, если карта ещё не загружена. */
export function atlasViewMapPath(view: AtlasViewLike): string | null {
	try {
		const mapPath = view.store?.getState?.()?.mapPath;
		return typeof mapPath === 'string' && mapPath !== '' ? mapPath : null;
	} catch {
		return null;
	}
}

/** Ключ сцены для сохранения данных плагина: `mapPath`, а для многоуровневой сцены — `mapPath#levelId`. */
export function atlasViewSceneKey(view: AtlasViewLike): string | null {
	const mapPath = atlasViewMapPath(view);
	if (!mapPath) return null;
	let state: AtlasStoreStateLike | null = null;
	try {
		state = view.store?.getState?.() ?? null;
	} catch {
		state = null;
	}
	const levels = Array.isArray(state?.levels) ? state.levels : [];
	if (levels.length <= 1) return mapPath;
	const viewed = typeof state?.viewedLevel === 'string' && state.viewedLevel !== '' ? state.viewedLevel : null;
	const levelId = viewed && levels.some((level) => level?.id === viewed)
		? viewed
		: levels.find((level) => typeof level?.id === 'string' && level.id !== '')?.id ?? null;
	return levelId ? `${mapPath}#${levelId}` : mapPath;
}

/**
 * Находит Atlas-вью, связанную с overlay-хостом (общий родитель контейнера view и хоста),
 * либо активную/первую карту, если хост не передан.
 */
export function findAtlasView(app: App, hostEl?: HTMLElement): AtlasViewLike | null {
	let matched: AtlasViewLike | null = null;
	const all: AtlasViewLike[] = [];
	const hostParent = hostEl?.parentElement ?? null;
	try {
		app.workspace.iterateAllLeaves((leaf) => {
			const view = (leaf as unknown as { view?: unknown }).view;
			if (!isAtlasView(view)) return;
			all.push(view);
			if (hostParent && view.containerEl && view.containerEl.parentElement === hostParent) matched = view;
		});
	} catch {
		/* ignore */
	}
	if (!hostEl) {
		try {
			const activeLeaf = (app.workspace as unknown as { activeLeaf?: { view?: unknown } | null }).activeLeaf;
			if (isAtlasView(activeLeaf?.view)) return activeLeaf.view;
		} catch {
			/* ignore */
		}
	}
	return matched ?? all[0] ?? null;
}

export function getMapContext(app: App, hostEl?: HTMLElement): AtlasMapContext | null {
	return getMapContextForView(findAtlasView(app, hostEl));
}

/** Контекст карты по уже известному Atlas-вью (без перебора всех вкладок Obsidian). */
export function getMapContextForView(view: AtlasViewLike | null): AtlasMapContext | null {
	if (!view) return null;
	const renderer = view.renderer;
	if (!renderer) return null;
	const viewport = renderer.getViewportInstance?.() ?? null;
	const canvas = renderer.getCanvasElement?.() ?? null;
	if (!viewport || !canvas) return null;
	const state = view.store?.getState?.() ?? {};
	const gridState = state.grid ?? {};
	const grid = {
		size: typeof gridState.size === 'number' && gridState.size > 0 ? gridState.size : 70,
		offsetX: gridState.offsetX ?? 0,
		offsetY: gridState.offsetY ?? 0,
		type: gridState.type ?? 'square',
	};
	let history: AtlasHistoryLike | null = null;
	try {
		history = view.store?.temporal?.getState?.() ?? null;
	} catch {
		history = null;
	}
	const initiative = readInitiative(state);
	const knownSides = knownSideIds(initiative?.sides);
	const tokenSides = new Map<string, string>();
	const tokenSizes = new Map<string, number>();
	const entities = state.objects?.tokens;
	if (entities && typeof entities === 'object') {
		for (const [id, entity] of Object.entries(entities)) {
			if (!entity || typeof entity !== 'object') continue;
			tokenSides.set(id, tokenSide(entity, knownSides));
			if (typeof entity.size === 'number' && Number.isFinite(entity.size) && entity.size > 0) {
				tokenSizes.set(id, entity.size);
			}
		}
	}
	return {
		view,
		viewport,
		canvas,
		gridSystem: renderer.getGridSystem?.() ?? null,
		grid,
		history,
		mapPath: typeof state.mapPath === 'string' && state.mapPath !== '' ? state.mapPath : null,
		initiative,
		tokenSides,
		tokenSizes,
	};
}

/** Экранные координаты клика → координаты карты (world px). */
export function clientToWorld(ctx: AtlasMapContext, clientX: number, clientY: number): Point {
	const rect = ctx.canvas.getBoundingClientRect();
	const world = ctx.viewport.toWorld(clientX - rect.left, clientY - rect.top);
	return { x: world.x, y: world.y };
}

/** Координаты карты → экранные (client) координаты окна. */
export function worldToClient(
	ctx: AtlasMapContext,
	x: number,
	y: number,
	canvasRect?: { readonly left: number; readonly top: number },
): Point {
	const screen = ctx.viewport.toScreen(x, y);
	const rect = canvasRect ?? ctx.canvas.getBoundingClientRect();
	return { x: rect.left + screen.x, y: rect.top + screen.y };
}

/** Привязка точки к сетке: через GridSystem Atlas, с запасным вариантом по клетке. */
export function snapWorldPoint(ctx: AtlasMapContext, point: Point): Point {
	const snap = ctx.gridSystem?.snapTokenCenter?.(point.x, point.y, 1);
	if (snap && Number.isFinite(snap.x) && Number.isFinite(snap.y)) return { x: snap.x, y: snap.y };
	return snapPointToGrid(point, ctx.grid.size, ctx.grid.offsetX, ctx.grid.offsetY);
}
