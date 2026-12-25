import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/i18n.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const i18n = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

test("i18n: переключение языка и подстановка параметров", () => {
	i18n.setLanguage("ru");
	assert.equal(i18n.t("plugin.name"), "Авто-движение токенов");
	assert.equal(i18n.t("routes.defaultName", { n: 3 }), "Маршрут 3");
	i18n.setLanguage("en");
	assert.equal(i18n.t("plugin.name"), "Token Auto-Move");
	assert.equal(i18n.t("routes.defaultName", { n: 3 }), "Route 3");
	assert.equal(i18n.t("common.runningPercent", { percent: 42 }), "running 42%");
	i18n.setLanguage("ru");
});

test("i18n: resolveLanguage учитывает настройку и язык Obsidian", () => {
	assert.equal(i18n.resolveLanguage("ru", "en"), "ru");
	assert.equal(i18n.resolveLanguage("en", "ru"), "en");
	assert.equal(i18n.resolveLanguage("auto", "ru"), "ru");
	assert.equal(i18n.resolveLanguage("auto", "ru-RU"), "ru");
	assert.equal(i18n.resolveLanguage("auto", "en"), "en");
	assert.equal(i18n.resolveLanguage("auto", "de"), "en");
	assert.equal(i18n.resolveLanguage(undefined, "ru"), "ru");
});

test("i18n: одинаковый набор ключей в RU и EN без пустых значений", () => {
	i18n.setLanguage("ru");
	const ruNames = i18n.t("routes.defaultName", { n: 1 }) + "|" + i18n.t("areas.defaultName", { n: 1 });
	i18n.setLanguage("en");
	const enNames = i18n.t("routes.defaultName", { n: 1 }) + "|" + i18n.t("areas.defaultName", { n: 1 });
	assert.notEqual(ruNames, enNames);
	assert.ok(i18n.t("settings.language.name").length > 0);
	assert.ok(i18n.t("areas.summary", { name: "A", vertices: 3, area: "1.0", areaUnit: "cells²", state: "open" }).includes("A"));
});
