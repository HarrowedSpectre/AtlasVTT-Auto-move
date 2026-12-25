import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/engine.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});

// Управляем временем и кадрами вручную.
let now = 0;
let nextFrameId = 1;
const frames = new Map();
Object.defineProperty(globalThis, "performance", {
	configurable: true,
	value: { now: () => now },
});
globalThis.window = {
	requestAnimationFrame(callback) {
		const id = nextFrameId++;
		frames.set(id, callback);
		return id;
	},
	cancelAnimationFrame(id) {
		frames.delete(id);
	},
};

function runSingleFrame(at) {
	now = at;
	const callbacks = [...frames.values()];
	frames.clear();
	for (const callback of callbacks) callback(now);
}

/** Продвигает время небольшими кадрами (<= 100 мс), как реальный rAF. */
function runFrame(at) {
	if (at < now) throw new Error("time goes backwards");
	if (at === now) {
		runSingleFrame(at);
		return;
	}
	while (now < at) {
		const next = Math.min(at, now + 100);
		runSingleFrame(next);
	}
}

const { RouteEngine } = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

function makeApi() {
	const placed = [];
	const api = {
		apiVersion: { major: 0, minor: 25 },
		atlasVersion: "0.25.0-beta.0",
		tokens: {
			list: () => [],
			cellSize: () => 70,
			onChange: () => () => {},
			place: (moves, options) => placed.push({ moves, options: options ?? {} }),
		},
		views: { overlayHost: async () => null },
	};
	return { api, placed };
}

function planFor(tokens) {
	return {
		looping: false,
		tokens: tokens.map((id) => ({
			id,
			timeline: {
				lead: [{ from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, duration: 1, move: true }],
				cycle: [],
				leadDuration: 1,
				cycleDuration: 0,
				looping: false,
				duration: 1,
			},
		})),
	};
}

function moveMap(moves) {
	return Object.fromEntries(moves.map((move) => [move.id, move.x]));
}

test("гейт инициативы: токен ждёт своего хода и продолжает в свой ход", () => {
	now = 0;
	frames.clear();
	const { api, placed } = makeApi();
	let gate = { active: true, tokenIds: new Set(["a"]) };
	const engine = new RouteEngine(api, () => null, () => {}, () => gate);
	assert.equal(engine.start("r", planFor(["a", "b"]), "Маршрут"), true);

	// 0..500 мс: ход a — двигается только он; b стоит на старте
	runFrame(500);
	let last = placed[placed.length - 1];
	assert.deepEqual(moveMap(last.moves), { a: 50 });
	assert.equal(last.options.moving, true);

	// 500..1000 мс: ход b — a замирает на 50, b идёт до 50
	gate = { active: true, tokenIds: new Set(["b"]) };
	runFrame(1000);
	last = placed[placed.length - 1];
	assert.deepEqual(moveMap(last.moves), { b: 50 });
	assert.equal(last.options.moving, true);

	// 1000..1250 мс: ход всё ещё у b — он уходит на 75, a по-прежнему на паузе
	runFrame(1250);
	last = placed[placed.length - 1];
	assert.deepEqual(moveMap(last.moves), { b: 75 });

	// Инициатива закончилась: оба продолжают с накопленных позиций
	gate = null;
	runFrame(1500);
	last = placed[placed.length - 1];
	assert.deepEqual(moveMap(last.moves), { a: 75, b: 100 });
	assert.equal(last.options.moving, true);

	// Финальный кадр: фиксируем все позиции без moving
	runFrame(1750);
	assert.equal(engine.isRunning("r"), false);
	last = placed[placed.length - 1];
	assert.deepEqual(moveMap(last.moves), { a: 100, b: 100 });
	assert.equal(last.options.moving, undefined);
});

test("гейт инициативы: вариант «Остановить всё» останавливает прогоны", () => {
	now = 0;
	frames.clear();
	const { api, placed } = makeApi();
	let gate = { active: true, tokenIds: new Set(["a"]) };
	const engine = new RouteEngine(api, () => null, () => {}, () => gate);
	engine.start("r", planFor(["a"]), "Маршрут");
	runFrame(400);
	gate = { active: true, tokenIds: new Set(), stopAll: true };
	runFrame(500);
	assert.equal(engine.isRunning(), false);
	const last = placed[placed.length - 1];
	assert.deepEqual(moveMap(last.moves), { a: 40 });
	assert.equal(last.options.moving, undefined);
});

test("гейт инициативы: без активной инициативы движение идёт как обычно", () => {
	now = 0;
	frames.clear();
	const { api, placed } = makeApi();
	const engine = new RouteEngine(api, () => null, () => {}, () => null);
	engine.start("r", planFor(["a"]), "Маршрут");
	runFrame(500);
	assert.deepEqual(moveMap(placed[placed.length - 1].moves), { a: 50 });
	// Небольшой запас: при покадровом накоплении dt сумма 0.1×10 даёт 0.999… с.
	runFrame(1100);
	assert.equal(engine.isRunning("r"), false);
	const last = placed[placed.length - 1];
	assert.deepEqual(moveMap(last.moves), { a: 100 });
	assert.equal(last.options.moving, undefined);
});

test("общая транзакция истории Atlas на несколько одновременных прогонов", () => {
	now = 0;
	frames.clear();
	const { api } = makeApi();
	const history = {
		begins: 0,
		ends: 0,
		beginTransaction() {
			this.begins += 1;
		},
		endTransaction() {
			this.ends += 1;
		},
	};
	const engine = new RouteEngine(api, () => ({ history }), () => {}, () => null);

	assert.equal(engine.start("r1", planFor(["a"]), "R1"), true);
	assert.equal(engine.start("r2", planFor(["b"]), "R2"), true);
	assert.equal(history.begins, 1);
	assert.equal(history.ends, 0);

	engine.stop("r1");
	assert.equal(history.begins, 1);
	assert.equal(history.ends, 0);
	assert.equal(engine.isRunning("r2"), true);

	engine.stop("r2");
	assert.equal(history.ends, 1);
	assert.equal(engine.isRunning(), false);

	// Новый прогон после закрытия открывает новую транзакцию.
	assert.equal(engine.start("r3", planFor(["c"]), "R3"), true);
	assert.equal(history.begins, 2);
	engine.stopAll();
	assert.equal(history.ends, 2);
});

test("гейт stopAll закрывает общую транзакцию истории один раз", () => {
	now = 0;
	frames.clear();
	const { api } = makeApi();
	const history = {
		begins: 0,
		ends: 0,
		beginTransaction() {
			this.begins += 1;
		},
		endTransaction() {
			this.ends += 1;
		},
	};
	let gate = { active: true, tokenIds: new Set(["a", "b"]) };
	const engine = new RouteEngine(api, () => ({ history }), () => {}, () => gate);
	engine.start("r1", planFor(["a"]), "R1");
	engine.start("r2", planFor(["b"]), "R2");
	runFrame(100);
	gate = { active: true, tokenIds: new Set(), stopAll: true };
	runFrame(200);
	assert.equal(engine.isRunning(), false);
	assert.equal(history.begins, 1);
	assert.equal(history.ends, 1);
});


test("большой пропуск кадров ограничивается и не вызывает прыжка вперёд", () => {
	now = 0;
	frames.clear();
	const { api, placed } = makeApi();
	const engine = new RouteEngine(api, () => null, () => {}, () => null);
	engine.start("r", planFor(["a"]), "Маршрут");
	// rAF не вызывался 10 секунд — шаг времени ограничен MAX_FRAME_DT_SECONDS (0.25 с).
	runSingleFrame(10000);
	let last = placed[placed.length - 1];
	assert.deepEqual(moveMap(last.moves), { a: 25 });
	// Следующий обычный кадр продолжает движение с накопленного времени.
	runSingleFrame(10050);
	last = placed[placed.length - 1];
	assert.deepEqual(moveMap(last.moves), { a: 30 });
});

test("индивидуальная задержка старта: токен стоит, затем двигается", () => {
	now = 0;
	frames.clear();
	const { api, placed } = makeApi();
	const engine = new RouteEngine(api, () => null, () => {}, () => null);
	const plan = {
		looping: false,
		tokens: [{
			id: "a",
			startDelay: 1,
			timeline: {
				lead: [{ from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, duration: 1, move: true }],
				cycle: [],
				leadDuration: 1,
				cycleDuration: 0,
				looping: false,
				duration: 1,
			},
		}],
	};
	engine.start("r", plan, "Маршрут");
	runFrame(500);
	// Пока длится задержка, токен стоит на месте — новых перемещений нет.
	assert.equal(placed.length, 0);
	runFrame(1300);
	let last = placed[placed.length - 1];
	assert.ok(Math.abs(moveMap(last.moves).a - 30) < 1e-6);
	runFrame(2300);
	last = placed[placed.length - 1];
	assert.ok(Math.abs(moveMap(last.moves).a - 100) < 1e-6);
	assert.equal(engine.isRunning("r"), false);
});

test("режим «один переход за ход»: за ход выполняется только один сегмент", () => {
	now = 0;
	frames.clear();
	const { api, placed } = makeApi();
	let gate = { active: true, tokenIds: new Set(["a"]), oneStepPerTurn: true, turnKey: "turn-1" };
	const engine = new RouteEngine(api, () => null, () => {}, () => gate);
	const lead = [
		{ from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, duration: 1, move: true },
		{ from: { x: 100, y: 0 }, to: { x: 200, y: 0 }, duration: 1, move: true },
		{ from: { x: 200, y: 0 }, to: { x: 300, y: 0 }, duration: 1, move: true },
	];
	const plan = {
		looping: false,
		tokens: [{ id: "a", startDelay: 0, timeline: { lead, cycle: [], leadDuration: 3, cycleDuration: 0, looping: false, duration: 3 } }],
	};
	engine.start("r", plan, "Маршрут");
	// Первый ход: доходим до первой точки и останавливаемся, хотя времени прошло больше.
	runFrame(1500);
	let last = placed[placed.length - 1];
	assert.ok(Math.abs(moveMap(last.moves).a - 100) < 1e-6);
	assert.equal(engine.isRunning("r"), true);

	// Второй ход: второй сегмент продолжается, пока ход не завершится.
	gate = { active: true, tokenIds: new Set(["a"]), oneStepPerTurn: true, turnKey: "turn-2" };
	runFrame(2000);
	last = placed[placed.length - 1];
	assert.ok(Math.abs(moveMap(last.moves).a - 150) < 1e-6);
	runFrame(2400);
	last = placed[placed.length - 1];
	assert.ok(Math.abs(moveMap(last.moves).a - 190) < 1e-6);
	runFrame(2600);
	last = placed[placed.length - 1];
	assert.ok(Math.abs(moveMap(last.moves).a - 200) < 1e-6);
	// Ход ещё идёт, но второй сегмент уже завершён — токен ждёт следующий ход.
	runFrame(3200);
	last = placed[placed.length - 1];
	assert.ok(Math.abs(moveMap(last.moves).a - 200) < 1e-6);
	assert.equal(engine.isRunning("r"), true);

	// Третий ход: последний сегмент и финиш маршрута.
	gate = { active: true, tokenIds: new Set(["a"]), oneStepPerTurn: true, turnKey: "turn-3" };
	runFrame(4200);
	last = placed[placed.length - 1];
	assert.ok(Math.abs(moveMap(last.moves).a - 300) < 1e-6);
	assert.equal(engine.isRunning("r"), false);
});

test("activeTargets для маршрута возвращает следующую цель движения", () => {
	now = 0;
	frames.clear();
	const { api } = makeApi();
	const engine = new RouteEngine(api, () => null, () => {}, () => null);
	engine.start("r", planFor(["a"]), "Маршрут");
	runFrame(200);
	const targets = engine.activeTargets();
	assert.equal(targets.length, 1);
	assert.equal(targets[0].tokenId, "a");
	assert.equal(targets[0].x, 100);
	engine.stopAll();
});
