import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/areas.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const areas = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

test("addArea создаёт области с уникальными id, именами и цветами", () => {
	const list = [];
	const first = areas.addArea(list);
	const second = areas.addArea(list);
	assert.equal(list.length, 2);
	assert.notEqual(first.id, second.id);
	assert.equal(first.name, "Область 1");
	assert.equal(second.name, "Область 2");
	assert.notEqual(first.color, second.color);
	assert.equal(first.shape, "polygon");
	assert.equal(first.loop, false);
	assert.equal(first.snap, false);
	assert.equal(first.randomWait, false);
	assert.equal(first.waitMin, 1);
	assert.equal(first.waitMax, 5);
});

test("addArea забирает переданные токены у других областей", () => {
	const list = [];
	const first = areas.addArea(list, ["a", "b"]);
	const second = areas.addArea(list, ["b"]);
	assert.deepEqual([...first.tokenIds], ["a"]);
	assert.deepEqual([...second.tokenIds], ["b"]);
});

test("assignAreaToken закрепляет токен только за одной областью", () => {
	const list = [];
	const first = areas.addArea(list, ["a"]);
	const second = areas.addArea(list, []);
	areas.assignAreaToken(list, second.id, "a");
	assert.equal(first.tokenIds.has("a"), false);
	assert.equal(second.tokenIds.has("a"), true);
	assert.equal(areas.areaOfToken(list, "a")?.id, second.id);
});

test("unassignAreaToken и pruneMissingAreaTokens убирают лишние токены", () => {
	const list = [];
	const area = areas.addArea(list, ["a", "b", "c"]);
	areas.unassignAreaToken(list, area.id, "b");
	assert.deepEqual([...area.tokenIds].sort(), ["a", "c"]);
	areas.pruneMissingAreaTokens(list, new Set(["a", "x"]));
	assert.deepEqual([...area.tokenIds], ["a"]);
});

test("removeArea удаляет область по id", () => {
	const list = [];
	const area = areas.addArea(list);
	assert.equal(areas.removeArea(list, area.id), true);
	assert.equal(areas.removeArea(list, area.id), false);
	assert.equal(list.length, 0);
});
