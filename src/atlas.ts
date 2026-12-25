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

export interface AtlasApi {
	readonly apiVersion: AtlasApiVersion;
	readonly atlasVersion: string;
	readonly tokens: AtlasTokensApi;
	readonly views: { readonly overlayHost: () => Promise<AtlasOverlayHost | null> };
}

/** Версия Atlas VTT и API, с которыми протестирован плагин. */
export const TESTED_ATLAS_VERSION = '0.25.0-beta.0';
export const EXPECTED_API_VERSION = Object.freeze({ major: 0, minor: 3 });

export interface AtlasCompatibility {
	/** Полностью ли совпадают версия Atlas и версия API с протестированными. */
	tested: boolean;
	/** Совпадает ли публичная версия API Atlas. */
	apiMatches: boolean;
	atlasVersion: string;
	apiVersion: string;
}

/** Сверяет версии Atlas/API с протестированными; не бросает исключений. */
export function checkAtlasCompatibility(api: AtlasApi): AtlasCompatibility {
	const rawVersion = api.apiVersion && typeof api.apiVersion === 'object' ? api.apiVersion : null;
	const major = typeof rawVersion?.major === 'number' && Number.isFinite(rawVersion.major) ? rawVersion.major : null;
	const minor = typeof rawVersion?.minor === 'number' && Number.isFinite(rawVersion.minor) ? rawVersion.minor : null;
	const apiMatches = major === EXPECTED_API_VERSION.major && minor === EXPECTED_API_VERSION.minor;
	const atlasVersion = typeof api.atlasVersion === 'string' && api.atlasVersion !== '' ? api.atlasVersion : 'unknown';
	const apiVersion = major !== null && minor !== null ? `${major}.${minor}` : 'unknown';
	return {
		tested: apiMatches && atlasVersion === TESTED_ATLAS_VERSION,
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

// --- Внутренние (непубличные) части Atlas VTT 0.25.0-beta.0, к которым обращается тестовый плагин ---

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
	/** Сторона, которая сейчас ходит; пустая строка — никто не ходит. */
	active?: string;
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
}

export interface AtlasStoreStateLike {
	grid?: AtlasGridState;
	/** Путь файла сцены/карты — ключ сохранения данных плагина для конкретной сцены. */
	mapPath?: string | null;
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
	/** Сторона каждого токена карты (`players`/`opponents`/своя) — для боя по сторонам. */
	tokenSides: ReadonlyMap<string, string>;
}

const BUILT_IN_SIDES: readonly string[] = ['players', 'opponents'];

function tokenSide(token: AtlasTokenEntityLike | undefined): string {
	if (!token) return 'opponents';
	if (typeof token.side === 'string' && token.side !== '') return token.side;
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
	const side = tokenSide(entity);
	return BUILT_IN_SIDES.includes(side) ? side : 'opponents';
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

/** Ключ сцены Atlas-вью (путь файла карты) или null, если карта ещё не загружена. */
export function atlasViewMapPath(view: AtlasViewLike): string | null {
	try {
		const mapPath = view.store?.getState?.()?.mapPath;
		return typeof mapPath === 'string' && mapPath !== '' ? mapPath : null;
	} catch {
		return null;
	}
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
	const tokenSides = new Map<string, string>();
	const entities = state.objects?.tokens;
	if (entities && typeof entities === 'object') {
		for (const [id, entity] of Object.entries(entities)) {
			if (!entity || typeof entity !== 'object') continue;
			const side = tokenSide(entity);
			tokenSides.set(id, BUILT_IN_SIDES.includes(side) ? side : 'opponents');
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
		initiative: readInitiative(state),
		tokenSides,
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
