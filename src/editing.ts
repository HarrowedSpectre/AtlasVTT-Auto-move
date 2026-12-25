import type { Area } from './areas';
import type { Point } from './geometry';
import { dist } from './geometry';
import type { Route } from './routes';
import { nextRouteId } from './routes';
import { nextAreaId } from './areas';
import { sanitizeSpread, sanitizeTokenMoveSettings, sanitizeAvoidDistance } from './tokenSettings';
import type { TokenMoveSettingsMap } from './tokenSettings';

/** Уникальное имя копии: «Имя (копия)», «Имя (копия 2)» и т. п. */
export function uniqueCopyName(original: string, existing: readonly string[], suffix: string): string {
	const labels = new Set(existing);
	const base = `${original} (${suffix})`;
	if (!labels.has(base)) return base;
	let num = 2;
	while (labels.has(`${original} (${suffix} ${num})`)) num += 1;
	return `${original} (${suffix} ${num})`;
}

function cloneTokenSettings(map: TokenMoveSettingsMap | undefined): TokenMoveSettingsMap {
	return sanitizeTokenMoveSettings(map);
}

export function duplicateRoute(routes: Route[], sourceId: string, copySuffix: string): Route | null {
	const source = routes.find((route) => route.id === sourceId);
	if (!source) return null;
	const copy: Route = {
		id: nextRouteId(),
		name: uniqueCopyName(source.name, routes.map((route) => route.name), copySuffix),
		points: source.points.map((point) => ({ ...point })),
		tokenIds: new Set(),
		loop: source.loop,
		reverse: source.reverse,
		color: source.color,
		moveMode: source.moveMode,
		speedCellsPerSec: source.speedCellsPerSec,
		stepSeconds: source.stepSeconds,
		tokenSettings: cloneTokenSettings(source.tokenSettings),
		startSpread: sanitizeSpread(source.startSpread),
	};
	routes.push(copy);
	return copy;
}

export function duplicateArea(areas: Area[], sourceId: string, copySuffix: string): Area | null {
	const source = areas.find((area) => area.id === sourceId);
	if (!source) return null;
	const copy: Area = {
		id: nextAreaId(),
		name: uniqueCopyName(source.name, areas.map((area) => area.name), copySuffix),
		color: source.color,
		points: source.points.map((point) => ({ ...point })),
		closed: source.closed,
		shape: source.shape,
		loop: source.loop,
		snap: source.snap,
		randomWait: source.randomWait,
		waitMin: source.waitMin,
		waitMax: source.waitMax,
		tokenIds: new Set(),
		tokenSettings: cloneTokenSettings(source.tokenSettings),
		startSpread: sanitizeSpread(source.startSpread),
		avoidOtherTokens: source.avoidOtherTokens !== false,
		avoidDistanceCells: sanitizeAvoidDistance(source.avoidDistanceCells),
	};
	areas.push(copy);
	return copy;
}

function clampInsertIndex(index: number, length: number): number {
	if (!Number.isFinite(index)) return length;
	return Math.max(-1, Math.min(length - 1, Math.trunc(index)));
}

export function insertRoutePoint(route: Route, afterIndex: number, point: Point): Point {
	const index = clampInsertIndex(afterIndex, route.points.length) + 1;
	const inserted: Point = { x: point.x, y: point.y };
	route.points.splice(index, 0, inserted);
	return inserted;
}

export function deleteRoutePoint(route: Route, index: number): boolean {
	if (index < 0 || index >= route.points.length) return false;
	route.points.splice(index, 1);
	return true;
}

export function insertAreaPoint(area: Area, afterIndex: number, point: Point): Point {
	const index = clampInsertIndex(afterIndex, area.points.length) + 1;
	const inserted: Point = { x: point.x, y: point.y };
	area.points.splice(index, 0, inserted);
	return inserted;
}

export function deleteAreaPoint(area: Area, index: number): boolean {
	if (index < 0 || index >= area.points.length) return false;
	area.points.splice(index, 1);
	if (area.points.length < 3) area.closed = false;
	return true;
}

export function midpoint(a: Point, b: Point): Point {
	return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Точка для вставки после указанной вершины: середина следующего отрезка или продолжение последнего. */
export function insertionPoint(points: readonly Point[], afterIndex: number, step = 70): Point {
	const index = clampInsertIndex(afterIndex, points.length);
	const anchor = points[Math.max(0, index)];
	if (!anchor) return { x: 0, y: 0 };
	const next = points[index + 1];
	if (next) return midpoint(anchor, next);
	const previous = points[index - 1];
	if (previous) {
		const dx = anchor.x - previous.x;
		const dy = anchor.y - previous.y;
		if (Math.hypot(dx, dy) > 0.001) return { x: anchor.x + dx, y: anchor.y + dy };
	}
	return { x: anchor.x + step, y: anchor.y };
}

export interface ClosestSegment {
	/** Индекс начала отрезка (для замыкающего отрезка — последний индекс). */
	index: number;
	/** Расстояние от точки до отрезка. */
	distance: number;
	/** Ближайшая точка на отрезке. */
	point: Point;
}

function projectOnSegment(point: Point, a: Point, b: Point): { point: Point; distance: number } {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const lenSq = dx * dx + dy * dy;
	let t = 0;
	if (lenSq > 0) {
		t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lenSq;
		t = Math.max(0, Math.min(1, t));
	}
	const projected = { x: a.x + dx * t, y: a.y + dy * t };
	return { point: projected, distance: dist(point, projected) };
}

/** Ближайший отрезок ломаной/полигона к точке. */
export function closestSegment(points: readonly Point[], point: Point, closed: boolean): ClosestSegment | null {
	if (points.length < 2) return null;
	let best: ClosestSegment | null = null;
	const segments = points.length - 1 + (closed && points.length > 2 ? 1 : 0);
	for (let i = 0; i < segments; i++) {
		const a = points[i]!;
		const b = points[(i + 1) % points.length]!;
		const projected = projectOnSegment(point, a, b);
		if (!best || projected.distance < best.distance) {
			best = { index: i, distance: projected.distance, point: projected.point };
		}
	}
	return best;
}

/** Простая стековая история undo/redo для снимков состояния. */
export class HistoryStack<T> {
	private undoStack: T[] = [];
	private redoStack: T[] = [];

	constructor(private readonly limit = 50) {}

	push(snapshot: T): void {
		this.undoStack.push(snapshot);
		if (this.undoStack.length > this.limit) this.undoStack.shift();
		this.redoStack = [];
	}

	undo(current: T): T | null {
		const previous = this.undoStack.pop();
		if (previous === undefined) return null;
		this.redoStack.push(current);
		return previous;
	}

	redo(current: T): T | null {
		const next = this.redoStack.pop();
		if (next === undefined) return null;
		this.undoStack.push(current);
		return next;
	}

	canUndo(): boolean {
		return this.undoStack.length > 0;
	}

	canRedo(): boolean {
		return this.redoStack.length > 0;
	}

	clear(): void {
		this.undoStack = [];
		this.redoStack = [];
	}
}
