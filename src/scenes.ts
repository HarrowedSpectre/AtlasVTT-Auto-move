import type { Area, AreaShape } from './areas';
import { AREA_COLORS, nextAreaId } from './areas';
import type { Point } from './geometry';
import { t } from './i18n';
import { sanitizeAvoidDistance, sanitizeSpread, sanitizeTokenMoveSettings } from './tokenSettings';
import type { TokenMoveSettingsMap } from './tokenSettings';
import type { Route, RouteMoveMode, RoutePoint } from './routes';
import { ROUTE_COLORS, nextRouteId } from './routes';

/** Сохранённый маршрут сцены (без Set — пригодный для JSON). */
export interface StoredRoute {
	id: string;
	name: string;
	color: string;
	points: RoutePoint[];
	tokenIds: string[];
	loop: boolean;
	reverse: boolean;
	moveMode: RouteMoveMode;
	speedCellsPerSec: number;
	stepSeconds: number;
	tokenSettings: TokenMoveSettingsMap;
	startSpread: number;
}

/** Сохранённая область случайного перемещения сцены (без Set — пригодный для JSON). */
export interface StoredArea {
	id: string;
	name: string;
	color: string;
	points: Point[];
	closed: boolean;
	shape: AreaShape;
	loop: boolean;
	snap: boolean;
	randomWait: boolean;
	waitMin: number;
	waitMax: number;
	tokenIds: string[];
	tokenSettings: TokenMoveSettingsMap;
	startSpread: number;
	avoidOtherTokens: boolean;
	avoidDistanceCells: number;
}

/** JSON-пригодное состояние сцены для data.json. */
export interface StoredScene {
	routes: StoredRoute[];
	areas: StoredArea[];
}

/** Восстановленное состояние сцены для работы в плагине. */
export interface RestoredScene {
	routes: Route[];
	areas: Area[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function positiveNumber(value: unknown, fallback: number): number {
	const num = finiteNumber(value);
	return num !== null && num > 0 ? num : fallback;
}

function readPoint(raw: unknown): RoutePoint | null {
	if (!isRecord(raw)) return null;
	const x = finiteNumber(raw.x);
	const y = finiteNumber(raw.y);
	if (x === null || y === null) return null;
	const waitRaw = finiteNumber(raw.wait);
	if (waitRaw !== null && waitRaw > 0) return { x, y, wait: waitRaw };
	return { x, y };
}

function readPoints(raw: unknown): RoutePoint[] {
	if (!Array.isArray(raw)) return [];
	const points: RoutePoint[] = [];
	for (const item of raw) {
		const point = readPoint(item);
		if (point) points.push(point);
	}
	return points;
}

function readStringArray(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	const out: string[] = [];
	for (const item of raw) {
		if (typeof item === 'string' && item !== '' && !out.includes(item)) out.push(item);
	}
	return out;
}

function readMoveMode(raw: unknown): RouteMoveMode {
	return raw === 'step' ? 'step' : 'speed';
}

/** Превращает сохранённый маршрут в рабочий объект; невалидные данные приводятся к умолчаниям. */
export function restoreRoute(raw: unknown, index: number, usedIds: Set<string>): Route | null {
	if (!isRecord(raw)) return null;
	let id = typeof raw.id === 'string' && raw.id !== '' ? raw.id : nextRouteId();
	if (usedIds.has(id)) id = nextRouteId();
	usedIds.add(id);
	const name = typeof raw.name === 'string' && raw.name.trim() !== '' ? raw.name : t('routes.defaultName', { n: index + 1 });
	const color = typeof raw.color === 'string' && raw.color !== '' ? raw.color : ROUTE_COLORS[index % ROUTE_COLORS.length]!;
	return {
		id,
		name,
		color,
		points: readPoints(raw.points),
		tokenIds: new Set(readStringArray(raw.tokenIds)),
		loop: raw.loop === true,
		reverse: raw.reverse === true,
		moveMode: readMoveMode(raw.moveMode),
		speedCellsPerSec: positiveNumber(raw.speedCellsPerSec, 6),
		stepSeconds: positiveNumber(raw.stepSeconds, 1),
		tokenSettings: sanitizeTokenMoveSettings(raw.tokenSettings),
		startSpread: sanitizeSpread(raw.startSpread),
	};
}

export function restoreRoutes(raw: unknown): Route[] {
	if (!Array.isArray(raw)) return [];
	const usedIds = new Set<string>();
	const routes: Route[] = [];
	raw.forEach((item, index) => {
		const route = restoreRoute(item, index, usedIds);
		if (route) routes.push(route);
	});
	return routes;
}

/** Превращает сохранённую область в рабочий объект; невалидные данные приводятся к умолчаниям. */
export function restoreArea(raw: unknown, index: number, usedIds: Set<string>): Area | null {
	if (!isRecord(raw)) return null;
	let id = typeof raw.id === 'string' && raw.id !== '' ? raw.id : nextAreaId();
	if (usedIds.has(id)) id = nextAreaId();
	usedIds.add(id);
	const name = typeof raw.name === 'string' && raw.name.trim() !== '' ? raw.name : t('areas.defaultName', { n: index + 1 });
	const color = typeof raw.color === 'string' && raw.color !== '' ? raw.color : AREA_COLORS[index % AREA_COLORS.length]!;
	const points: Point[] = readPoints(raw.points).map((point) => ({ x: point.x, y: point.y }));
	const waitMinRaw = finiteNumber(raw.waitMin);
	const waitMaxRaw = finiteNumber(raw.waitMax);
	const waitMin = waitMinRaw !== null && waitMinRaw >= 0 ? waitMinRaw : 1;
	const waitMax = waitMaxRaw !== null && waitMaxRaw >= 0 ? waitMaxRaw : 5;
	return {
		id,
		name,
		color,
		points,
		closed: raw.closed === true,
		shape: raw.shape === 'rect' ? 'rect' : 'polygon',
		loop: raw.loop === true,
		snap: raw.snap === true,
		randomWait: raw.randomWait === true,
		waitMin,
		waitMax,
		tokenIds: new Set(readStringArray(raw.tokenIds)),
		tokenSettings: sanitizeTokenMoveSettings(raw.tokenSettings),
		startSpread: sanitizeSpread(raw.startSpread),
		avoidOtherTokens: raw.avoidOtherTokens !== false,
		avoidDistanceCells: sanitizeAvoidDistance(raw.avoidDistanceCells),
	};
}

export function restoreAreas(raw: unknown): Area[] {
	if (!Array.isArray(raw)) return [];
	const usedIds = new Set<string>();
	const areas: Area[] = [];
	raw.forEach((item, index) => {
		const area = restoreArea(item, index, usedIds);
		if (area) areas.push(area);
	});
	return areas;
}

export function restoreScene(raw: unknown): RestoredScene {
	if (!isRecord(raw)) return { routes: [], areas: [] };
	const routes = restoreRoutes(raw.routes);
	let areas: Area[] = [];
	if (Array.isArray(raw.areas)) {
		areas = restoreAreas(raw.areas);
	} else if (isRecord(raw.area)) {
		// Совместимость со старым форматом: одна область в поле `area`.
		const restored = restoreArea(raw.area, 0, new Set<string>());
		if (restored) areas = [restored];
	}
	return { routes, areas };
}

/** Преобразует рабочие объекты в JSON-пригодное состояние сцены. */
export function serializeScene(routes: readonly Route[], areas: readonly Area[]): StoredScene {
	return {
		routes: routes.map((route) => ({
			id: route.id,
			name: route.name,
			color: route.color,
			points: route.points.map((point) => (
				point.wait && point.wait > 0
					? { x: point.x, y: point.y, wait: point.wait }
					: { x: point.x, y: point.y }
			)),
			tokenIds: [...route.tokenIds],
			loop: route.loop,
			reverse: route.reverse === true,
			moveMode: route.moveMode,
			speedCellsPerSec: route.speedCellsPerSec,
			stepSeconds: route.stepSeconds,
			tokenSettings: sanitizeTokenMoveSettings(route.tokenSettings),
			startSpread: sanitizeSpread(route.startSpread),
		})),
		areas: areas.map((area) => ({
			id: area.id,
			name: area.name,
			color: area.color,
			points: area.points.map((point) => ({ x: point.x, y: point.y })),
			closed: area.closed,
			shape: area.shape,
			loop: area.loop,
			snap: area.snap,
			randomWait: area.randomWait,
			waitMin: area.waitMin,
			waitMax: area.waitMax,
			tokenIds: [...area.tokenIds],
			tokenSettings: sanitizeTokenMoveSettings(area.tokenSettings),
			startSpread: sanitizeSpread(area.startSpread),
			avoidOtherTokens: area.avoidOtherTokens !== false,
			avoidDistanceCells: sanitizeAvoidDistance(area.avoidDistanceCells),
		})),
	};
}
