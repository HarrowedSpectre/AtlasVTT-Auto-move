import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/atlas.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const atlas = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

test("checkAtlasCompatibility: протестированная версия совместима", () => {
	const result = atlas.checkAtlasCompatibility({
		apiVersion: { major: 0, minor: 3 },
		atlasVersion: "0.25.0-beta.0",
	});
	assert.equal(result.tested, true);
	assert.equal(result.apiMatches, true);
	assert.equal(result.apiVersion, "0.3");
	assert.equal(result.atlasVersion, "0.25.0-beta.0");
});

test("checkAtlasCompatibility: другая версия API — предупреждение", () => {
	const result = atlas.checkAtlasCompatibility({
		apiVersion: { major: 0, minor: 4 },
		atlasVersion: "0.25.0-beta.0",
	});
	assert.equal(result.tested, false);
	assert.equal(result.apiMatches, false);
	assert.equal(result.apiVersion, "0.4");
	assert.equal(result.atlasVersion, "0.25.0-beta.0");
});

test("checkAtlasCompatibility: другая версия Atlas при том же API", () => {
	const result = atlas.checkAtlasCompatibility({
		apiVersion: { major: 0, minor: 3 },
		atlasVersion: "0.26.0",
	});
	assert.equal(result.tested, false);
	assert.equal(result.apiMatches, true);
	assert.equal(result.atlasVersion, "0.26.0");
});

test("checkAtlasCompatibility: отсутствующие версии не ломают проверку", () => {
	const result = atlas.checkAtlasCompatibility({ apiVersion: null, atlasVersion: "" });
	assert.equal(result.tested, false);
	assert.equal(result.apiMatches, false);
	assert.equal(result.apiVersion, "unknown");
	assert.equal(result.atlasVersion, "unknown");
});
