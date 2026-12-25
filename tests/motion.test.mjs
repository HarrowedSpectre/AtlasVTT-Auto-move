import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = buildSync({
	entryPoints: [path.join(root, "src/motion.ts")],
	bundle: true,
	format: "esm",
	platform: "node",
	write: false,
});
const motion = await import(
	"data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

function speed(value) {
	return { mode: "speed", speedPxPerSec: value, stepSeconds: 1 };
}
function step(value) {
	return { mode: "step", speedPxPerSec: 100, stepSeconds: value };
}

test("скорость: движение и ожидание на точке", () => {
	const plan = motion.makeMotionPlan(
		[
			{
				id: "a",
				from: { x: 0, y: 0 },
				waypoints: [
					{ x: 100, y: 0, wait: 2 },
					{ x: 100, y: 100 },
				],
			},
		],
		false,
		speed(100),
	);
	const tl = plan.tokens[0].timeline;
	assert.equal(plan.looping, false);
	assert.equal(tl.duration, 4);
	assert.deepEqual(motion.timelinePosition(tl, 0), {
		point: { x: 0, y: 0 },
		finished: false,
		progress: 0,
	});
	assert.deepEqual(motion.timelinePosition(tl, 0.5), {
		point: { x: 50, y: 0 },
		finished: false,
		progress: 0.125,
	});
	assert.deepEqual(motion.timelinePosition(tl, 1.5), {
		point: { x: 100, y: 0 },
		finished: false,
		progress: 0.375,
	});
	assert.deepEqual(motion.timelinePosition(tl, 3.5), {
		point: { x: 100, y: 50 },
		finished: false,
		progress: 0.875,
	});
	const end = motion.timelinePosition(tl, 4);
	assert.equal(end.finished, true);
	assert.deepEqual(end.point, { x: 100, y: 100 });
	assert.equal(end.progress, 1);
});

test("шаг: прыжки к точкам с интервалом и ожиданием", () => {
	const plan = motion.makeMotionPlan(
		[
			{
				id: "a",
				from: { x: 0, y: 0 },
				waypoints: [
					{ x: 10, y: 0, wait: 1 },
					{ x: 20, y: 0 },
				],
			},
		],
		false,
		step(2),
	);
	const tl = plan.tokens[0].timeline;
	assert.equal(tl.duration, 5);
	assert.deepEqual(motion.timelinePosition(tl, 1.99).point, { x: 0, y: 0 });
	assert.equal(motion.timelinePosition(tl, 1.99).finished, false);
	assert.deepEqual(motion.timelinePosition(tl, 2).point, { x: 10, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 4.99).point, { x: 10, y: 0 });
	const end = motion.timelinePosition(tl, 5);
	assert.equal(end.finished, true);
	assert.deepEqual(end.point, { x: 20, y: 0 });
});

test("скорость и цикл: возврат к первой точке и ожидания", () => {
	const plan = motion.makeMotionPlan(
		[
			{
				id: "a",
				from: { x: 0, y: 0 },
				waypoints: [
					{ x: 0, y: 0 },
					{ x: 100, y: 0, wait: 1 },
				],
			},
		],
		true,
		speed(100),
	);
	const tl = plan.tokens[0].timeline;
	assert.equal(plan.looping, true);
	assert.equal(tl.leadDuration, 0);
	assert.equal(tl.cycleDuration, 3);
	assert.deepEqual(motion.timelinePosition(tl, 0.5).point, { x: 50, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 1.5).point, { x: 100, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 2.5).point, { x: 50, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 3.5).point, { x: 50, y: 0 });
	assert.equal(motion.timelinePosition(tl, 100).finished, false);
});

test("шаг и цикл: стоянка и прыжки по кругу", () => {
	const plan = motion.makeMotionPlan(
		[
			{
				id: "a",
				from: { x: 0, y: 0 },
				waypoints: [
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
				],
			},
		],
		true,
		step(1),
	);
	const tl = plan.tokens[0].timeline;
	assert.equal(tl.leadDuration, 1);
	assert.equal(tl.cycleDuration, 2);
	assert.deepEqual(motion.timelinePosition(tl, 0.5).point, { x: 0, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 1.2).point, { x: 0, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 2.1).point, { x: 100, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 3.1).point, { x: 0, y: 0 });
	assert.equal(motion.timelinePosition(tl, 50).finished, false);
});

test("обратный ход (скорость): 1→2→3→2→1→2…", () => {
	const plan = motion.makeMotionPlan(
		[
			{
				id: "a",
				from: { x: 0, y: 0 },
				waypoints: [
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
					{ x: 200, y: 0 },
				],
			},
		],
		true,
		speed(100),
		true,
	);
	const tl = plan.tokens[0].timeline;
	assert.equal(plan.looping, true);
	// круг туда-обратно: 0→100→200→100→0 = 400 px = 4 с
	assert.equal(tl.cycleDuration, 4);
	assert.deepEqual(motion.timelinePosition(tl, 0.5).point, { x: 50, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 1.5).point, { x: 150, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 2.5).point, { x: 150, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 3.5).point, { x: 50, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 4.5).point, { x: 50, y: 0 });
	assert.equal(motion.timelinePosition(tl, 100).finished, false);
});

test("обратный ход: ожидание на точке и шаг", () => {
	const plan = motion.makeMotionPlan(
		[
			{
				id: "a",
				from: { x: 0, y: 0 },
				waypoints: [
					{ x: 0, y: 0 },
					{ x: 100, y: 0, wait: 1 },
				],
			},
		],
		true,
		speed(100),
		true,
	);
	const tl = plan.tokens[0].timeline;
	// 0→100 (1с) + ожидание 1с на 100 + 100→0 (1с) = 3с
	assert.equal(tl.cycleDuration, 3);
	assert.deepEqual(motion.timelinePosition(tl, 0.5).point, { x: 50, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 1.5).point, { x: 100, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 2.5).point, { x: 50, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 3.5).point, { x: 50, y: 0 });
});

test("обратный ход (шаг): прыжки туда-обратно", () => {
	const plan = motion.makeMotionPlan(
		[
			{
				id: "a",
				from: { x: 0, y: 0 },
				waypoints: [
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
				],
			},
		],
		true,
		step(1),
		true,
	);
	const tl = plan.tokens[0].timeline;
	assert.equal(tl.leadDuration, 1);
	// цикл: стоянка на 0 (1с) → прыжок на 100 → стоянка (1с) → прыжок на 0
	assert.equal(tl.cycleDuration, 2);
	assert.deepEqual(motion.timelinePosition(tl, 1.2).point, { x: 0, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 2.1).point, { x: 100, y: 0 });
	assert.deepEqual(motion.timelinePosition(tl, 3.1).point, { x: 0, y: 0 });
});

test("шаг: у разных токенов свои стартовые точки, но общий таймер", () => {
	const plan = motion.makeMotionPlan(
		[
			{ id: "a", from: { x: 0, y: 0 }, waypoints: [{ x: 100, y: 0 }] },
			{ id: "b", from: { x: 50, y: 50 }, waypoints: [{ x: 100, y: 0 }] },
		],
		false,
		step(1),
	);
	const a = plan.tokens[0].timeline;
	const b = plan.tokens[1].timeline;
	assert.deepEqual(motion.timelinePosition(a, 0.5).point, { x: 0, y: 0 });
	assert.deepEqual(motion.timelinePosition(b, 0.5).point, { x: 50, y: 50 });
	assert.deepEqual(motion.timelinePosition(a, 1).point, { x: 100, y: 0 });
	assert.deepEqual(motion.timelinePosition(b, 1).point, { x: 100, y: 0 });
	assert.equal(motion.timelinePosition(a, 1).finished, true);
	assert.equal(motion.timelinePosition(b, 1).finished, true);
});
