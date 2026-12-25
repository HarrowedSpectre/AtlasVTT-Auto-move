export type Language = 'ru' | 'en';
export type LanguageSetting = 'auto' | Language;

/** Русский словарь (ключи — источник типов для остальных языков). */
export const RU = {
	'plugin.name': 'Авто-движение токенов',
	'plugin.openPanelCommand': 'Открыть панель авто-движения токенов',
	'menu.route': 'Авто-движение: по траектории…',
	'menu.area': 'Авто-движение: случайно в области…',
	'notice.atlasNotFound': 'Atlas VTT не найден или ещё не загружен',
	'notice.overlayFailed': 'Не удалось открыть вкладку карты Atlas VTT',
	'notice.atlasVersionUntested': 'Плагин протестирован с Atlas VTT {expected}. Обнаружена версия {atlasVersion} — возможны несовместимости.',
	'notice.atlasApiMismatch': 'Версия API Atlas VTT {apiVersion} (Atlas {atlasVersion}) отличается от протестированной {expectedApi}. Плагин может работать нестабильно.',

	'panel.collapseTitle': 'Свернуть панель (маршруты продолжат работать)',
	'panel.draw': '✏ Рисовать на карте',
	'panel.drawActive': '✏ Рисование включено (выключить)',
	'panel.drawTitle': 'Перехватывать клики по карте для рисования траектории или области. Выключено — карта работает как обычно.',
	'tab.routes': 'Маршруты',
	'tab.area': 'Случайно в области',

	'common.snapToGrid': 'К сетке',
	'common.initiativeLabel': 'Пошаговый режим Atlas:',
	'common.initiativeTitle': 'Что авто-движение делает, когда в Atlas идёт инициатива (пошаговый режим)',
	'common.initiativeContinue': 'Двигаться в свой ход',
	'common.initiativeStop': 'Остановить всё авто-движение',
	'common.stopAll': '■ Остановить всё',
	'common.mini': 'Авто-движение',
	'common.miniRunning': 'Авто-движение ● {count}',
	'common.miniTitle': 'Перетащите, чтобы переместить плашку; клик — открыть панель',
	'common.loopShort': 'цикл',
	'common.reverseShort': 'обратный ход',
	'common.runningPercent': 'идёт {percent}%',
	'common.all': 'Все',
	'common.none': 'Никто',
	'common.clear': 'Очистить',
	'common.start': '▶ Запустить',
	'common.stop': '■ Остановить',

	'tokens.missingOnMap': 'нет на карте',
	'tokens.removeMissing': 'Снять привязку',

	'units.cellsPerSec': 'кл/с',
	'units.seconds': 'сек',
	'units.cells': 'кл',
	'units.cellsSquared': 'кл²',
	'units.waitBadge': '⏱ {value}с',

	'routes.title': 'Маршруты',
	'routes.new': '＋ Новый',
	'routes.newTitle': 'Создать новый маршрут',
	'routes.noRoutes': 'Маршрутов нет. Нажмите «＋ Новый».',
	'routes.loop': 'Цикл (повторять маршрут)',
	'routes.loopTitle': 'Повторять маршрут по кругу (нужно не меньше двух точек) до нажатия «Остановить»',
	'routes.reverse': 'Обратный ход',
	'routes.reverseTitle': 'Как цикл, но после последней точки токен идёт обратно к первой (туда-обратно)',
	'routes.moveSpeedOption': 'Скорость, кл/с',
	'routes.moveStepOption': 'Шаг раз в N сек',
	'routes.moveModeTitle': 'Как маршрут движется: с постоянной скоростью или шагами к следующей точке по таймеру',
	'routes.undoPoint': 'Убрать точку',
	'routes.waitPointsLabel': 'Ожидание на точках, сек',
	'routes.tokensLabel': 'Токены маршрута',
	'routes.deleteTitle': 'Удалить маршрут',
	'routes.noRouteSelected': 'Маршрут не выбран.',
	'routes.noPointsYet': 'Точек пока нет.',
	'routes.pointWaitLabel': 'ожидание',
	'routes.pointWaitTitle': 'Таймер ожидания в этой точке, секунд (0 — без ожидания)',
	'routes.noRouteTokenHint': 'Выберите или создайте маршрут.',
	'routes.noTokensOnMap': 'На карте нет токенов. Откройте карту Atlas.',
	'routes.infoPoints': 'точек: {count}',
	'routes.infoTokens': 'токенов: {count}',
	'routes.modeStep': 'шаг {value} с',
	'routes.modeSpeed': 'скорость {value} кл/с',
	'routes.stepIntervalTitle': 'Интервал шага к следующей точке, секунд',
	'routes.speedTitle': 'Скорость движения, клеток в секунду',
	'routes.summaryNone': 'Маршрутов нет — нажмите «＋ Новый»',
	'routes.summary': '{name}: точек {points} · {length} {cellUnit} · {mode}{suffix}',
	'routes.summaryReverseSuffix': ' (обратный ход)',
	'routes.summaryLoopSuffix': ' (цикл)',
	'routes.defaultName': 'Маршрут {n}',

	'areas.title': 'Области',
	'areas.new': '＋ Новая',
	'areas.newTitle': 'Создать новую область',
	'areas.noAreas': 'Областей нет. Нажмите «＋ Новая».',
	'areas.noAreaTokenHint': 'Выберите или создайте область.',
	'areas.noTokensOnMap': 'На карте нет токенов.',
	'areas.shapeLabel': 'Форма области',
	'areas.shapePolygon': 'Полигон',
	'areas.shapeRect': 'Прямоугольник',
	'areas.loop': 'Цикл (постоянное движение в области)',
	'areas.loopTitle': 'Токены постоянно выбирают новые случайные точки в области',
	'areas.snap': 'Привязка к сетке',
	'areas.snapTitle': 'Случайные цели выбираются в центре клеток сетки',
	'areas.wait': 'Случайное ожидание на позиции',
	'areas.waitTitle': 'После прихода в случайную точку токен ждёт случайное время (при включённом цикле)',
	'areas.waitTitleActive': 'После прихода в случайную точку токен ждёт случайное время',
	'areas.waitTitleInactive': 'Действует при включённом цикле — токен ждёт случайное время на случайной позиции',
	'areas.waitMinUnit': 'от',
	'areas.waitMaxUnit': 'до',
	'areas.waitMinTitle': 'Минимальное ожидание, секунд',
	'areas.waitMaxTitle': 'Максимальное ожидание, секунд',
	'areas.close': 'Замкнуть',
	'areas.run': '🎲 Случайно',
	'areas.tokensLabel': 'Токены для перемещения',
	'areas.deleteTitle': 'Удалить область',
	'areas.infoVertices': 'вершин: {count}',
	'areas.infoTokens': 'токенов: {count}',
	'areas.infoClosed': 'замкнута',
	'areas.infoOpen': 'не замкнута',
	'areas.infoSnap': 'к сетке',
	'areas.infoWait': 'ожидание {min}–{max} с',
	'areas.summaryNone': 'Областей нет — нажмите «＋ Новая»',
	'areas.summary': '{name}: вершин {vertices} · {area} {areaUnit} · {state}',
	'areas.stateClosed': 'область замкнута',
	'areas.stateOpen': 'область не замкнута',
	'areas.runLoopLabel': '{name} (цикл)',
	'areas.defaultName': 'Область {n}',

	'status.areaTooSmall': 'Область слишком мала',
	'status.mapNotFound': 'Карта Atlas не найдена',
	'status.initiativeStopped': 'Пошаговый режим Atlas: авто-движение остановлено',
	'status.routeNoTokens': 'У маршрута нет токенов на карте',
	'status.routeNoPoints': 'У маршрута нет точек',
	'status.routeNeedTwoPoints': 'Для цикла или обратного хода нужно не меньше двух точек',
	'status.routeStartFailed': 'Не удалось запустить маршрут',
	'status.areaCreateFirst': 'Создайте область',
	'status.areaNotClosed': 'Сначала замкните область',
	'status.areaNoTokens': 'Отметьте хотя бы один токен',
	'status.areaStartFailed': 'Не удалось запустить движение',

	'hint.pathArmedLoop': 'Кликайте по карте — точки маршрута. Цикл замкнётся через первую точку.',
	'hint.pathArmed': 'Кликайте по карте — точки маршрута выбранного маршрута.',
	'hint.pathIdle': 'Карта работает как обычно. Нажмите «Рисовать на карте», чтобы добавить точки в выбранный маршрут.',
	'hint.areaIdle': 'Карта работает как обычно. Нажмите «Рисовать на карте», чтобы нарисовать область.',
	'hint.areaRect': 'Протяните мышью прямоугольник области.',
	'hint.areaPolygon': 'Кликайте по карте — вершины области; двойной клик или «Замкнуть» — завершить.',

	'settings.language.name': 'Язык интерфейса',
	'settings.language.desc': 'Язык панели и настроек плагина. «Авто» берёт язык из настроек Obsidian.',
	'language.auto': 'Авто (по языку Obsidian)',
	'language.ru': 'Русский',
	'language.en': 'English',
	'settings.speed.name': 'Скорость по умолчанию (кл/с)',
	'settings.speed.desc': 'Скорость для новых маршрутов и разового случайного перемещения.',
	'settings.step.name': 'Шаг по умолчанию (сек)',
	'settings.step.desc': 'Интервал шага «Шаг раз в N сек» для новых маршрутов.',
	'settings.snap.name': 'Привязка к сетке',
	'settings.snap.desc': 'При клике на карте ставить точки маршрута и вершины области в центр ближайшей клетки.',
	'settings.autoOpen.name': 'Автооткрытие панели в сценах',
	'settings.autoOpen.desc': 'При открытии сцены Atlas с сохранёнными маршрутами или областями панель авто-движения открывается автоматически.',
	'settings.initiative.name': 'Пошаговый режим Atlas (инициатива)',
	'settings.initiative.desc': 'Когда в Atlas идёт бой по инициативе: продолжать авто-движение в свой ход каждого токена или остановить всё авто-движение.',
	'settings.initiative.continue': 'Продолжать движение в свой ход инициативы',
	'settings.initiative.stop': 'Остановить всё Авто-движение',
	'settings.mini.name': 'Положение свёрнутой плашки',
	'settings.mini.desc': 'Перетащите плашку «Авто-движение» на карте в удобное место — позиция сохраняется. Кнопка возвращает её справа сверху.',
	'settings.mini.reset': 'Сбросить положение',

	'common.undo': 'Отменить',
	'common.redo': 'Повторить',
	'common.nameLabel': 'Название',
	'common.copySuffix': 'копия',
	'common.initiativeStep': 'Один переход за ход',
	'routes.startSpreadLabel': 'Разброс старта, с',
	'routes.duplicateTitle': 'Дублировать маршрут',
	'routes.insertPointTitle': 'Вставить точку после',
	'routes.deletePointTitle': 'Удалить точку',
	'areas.startSpreadLabel': 'Разброс старта, с',
	'areas.avoidOthers': 'Избегать других токенов',
	'areas.avoidDistanceLabel': 'Дистанция, кл',
	'areas.avoidDistanceTitle': 'Минимальная дистанция до других токенов, клеток',
	'areas.duplicateTitle': 'Дублировать область',
	'areas.verticesLabel': 'Вершины области',
	'areas.insertVertexTitle': 'Вставить вершину после',
	'areas.deleteVertexTitle': 'Удалить вершину',
	'areas.noPointsYet': 'Вершин пока нет.',
	'tokens.startDelayTitle': 'Задержка старта токена, с',
	'tokens.speedFactorTitle': 'Множитель скорости токена',
	'settings.initiative.step': 'Один переход за ход инициативы',
} as const;

export type MessageKey = keyof typeof RU;

const EN: Record<MessageKey, string> = {
	'plugin.name': 'Token Auto-Move',
	'plugin.openPanelCommand': 'Open Token Auto-Move panel',
	'menu.route': 'Auto-move: along path…',
	'menu.area': 'Auto-move: random in area…',
	'notice.atlasNotFound': 'Atlas VTT not found or not loaded yet',
	'notice.overlayFailed': 'Could not open the Atlas VTT map tab',
	'notice.atlasVersionUntested': 'The plugin was tested with Atlas VTT {expected}. Detected version {atlasVersion} — incompatibilities are possible.',
	'notice.atlasApiMismatch': 'Atlas VTT API version {apiVersion} (Atlas {atlasVersion}) differs from the tested {expectedApi}. The plugin may be unstable.',

	'panel.collapseTitle': 'Collapse panel (routes keep running)',
	'panel.draw': '✏ Draw on map',
	'panel.drawActive': '✏ Drawing enabled (click to disable)',
	'panel.drawTitle': 'Capture map clicks to draw a path or area. Off — the map works as usual.',
	'tab.routes': 'Routes',
	'tab.area': 'Random in area',

	'common.snapToGrid': 'Snap to grid',
	'common.initiativeLabel': 'Atlas step mode:',
	'common.initiativeTitle': 'What auto-move does while Atlas initiative is running (step mode)',
	'common.initiativeContinue': 'Move on its turn',
	'common.initiativeStop': 'Stop all auto-move',
	'common.stopAll': '■ Stop all',
	'common.mini': 'Auto-move',
	'common.miniRunning': 'Auto-move ● {count}',
	'common.miniTitle': 'Drag to move the badge; click to open the panel',
	'common.loopShort': 'loop',
	'common.reverseShort': 'reverse',
	'common.runningPercent': 'running {percent}%',
	'common.all': 'All',
	'common.none': 'None',
	'common.clear': 'Clear',
	'common.start': '▶ Start',
	'common.stop': '■ Stop',

	'tokens.missingOnMap': 'not on map',
	'tokens.removeMissing': 'Unbind token',

	'units.cellsPerSec': 'cells/s',
	'units.seconds': 's',
	'units.cells': 'cells',
	'units.cellsSquared': 'cells²',
	'units.waitBadge': '⏱ {value}s',

	'routes.title': 'Routes',
	'routes.new': '＋ New',
	'routes.newTitle': 'Create a new route',
	'routes.noRoutes': 'No routes. Click “＋ New”.',
	'routes.loop': 'Loop (repeat route)',
	'routes.loopTitle': 'Repeat the route in a loop (needs at least two points) until stopped',
	'routes.reverse': 'Reverse',
	'routes.reverseTitle': 'Like a loop, but after the last point the token goes back to the first (there and back)',
	'routes.moveSpeedOption': 'Speed, cells/s',
	'routes.moveStepOption': 'Step every N s',
	'routes.moveModeTitle': 'How the route moves: at constant speed or stepping to the next point on a timer',
	'routes.undoPoint': 'Remove point',
	'routes.waitPointsLabel': 'Wait at points, s',
	'routes.tokensLabel': 'Route tokens',
	'routes.deleteTitle': 'Delete route',
	'routes.noRouteSelected': 'No route selected.',
	'routes.noPointsYet': 'No points yet.',
	'routes.pointWaitLabel': 'wait',
	'routes.pointWaitTitle': 'Wait timer at this point, seconds (0 — none)',
	'routes.noRouteTokenHint': 'Select or create a route.',
	'routes.noTokensOnMap': 'No tokens on the map. Open an Atlas map.',
	'routes.infoPoints': 'points: {count}',
	'routes.infoTokens': 'tokens: {count}',
	'routes.modeStep': 'step {value} s',
	'routes.modeSpeed': 'speed {value} cells/s',
	'routes.stepIntervalTitle': 'Step interval to the next point, seconds',
	'routes.speedTitle': 'Movement speed, cells per second',
	'routes.summaryNone': 'No routes — click “＋ New”',
	'routes.summary': '{name}: {points} points · {length} {cellUnit} · {mode}{suffix}',
	'routes.summaryReverseSuffix': ' (reverse)',
	'routes.summaryLoopSuffix': ' (loop)',
	'routes.defaultName': 'Route {n}',

	'areas.title': 'Areas',
	'areas.new': '＋ New',
	'areas.newTitle': 'Create a new area',
	'areas.noAreas': 'No areas. Click “＋ New”.',
	'areas.noAreaTokenHint': 'Select or create an area.',
	'areas.noTokensOnMap': 'No tokens on the map.',
	'areas.shapeLabel': 'Area shape',
	'areas.shapePolygon': 'Polygon',
	'areas.shapeRect': 'Rectangle',
	'areas.loop': 'Loop (continuous movement in area)',
	'areas.loopTitle': 'Tokens keep picking new random points in the area',
	'areas.snap': 'Snap to grid',
	'areas.snapTitle': 'Random targets are chosen at cell centers',
	'areas.wait': 'Random wait at position',
	'areas.waitTitle': 'After reaching a random point, the token waits a random time (with loop enabled)',
	'areas.waitTitleActive': 'After reaching a random point, the token waits a random time',
	'areas.waitTitleInactive': 'Active with loop enabled — the token waits a random time at a random position',
	'areas.waitMinUnit': 'from',
	'areas.waitMaxUnit': 'to',
	'areas.waitMinTitle': 'Minimum wait, seconds',
	'areas.waitMaxTitle': 'Maximum wait, seconds',
	'areas.close': 'Close',
	'areas.run': '🎲 Random',
	'areas.tokensLabel': 'Tokens to move',
	'areas.deleteTitle': 'Delete area',
	'areas.infoVertices': 'vertices: {count}',
	'areas.infoTokens': 'tokens: {count}',
	'areas.infoClosed': 'closed',
	'areas.infoOpen': 'open',
	'areas.infoSnap': 'snap to grid',
	'areas.infoWait': 'wait {min}–{max} s',
	'areas.summaryNone': 'No areas — click “＋ New”',
	'areas.summary': '{name}: {vertices} vertices · {area} {areaUnit} · {state}',
	'areas.stateClosed': 'area is closed',
	'areas.stateOpen': 'area is open',
	'areas.runLoopLabel': '{name} (loop)',
	'areas.defaultName': 'Area {n}',

	'status.areaTooSmall': 'Area is too small',
	'status.mapNotFound': 'Atlas map not found',
	'status.initiativeStopped': 'Atlas step mode: auto-move stopped',
	'status.routeNoTokens': 'The route has no tokens on the map',
	'status.routeNoPoints': 'The route has no points',
	'status.routeNeedTwoPoints': 'Loop or reverse needs at least two points',
	'status.routeStartFailed': 'Could not start the route',
	'status.areaCreateFirst': 'Create an area first',
	'status.areaNotClosed': 'Close the area first',
	'status.areaNoTokens': 'Select at least one token',
	'status.areaStartFailed': 'Could not start movement',

	'hint.pathArmedLoop': 'Click the map to add route points. The loop will close through the first point.',
	'hint.pathArmed': 'Click the map to add points to the selected route.',
	'hint.pathIdle': 'The map works as usual. Click “Draw on map” to add points to the selected route.',
	'hint.areaIdle': 'The map works as usual. Click “Draw on map” to draw an area.',
	'hint.areaRect': 'Drag to draw a rectangular area.',
	'hint.areaPolygon': 'Click the map to add area vertices; double-click or “Close” to finish.',

	'settings.language.name': 'Interface language',
	'settings.language.desc': 'Language of the plugin panel and settings. “Auto” uses the language from Obsidian settings.',
	'language.auto': 'Auto (Obsidian language)',
	'language.ru': 'Русский',
	'language.en': 'English',
	'settings.speed.name': 'Default speed (cells/s)',
	'settings.speed.desc': 'Speed for new routes and one-off random movement.',
	'settings.step.name': 'Default step (s)',
	'settings.step.desc': 'Step interval for “Step every N s” on new routes.',
	'settings.snap.name': 'Snap to grid',
	'settings.snap.desc': 'When clicking the map, place route points and area vertices at the nearest cell center.',
	'settings.autoOpen.name': 'Auto-open panel in scenes',
	'settings.autoOpen.desc': 'When opening an Atlas scene with saved routes or areas, the auto-move panel opens automatically.',
	'settings.initiative.name': 'Atlas step mode (initiative)',
	'settings.initiative.desc': 'When initiative combat is running in Atlas: keep moving each token on its turn or stop all auto-move.',
	'settings.initiative.continue': 'Continue moving on its initiative turn',
	'settings.initiative.stop': 'Stop all auto-move',
	'settings.mini.name': 'Collapsed badge position',
	'settings.mini.desc': 'Drag the “Auto-move” badge anywhere on the map — its position is saved. The button returns it to the top-right corner.',
	'settings.mini.reset': 'Reset position',

	'common.undo': 'Undo',
	'common.redo': 'Redo',
	'common.nameLabel': 'Name',
	'common.copySuffix': 'copy',
	'common.initiativeStep': 'One segment per turn',
	'routes.startSpreadLabel': 'Start spread, s',
	'routes.duplicateTitle': 'Duplicate route',
	'routes.insertPointTitle': 'Insert point after',
	'routes.deletePointTitle': 'Delete point',
	'areas.startSpreadLabel': 'Start spread, s',
	'areas.avoidOthers': 'Avoid other tokens',
	'areas.avoidDistanceLabel': 'Distance, cells',
	'areas.avoidDistanceTitle': 'Minimum distance to other tokens, cells',
	'areas.duplicateTitle': 'Duplicate area',
	'areas.verticesLabel': 'Area vertices',
	'areas.insertVertexTitle': 'Insert vertex after',
	'areas.deleteVertexTitle': 'Delete vertex',
	'areas.noPointsYet': 'No vertices yet.',
	'tokens.startDelayTitle': 'Token start delay, s',
	'tokens.speedFactorTitle': 'Token speed multiplier',
	'settings.initiative.step': 'One segment per initiative turn',
};

const DICTIONARIES: Record<Language, Record<MessageKey, string>> = { ru: RU, en: EN };

let currentLanguage: Language = 'ru';

export function setLanguage(language: Language): void {
	currentLanguage = language;
}

export function getLanguage(): Language {
	return currentLanguage;
}

/** Определяет язык по коду языка Obsidian или системной локали (ru* → ru, иначе en). */
export function normalizeLanguage(raw: string | null | undefined): Language {
	const code = (raw ?? '').trim().toLowerCase();
	return code === 'ru' || code.startsWith('ru-') || code.startsWith('ru_') ? 'ru' : 'en';
}

function detectFallbackLanguage(): string {
	try {
		if (typeof window !== 'undefined') {
			const stored = window.localStorage?.getItem('language');
			if (stored) return stored;
		}
	} catch {
		/* ignore */
	}
	try {
		if (typeof navigator !== 'undefined' && typeof navigator.language === 'string' && navigator.language) {
			return navigator.language;
		}
	} catch {
		/* ignore */
	}
	return 'en';
}

/**
 * Выбирает язык интерфейса: явный выбор из настроек плагина или «авто» по языку Obsidian.
 * `obsidianLanguage` — код из Obsidian `getLanguage()` (например, `ru`/`en`).
 */
export function resolveLanguage(setting: LanguageSetting | null | undefined, obsidianLanguage?: string | null): Language {
	if (setting === 'ru' || setting === 'en') return setting;
	return normalizeLanguage(obsidianLanguage ?? detectFallbackLanguage());
}

/** Переводит строку по ключу; параметры подставляются в плейсхолдеры `{name}`. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
	const template = DICTIONARIES[currentLanguage][key] ?? RU[key] ?? key;
	if (!params) return template;
	return template.replace(/\{(\w+)\}/g, (match, name: string) => {
		const value = params[name];
		return value === undefined ? match : String(value);
	});
}
