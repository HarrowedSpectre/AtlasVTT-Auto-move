import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = buildSync({
	entryPoints: [path.join(root, 'src/feedback.ts')],
	bundle: true,
	format: 'esm',
	platform: 'node',
	write: false,
});
const feedback = await import(
	'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')
);

test('buildFeedbackIssueUrl: ошибка открывает Issues с меткой bug', () => {
	const url = new URL(
		feedback.buildFeedbackIssueUrl({
			type: 'bug',
			title: 'Токен застревает',
			description: 'После поворота токен не доходит до точки.',
			steps: '1. Запустить маршрут\n2. Свернуть панель',
			environment: '- Atlas Auto-Move: 0.1.3',
		}),
	);
	assert.equal(url.origin + url.pathname, 'https://github.com/HarrowedSpectre/AtlasVTT-Auto-move/issues/new');
	assert.equal(url.searchParams.get('title'), 'Токен застревает');
	assert.equal(url.searchParams.get('labels'), 'bug');
	const body = url.searchParams.get('body') ?? '';
	assert.ok(body.includes('## Что произошло'));
	assert.ok(body.includes('После поворота токен не доходит до точки.'));
	assert.ok(body.includes('## Шаги воспроизведения'));
	assert.ok(body.includes('## Окружение'));
});

test('buildFeedbackIssueUrl: запрос на улучшение получает метку enhancement', () => {
	const url = new URL(
		feedback.buildFeedbackIssueUrl({
			type: 'feature',
			title: 'Добавить скорость',
			description: 'Хочу настраивать скорость для каждого маршрута.',
			steps: '',
			environment: '',
		}),
	);
	assert.equal(url.origin + url.pathname, 'https://github.com/HarrowedSpectre/AtlasVTT-Auto-move/issues/new');
	assert.equal(url.searchParams.get('labels'), 'enhancement');
	const body = url.searchParams.get('body') ?? '';
	assert.ok(body.includes('## Что хотелось бы улучшить'));
	assert.ok(!body.includes('## Окружение'));
});

test('formatFeedbackForClipboard: содержит заголовок и описание', () => {
	const text = feedback.formatFeedbackForClipboard({
		type: 'bug',
		title: 'Ошибка',
		description: 'Описание',
		steps: '',
		environment: '',
	});
	assert.equal(text, '# Ошибка\n\n## Что произошло\n\nОписание\n');
});
