import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/updates.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const updates = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

test("parseChangelogNotes разбирает версии, даты и markdown по заголовкам", () => {
	const notes = updates.parseChangelogNotes([
		"# Changelog",
		"",
		"## 0.2.0 — 2027-01-02",
		"- Новая функция",
		"- Ещё одна",
		"",
		"## 0.1.5",
		"- Исправление",
		"",
		"## 0.2.0",
		"- Дубликат игнорируется",
		"",
	].join("\n"));
	assert.deepEqual(notes, [
		{ version: "0.2.0", date: "2027-01-02", markdown: "- Новая функция\n- Ещё одна" },
		{ version: "0.1.5", markdown: "- Исправление" },
	]);
});

test("buildCompanionSignIn формирует корректную подписку для Atlas Update Hub", () => {
	const signIn = updates.buildCompanionSignIn(
		{ id: "atlas-auto-move" },
		"## 0.1.4\n- Форма обратной связи",
	);
	assert.equal(signIn.id, "atlas-auto-move");
	assert.match(signIn.id, /^[a-z0-9][a-z0-9-]{0,63}$/);
	assert.equal(signIn.repository, "HarrowedSpectre/AtlasVTT-Auto-move");
	assert.match(signIn.repository, /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/);
	assert.deepEqual(signIn.needsApi, { major: 0, minor: 3 });
	assert.match(signIn.icon, /^data:image\/(?:png|jpeg|webp|gif|avif|svg\+xml)[;,]/);
	assert.ok(signIn.icon.length < 256 * 1024);
	assert.deepEqual(signIn.notes, [
		{ version: "0.1.4", markdown: "- Форма обратной связи" },
	]);
});

test("CHANGELOG.md плагина содержит актуальные версии для Update Hub", () => {
	const text = readFileSync(path.join(root, "CHANGELOG.md"), "utf8");
	const notes = updates.parseChangelogNotes(text);
	assert.ok(notes.length >= 5);
	assert.equal(notes[0].version, "0.1.6");
	assert.ok(notes.some((note) => note.version === "0.1.2"));
	assert.ok(notes[0].markdown.includes("Подсветка токена"));
	assert.ok(notes[0].markdown.includes("**English:**"));
	assert.ok(notes[0].markdown.includes("Highlights the token on the map"));
	assert.ok(notes.some((note) => note.version === "0.1.5" && note.markdown.includes("Atlas Update Hub")));
	assert.ok(notes.some((note) => note.version === "0.1.4" && note.markdown.includes("Форма обратной связи")));
});
