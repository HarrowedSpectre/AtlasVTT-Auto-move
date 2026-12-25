import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/routes.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const routes = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

test("addRoute создаёт маршруты с уникальными именами, цветами и токенами", () => {
	const list = [];
	const first = routes.addRoute(list, ["a", "b"]);
	const second = routes.addRoute(list, ["c"]);
	assert.equal(list.length, 2);
	assert.equal(first.name, "Маршрут 1");
	assert.equal(second.name, "Маршрут 2");
	assert.notEqual(first.color, second.color);
	assert.deepEqual([...first.tokenIds].sort(), ["a", "b"]);
	assert.deepEqual([...second.tokenIds], ["c"]);
});

test("assignToken закрепляет токен только за одним маршрутом", () => {
	const list = [];
	const first = routes.addRoute(list, ["a"]);
	const second = routes.addRoute(list, []);
	routes.assignToken(list, second.id, "a");
	assert.equal(first.tokenIds.has("a"), false);
	assert.equal(second.tokenIds.has("a"), true);
	assert.equal(routes.routeOfToken(list, "a")?.id, second.id);
});

test("unassignToken и pruneMissingTokens убирают лишние токены", () => {
	const list = [];
	const route = routes.addRoute(list, ["a", "b", "c"]);
	routes.unassignToken(list, route.id, "b");
	assert.deepEqual([...route.tokenIds].sort(), ["a", "c"]);
	routes.pruneMissingTokens(list, new Set(["a", "x"]));
	assert.deepEqual([...route.tokenIds], ["a"]);
});

test("addRoute применяет умолчания скорости и шага", () => {
	const list = [];
	const route = routes.addRoute(list, [], { speedCellsPerSec: 4, stepSeconds: 2.5 });
	assert.equal(route.moveMode, "speed");
	assert.equal(route.speedCellsPerSec, 4);
	assert.equal(route.stepSeconds, 2.5);
	assert.equal(route.loop, false);
	assert.equal(route.reverse, false);
});

test("removeRoute удаляет маршрут по id", () => {
	const list = [];
	const route = routes.addRoute(list);
	assert.equal(routes.removeRoute(list, route.id), true);
	assert.equal(routes.removeRoute(list, route.id), false);
	assert.equal(list.length, 0);
});
