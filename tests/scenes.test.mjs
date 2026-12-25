import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/scenes.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const scenes = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

test("serializeScene/restoreScene сохраняют маршруты и несколько областей без потерь", () => {
	const routes = [
		{
			id: "r1",
			name: "Маршрут 1",
			color: "#3b82f6",
			points: [{ x: 10, y: 20, wait: 2 }, { x: 30, y: 40 }],
			tokenIds: new Set(["a", "b"]),
			loop: false,
			reverse: true,
			moveMode: "step",
			speedCellsPerSec: 4,
			stepSeconds: 2.5,
		},
	];
	const areas = [
		{
			id: "a1",
			name: "Область 1",
			color: "#f59e0b",
			points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }],
			closed: true,
			shape: "rect",
			loop: true,
			snap: true,
			randomWait: true,
			waitMin: 1.5,
			waitMax: 4,
			tokenIds: new Set(["a"]),
		},
		{
			id: "a2",
			name: "Область 2",
			color: "#10b981",
			points: [{ x: 200, y: 200 }, { x: 300, y: 200 }, { x: 300, y: 300 }],
			closed: false,
			shape: "polygon",
			loop: false,
			snap: false,
			randomWait: false,
			waitMin: 2,
			waitMax: 6,
			tokenIds: new Set(["b"]),
		},
	];
	const stored = scenes.serializeScene(routes, areas);
	const restored = scenes.restoreScene(JSON.parse(JSON.stringify(stored)));
	assert.equal(restored.routes.length, 1);
	const route = restored.routes[0];
	assert.equal(route.id, "r1");
	assert.equal(route.name, "Маршрут 1");
	assert.equal(route.color, "#3b82f6");
	assert.deepEqual(route.points, [{ x: 10, y: 20, wait: 2 }, { x: 30, y: 40 }]);
	assert.deepEqual([...route.tokenIds].sort(), ["a", "b"]);
	assert.equal(route.loop, false);
	assert.equal(route.reverse, true);
	assert.equal(route.moveMode, "step");
	assert.equal(route.speedCellsPerSec, 4);
	assert.equal(route.stepSeconds, 2.5);

	assert.equal(restored.areas.length, 2);
	const first = restored.areas[0];
	assert.equal(first.id, "a1");
	assert.equal(first.name, "Область 1");
	assert.equal(first.color, "#f59e0b");
	assert.deepEqual(first.points, areas[0].points);
	assert.equal(first.closed, true);
	assert.equal(first.shape, "rect");
	assert.equal(first.loop, true);
	assert.equal(first.snap, true);
	assert.equal(first.randomWait, true);
	assert.equal(first.waitMin, 1.5);
	assert.equal(first.waitMax, 4);
	assert.deepEqual([...first.tokenIds], ["a"]);
	const second = restored.areas[1];
	assert.equal(second.id, "a2");
	assert.equal(second.color, "#10b981");
	assert.equal(second.closed, false);
	assert.equal(second.shape, "polygon");
	assert.deepEqual([...second.tokenIds], ["b"]);
});

test("restoreScene исправляет некорректные данные и пропускает битые точки", () => {
	const restored = scenes.restoreScene({
		routes: [
			{
				id: "x",
				name: 5,
				points: [{ x: "bad", y: 1 }, { x: 5, y: 6, wait: -2 }],
				tokenIds: ["a", 7, "a"],
				loop: "yes",
				moveMode: "weird",
				speedCellsPerSec: -1,
				stepSeconds: 0,
			},
		],
		areas: [
			{
				id: "area-x",
				name: 5,
				color: "",
				points: [{ x: 1, y: 2 }],
				shape: "bad",
				waitMin: -5,
				waitMax: "x",
				tokenIds: ["a", "a", 3],
			},
		],
	});
	assert.equal(restored.routes.length, 1);
	const route = restored.routes[0];
	assert.equal(route.id, "x");
	assert.equal(route.name, "Маршрут 1");
	assert.deepEqual(route.points, [{ x: 5, y: 6 }]);
	assert.deepEqual([...route.tokenIds], ["a"]);
	assert.equal(route.loop, false);
	assert.equal(route.reverse, false);
	assert.equal(route.moveMode, "speed");
	assert.equal(route.speedCellsPerSec, 6);
	assert.equal(route.stepSeconds, 1);
	assert.equal(restored.areas.length, 1);
	const area = restored.areas[0];
	assert.equal(area.id, "area-x");
	assert.equal(area.name, "Область 1");
	assert.ok(typeof area.color === "string" && area.color !== "");
	assert.equal(area.shape, "polygon");
	assert.equal(area.closed, false);
	assert.equal(area.loop, false);
	assert.equal(area.snap, false);
	assert.equal(area.randomWait, false);
	assert.equal(area.waitMin, 1);
	assert.equal(area.waitMax, 5);
	assert.deepEqual(area.points, [{ x: 1, y: 2 }]);
	assert.deepEqual([...area.tokenIds], ["a"]);
});

test("restoreScene читает старый формат с одиночным полем area", () => {
	const restored = scenes.restoreScene({
		routes: [],
		area: {
			points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
			closed: true,
			shape: "rect",
			loop: true,
			snap: true,
			randomWait: false,
			waitMin: 2,
			waitMax: 3,
			tokenIds: ["t1"],
		},
	});
	assert.equal(restored.areas.length, 1);
	const area = restored.areas[0];
	assert.equal(area.id.startsWith("area-"), true);
	assert.equal(area.name, "Область 1");
	assert.equal(area.closed, true);
	assert.equal(area.shape, "rect");
	assert.equal(area.loop, true);
	assert.equal(area.snap, true);
	assert.deepEqual([...area.tokenIds], ["t1"]);
});

test("restoreRoutes и restoreAreas выдают уникальные id при дубликатах", () => {
	const routes = scenes.restoreRoutes([
		{ id: "dup", name: "A", points: [] },
		{ id: "dup", name: "B", points: [] },
	]);
	assert.equal(routes.length, 2);
	assert.notEqual(routes[0].id, routes[1].id);
	assert.equal(routes[0].id, "dup");

	const areas = scenes.restoreAreas([
		{ id: "dup", name: "A" },
		{ id: "dup", name: "B" },
	]);
	assert.equal(areas.length, 2);
	assert.notEqual(areas[0].id, areas[1].id);
	assert.equal(areas[0].id, "dup");
});

test("restoreScene на мусоре возвращает пустую сцену", () => {
	assert.deepEqual(scenes.restoreScene(null), { routes: [], areas: [] });
	assert.deepEqual(scenes.restoreScene("oops"), { routes: [], areas: [] });
});
