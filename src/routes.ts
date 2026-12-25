import type { Point } from './geometry';
import { t } from './i18n';
import type { TokenMoveSettingsMap } from './tokenSettings';

export type RouteMoveMode = 'speed' | 'step';

export interface RoutePoint extends Point {
	/** Таймер ожидания в этой точке, секунд. */
	wait?: number;
}

export interface RouteDefaults {
	speedCellsPerSec?: number;
	stepSeconds?: number;
}

export interface Route {
	id: string;
	name: string;
	points: RoutePoint[];
	tokenIds: Set<string>;
	loop: boolean;
	/** Обратный ход: как цикл, но после последней точки токен возвращается к первой (туда-обратно). */
	reverse: boolean;
	color: string;
	/** Режим движения: 'speed' — «Скорость N кл/с», 'step' — «Шаг раз в N сек». */
	moveMode: RouteMoveMode;
	speedCellsPerSec: number;
	stepSeconds: number;
	/** Индивидуальные настройки токенов (задержка старта, множитель скорости). */
	tokenSettings: TokenMoveSettingsMap;
	/** Случайный разброс времени старта токенов, секунд. */
	startSpread: number;
}

export const ROUTE_COLORS: readonly string[] = [
	'#3b82f6',
	'#f59e0b',
	'#10b981',
	'#ef4444',
	'#8b5cf6',
	'#ec4899',
	'#14b8a6',
	'#f97316',
];

let routeSeq = 0;

export function nextRouteId(): string {
	routeSeq += 1;
	return `route-${Date.now().toString(36)}-${routeSeq}`;
}

function positiveOr(value: number | undefined, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

export function createRoute(routes: readonly Route[], tokenIds: readonly string[] = [], defaults: RouteDefaults = {}): Route {
	const usedColors = new Set(routes.map((route) => route.color));
	const color = ROUTE_COLORS.find((item) => !usedColors.has(item)) ?? ROUTE_COLORS[routes.length % ROUTE_COLORS.length]!;
	const names = new Set(routes.map((route) => route.name));
	let num = routes.length + 1;
	let name = t('routes.defaultName', { n: num });
	while (names.has(name)) {
		num++;
		name = t('routes.defaultName', { n: num });
	}
	const route: Route = {
		id: nextRouteId(),
		name,
		points: [],
		tokenIds: new Set(),
		loop: false,
		reverse: false,
		color,
		moveMode: 'speed',
		speedCellsPerSec: positiveOr(defaults.speedCellsPerSec, 6),
		stepSeconds: positiveOr(defaults.stepSeconds, 1),
		tokenSettings: {},
		startSpread: 0,
	};
	for (const tokenId of tokenIds) route.tokenIds.add(tokenId);
	return route;
}

/** Добавляет новый маршрут; указанные токены забираются из других маршрутов. */
export function addRoute(routes: Route[], tokenIds: readonly string[] = [], defaults: RouteDefaults = {}): Route {
	const route = createRoute(routes, [], defaults);
	routes.push(route);
	for (const tokenId of tokenIds) assignToken(routes, route.id, tokenId);
	return route;
}

/** Закрепляет токен за маршрутом, убирая его из остальных (один токен — один маршрут). */
export function assignToken(routes: readonly Route[], routeId: string, tokenId: string): void {
	for (const route of routes) {
		if (route.id === routeId) route.tokenIds.add(tokenId);
		else route.tokenIds.delete(tokenId);
	}
}

export function unassignToken(routes: readonly Route[], routeId: string, tokenId: string): void {
	routes.find((route) => route.id === routeId)?.tokenIds.delete(tokenId);
}

export function routeOfToken(routes: readonly Route[], tokenId: string): Route | undefined {
	return routes.find((route) => route.tokenIds.has(tokenId));
}

export function removeRoute(routes: Route[], routeId: string): boolean {
	const index = routes.findIndex((route) => route.id === routeId);
	if (index < 0) return false;
	routes.splice(index, 1);
	return true;
}

/** Убирает из маршрутов токены, которых больше нет на карте. */
export function pruneMissingTokens(routes: readonly Route[], existing: ReadonlySet<string>): void {
	for (const route of routes) {
		for (const tokenId of [...route.tokenIds]) {
			if (!existing.has(tokenId)) route.tokenIds.delete(tokenId);
		}
	}
}
