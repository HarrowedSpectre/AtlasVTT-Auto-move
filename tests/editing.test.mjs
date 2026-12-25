import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/editing.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const editing = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
const settingsBundle = buildSync({
	entryPoints: [path.join(root, "src/tokenSettings.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const tokenSettings = await import(
	"data:text/javascript;base64," + Buffer.from(settingsBundle.outputFiles[0].text).toString("base64")
);

test("duplicateRoute/duplicateArea создают независимые копии с уникальными именами", () => {
	const routes = [{
		id: "r1", name: "Патруль", color: "#3b82f6",
		points: [{ x: 10, y: 20 }], tokenIds: new Set(["a"]),
		loop: true, reverse: false, moveMode: "speed",
		speedCellsPerSec: 6, stepSeconds: 1,
		tokenSettings: { a: { startDelay: 2, speedFactor: 1.5 } }, startSpread: 3,
	}];
	const copy = editing.duplicateRoute(routes, "r1", "копия");
	assert.ok(copy);
	assert.notEqual(copy.id, "r1");
	assert.equal(copy.name, "Патруль (копия)");
	assert.equal(copy.tokenIds.size, 0);
	assert.equal(copy.tokenSettings.a.startDelay, 2);
	assert.equal(copy.startSpread, 3);
	copy.points[0].x = 999;
	assert.equal(routes[0].points[0].x, 10);

	const areas = [{
		id: "a1", name: "Логово", color: "#f59e0b",
		points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
		closed: true, shape: "polygon", loop: true, snap: false,
		randomWait: true, waitMin: 1, waitMax: 2,
		tokenIds: new Set(["a"]), tokenSettings: {}, startSpread: 2,
		avoidOtherTokens: true, avoidDistanceCells: 2,
	}];
	const areaCopy = editing.duplicateArea(areas, "a1", "копия");
	assert.equal(areaCopy.name, "Логово (копия)");
	assert.equal(areaCopy.tokenIds.size, 0);
	assert.equal(areaCopy.avoidDistanceCells, 2);
});

test("insertRoutePoint/deleteRoutePoint и insertAreaPoint/deleteAreaPoint", () => {
	const route = { points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] };
	const mid = editing.insertionPoint(route.points, 0);
	assert.deepEqual(mid, { x: 50, y: 0 });
	editing.insertRoutePoint(route, 0, mid);
	assert.deepEqual(route.points.map((p) => p.x), [0, 50, 100]);
	editing.deleteRoutePoint(route, 1);
	assert.deepEqual(route.points.map((p) => p.x), [0, 100]);

	const area = { closed: true, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] };
	editing.insertAreaPoint(area, 1, { x: 100, y: 50 });
	assert.equal(area.points.length, 4);
	editing.deleteAreaPoint(area, 1);
	editing.deleteAreaPoint(area, 1);
	assert.equal(area.points.length, 2);
	assert.equal(area.closed, false);
});

test("closestSegment находит ближайший отрезок, HistoryStack поддерживает undo/redo", () => {
	const points = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
	const segment = editing.closestSegment(points, { x: 55, y: 10 }, false);
	assert.equal(segment.index, 0);
	assert.ok(Math.abs(segment.point.x - 55) < 1e-9);
	assert.ok(Math.abs(segment.point.y) < 1e-9);
	const closed = editing.closestSegment(points, { x: 20, y: 20 }, true);
	assert.ok(closed);
	const history = new editing.HistoryStack(2);
	history.push("a");
	history.push("b");
	history.push("c");
	assert.equal(history.canUndo(), true);
	assert.equal(history.undo("d"), "c");
	assert.equal(history.redo("e"), "d");
	assert.equal(history.canRedo(), false);
});

test("tokenSettings: sanitize и установка индивидуальных настроек", () => {
	const map = {};
	tokenSettings.setTokenMoveSettings(map, "a", { startDelay: -5, speedFactor: 0 });
	assert.deepEqual(tokenSettings.getTokenMoveSettings(map, "a"), { startDelay: 0, speedFactor: 0.05 });
	tokenSettings.setTokenMoveSettings(map, "a", { speedFactor: 2 });
	assert.deepEqual(tokenSettings.getTokenMoveSettings(map, "a"), { startDelay: 0, speedFactor: 2 });
	assert.equal(tokenSettings.sanitizeSpread(-1), 0);
	assert.equal(tokenSettings.sanitizeAvoidDistance(-3), 0);
	assert.deepEqual(tokenSettings.sanitizeTokenMoveSettings(null), {});
});
