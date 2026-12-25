import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/geometry.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const geometry = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

function mulberry32(seed) {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

test("polylineLength и pointAlongPolyline считают путь по ломаной", () => {
	const path = [
		{ x: 0, y: 0 },
		{ x: 30, y: 0 },
		{ x: 30, y: 40 },
	];
	assert.equal(geometry.polylineLength(path), 70);
	assert.deepEqual(geometry.pointAlongPolyline(path, 0), { x: 0, y: 0 });
	assert.deepEqual(geometry.pointAlongPolyline(path, 15), { x: 15, y: 0 });
	assert.deepEqual(geometry.pointAlongPolyline(path, 30), { x: 30, y: 0 });
	assert.deepEqual(geometry.pointAlongPolyline(path, 50), { x: 30, y: 20 });
	assert.deepEqual(geometry.pointAlongPolyline(path, 999), { x: 30, y: 40 });
});

test("buildPath ставит стартовую точку токена первой", () => {
	const path = geometry.buildPath({ x: 1, y: 2 }, [{ x: 5, y: 6 }, { x: 7, y: 8 }]);
	assert.deepEqual(path, [
		{ x: 1, y: 2 },
		{ x: 5, y: 6 },
		{ x: 7, y: 8 },
	]);
});

test("pointInPolygon и polygonArea работают для квадрата и вогнутой фигуры", () => {
	const square = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
		{ x: 100, y: 100 },
		{ x: 0, y: 100 },
	];
	assert.equal(geometry.polygonArea(square), 10000);
	assert.equal(geometry.pointInPolygon({ x: 50, y: 50 }, square), true);
	assert.equal(geometry.pointInPolygon({ x: 150, y: 50 }, square), false);

	// П-образный (вогнутый) полигон: вырез сверху в центре
	const concave = [
		{ x: 0, y: 0 },
		{ x: 30, y: 0 },
		{ x: 30, y: 70 },
		{ x: 70, y: 70 },
		{ x: 70, y: 0 },
		{ x: 100, y: 0 },
		{ x: 100, y: 100 },
		{ x: 0, y: 100 },
	];
	assert.equal(geometry.pointInPolygon({ x: 50, y: 30 }, concave), false);
	assert.equal(geometry.pointInPolygon({ x: 50, y: 85 }, concave), true);
});

test("rectanglePolygon нормализует перевёрнутые углы", () => {
	const rect = geometry.rectanglePolygon({ x: 100, y: 50 }, { x: 20, y: 10 });
	assert.deepEqual(rect, [
		{ x: 20, y: 10 },
		{ x: 100, y: 10 },
		{ x: 100, y: 50 },
		{ x: 20, y: 50 },
	]);
});

test("pickRandomPointsInPolygon держит точки внутри и разносит их", () => {
	const square = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
		{ x: 100, y: 100 },
		{ x: 0, y: 100 },
	];
	const rng = mulberry32(42);
	const points = geometry.pickRandomPointsInPolygon(square, { count: 8, minDistance: 12, rng });
	assert.equal(points.length, 8);
	for (const point of points) {
		assert.equal(geometry.pointInPolygon(point, square), true);
	}
	for (let i = 0; i < points.length; i++) {
		for (let j = i + 1; j < points.length; j++) {
			assert.ok(geometry.dist(points[i], points[j]) >= 12 - 1e-9);
		}
	}
});

test("pickRandomPointsInPolygon учитывает avoid", () => {
	const square = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
		{ x: 100, y: 100 },
		{ x: 0, y: 100 },
	];
	const avoid = [{ x: 50, y: 50 }];
	const rng = mulberry32(7);
	const points = geometry.pickRandomPointsInPolygon(square, { count: 5, minDistance: 20, avoid, rng });
	assert.equal(points.length, 5);
	for (const point of points) {
		assert.ok(geometry.dist(point, { x: 50, y: 50 }) >= 20 - 1e-9);
	}
});

test("randomPointInPolygon возвращает точки внутри вогнутого полигона", () => {
	const concave = [
		{ x: 0, y: 0 },
		{ x: 30, y: 0 },
		{ x: 30, y: 70 },
		{ x: 70, y: 70 },
		{ x: 70, y: 0 },
		{ x: 100, y: 0 },
		{ x: 100, y: 100 },
		{ x: 0, y: 100 },
	];
	const rng = mulberry32(123);
	for (let i = 0; i < 50; i++) {
		const point = geometry.randomPointInPolygon(concave, rng);
		assert.ok(point);
		assert.equal(geometry.pointInPolygon(point, concave), true);
	}
});

test("snapPointToGrid ставит точку в центр клетки", () => {
	assert.deepEqual(geometry.snapPointToGrid({ x: 75, y: 20 }, 70), { x: 105, y: 35 });
	assert.deepEqual(geometry.snapPointToGrid({ x: 12, y: 22 }, 70, 10, 20), { x: 45, y: 55 });
});

test("gridCentersInPolygon возвращает центры клеток внутри полигона", () => {
	const polygon = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
		{ x: 100, y: 100 },
		{ x: 0, y: 100 },
	];
	const centers = geometry.gridCentersInPolygon(polygon, 50);
	assert.deepEqual(
		centers.map((p) => `${p.x},${p.y}`).sort(),
		["25,25", "25,75", "75,25", "75,75"],
	);
	assert.ok(centers.every((point) => geometry.pointInPolygon(point, polygon)));
	assert.deepEqual(geometry.gridCentersInPolygon(polygon, 0), []);
});
