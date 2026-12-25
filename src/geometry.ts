export interface Point {
	x: number;
	y: number;
}

/** Расстояние между двумя точками. */
export function dist(a: Point, b: Point): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Маршрут токена: от текущей позиции через все путевые точки. */
export function buildPath(from: Point, waypoints: readonly Point[]): Point[] {
	return [{ x: from.x, y: from.y }, ...waypoints.map((p) => ({ x: p.x, y: p.y }))];
}

/** Длина ломаной в пикселях карты. */
export function polylineLength(points: readonly Point[]): number {
	let length = 0;
	for (let i = 1; i < points.length; i++) {
		length += dist(points[i - 1]!, points[i]!);
	}
	return length;
}

/** Точка на ломаной на расстоянии `distance` от начала (с зажимом в конец). */
export function pointAlongPolyline(points: readonly Point[], distance: number): Point {
	const first = points[0];
	if (!first) return { x: 0, y: 0 };
	if (distance <= 0 || points.length === 1) return { x: first.x, y: first.y };
	let remaining = distance;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1]!;
		const b = points[i]!;
		const segment = dist(a, b);
		if (segment === 0) continue;
		if (remaining <= segment) {
			const t = remaining / segment;
			return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
		}
		remaining -= segment;
	}
	const last = points[points.length - 1]!;
	return { x: last.x, y: last.y };
}

export interface Bounds {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
}

export function polygonBounds(polygon: readonly Point[]): Bounds | null {
	if (polygon.length === 0) return null;
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const p of polygon) {
		if (p.x < minX) minX = p.x;
		if (p.y < minY) minY = p.y;
		if (p.x > maxX) maxX = p.x;
		if (p.y > maxY) maxY = p.y;
	}
	return { minX, minY, maxX, maxY };
}

/** Площадь многоугольника (формула шнуровки), всегда неотрицательная. */
export function polygonArea(polygon: readonly Point[]): number {
	if (polygon.length < 3) return 0;
	let sum = 0;
	for (let i = 0; i < polygon.length; i++) {
		const a = polygon[i]!;
		const b = polygon[(i + 1) % polygon.length]!;
		sum += a.x * b.y - b.x * a.y;
	}
	return Math.abs(sum) / 2;
}

export function polygonCentroid(polygon: readonly Point[]): Point | null {
	if (polygon.length === 0) return null;
	let x = 0;
	let y = 0;
	for (const p of polygon) {
		x += p.x;
		y += p.y;
	}
	return { x: x / polygon.length, y: y / polygon.length };
}

/** Точка внутри многоугольника (ray casting). */
export function pointInPolygon(point: Point, polygon: readonly Point[]): boolean {
	if (polygon.length < 3) return false;
	let inside = false;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const a = polygon[i]!;
		const b = polygon[j]!;
		const crosses = (a.y > point.y) !== (b.y > point.y);
		if (crosses && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
	}
	return inside;
}

export function rectanglePolygon(a: Point, b: Point): Point[] {
	const minX = Math.min(a.x, b.x);
	const maxX = Math.max(a.x, b.x);
	const minY = Math.min(a.y, b.y);
	const maxY = Math.max(a.y, b.y);
	return [
		{ x: minX, y: minY },
		{ x: maxX, y: minY },
		{ x: maxX, y: maxY },
		{ x: minX, y: maxY },
	];
}

export type Rng = () => number;

export function randomPointInPolygon(polygon: readonly Point[], rng: Rng = Math.random, attempts = 500): Point | null {
	if (polygon.length < 3 || polygonArea(polygon) <= 0) return null;
	const bounds = polygonBounds(polygon);
	if (!bounds) return null;
	for (let i = 0; i < attempts; i++) {
		const p = {
			x: bounds.minX + rng() * (bounds.maxX - bounds.minX),
			y: bounds.minY + rng() * (bounds.maxY - bounds.minY),
		};
		if (pointInPolygon(p, polygon)) return p;
	}
	return polygonCentroid(polygon);
}

export interface RandomPointsOptions {
	count: number;
	minDistance?: number;
	avoid?: readonly Point[];
	rng?: Rng;
}

/** Случайные точки внутри многоугольника с попыткой разнести их друг от друга и от `avoid`. */
export function pickRandomPointsInPolygon(polygon: readonly Point[], options: RandomPointsOptions): Point[] {
	const { count, minDistance = 0, avoid = [], rng = Math.random } = options;
	const result: Point[] = [];
	if (count <= 0 || polygon.length < 3) return result;
	const bounds = polygonBounds(polygon);
	if (!bounds) return result;
	const farEnough = (p: Point): boolean => {
		if (!(minDistance > 0)) return true;
		for (const q of avoid) if (dist(p, q) < minDistance) return false;
		for (const q of result) if (dist(p, q) < minDistance) return false;
		return true;
	};
	for (let i = 0; i < count; i++) {
		let chosen: Point | null = null;
		for (let attempt = 0; attempt < 1200; attempt++) {
			const p = {
				x: bounds.minX + rng() * (bounds.maxX - bounds.minX),
				y: bounds.minY + rng() * (bounds.maxY - bounds.minY),
			};
			if (!pointInPolygon(p, polygon)) continue;
			if (!farEnough(p)) continue;
			chosen = p;
			break;
		}
		if (!chosen) chosen = randomPointInPolygon(polygon, rng);
		if (chosen) result.push(chosen);
	}
	return result;
}

/** Центр клетки квадратной сетки, ближайшей к точке. */
export function snapPointToGrid(point: Point, cellSize: number, offsetX = 0, offsetY = 0): Point {
	if (!(cellSize > 0)) return { x: point.x, y: point.y };
	return {
		x: offsetX + (Math.floor((point.x - offsetX) / cellSize) + 0.5) * cellSize,
		y: offsetY + (Math.floor((point.y - offsetY) / cellSize) + 0.5) * cellSize,
	};
}

/** Центры клеток квадратной сетки, лежащие внутри многоугольника. */
export function gridCentersInPolygon(
	polygon: readonly Point[],
	cellSize: number,
	offsetX = 0,
	offsetY = 0,
): Point[] {
	if (!(cellSize > 0) || polygon.length < 3 || polygonArea(polygon) <= 0) return [];
	const bounds = polygonBounds(polygon);
	if (!bounds) return [];
	const startI = Math.floor((bounds.minX - offsetX) / cellSize - 0.5);
	const endI = Math.ceil((bounds.maxX - offsetX) / cellSize - 0.5);
	const startJ = Math.floor((bounds.minY - offsetY) / cellSize - 0.5);
	const endJ = Math.ceil((bounds.maxY - offsetY) / cellSize - 0.5);
	const cols = endI - startI + 1;
	const rows = endJ - startJ + 1;
	if (cols <= 0 || rows <= 0 || cols * rows > 500000) return [];
	const centers: Point[] = [];
	for (let j = startJ; j <= endJ; j++) {
		const y = offsetY + (j + 0.5) * cellSize;
		for (let i = startI; i <= endI; i++) {
			const x = offsetX + (i + 0.5) * cellSize;
			const center = { x, y };
			if (pointInPolygon(center, polygon)) centers.push(center);
		}
	}
	return centers;
}
