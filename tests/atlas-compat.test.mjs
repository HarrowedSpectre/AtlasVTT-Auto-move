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

test("checkAtlasCompatibility: протестированные версии 0.26.2 и 0.26.3-beta.0 совместимы", () => {
	for (const atlasVersion of ["0.26.2", "0.26.3-beta.0"]) {
		const result = atlas.checkAtlasCompatibility({
			apiVersion: { major: 0, minor: 3 },
			currentApi: { major: 0, minor: 5 },
			atlasVersion,
		});
		assert.equal(result.tested, true);
		assert.equal(result.apiMatches, true);
		assert.equal(result.apiVersion, "0.5");
		assert.equal(result.atlasVersion, atlasVersion);
	}
});

test("checkAtlasCompatibility: старый Atlas 0.25 при совместимом API — только предупреждение о версии", () => {
	const result = atlas.checkAtlasCompatibility({
		apiVersion: { major: 0, minor: 3 },
		currentApi: { major: 0, minor: 5 },
		atlasVersion: "0.25.0-beta.0",
	});
	assert.equal(result.tested, false);
	assert.equal(result.apiMatches, true);
	assert.equal(result.atlasVersion, "0.25.0-beta.0");
});

test("checkAtlasCompatibility: API ниже требуемой 0.3 — несовместимо", () => {
	const result = atlas.checkAtlasCompatibility({
		apiVersion: { major: 0, minor: 2 },
		atlasVersion: "0.26.2",
	});
	assert.equal(result.tested, false);
	assert.equal(result.apiMatches, false);
	assert.equal(result.apiVersion, "0.2");
});

test("checkAtlasCompatibility: другая major-версия API — предупреждение", () => {
	const result = atlas.checkAtlasCompatibility({
		apiVersion: { major: 1, minor: 0 },
		atlasVersion: "0.26.2",
	});
	assert.equal(result.tested, false);
	assert.equal(result.apiMatches, false);
	assert.equal(result.apiVersion, "1.0");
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

test("readTokenSide сохраняет пользовательскую сторону боя и fallback по зрению", () => {
	const state = {
		initiative: {
			isActive: true,
			sides: {
				order: [{ id: "players" }, { id: "goblins" }, { id: "opponents" }],
			},
		},
		objects: {
			tokens: {
				goblin: { side: "goblins" },
				player: { vision: { enabled: true } },
				unknown: { side: "old-custom-side" },
			},
		},
	};
	assert.equal(atlas.readTokenSide(state, "goblin"), "goblins");
	assert.equal(atlas.readTokenSide(state, "player"), "players");
	// Неизвестная сторона не входит в бой — работает обычный fallback.
	assert.equal(atlas.readTokenSide(state, "unknown"), "opponents");
	assert.equal(atlas.readTokenSide(state, "missing"), null);
});

test("activeSideIds: одна активная сторона без бросков и несколько при равных бросках", () => {
	const noRoll = { active: "goblins", first: "players", order: [{ id: "players" }, { id: "goblins" }, { id: "opponents" }] };
	assert.deepEqual(atlas.activeSideIds(noRoll, 1), ["goblins"]);

	const tied = {
		active: "goblins",
		order: [{ id: "players" }, { id: "goblins" }, { id: "opponents" }],
		roll: "1d6",
		rolls: { "1": { players: 1, goblins: 5, opponents: 5 } },
	};
	assert.deepEqual(atlas.activeSideIds(tied, 1), ["goblins", "opponents"]);
	// В раунде без записанных бросков порядок обычный — одна активная сторона.
	assert.deepEqual(atlas.activeSideIds(tied, 2), ["goblins"]);
	assert.deepEqual(atlas.activeSideIds({ active: "" }, 1), []);
});

test("atlasViewSceneKey: обычная карта и многоуровневая сцена", () => {
	const viewWith = (state) => ({ store: { getState: () => state } });
	assert.equal(atlas.atlasViewSceneKey(viewWith({ mapPath: "Cave.atlasmap" })), "Cave.atlasmap");
	assert.equal(
		atlas.atlasViewSceneKey(viewWith({ mapPath: "Cave.atlasmap", levels: [{ id: "l1" }], viewedLevel: "l1" })),
		"Cave.atlasmap",
	);
	assert.equal(
		atlas.atlasViewSceneKey(viewWith({
			mapPath: "Cave.atlasmap",
			levels: [{ id: "l1" }, { id: "l2" }],
			viewedLevel: "l2",
		})),
		"Cave.atlasmap#l2",
	);
	assert.equal(
		atlas.atlasViewSceneKey(viewWith({
			mapPath: "Cave.atlasmap",
			levels: [{ id: "l1" }, { id: "l2" }],
			viewedLevel: "missing",
		})),
		"Cave.atlasmap#l1",
	);
	assert.equal(atlas.atlasViewSceneKey(viewWith({})), null);
});
