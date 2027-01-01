import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/ui.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});

// ---- Минимальный фейковый DOM для UI-сценариев ----
class FakeClassList {
	constructor() { this.set = new Set(); }
	add(...names) { for (const name of names) if (name) this.set.add(name); }
	remove(...names) { for (const name of names) this.set.delete(name); }
	toggle(name, force) {
		const shouldAdd = force === undefined ? !this.set.has(name) : !!force;
		if (shouldAdd) this.set.add(name); else this.set.delete(name);
		return shouldAdd;
	}
	contains(name) { return this.set.has(name); }
}

class FakeElement {
	constructor(tag, ns = null) {
		this.tagName = String(tag).toUpperCase();
		this.namespaceURI = ns;
		this.children = [];
		this.parentElement = null;
		this.style = {};
		this.attributes = new Map();
		this.listeners = new Map();
		this.classList = new FakeClassList();
		this._text = "";
		this.value = "";
		this.checked = false;
		this.disabled = false;
		this.hidden = false;
		this.title = "";
		this.type = "";
		this.min = "";
		this.step = "";
		this.isConnected = true;
		this._rect = { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
	}
	get className() { return [...this.classList.set].join(" "); }
	set className(value) { this.classList.set = new Set(String(value).split(/\s+/).filter(Boolean)); }
	get textContent() { return this._text; }
	set textContent(value) { this._text = String(value); }
	append(...nodes) {
		for (const node of nodes) {
			if (typeof node === "string") { this._text += node; continue; }
			if (!node) continue;
			if (node.parentElement) node.remove();
			node.parentElement = this;
			this.children.push(node);
		}
	}
	replaceChildren(...nodes) {
		for (const child of this.children) child.parentElement = null;
		this.children = [];
		this.append(...nodes);
	}
	remove() {
		if (!this.parentElement) return;
		const index = this.parentElement.children.indexOf(this);
		if (index >= 0) this.parentElement.children.splice(index, 1);
		this.parentElement = null;
	}
	setAttribute(name, value) {
		this.attributes.set(name, String(value));
		if (name === "class") this.className = value;
	}
	getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
	hasAttribute(name) { return this.attributes.has(name); }
	addEventListener(type, listener) {
		if (!this.listeners.has(type)) this.listeners.set(type, []);
		this.listeners.get(type).push(listener);
	}
	removeEventListener(type, listener) {
		const list = this.listeners.get(type);
		if (list) this.listeners.set(type, list.filter((item) => item !== listener));
	}
	dispatchEvent(event) {
		event.target = event.target ?? this;
		let stopped = false;
		event.preventDefault = event.preventDefault ?? (() => {});
		event.stopPropagation = () => { stopped = true; };
		let current = this;
		while (current && !stopped) {
			for (const listener of [...(current.listeners.get(event.type) ?? [])]) listener(event);
			current = current.parentElement;
		}
		return true;
	}
	closest(selector) {
		if (selector === "[data-aam-handle]") {
			return this.hasAttribute("data-aam-handle") ? this : null;
		}
		return null;
	}
	matchesSelector(selector) {
		if (selector.startsWith(".")) return this.classList.contains(selector.slice(1));
		if (selector.startsWith("[") && selector.endsWith("]")) return this.hasAttribute(selector.slice(1, -1));
		return this.tagName === selector.toUpperCase();
	}
	querySelectorAll(selector) {
		const result = [];
		const walk = (node) => {
			for (const child of node.children) {
				if (child.matchesSelector(selector)) result.push(child);
				walk(child);
			}
		};
		walk(this);
		return result;
	}
	getBoundingClientRect() { return { ...this._rect }; }
}

const windowListeners = new Map();
let rafId = 0;
const rafCallbacks = new Map();
function addWindowListener(type, listener) {
	if (!windowListeners.has(type)) windowListeners.set(type, []);
	windowListeners.get(type).push(listener);
}
function windowDispatch(event) {
	event.target = event.target ?? null;
	event.preventDefault = event.preventDefault ?? (() => {});
	event.stopPropagation = event.stopPropagation ?? (() => {});
	for (const listener of [...(windowListeners.get(event.type) ?? [])]) listener(event);
}
globalThis.window = {
	addEventListener: addWindowListener,
	removeEventListener(type, listener) {
		const list = windowListeners.get(type);
		if (list) windowListeners.set(type, list.filter((item) => item !== listener));
	},
	dispatchEvent: windowDispatch,
	requestAnimationFrame(callback) { rafCallbacks.set(++rafId, callback); return rafId; },
	cancelAnimationFrame(id) { rafCallbacks.delete(id); },
	setTimeout: (...args) => setTimeout(...args),
	clearTimeout: (...args) => clearTimeout(...args),
};
globalThis.document = {
	createElement: (tag) => new FakeElement(tag),
	createElementNS: (ns, tag) => new FakeElement(tag, ns),
};

const ui = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const { AutoMoveController } = ui;

function makeController(options = {}) {
	const hostEl = new FakeElement("div");
	const canvas = new FakeElement("canvas");
	canvas._rect = { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 };
	const tokens = [
		{ id: "t1", name: "Токен 1", x: 100, y: 100 },
		{ id: "t2", name: "Токен 2", x: 200, y: 200 },
	];
	const state = {
		mapPath: "ui-test.atlasmap",
		grid: { size: 70, offsetX: 0, offsetY: 0, type: "square" },
		objects: { tokens: { t1: { side: "players" }, t2: { side: "opponents" } } },
		initiative: null,
	};
	const viewport = {
		toWorld: (x, y) => ({ x: x * 2, y: y * 2 }),
		toScreen: (x, y) => ({ x: x / 2, y: y / 2 }),
	};
	const view = {
		getViewType: () => "atlas-vtt",
		containerEl: new FakeElement("div"),
		renderer: {
			getViewportInstance: () => viewport,
			getCanvasElement: () => canvas,
			getGridSystem: () => null,
		},
		store: { getState: () => state },
	};
	const app = { workspace: { iterateAllLeaves: (cb) => cb({ view }), activeLeaf: { view } } };
	const placed = [];
	const api = {
		apiVersion: { major: 0, minor: 3 },
		atlasVersion: "0.25.0-beta.0",
		tokens: {
			list: () => tokens,
			cellSize: () => 70,
			onChange: () => () => {},
			place: (moves, opts) => placed.push({ moves, options: opts ?? {} }),
		},
		views: { overlayHost: async () => null },
	};
	const settings = {
		speedCellsPerSec: 6,
		stepSeconds: 1,
		snapToGrid: false,
		initiativeMode: "continue",
		autoOpen: true,
		language: "ru",
	};
	const saved = [];
	const controller = new AutoMoveController({
		app,
		api,
		host: { el: hostEl, onGone: () => () => {}, setModal: () => {} },
		getSettings: () => settings,
		patchSettings: (patch) => Object.assign(settings, patch),
		readScene: (key) => (options.readScene ? options.readScene(key) : (options.scene ?? null)),
		saveScene: (key, data, immediate) => saved.push({ key, data, immediate }),
		onClosed: () => {},
	});
	return { controller, canvas, hostEl, saved, placed, tokens, state, settings };
}

function click(el) {
	el.dispatchEvent({ type: "click" });
}

function change(el) {
	el.dispatchEvent({ type: "change" });
}

function buttonByText(root, text) {
	return root.querySelectorAll("button").find((el) => el.textContent === text);
}

test("UI: переименование, дублирование, undo/redo и сохранение сцены", () => {
	const { controller: c, saved } = makeController();
	const originalName = c.routes[0].name;
	c.routeNameInput.value = "Патруль";
	change(c.routeNameInput);
	assert.equal(c.routes[0].name, "Патруль");
	assert.ok(saved.length > 0);

	click(buttonByText(c.routesListEl, "⧉"));
	assert.equal(c.routes.length, 2);
	assert.equal(c.routes[1].name, "Патруль (копия)");
	assert.equal(c.selectedRouteId, c.routes[1].id);

	click(c.undoBtn);
	assert.equal(c.routes.length, 1);
	assert.equal(c.routes[0].name, "Патруль");
	click(c.redoBtn);
	assert.equal(c.routes.length, 2);
	assert.equal(c.routes[1].name, "Патруль (копия)");
	c.dispose();
});

test("UI: рисование маршрута, вставка/удаление точки и отмена действий", () => {
	const { controller: c, canvas } = makeController();
	click(c.drawBtn);
	assert.equal(c.drawArmed, true);
	for (const [clientX, clientY] of [[50, 50], [150, 50]]) {
		windowDispatch({
			type: "pointerdown", target: canvas, button: 0, detail: 1,
			clientX, clientY,
		});
	}
	const route = c.routes[0];
	assert.deepEqual(route.points.map((p) => [p.x, p.y]), [[100, 100], [300, 100]]);

	// Вставка точки кнопкой «＋» и удаление кнопкой «×» в списке точек
	const insertButtons = c.pointsListEl.querySelectorAll("button").filter((b) => b.textContent === "＋");
	const deleteButtons = c.pointsListEl.querySelectorAll("button").filter((b) => b.textContent === "×");
	assert.equal(insertButtons.length, 2);
	click(insertButtons[0]);
	assert.equal(route.points.length, 3);
	assert.deepEqual([route.points[1].x, route.points[1].y], [200, 100]);
	click(c.pointsListEl.querySelectorAll("button").filter((b) => b.textContent === "×")[1]);
	assert.equal(route.points.length, 2);

	click(c.undoBtn);
	assert.equal(c.routes[0].points.length, 3);
	click(c.undoBtn);
	assert.equal(c.routes[0].points.length, 2);
	c.dispose();
});

test("UI: перетаскивание точки мышью и отмена перемещения", () => {
	const { controller: c, canvas } = makeController();
	click(c.drawBtn);
	for (const [clientX, clientY] of [[50, 50], [150, 50]]) {
		windowDispatch({ type: "pointerdown", target: canvas, button: 0, detail: 1, clientX, clientY });
	}
	// SVG: подставной прямоугольник и перерисовка с маркерами точек
	c.svg._rect = { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 };
	c.renderSvg();
	const handle = c.svg.querySelectorAll("circle").find((el) => el.getAttribute("data-aam-handle") === "route" && el.getAttribute("data-aam-index") === "0");
	assert.ok(handle, "маркер точки должен быть в SVG");
	handle.dispatchEvent({ type: "pointerdown", button: 0 });
	// Экран (75, 75) → мир (150, 150)
	windowDispatch({ type: "pointermove", clientX: 75, clientY: 75 });
	windowDispatch({ type: "pointerup", clientX: 75, clientY: 75 });
	assert.deepEqual([c.routes[0].points[0].x, c.routes[0].points[0].y], [150, 150]);
	click(c.undoBtn);
	assert.deepEqual([c.routes[0].points[0].x, c.routes[0].points[0].y], [100, 100]);
	c.dispose();
});

test("UI: индивидуальные настройки токена и разброс старта", () => {
	const { controller: c, saved } = makeController();
	c.openWith(["t1"], "path");
	const route = c.routes.find((item) => item.tokenIds.has("t1"));
	assert.ok(route);
	const delay = c.tokenListEl.querySelectorAll("input").find((el) => el.classList.contains("aam-token-delay"));
	const speed = c.tokenListEl.querySelectorAll("input").find((el) => el.classList.contains("aam-token-speed"));
	assert.ok(delay && speed);
	delay.value = "2.5";
	change(delay);
	speed.value = "1.5";
	change(speed);
	assert.deepEqual(route.tokenSettings.t1, { startDelay: 2.5, speedFactor: 1.5 });
	c.routeSpreadInput.value = "3";
	change(c.routeSpreadInput);
	assert.equal(route.startSpread, 3);
	assert.ok(saved.some((entry) => entry.data.routes.some((r) => r.startSpread === 3)));
	c.dispose();
});

test("UI-сценарий области: переименование, вершины, дублирование, настройки избегания", () => {
	const { controller: c } = makeController();
	click(c.tabArea);
	assert.equal(c.mode, "area");
	const area = c.areas[0];
	// Заполняем вершины через список/рисование не требуется: проверяем UI-редактор области
	area.points = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }];
	area.closed = true;
	c.lastAreaPointsSig = "";
	c.updateUi();
	c.areaNameInput.value = "Логово";
	change(c.areaNameInput);
	assert.equal(area.name, "Логово");
	assert.equal(c.areaPointsListEl.querySelectorAll("button").filter((b) => b.textContent === "＋").length, 3);
	click(c.areaPointsListEl.querySelectorAll("button").filter((b) => b.textContent === "＋")[0]);
	assert.equal(area.points.length, 4);
	c.areaAvoidInput.checked = false;
	change(c.areaAvoidInput);
	assert.equal(area.avoidOtherTokens, false);
	assert.equal(c.areaAvoidDistanceInput.disabled, true);
	c.areaSpreadInput.value = "4";
	change(c.areaSpreadInput);
	assert.equal(area.startSpread, 4);
	click(buttonByText(c.areasListEl, "⧉"));
	assert.equal(c.areas.length, 2);
	assert.equal(c.areas[1].name, "Логово (копия)");
	c.dispose();
});

test("UI: бой по сторонам — пользовательская сторона и равные броски", () => {
	const { controller: c, state } = makeController();
	state.objects.tokens.t1.side = "goblins";
	state.objects.tokens.t2.side = "opponents";
	state.initiative = {
		isActive: true,
		round: 1,
		entries: [{ tokenId: "t1" }, { tokenId: "t2" }],
		sides: {
			active: "goblins",
			first: "players",
			order: [{ id: "players" }, { id: "goblins" }, { id: "opponents" }],
			roll: "1d6",
			rolls: { "1": { players: 1, goblins: 6, opponents: 6 } },
		},
	};
	const tied = c.turnGate();
	assert.ok(tied);
	assert.deepEqual([...tied.tokenIds].sort(), ["t1", "t2"]);
	state.initiative.sides.rolls["1"].opponents = 2;
	const alone = c.turnGate();
	assert.ok(alone);
	assert.deepEqual([...alone.tokenIds], ["t1"]);
	c.dispose();
});

test("UI: подсветка привязанного токена учитывает его размер", () => {
	const { controller: c, state } = makeController();
	state.objects.tokens.t1.size = 1.5;
	c.openWith(["t1"], "path");
	const route = c.routes.find((item) => item.tokenIds.has("t1"));
	assert.ok(route);
	route.points = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
	c.lastRoutesSig = "";
	c.svg._rect = { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 };
	c.updateUi();
	c.renderSvg();
	const highlight = c.svg.querySelectorAll("circle").find((el) => el.classList.contains("aam-token-highlight"));
	assert.ok(highlight);
	const radius = Number(highlight.getAttribute("r"));
	assert.ok(radius > 30, `ожидался увеличенный радиус, получено ${radius}`);
	c.dispose();
});

test("UI: сцены по уровням и запасное чтение старой общей сцены", () => {
	const oldScene = {
		routes: [{
			id: "r-old",
			name: "Старая сцена",
			color: "#3b82f6",
			points: [{ x: 0, y: 0 }, { x: 100, y: 0 }],
			tokenIds: [],
			loop: false,
			reverse: false,
			moveMode: "speed",
			speedCellsPerSec: 6,
			stepSeconds: 1,
		}],
		areas: [],
	};
	const { controller: c, state, saved } = makeController({
		readScene: (key) => (key === "ui-test.atlasmap" ? oldScene : null),
	});
	assert.equal(c.sceneKey, "ui-test.atlasmap");
	assert.equal(c.routes[0].name, "Старая сцена");
	state.levels = [{ id: "l1" }, { id: "l2" }];
	state.viewedLevel = "l2";
	assert.equal(c.syncScene(), true);
	assert.equal(c.sceneKey, "ui-test.atlasmap#l2");
	assert.equal(c.routes[0].name, "Старая сцена");
	assert.ok(saved.some((entry) => entry.key === "ui-test.atlasmap"));
	c.routeNameInput.value = "Второй этаж";
	change(c.routeNameInput);
	assert.ok(saved.some((entry) => entry.key === "ui-test.atlasmap#l2"
		&& entry.data.routes.some((route) => route.name === "Второй этаж")));
	c.dispose();
});

test("UI: подсветка токена при наведении на строку в списке выбора", () => {
	const { controller: c } = makeController();
	c.openWith(["t1"], "path");
	c.svg._rect = { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 };
	c.renderSvg();
	assert.equal(c.svg.querySelectorAll("circle").some((el) => el.classList.contains("aam-token-hover")), false);

	const routeName = c.tokenListEl.querySelectorAll(".aam-token-name").find((el) => el.textContent === "Токен 1");
	assert.ok(routeName);
	const routeRow = routeName.parentElement.parentElement;
	routeRow.dispatchEvent({ type: "mouseenter" });
	assert.equal(c.hoveredTokenId, "t1");
	c.renderSvg();
	const routeHover = c.svg.querySelectorAll("circle").find((el) => el.classList.contains("aam-token-hover"));
	assert.ok(routeHover);
	assert.equal(routeHover.getAttribute("cx"), "50.0");
	assert.equal(routeHover.getAttribute("cy"), "50.0");
	routeRow.dispatchEvent({ type: "mouseleave" });
	assert.equal(c.hoveredTokenId, null);
	c.renderSvg();
	assert.equal(c.svg.querySelectorAll("circle").some((el) => el.classList.contains("aam-token-hover")), false);

	click(c.tabArea);
	const areaName = c.areaTokenListEl.querySelectorAll(".aam-token-name").find((el) => el.textContent === "Токен 2");
	assert.ok(areaName);
	const areaRow = areaName.parentElement.parentElement;
	areaRow.dispatchEvent({ type: "mouseenter" });
	assert.equal(c.hoveredTokenId, "t2");
	areaRow.dispatchEvent({ type: "mouseleave" });
	assert.equal(c.hoveredTokenId, null);
	c.dispose();
});
