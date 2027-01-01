import type { App } from 'obsidian';
import type { Area } from './areas';
import { addArea, areaOfToken, assignAreaToken, removeArea, unassignAreaToken } from './areas';
import type { AtlasApi, AtlasMapContext, AtlasOverlayHost, AtlasStoreStateLike, AtlasTokenHandle, AtlasViewLike } from './atlas';
import {
	activeSideIds,
	atlasViewSceneKey,
	clientToWorld,
	findAtlasView,
	getMapContextForView,
	readInitiative,
	readTokenSide,
	snapWorldPoint,
	worldToClient,
} from './atlas';
import type { TurnGate, WanderConfig } from './engine';
import { RouteEngine } from './engine';
import type { Point } from './geometry';
import {
	dist,
	gridCentersInPolygon,
	pickRandomPointsInPolygon,
	pointInPolygon,
	polygonArea,
	polygonCentroid,
	rectanglePolygon,
} from './geometry';
import {
	HistoryStack,
	closestSegment,
	deleteAreaPoint,
	deleteRoutePoint,
	duplicateArea,
	duplicateRoute,
	insertAreaPoint,
	insertRoutePoint,
	insertionPoint,
} from './editing';
import type { MessageKey, LanguageSetting } from './i18n';
import { t } from './i18n';
import type { MotionTiming } from './motion';
import { makeMotionPlan } from './motion';
import type { Route } from './routes';
import { addRoute, assignToken, removeRoute, routeOfToken, unassignToken } from './routes';
import type { StoredScene } from './scenes';
import { restoreScene, serializeScene } from './scenes';
import { getTokenMoveSettings, sanitizeSpeedFactor, sanitizeStartDelay, setTokenMoveSettings } from './tokenSettings';
import type { TokenMoveSettingsMap } from './tokenSettings';

export type AutoMoveMode = 'path' | 'area';
/** Поведение авто-движения, когда в Atlas включён пошаговый режим (идёт инициатива). */
export type InitiativeMode = 'continue' | 'stop' | 'step';

interface SceneSnapshot {
	scene: StoredScene;
	selectedRouteId: string | null;
	selectedAreaId: string | null;
	mode: AutoMoveMode;
}

export interface MiniPosition {
	left: number;
	top: number;
}

export interface AutoMoveSettings {
	speedCellsPerSec: number;
	stepSeconds: number;
	snapToGrid: boolean;
	/** Позиция свёрнутой плашки относительно области карты (null — справа сверху по умолчанию). */
	miniPosition?: MiniPosition | null;
	/**
	 * Что делать с авто-движением при активной инициативе Atlas:
	 * `continue` — токен ждёт своего хода и продолжает движение в него;
	 * `stop` — остановить всё авто-движение.
	 */
	initiativeMode?: InitiativeMode;
	/** Автоматически открывать панель плагина на сцене с сохранёнными маршрутами или областями. */
	autoOpen?: boolean;
	/** Язык интерфейса: `auto` — по языку Obsidian, либо явно `ru`/`en`. */
	language?: LanguageSetting;
}

export interface AutoMoveControllerOptions {
	app: App;
	api: AtlasApi;
	host: AtlasOverlayHost;
	getSettings: () => AutoMoveSettings;
	patchSettings: (patch: Partial<AutoMoveSettings>) => void;
	readScene: (key: string) => unknown;
	saveScene: (key: string, data: StoredScene, immediate?: boolean) => void;
	onClosed: () => void;
}

function normalizeMiniPosition(raw: unknown): MiniPosition | null {
	if (!raw || typeof raw !== 'object') return null;
	const value = raw as { left?: unknown; top?: unknown };
	if (typeof value.left !== 'number' || !Number.isFinite(value.left)) return null;
	if (typeof value.top !== 'number' || !Number.isFinite(value.top)) return null;
	return { left: value.left, top: value.top };
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

/** Элемент с текстом из словаря; при смене языка обновляется через `refreshLanguage`. */
function makeText<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className: string | undefined,
	key: MessageKey,
): HTMLElementTagNameMap[K] {
	const node = make(tag, className, t(key));
	node.setAttribute('data-aam-i18n', key);
	return node;
}

/** Подсказка элемента из словаря; при смене языка обновляется через `refreshLanguage`. */
function setStaticTitle(el: HTMLElement, key: MessageKey): void {
	el.title = t(key);
	el.setAttribute('data-aam-i18n-title', key);
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
	const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
	for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
	return node;
}

export class AutoMoveController {
	private readonly app: App;
	private readonly api: AtlasApi;
	private readonly host: AtlasOverlayHost;
	private readonly getSettings: () => AutoMoveSettings;
	private readonly patchSettings: (patch: Partial<AutoMoveSettings>) => void;
	private readonly readScene: (key: string) => unknown;
	private readonly saveScene: (key: string, data: StoredScene, immediate?: boolean) => void;
	private readonly onClosed: () => void;
	private readonly engine: RouteEngine;

	private readonly root: HTMLElement;
	private readonly svg: SVGSVGElement;
	private readonly panel: HTMLElement;
	private readonly miniBtn: HTMLButtonElement;
	private readonly tabPath: HTMLButtonElement;
	private readonly tabArea: HTMLButtonElement;
	private readonly drawBtn: HTMLButtonElement;
	private readonly routesListEl: HTMLElement;
	private readonly routeEditorEl: HTMLElement;
	private readonly loopInput: HTMLInputElement;
	private readonly reverseInput: HTMLInputElement;
	private readonly modeSelect: HTMLSelectElement;
	private readonly modeValueInput: HTMLInputElement;
	private readonly modeValueUnit: HTMLElement;
	private readonly pointsListEl: HTMLElement;
	private readonly pathHint: HTMLElement;
	private readonly runPathBtn: HTMLButtonElement;
	private readonly undoPathBtn: HTMLButtonElement;
	private readonly clearPathBtn: HTMLButtonElement;
	private readonly newRouteBtn: HTMLButtonElement;
	private readonly tokenListEl: HTMLElement;
	private readonly newAreaBtn: HTMLButtonElement;
	private readonly areasListEl: HTMLElement;
	private readonly areaEditorEl: HTMLElement;
	private readonly areaTokenListEl: HTMLElement;
	private readonly pathSection: HTMLElement;
	private readonly areaSection: HTMLElement;
	private readonly areaHint: HTMLElement;
	private readonly areaShapeSelect: HTMLSelectElement;
	private readonly areaLoopInput: HTMLInputElement;
	private readonly areaSnapInput: HTMLInputElement;
	private readonly areaWaitInput: HTMLInputElement;
	private readonly areaWaitMinInput: HTMLInputElement;
	private readonly areaWaitMaxInput: HTMLInputElement;
	private readonly routeNameInput: HTMLInputElement;
	private readonly routeSpreadInput: HTMLInputElement;
	private readonly areaNameInput: HTMLInputElement;
	private readonly areaSpreadInput: HTMLInputElement;
	private readonly areaAvoidInput: HTMLInputElement;
	private readonly areaAvoidDistanceInput: HTMLInputElement;
	private readonly areaPointsListEl: HTMLElement;
	private readonly undoBtn: HTMLButtonElement;
	private readonly redoBtn: HTMLButtonElement;
	private readonly closeAreaBtn: HTMLButtonElement;
	private readonly runAreaBtn: HTMLButtonElement;
	private readonly clearAreaBtn: HTMLButtonElement;
	private readonly stopAllBtn: HTMLButtonElement;
	private readonly statusEl: HTMLElement;
	private readonly snapInput: HTMLInputElement;
	private readonly initiativeSelect: HTMLSelectElement;

	private mode: AutoMoveMode = 'path';
	/** Явный режим рисования: пока выключен, клики по карте идут в Atlas как обычно. */
	private drawArmed = false;
	/** Панель свёрнута в плашку; маршруты и анимации продолжают работать. */
	private collapsed = false;
	private routes: Route[] = [];
	private selectedRouteId: string | null = null;
	private areas: Area[] = [];
	private selectedAreaId: string | null = null;
	private tokens: readonly AtlasTokenHandle[] = [];
	private lastTokensSig = '';
	private lastRoutesSig = '';
	private lastAreasSig = '';
	private lastPointsSig = '';
	private lastAreaPointsSig = '';
	private lastMiniText = '';
	private readonly history = new HistoryStack<SceneSnapshot>(50);
	private readonly routeStatusEls = new Map<string, HTMLElement>();
	private readonly areaStatusEls = new Map<string, HTMLElement>();

	private rectDrag: { start: Point; current: Point } | null = null;
	private cursorWorld: Point | null = null;
	private snap: boolean;
	private statusKey: MessageKey | '' = '';
	/** Сцена Atlas (mapPath), для которой сейчас показаны маршруты и полигон. */
	private sceneKey: string | null = null;
	private sceneInitialized = false;
	private sceneReady = false;
	private sceneSaveTimer: number | null = null;
	private miniPosition: MiniPosition | null = null;
	private stopMiniDrag: (() => void) | null = null;
	private unsubscribe: (() => void) | null = null;
	private refreshTimer: number | null = null;
	private rafLoop: number | null = null;
	private stopRectDrag: (() => void) | null = null;
	private stopPointDrag: (() => void) | null = null;
	private resizeObserver: ResizeObserver | null = null;
	/** Последний найденный Atlas-вью и кэш его контекста (без перебора вкладок каждый кадр). */
	private cachedView: AtlasViewLike | null = null;
	private cachedContext: AtlasMapContext | null = null;
	private cachedContextAt = 0;
	/** Токен, на строку которого сейчас наведён курсор в списке выбора. */
	private hoveredTokenId: string | null = null;
	/** Нужно ли перерисовать SVG на следующем кадре rAF. */
	private svgDirty = true;
	private disposed = false;

	constructor(options: AutoMoveControllerOptions) {
		this.app = options.app;
		this.api = options.api;
		this.host = options.host;
		this.getSettings = options.getSettings;
		this.patchSettings = options.patchSettings;
		this.readScene = options.readScene;
		this.saveScene = options.saveScene;
		this.onClosed = options.onClosed;
		this.engine = new RouteEngine(
			this.api,
			() => this.cachedMapContext(),
			() => this.onEngineChange(),
			() => this.turnGate(),
		);

		const settings = this.getSettings();
		this.snap = settings.snapToGrid === true;
		this.miniPosition = normalizeMiniPosition(settings.miniPosition);

		this.root = make('div', 'aam-root');
		this.root.setAttribute('data-aam-root', 'true');
		// Atlas навешивает `pointer-events: auto` на прямых детей overlay-хоста — гасим на корне,
		// чтобы карта под слоем оставалась живой (панель и плашка включают pointer-events сами).
		this.root.style.pointerEvents = 'none';
		this.svg = svgEl('svg', { class: 'aam-svg' });
		this.panel = make('div', 'aam-panel');

		// Заголовок
		const header = make('div', 'aam-header');
		header.append(makeText('span', 'aam-title', 'plugin.name'));
		this.undoBtn = make('button', 'aam-icon-btn', '↶');
		this.undoBtn.type = 'button';
		setStaticTitle(this.undoBtn, 'common.undo');
		this.undoBtn.addEventListener('click', () => this.undo());
		this.redoBtn = make('button', 'aam-icon-btn', '↷');
		this.redoBtn.type = 'button';
		setStaticTitle(this.redoBtn, 'common.redo');
		this.redoBtn.addEventListener('click', () => this.redo());
		header.append(this.undoBtn, this.redoBtn);
		const collapseBtn = make('button', 'aam-icon-btn', '—');
		collapseBtn.type = 'button';
		setStaticTitle(collapseBtn, 'panel.collapseTitle');
		collapseBtn.addEventListener('click', () => this.collapse());
		header.append(collapseBtn);

		// Вкладки
		const tabs = make('div', 'aam-tabs');
		this.tabPath = makeText('button', 'aam-tab', 'tab.routes');
		this.tabArea = makeText('button', 'aam-tab', 'tab.area');
		this.tabPath.type = 'button';
		this.tabArea.type = 'button';
		this.tabPath.addEventListener('click', () => this.setMode('path'));
		this.tabArea.addEventListener('click', () => this.setMode('area'));
		tabs.append(this.tabPath, this.tabArea);

		// Явный переключатель рисования
		this.drawBtn = make('button', 'aam-btn aam-draw-toggle', t('panel.draw'));
		this.drawBtn.type = 'button';
		setStaticTitle(this.drawBtn, 'panel.drawTitle');
		this.drawBtn.addEventListener('click', () => this.setDrawArmed(!this.drawArmed));

		// Секция «Маршруты»
		this.pathSection = make('div', 'aam-section aam-mode-section');
		const routesHeader = make('div', 'aam-row aam-row-between');
		routesHeader.append(makeText('span', 'aam-label', 'routes.title'));
		this.newRouteBtn = makeText('button', 'aam-link', 'routes.new');
		this.newRouteBtn.type = 'button';
		setStaticTitle(this.newRouteBtn, 'routes.newTitle');
		this.newRouteBtn.addEventListener('click', () => this.addNewRoute());
		routesHeader.append(this.newRouteBtn);
		this.routesListEl = make('div', 'aam-routes');

		this.routeEditorEl = make('div', 'aam-route-editor');
		const routeNameRow = make('div', 'aam-row aam-name-row');
		routeNameRow.append(makeText('span', 'aam-label', 'common.nameLabel'));
		this.routeNameInput = make('input', 'aam-input aam-name-input');
		this.routeNameInput.type = 'text';
		this.routeNameInput.addEventListener('change', () => {
			const route = this.selectedRoute();
			if (!route) return;
			const name = this.routeNameInput.value.trim();
			if (name) route.name = name;
			this.updateUi();
			this.flushSceneSave();
		});
		routeNameRow.append(this.routeNameInput);
		const loopLabel = make('label', 'aam-check');
		this.loopInput = make('input');
		this.loopInput.type = 'checkbox';
		setStaticTitle(this.loopInput, 'routes.loopTitle');
		this.loopInput.addEventListener('change', () => {
			const route = this.selectedRoute();
			if (!route) return;
			route.loop = this.loopInput.checked;
			if (route.loop) route.reverse = false;
			this.updateUi();
		});
		loopLabel.append(this.loopInput, makeText('span', '', 'routes.loop'));

		const reverseLabel = make('label', 'aam-check');
		this.reverseInput = make('input');
		this.reverseInput.type = 'checkbox';
		setStaticTitle(this.reverseInput, 'routes.reverseTitle');
		this.reverseInput.addEventListener('change', () => {
			const route = this.selectedRoute();
			if (!route) return;
			route.reverse = this.reverseInput.checked;
			if (route.reverse) route.loop = false;
			this.updateUi();
		});
		reverseLabel.append(this.reverseInput, makeText('span', '', 'routes.reverse'));

		const routeOptionsRow = make('div', 'aam-row aam-route-options');
		routeOptionsRow.append(loopLabel, reverseLabel);

		// Режим движения: «Скорость N кл/с» или «Шаг раз в N сек»
		const moveRow = make('div', 'aam-row aam-move-row');
		this.modeSelect = make('select', 'aam-select');
		const speedOption = makeText('option', undefined, 'routes.moveSpeedOption');
		speedOption.value = 'speed';
		const stepOption = makeText('option', undefined, 'routes.moveStepOption');
		stepOption.value = 'step';
		this.modeSelect.append(speedOption, stepOption);
		this.modeSelect.value = 'speed';
		setStaticTitle(this.modeSelect, 'routes.moveModeTitle');
		this.modeSelect.addEventListener('change', () => {
			const route = this.selectedRoute();
			if (!route) return;
			route.moveMode = this.modeSelect.value === 'step' ? 'step' : 'speed';
			this.statusKey = '';
			this.updateUi();
		});
		this.modeValueInput = make('input', 'aam-input');
		this.modeValueInput.type = 'number';
		this.modeValueInput.min = '0.1';
		this.modeValueInput.step = '0.5';
		this.modeValueInput.addEventListener('change', () => {
			const route = this.selectedRoute();
			if (!route) return;
			const value = Number(this.modeValueInput.value);
			if (Number.isFinite(value) && value > 0) {
				if (route.moveMode === 'step') route.stepSeconds = value;
				else route.speedCellsPerSec = value;
			}
			this.updateUi();
		});
		this.modeValueUnit = make('span', 'aam-unit', t('units.cellsPerSec'));
		moveRow.append(this.modeSelect, this.modeValueInput, this.modeValueUnit);

		const routeSpreadRow = make('div', 'aam-row aam-move-row');
		const routeSpreadLabel = make('label', 'aam-field');
		routeSpreadLabel.append(makeText('span', '', 'routes.startSpreadLabel'));
		this.routeSpreadInput = make('input', 'aam-input');
		this.routeSpreadInput.type = 'number';
		this.routeSpreadInput.min = '0';
		this.routeSpreadInput.step = '0.5';
		this.routeSpreadInput.addEventListener('change', () => {
			const route = this.selectedRoute();
			if (!route) return;
			const value = Number(this.routeSpreadInput.value);
			route.startSpread = Number.isFinite(value) && value >= 0 ? value : 0;
			this.updateUi();
			this.flushSceneSave();
		});
		routeSpreadLabel.append(this.routeSpreadInput, make('span', 'aam-unit', t('units.seconds')));
		routeSpreadRow.append(routeSpreadLabel);

		this.pathHint = make('div', 'aam-hint', '');
		const pathButtons = make('div', 'aam-buttons');
		this.runPathBtn = make('button', 'aam-btn aam-btn-primary', t('common.start'));
		this.undoPathBtn = makeText('button', 'aam-btn', 'routes.undoPoint');
		this.clearPathBtn = makeText('button', 'aam-btn', 'common.clear');
		for (const button of [this.runPathBtn, this.undoPathBtn, this.clearPathBtn]) button.type = 'button';
		this.runPathBtn.addEventListener('click', () => this.startOrStopSelectedRoute());
		this.undoPathBtn.addEventListener('click', () => {
			const route = this.selectedRoute();
			if (!route || route.points.length === 0 || this.engine.isRunning(route.id)) return;
			this.recordHistory();
			route.points.pop();
			this.updateUi();
			this.flushSceneSave();
		});
		this.clearPathBtn.addEventListener('click', () => {
			const route = this.selectedRoute();
			if (!route || route.points.length === 0 || this.engine.isRunning(route.id)) return;
			this.recordHistory();
			route.points = [];
			this.updateUi();
			this.flushSceneSave();
		});
		pathButtons.append(this.runPathBtn, this.undoPathBtn, this.clearPathBtn);

		const pointsLabel = makeText('div', 'aam-label', 'routes.waitPointsLabel');
		this.pointsListEl = make('div', 'aam-points');
		this.routeEditorEl.append(routeNameRow, routeOptionsRow, moveRow, routeSpreadRow, this.pathHint, pathButtons, pointsLabel, this.pointsListEl);

		// Токены выбранного маршрута
		const routeTokensHeader = make('div', 'aam-row aam-row-between');
		routeTokensHeader.append(makeText('span', 'aam-label', 'routes.tokensLabel'));
		const routeTokensActions = make('div', 'aam-row');
		const allRouteBtn = makeText('button', 'aam-link', 'common.all');
		const noneRouteBtn = makeText('button', 'aam-link', 'common.none');
		allRouteBtn.type = 'button';
		noneRouteBtn.type = 'button';
		allRouteBtn.addEventListener('click', () => {
			const route = this.selectedRoute();
			if (!route) return;
			for (const token of this.tokens) assignToken(this.routes, route.id, token.id);
			this.updateUi();
			this.flushSceneSave();
		});
		noneRouteBtn.addEventListener('click', () => {
			const route = this.selectedRoute();
			if (!route) return;
			route.tokenIds.clear();
			this.updateUi();
			this.flushSceneSave();
		});
		routeTokensActions.append(allRouteBtn, noneRouteBtn);
		routeTokensHeader.append(routeTokensActions);
		this.tokenListEl = make('div', 'aam-tokens');
		this.pathSection.append(routesHeader, this.routesListEl, this.routeEditorEl, routeTokensHeader, this.tokenListEl);

		// Секция «Случайно в области»
		this.areaSection = make('div', 'aam-section aam-mode-section');
		const areasHeader = make('div', 'aam-row aam-row-between');
		areasHeader.append(makeText('span', 'aam-label', 'areas.title'));
		this.newAreaBtn = makeText('button', 'aam-link', 'areas.new');
		this.newAreaBtn.type = 'button';
		setStaticTitle(this.newAreaBtn, 'areas.newTitle');
		this.newAreaBtn.addEventListener('click', () => this.addNewArea());
		areasHeader.append(this.newAreaBtn);
		this.areasListEl = make('div', 'aam-routes');

		this.areaEditorEl = make('div', 'aam-route-editor aam-area-editor');
		const areaNameRow = make('div', 'aam-row aam-name-row');
		areaNameRow.append(makeText('span', 'aam-label', 'common.nameLabel'));
		this.areaNameInput = make('input', 'aam-input aam-name-input');
		this.areaNameInput.type = 'text';
		this.areaNameInput.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			const name = this.areaNameInput.value.trim();
			if (name) area.name = name;
			this.updateUi();
			this.flushSceneSave();
		});
		areaNameRow.append(this.areaNameInput);
		const shapeRow = make('label', 'aam-field');
		shapeRow.append(makeText('span', '', 'areas.shapeLabel'));
		this.areaShapeSelect = make('select', 'aam-select');
		const polygonOption = makeText('option', undefined, 'areas.shapePolygon');
		polygonOption.value = 'polygon';
		const rectOption = makeText('option', undefined, 'areas.shapeRect');
		rectOption.value = 'rect';
		this.areaShapeSelect.append(polygonOption, rectOption);
		this.areaShapeSelect.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			area.shape = this.areaShapeSelect.value === 'rect' ? 'rect' : 'polygon';
			this.endRectDrag();
			this.updateUi();
		});
		shapeRow.append(this.areaShapeSelect);
		this.areaHint = make('div', 'aam-hint', '');

		// Настройки случайного движения выбранной области
		const areaOptions = make('div', 'aam-area-options');
		const areaLoopLabel = make('label', 'aam-check');
		this.areaLoopInput = make('input');
		this.areaLoopInput.type = 'checkbox';
		setStaticTitle(this.areaLoopInput, 'areas.loopTitle');
		this.areaLoopInput.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			area.loop = this.areaLoopInput.checked;
			this.updateUi();
		});
		areaLoopLabel.append(this.areaLoopInput, makeText('span', '', 'areas.loop'));

		const areaSnapLabel = make('label', 'aam-check');
		this.areaSnapInput = make('input');
		this.areaSnapInput.type = 'checkbox';
		setStaticTitle(this.areaSnapInput, 'areas.snapTitle');
		this.areaSnapInput.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			area.snap = this.areaSnapInput.checked;
			this.updateUi();
		});
		areaSnapLabel.append(this.areaSnapInput, makeText('span', '', 'areas.snap'));

		const areaWaitLabel = make('label', 'aam-check');
		this.areaWaitInput = make('input');
		this.areaWaitInput.type = 'checkbox';
		setStaticTitle(this.areaWaitInput, 'areas.waitTitle');
		this.areaWaitInput.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			area.randomWait = this.areaWaitInput.checked;
			this.updateUi();
		});
		areaWaitLabel.append(this.areaWaitInput, makeText('span', '', 'areas.wait'));

		const waitRow = make('div', 'aam-row aam-wait-row');
		waitRow.append(makeText('span', 'aam-unit', 'areas.waitMinUnit'));
		this.areaWaitMinInput = make('input', 'aam-input');
		this.areaWaitMinInput.type = 'number';
		this.areaWaitMinInput.min = '0';
		this.areaWaitMinInput.step = '0.5';
		setStaticTitle(this.areaWaitMinInput, 'areas.waitMinTitle');
		this.areaWaitMinInput.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			const value = Number(this.areaWaitMinInput.value);
			if (Number.isFinite(value) && value >= 0) area.waitMin = value;
			this.updateUi();
		});
		waitRow.append(this.areaWaitMinInput);
		waitRow.append(makeText('span', 'aam-unit', 'areas.waitMaxUnit'));
		this.areaWaitMaxInput = make('input', 'aam-input');
		this.areaWaitMaxInput.type = 'number';
		this.areaWaitMaxInput.min = '0';
		this.areaWaitMaxInput.step = '0.5';
		setStaticTitle(this.areaWaitMaxInput, 'areas.waitMaxTitle');
		this.areaWaitMaxInput.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			const value = Number(this.areaWaitMaxInput.value);
			if (Number.isFinite(value) && value >= 0) area.waitMax = value;
			this.updateUi();
		});
		waitRow.append(this.areaWaitMaxInput, make('span', 'aam-unit', t('units.seconds')));
		areaOptions.append(areaLoopLabel, areaSnapLabel, areaWaitLabel, waitRow);

		const areaExtraRow = make('div', 'aam-row aam-token-options');
		const areaSpreadLabel = make('label', 'aam-field');
		areaSpreadLabel.append(makeText('span', '', 'areas.startSpreadLabel'));
		this.areaSpreadInput = make('input', 'aam-input');
		this.areaSpreadInput.type = 'number';
		this.areaSpreadInput.min = '0';
		this.areaSpreadInput.step = '0.5';
		this.areaSpreadInput.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			const value = Number(this.areaSpreadInput.value);
			area.startSpread = Number.isFinite(value) && value >= 0 ? value : 0;
			this.updateUi();
			this.flushSceneSave();
		});
		areaSpreadLabel.append(this.areaSpreadInput, make('span', 'aam-unit', t('units.seconds')));

		const areaAvoidLabel = make('label', 'aam-check');
		this.areaAvoidInput = make('input');
		this.areaAvoidInput.type = 'checkbox';
		this.areaAvoidInput.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			area.avoidOtherTokens = this.areaAvoidInput.checked;
			this.updateUi();
			this.flushSceneSave();
		});
		areaAvoidLabel.append(this.areaAvoidInput, makeText('span', '', 'areas.avoidOthers'));

		const areaAvoidDistanceLabel = make('label', 'aam-field');
		areaAvoidDistanceLabel.append(makeText('span', '', 'areas.avoidDistanceLabel'));
		this.areaAvoidDistanceInput = make('input', 'aam-input');
		this.areaAvoidDistanceInput.type = 'number';
		this.areaAvoidDistanceInput.min = '0';
		this.areaAvoidDistanceInput.step = '0.5';
		setStaticTitle(this.areaAvoidDistanceInput, 'areas.avoidDistanceTitle');
		this.areaAvoidDistanceInput.addEventListener('change', () => {
			const area = this.selectedArea();
			if (!area) return;
			const value = Number(this.areaAvoidDistanceInput.value);
			area.avoidDistanceCells = Number.isFinite(value) && value >= 0 ? value : 1;
			this.updateUi();
			this.flushSceneSave();
		});
		areaAvoidDistanceLabel.append(this.areaAvoidDistanceInput);
		areaExtraRow.append(areaSpreadLabel, areaAvoidLabel, areaAvoidDistanceLabel);
		areaOptions.append(areaExtraRow);

		const areaButtons = make('div', 'aam-buttons');
		this.closeAreaBtn = makeText('button', 'aam-btn', 'areas.close');
		this.runAreaBtn = make('button', 'aam-btn aam-btn-primary', t('areas.run'));
		this.clearAreaBtn = makeText('button', 'aam-btn', 'common.clear');
		for (const button of [this.closeAreaBtn, this.runAreaBtn, this.clearAreaBtn]) button.type = 'button';
		this.closeAreaBtn.addEventListener('click', () => this.closePolygon());
		this.runAreaBtn.addEventListener('click', () => this.startAreaMotion());
		this.clearAreaBtn.addEventListener('click', () => {
			const area = this.selectedArea();
			if (!area) return;
			this.recordHistory();
			area.points = [];
			area.closed = false;
			this.endRectDrag();
			this.updateUi();
			this.flushSceneSave();
		});
		areaButtons.append(this.closeAreaBtn, this.runAreaBtn, this.clearAreaBtn);

		const areaTokensHeader = make('div', 'aam-row aam-row-between');
		areaTokensHeader.append(makeText('span', 'aam-label', 'areas.tokensLabel'));
		const areaTokensActions = make('div', 'aam-row');
		const allAreaBtn = makeText('button', 'aam-link', 'common.all');
		const noneAreaBtn = makeText('button', 'aam-link', 'common.none');
		allAreaBtn.type = 'button';
		noneAreaBtn.type = 'button';
		allAreaBtn.addEventListener('click', () => {
			const area = this.selectedArea();
			if (!area) return;
			for (const token of this.tokens) assignAreaToken(this.areas, area.id, token.id);
			this.updateUi();
			this.flushSceneSave();
		});
		noneAreaBtn.addEventListener('click', () => {
			const area = this.selectedArea();
			if (!area) return;
			area.tokenIds.clear();
			this.updateUi();
			this.flushSceneSave();
		});
		areaTokensActions.append(allAreaBtn, noneAreaBtn);
		areaTokensHeader.append(areaTokensActions);
		const areaPointsLabel = makeText('div', 'aam-label', 'areas.verticesLabel');
		this.areaPointsListEl = make('div', 'aam-points');
		this.areaTokenListEl = make('div', 'aam-tokens');
		this.areaEditorEl.append(areaNameRow, shapeRow, this.areaHint, areaOptions, areaButtons, areaPointsLabel, this.areaPointsListEl, areaTokensHeader, this.areaTokenListEl);
		this.areaSection.append(areasHeader, this.areasListEl, this.areaEditorEl);

		// Общие настройки
		const settingsRow = make('div', 'aam-row aam-settings');
		const snapLabel = make('label', 'aam-check');
		this.snapInput = make('input');
		this.snapInput.type = 'checkbox';
		this.snapInput.checked = this.snap;
		this.snapInput.addEventListener('change', () => {
			this.snap = this.snapInput.checked;
			this.patchSettings({ snapToGrid: this.snap });
		});
		snapLabel.append(this.snapInput, makeText('span', '', 'common.snapToGrid'));
		settingsRow.append(snapLabel);

		// Поведение при включённом пошаговом режиме Atlas (инициативе)
		const initiativeRow = make('div', 'aam-row aam-initiative');
		initiativeRow.append(makeText('span', 'aam-label', 'common.initiativeLabel'));
		this.initiativeSelect = make('select', 'aam-select');
		setStaticTitle(this.initiativeSelect, 'common.initiativeTitle');
		const continueOption = makeText('option', undefined, 'common.initiativeContinue');
		continueOption.value = 'continue';
		const stopOption = makeText('option', undefined, 'common.initiativeStop');
		stopOption.value = 'stop';
		const initiativeStepOption = makeText('option', undefined, 'common.initiativeStep');
		initiativeStepOption.value = 'step';
		this.initiativeSelect.append(continueOption, stopOption, initiativeStepOption);
		this.initiativeSelect.value = this.initiativeMode();
		this.initiativeSelect.addEventListener('change', () => {
			const value = this.initiativeSelect.value;
			const mode: InitiativeMode = value === 'stop' ? 'stop' : value === 'step' ? 'step' : 'continue';
			this.patchSettings({ initiativeMode: mode });
			this.statusKey = '';
			this.updateUi();
		});
		initiativeRow.append(this.initiativeSelect);

		// Статус и остановка всего
		const footer = make('div', 'aam-footer');
		this.statusEl = make('div', 'aam-status', '');
		this.stopAllBtn = makeText('button', 'aam-btn aam-btn-danger', 'common.stopAll');
		this.stopAllBtn.type = 'button';
		this.stopAllBtn.addEventListener('click', () => this.engine.stopAll());
		footer.append(this.statusEl, this.stopAllBtn);

		this.panel.append(header, tabs, this.drawBtn, this.pathSection, this.areaSection, settingsRow, initiativeRow, footer);

		// Плашка свёрнутой панели (перетаскивается мышью, позиция сохраняется)
		this.miniBtn = make('button', 'aam-mini', t('common.mini'));
		this.miniBtn.type = 'button';
		setStaticTitle(this.miniBtn, 'common.miniTitle');
		this.miniBtn.addEventListener('pointerdown', this.onMiniPointerDown);

		this.root.append(this.svg, this.panel, this.miniBtn);
		this.host.el.append(this.root);
		this.applyMiniPosition(this.miniPosition);
		if (typeof ResizeObserver !== 'undefined') {
			this.resizeObserver = new ResizeObserver(() => {
				this.invalidateMapContext();
				this.svgDirty = true;
				this.applyMiniPosition(this.miniPosition);
			});
			this.resizeObserver.observe(this.root);
		}

		this.svg.addEventListener('pointerdown', this.onSvgPointerDown);
		window.addEventListener('pointerdown', this.onPointerDown, true);
		window.addEventListener('pointermove', this.onPointerMove, true);
		window.addEventListener('dblclick', this.onDblClick, true);
		window.addEventListener('keydown', this.onKeyDown, true);
		window.addEventListener('wheel', this.onWheel, true);

		try {
			this.unsubscribe = this.api.tokens.onChange(() => this.onTokensChanged());
		} catch (error) {
			console.warn('[atlas-auto-move] tokens.onChange недоступен:', error);
		}

		this.refreshTokens();
		this.startLoop();
	}

	/** Открывает панель; из контекстного меню — с новым маршрутом для выбранных токенов или новой областью. */
	openWith(tokenIds?: readonly string[], mode?: AutoMoveMode): void {
		this.expand();
		if (mode === 'path' || mode === 'area') this.mode = mode;
		if (tokenIds && tokenIds.length > 0) {
			if (this.mode === 'area') {
				const area = addArea(this.areas, tokenIds);
				this.selectedAreaId = area.id;
			} else {
				const route = addRoute(this.routes, tokenIds, this.routeDefaults());
				this.selectedRouteId = route.id;
			}
		}
		this.statusKey = '';
		this.refreshTokens();
		if (tokenIds && tokenIds.length > 0) this.flushSceneSave();
	}

	expand(): void {
		if (this.disposed || !this.collapsed) return;
		this.collapsed = false;
		this.root.classList.remove('aam-collapsed');
		this.updateUi();
	}

	collapse(): void {
		if (this.disposed || this.collapsed) return;
		this.collapsed = true;
		this.drawArmed = false;
		this.cursorWorld = null;
		this.hoveredTokenId = null;
		this.endRectDrag();
		this.root.classList.add('aam-collapsed');
		this.applyMiniPosition(this.miniPosition);
		this.updateUi();
	}

	/** Элемент overlay-хоста Atlas, в котором размещена панель. */
	hostElement(): HTMLElement {
		return this.host.el;
	}

	/** Обновляет подписи панели после смены языка интерфейса, не прерывая движение. */
	refreshLanguage(): void {
		if (this.disposed) return;
		for (const el of Array.from(this.root.querySelectorAll<HTMLElement>('[data-aam-i18n]'))) {
			const key = el.getAttribute('data-aam-i18n');
			if (key) el.textContent = t(key as MessageKey);
		}
		for (const el of Array.from(this.root.querySelectorAll<HTMLElement>('[data-aam-i18n-title]'))) {
			const key = el.getAttribute('data-aam-i18n-title');
			if (key) el.title = t(key as MessageKey);
		}
		this.lastRoutesSig = '';
		this.lastAreasSig = '';
		this.lastPointsSig = '';
		this.lastAreaPointsSig = '';
		this.lastTokensSig = '';
		this.lastMiniText = '';
		this.updateUi();
	}

	/** Меняет позицию свёрнутой плашки (null — вернуть справа сверху). */
	setMiniPosition(position: MiniPosition | null): void {
		this.miniPosition = normalizeMiniPosition(position);
		this.applyMiniPosition(this.miniPosition);
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		if (this.rafLoop !== null) {
			window.cancelAnimationFrame(this.rafLoop);
			this.rafLoop = null;
		}
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
		this.flushSceneSave();
		this.stopMiniDrag?.();
		this.engine.dispose();
		try {
			this.unsubscribe?.();
		} catch {
			/* ignore */
		}
		this.unsubscribe = null;
		this.endPointDrag();
		this.endRectDrag();
		this.resizeObserver?.disconnect();
		this.resizeObserver = null;
		window.removeEventListener('pointerdown', this.onPointerDown, true);
		window.removeEventListener('pointermove', this.onPointerMove, true);
		window.removeEventListener('dblclick', this.onDblClick, true);
		window.removeEventListener('keydown', this.onKeyDown, true);
		window.removeEventListener('wheel', this.onWheel, true);
		this.root.remove();
		this.onClosed();
	}

	// ---- Сцены и позиция свёрнутой плашки ----

	private currentAtlasView(): AtlasViewLike | null {
		if (this.cachedView && (!this.cachedView.containerEl || this.cachedView.containerEl.isConnected)) {
			return this.cachedView;
		}
		const view = findAtlasView(this.app, this.host.el);
		this.cachedView = view;
		this.invalidateMapContext();
		return view;
	}

	/** Кэшированный контекст карты; пересоздаётся по истечении TTL или после явного сброса. */
	private cachedMapContext(maxAgeMs = 1000): AtlasMapContext | null {
		const now = performance.now();
		if (this.cachedContext && now - this.cachedContextAt < maxAgeMs) return this.cachedContext;
		const ctx = getMapContextForView(this.currentAtlasView());
		this.cachedContext = ctx;
		this.cachedContextAt = now;
		if (!ctx) this.cachedView = null;
		return ctx;
	}

	private invalidateMapContext(): void {
		this.cachedContext = null;
		this.cachedContextAt = 0;
	}

	private currentSceneKey(): string | null {
		try {
			const view = this.currentAtlasView();
			return view ? atlasViewSceneKey(view) : null;
		} catch {
			return null;
		}
	}

	/** Читает сцену по ключу, а для уровня без своей записи — старую общую запись по mapPath. */
	private readSceneData(key: string): unknown {
		const exact = this.readScene(key);
		if (exact !== null && exact !== undefined) return exact;
		const hash = key.lastIndexOf('#');
		if (hash > 0) return this.readScene(key.slice(0, hash));
		return exact;
	}

	private syncScene(): boolean {
		const nextKey = this.currentSceneKey();
		if (this.sceneInitialized && nextKey === this.sceneKey) return false;
		const hadPrevious = this.sceneInitialized;
		const previousKey = this.sceneKey;
		this.sceneInitialized = true;
		this.invalidateMapContext();
		// Сначала сохраняем предыдущую сцену, пока её данные ещё актуальны.
		if (hadPrevious && previousKey !== null && this.sceneReady) this.saveSceneNow(previousKey, true);
		// Ключ и готовность переключаем до остановки движка: события place/onChange,
		// вызванные остановкой, не должны затеять повторную загрузку или сохранение.
		this.sceneKey = nextKey;
		this.sceneReady = false;
		if (this.engine.isRunning()) this.engine.stopAll();
		this.loadSceneFor(nextKey);
		return true;
	}

	private loadSceneFor(key: string | null): void {
		this.sceneReady = false;
		this.routes = [];
		this.selectedRouteId = null;
		this.areas = [];
		this.selectedAreaId = null;
		if (key !== null) {
			const raw = this.readSceneData(key);
			if (raw !== null && raw !== undefined) {
				const stored = restoreScene(raw);
				if (stored.routes.length > 0) {
					this.routes = stored.routes;
					this.selectedRouteId = this.routes[0]?.id ?? null;
				}
				if (stored.areas.length > 0) {
					this.areas = stored.areas;
					this.selectedAreaId = this.areas[0]?.id ?? null;
				}
			}
		}
		if (this.routes.length === 0) {
			const route = addRoute(this.routes, [], this.routeDefaults());
			this.selectedRouteId = route.id;
		}
		if (this.areas.length === 0) {
			const area = addArea(this.areas);
			this.selectedAreaId = area.id;
		}
		this.sceneReady = true;
		this.lastRoutesSig = '';
		this.lastAreasSig = '';
		this.lastPointsSig = '';
		this.lastAreaPointsSig = '';
		this.lastTokensSig = '';
		this.history.clear();
		this.statusKey = '';
		this.drawArmed = false;
		this.cursorWorld = null;
		this.endPointDrag();
		this.endRectDrag();
	}

	private scheduleSceneSave(): void {
		if (!this.sceneReady || this.sceneKey === null) return;
		if (this.sceneSaveTimer !== null) window.clearTimeout(this.sceneSaveTimer);
		this.sceneSaveTimer = window.setTimeout(() => {
			this.sceneSaveTimer = null;
			this.saveSceneNow(this.sceneKey, false);
		}, 200);
	}

	/** Откладывает/сохраняет сцену; `immediate` — записать сразу, без задержки. */
	private saveSceneNow(key: string | null = this.sceneKey, immediate = false): void {
		if (key === null || !this.sceneReady) return;
		this.saveScene(key, serializeScene(this.routes, this.areas), immediate);
	}

	/** Немедленно сохраняет текущую сцену (для важных изменений и закрытия). */
	private flushSceneSave(): void {
		if (this.sceneSaveTimer !== null) {
			window.clearTimeout(this.sceneSaveTimer);
			this.sceneSaveTimer = null;
		}
		this.saveSceneNow(undefined, true);
	}

	// ---- История рисования ----

	private snapshot(): SceneSnapshot {
		return {
			scene: serializeScene(this.routes, this.areas),
			selectedRouteId: this.selectedRouteId,
			selectedAreaId: this.selectedAreaId,
			mode: this.mode,
		};
	}

	private recordHistory(): void {
		if (this.engine.isRunning()) return;
		this.history.push(JSON.parse(JSON.stringify(this.snapshot())) as SceneSnapshot);
	}

	private applySnapshot(data: SceneSnapshot): void {
		const restored = restoreScene(JSON.parse(JSON.stringify(data.scene)));
		this.endPointDrag();
		this.endRectDrag();
		this.routes = restored.routes;
		this.areas = restored.areas;
		if (this.routes.length === 0) this.routes.push(addRoute(this.routes, [], this.routeDefaults()));
		if (this.areas.length === 0) this.areas.push(addArea(this.areas));
		this.selectedRouteId = data.selectedRouteId && this.routes.some((route) => route.id === data.selectedRouteId)
			? data.selectedRouteId
			: (this.routes[0]?.id ?? null);
		this.selectedAreaId = data.selectedAreaId && this.areas.some((area) => area.id === data.selectedAreaId)
			? data.selectedAreaId
			: (this.areas[0]?.id ?? null);
		this.mode = data.mode;
		this.lastRoutesSig = '';
		this.lastAreasSig = '';
		this.lastPointsSig = '';
		this.lastAreaPointsSig = '';
		this.lastTokensSig = '';
		this.statusKey = '';
		this.updateUi();
		this.flushSceneSave();
	}

	private undo(): void {
		if (this.disposed || this.engine.isRunning()) return;
		const previous = this.history.undo(JSON.parse(JSON.stringify(this.snapshot())) as SceneSnapshot);
		if (previous) this.applySnapshot(previous);
	}

	private redo(): void {
		if (this.disposed || this.engine.isRunning()) return;
		const next = this.history.redo(JSON.parse(JSON.stringify(this.snapshot())) as SceneSnapshot);
		if (next) this.applySnapshot(next);
	}

	private duplicateRouteById(id: string): void {
		if (this.engine.isRunning()) return;
		this.recordHistory();
		const copy = duplicateRoute(this.routes, id, t('common.copySuffix'));
		if (!copy) return;
		this.selectedRouteId = copy.id;
		this.mode = 'path';
		this.statusKey = '';
		this.lastRoutesSig = '';
		this.updateUi();
		this.flushSceneSave();
	}

	private duplicateAreaById(id: string): void {
		if (this.engine.isRunning()) return;
		this.recordHistory();
		const copy = duplicateArea(this.areas, id, t('common.copySuffix'));
		if (!copy) return;
		this.selectedAreaId = copy.id;
		this.mode = 'area';
		this.statusKey = '';
		this.lastAreasSig = '';
		this.updateUi();
		this.flushSceneSave();
	}

	// ---- Перетаскивание точек и вершин мышью ----

	private onSvgPointerDown = (event: PointerEvent): void => {
		if (this.disposed || this.collapsed || event.button !== 0) return;
		const target = event.target as Element | null;
		const handle = target && typeof target.closest === 'function' ? target.closest('[data-aam-handle]') : null;
		if (!handle) return;
		const kind = handle.getAttribute('data-aam-handle');
		const index = Number(handle.getAttribute('data-aam-index'));
		if ((kind !== 'route' && kind !== 'area') || !Number.isInteger(index)) return;
		event.preventDefault();
		event.stopPropagation();
		this.beginPointDrag(kind, index);
	};

	private beginPointDrag(kind: 'route' | 'area', index: number): void {
		this.endPointDrag();
		const before = JSON.parse(JSON.stringify(this.snapshot())) as SceneSnapshot;
		let recorded = false;
		const onMove = (event: PointerEvent): void => {
			const hit = this.worldAt(event);
			if (!hit) return;
			const world = this.snap ? snapWorldPoint(hit.ctx, hit.world) : hit.world;
			const point = kind === 'route' ? this.selectedRoute()?.points[index] : this.selectedArea()?.points[index];
			if (!point || (point.x === world.x && point.y === world.y)) return;
			if (!recorded) {
				this.history.push(before);
				recorded = true;
			}
			point.x = world.x;
			point.y = world.y;
			this.svgDirty = true;
		};
		const finish = (): void => {
			this.endPointDrag();
			if (!recorded) return;
			this.lastPointsSig = '';
			this.lastAreaPointsSig = '';
			this.statusKey = '';
			this.updateUi();
			this.flushSceneSave();
		};
		window.addEventListener('pointermove', onMove, true);
		window.addEventListener('pointerup', finish, true);
		window.addEventListener('pointercancel', finish, true);
		this.stopPointDrag = () => {
			window.removeEventListener('pointermove', onMove, true);
			window.removeEventListener('pointerup', finish, true);
			window.removeEventListener('pointercancel', finish, true);
			this.stopPointDrag = null;
		};
	}

	private endPointDrag(): void {
		this.stopPointDrag?.();
		this.stopPointDrag = null;
	}

	// ---- Список вершин области ----

	private areaPointsSig(): string {
		const area = this.selectedArea();
		if (!area) return '';
		return `${area.id}|${area.points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(';')}`;
	}

	private renderAreaPointsList(): void {
		const area = this.selectedArea();
		const rows: HTMLElement[] = [];
		if (!area || area.points.length === 0) {
			if (area) rows.push(make('div', 'aam-empty', t('areas.noPointsYet')));
		} else {
			area.points.forEach((_point, index) => {
				const row = make('div', 'aam-point-row');
				row.append(make('span', 'aam-point-num', `#${index + 1}`));
				const insert = make('button', 'aam-icon-btn', '＋');
				insert.type = 'button';
				insert.title = t('areas.insertVertexTitle');
				insert.addEventListener('click', () => {
					const current = this.selectedArea();
					if (!current) return;
					this.recordHistory();
					insertAreaPoint(current, index, insertionPoint(current.points, index, this.cellSize()));
					this.statusKey = '';
					this.updateUi();
					this.flushSceneSave();
				});
				const remove = make('button', 'aam-icon-btn', '×');
				remove.type = 'button';
				remove.title = t('areas.deleteVertexTitle');
				remove.addEventListener('click', () => {
					const current = this.selectedArea();
					if (!current) return;
					this.recordHistory();
					deleteAreaPoint(current, index);
					this.statusKey = '';
					this.updateUi();
					this.flushSceneSave();
				});
				row.append(insert, remove);
				rows.push(row);
			});
		}
		this.areaPointsListEl.replaceChildren(...rows);
	}

	// ---- Индивидуальные настройки токенов ----

	private makeTokenSettingsInputs(settings: TokenMoveSettingsMap | undefined, tokenId: string): HTMLElement {
		const box = make('span', 'aam-token-settings');
		const current = getTokenMoveSettings(settings, tokenId);
		const delay = make('input', 'aam-input aam-token-delay');
		delay.type = 'number';
		delay.min = '0';
		delay.step = '0.5';
		delay.value = String(current.startDelay);
		delay.title = t('tokens.startDelayTitle');
		delay.addEventListener('change', () => {
			if (!settings) return;
			setTokenMoveSettings(settings, tokenId, { startDelay: sanitizeStartDelay(Number(delay.value)) });
			delay.value = String(getTokenMoveSettings(settings, tokenId).startDelay);
			this.flushSceneSave();
		});
		const speed = make('input', 'aam-input aam-token-speed');
		speed.type = 'number';
		speed.min = '0.1';
		speed.step = '0.1';
		speed.value = String(current.speedFactor);
		speed.title = t('tokens.speedFactorTitle');
		speed.addEventListener('change', () => {
			if (!settings) return;
			setTokenMoveSettings(settings, tokenId, { speedFactor: sanitizeSpeedFactor(Number(speed.value)) });
			speed.value = String(getTokenMoveSettings(settings, tokenId).speedFactor);
			this.flushSceneSave();
		});
		box.append(delay, speed);
		return box;
	}

	private onMiniPointerDown = (event: PointerEvent): void => {
		if (event.button !== 0) return;
		event.preventDefault();
		event.stopPropagation();
		this.stopMiniDrag?.();
		const rootRect = this.root.getBoundingClientRect();
		const btnRect = this.miniBtn.getBoundingClientRect();
		const startLeft = btnRect.left - rootRect.left;
		const startTop = btnRect.top - rootRect.top;
		const startX = event.clientX;
		const startY = event.clientY;
		let moved = false;
		let last: MiniPosition = { left: startLeft, top: startTop };
		this.miniBtn.classList.add('is-dragging');
		const onMove = (ev: PointerEvent): void => {
			const dx = ev.clientX - startX;
			const dy = ev.clientY - startY;
			if (!moved && Math.hypot(dx, dy) < 4) return;
			moved = true;
			last = this.clampMiniPosition({ left: startLeft + dx, top: startTop + dy });
			this.miniPosition = last;
			this.applyMiniPosition(last);
		};
		const onUp = (): void => {
			this.stopMiniDrag?.();
			this.miniBtn.classList.remove('is-dragging');
			if (moved) {
				this.miniPosition = last;
				this.patchSettings({ miniPosition: last });
			} else {
				this.expand();
			}
		};
		window.addEventListener('pointermove', onMove, true);
		window.addEventListener('pointerup', onUp, true);
		window.addEventListener('pointercancel', onUp, true);
		this.stopMiniDrag = () => {
			window.removeEventListener('pointermove', onMove, true);
			window.removeEventListener('pointerup', onUp, true);
			window.removeEventListener('pointercancel', onUp, true);
			this.stopMiniDrag = null;
		};
	};

	private applyMiniPosition(position: MiniPosition | null): void {
		if (!position) {
			this.miniBtn.style.left = '';
			this.miniBtn.style.top = '';
			this.miniBtn.style.right = '';
			return;
		}
		const clamped = this.clampMiniPosition(position);
		this.miniBtn.style.left = `${clamped.left}px`;
		this.miniBtn.style.top = `${clamped.top}px`;
		this.miniBtn.style.right = 'auto';
	}

	private clampMiniPosition(position: MiniPosition): MiniPosition {
		const rootRect = this.root.getBoundingClientRect();
		const width = this.miniBtn.offsetWidth || 140;
		const height = this.miniBtn.offsetHeight || 30;
		const maxLeft = Math.max(4, rootRect.width - width - 4);
		const maxTop = Math.max(4, rootRect.height - height - 4);
		return {
			left: Math.min(Math.max(4, position.left), maxLeft),
			top: Math.min(Math.max(4, position.top), maxTop),
		};
	}

	// ---- Состояние и маршруты ----

	private cellSize(): number {
		try {
			const size = this.api.tokens.cellSize();
			if (typeof size === 'number' && size > 0) return size;
		} catch {
			/* ignore */
		}
		return 70;
	}

	private safeList(): readonly AtlasTokenHandle[] {
		try {
			return this.api.tokens.list();
		} catch {
			return [];
		}
	}

	private selectedRoute(): Route | null {
		return this.routes.find((route) => route.id === this.selectedRouteId) ?? null;
	}

	private selectedArea(): Area | null {
		return this.areas.find((area) => area.id === this.selectedAreaId) ?? null;
	}

	private routeDefaults(): { speedCellsPerSec: number; stepSeconds: number } {
		const settings = this.getSettings();
		return {
			speedCellsPerSec: Number.isFinite(settings.speedCellsPerSec) && settings.speedCellsPerSec > 0 ? settings.speedCellsPerSec : 6,
			stepSeconds: Number.isFinite(settings.stepSeconds) && settings.stepSeconds > 0 ? settings.stepSeconds : 1,
		};
	}

	private setMode(mode: AutoMoveMode): void {
		if (this.mode === mode) return;
		this.mode = mode;
		this.drawArmed = false;
		this.cursorWorld = null;
		this.endRectDrag();
		this.statusKey = '';
		this.updateUi();
	}

	private setDrawArmed(armed: boolean): void {
		if (this.disposed) return;
		if (armed && this.mode === 'path' && !this.selectedRoute()) {
			const route = addRoute(this.routes, [], this.routeDefaults());
			this.selectedRouteId = route.id;
		}
		if (armed && this.mode === 'area' && !this.selectedArea()) {
			const area = addArea(this.areas);
			this.selectedAreaId = area.id;
		}
		if (this.drawArmed === armed) return;
		this.drawArmed = armed;
		this.cursorWorld = null;
		this.endRectDrag();
		this.statusKey = '';
		this.updateUi();
	}

	private setStatus(key: MessageKey): void {
		this.statusKey = key;
		this.updateUi();
	}

	private addNewRoute(tokenIds?: readonly string[]): void {
		const route = addRoute(this.routes, tokenIds ?? [], this.routeDefaults());
		this.selectedRouteId = route.id;
		this.mode = 'path';
		this.statusKey = '';
		this.updateUi();
	}

	private selectRoute(id: string): void {
		if (this.selectedRouteId === id) return;
		this.selectedRouteId = id;
		this.cursorWorld = null;
		this.statusKey = '';
		this.updateUi();
	}

	private deleteRoute(id: string): void {
		if (this.engine.isRunning(id)) this.engine.stop(id);
		removeRoute(this.routes, id);
		if (this.selectedRouteId === id) {
			this.selectedRouteId = this.routes[0]?.id ?? null;
		}
		this.statusKey = '';
		this.updateUi();
		this.flushSceneSave();
	}

	private addNewArea(tokenIds?: readonly string[]): void {
		const area = addArea(this.areas, tokenIds ?? []);
		this.selectedAreaId = area.id;
		this.mode = 'area';
		this.statusKey = '';
		this.updateUi();
	}

	private selectArea(id: string): void {
		if (this.selectedAreaId === id) return;
		this.selectedAreaId = id;
		this.cursorWorld = null;
		this.endRectDrag();
		this.statusKey = '';
		this.updateUi();
	}

	private deleteArea(id: string): void {
		if (this.engine.isRunning(id)) this.engine.stop(id);
		removeArea(this.areas, id);
		if (this.selectedAreaId === id) {
			this.selectedAreaId = this.areas[0]?.id ?? null;
		}
		this.endRectDrag();
		this.statusKey = '';
		this.updateUi();
		this.flushSceneSave();
	}

	private onEngineChange(): void {
		if (this.disposed) return;
		this.updateUi();
		// Старт/остановка/завершение прогона — важное изменение, сохраняем сразу.
		this.flushSceneSave();
		if (!this.engine.isRunning() && this.sceneReady) this.refreshTokens();
	}

	// ---- Пошаговый режим Atlas (инициатива) ----

	private initiativeMode(): InitiativeMode {
		const mode = this.getSettings().initiativeMode;
		return mode === 'stop' || mode === 'step' ? mode : 'continue';
	}

	/**
	 * Гейт движения по инициативе Atlas. Вне активной инициативы — null (движение как обычно).
	 * Вариант «Остановить всё» — stopAll; вариант «Двигаться в свой ход» — пропускает только
	 * токены участников, у которых сейчас ход (в бою по сторонам — токены активной стороны).
	 */
	private turnGate(): TurnGate | null {
		const view = this.currentAtlasView();
		if (!view) return null;
		let state: AtlasStoreStateLike | null = null;
		try {
			state = view.store?.getState?.() ?? null;
		} catch {
			state = null;
		}
		const initiative = readInitiative(state);
		if (!initiative || initiative.isActive !== true) return null;
		const mode = this.initiativeMode();
		if (mode === 'stop') {
			return { active: true, tokenIds: new Set(), stopAll: true };
		}
		const round = typeof initiative.round === 'number' ? initiative.round : 0;
		const turnKey = (activeIds: ReadonlySet<string>): string | null => {
			if (activeIds.size === 0) return null;
			return `${round}|${[...activeIds].sort().join(',')}`;
		};
		const tokenIds = new Set<string>();
		const entries = Array.isArray(initiative.entries) ? initiative.entries : [];
		const sides = initiative.sides && typeof initiative.sides === 'object' ? initiative.sides : null;
		if (sides) {
			const activeSides = new Set(activeSideIds(sides, round));
			if (activeSides.size > 0) {
				for (const entry of entries) {
					if (!entry || entry.sitsOut === true || entry.delayed === true) continue;
					const tokenId = entry.tokenId;
					if (typeof tokenId !== 'string' || tokenId === '') continue;
					const side = readTokenSide(state, tokenId);
					if (side !== null && activeSides.has(side)) tokenIds.add(tokenId);
				}
			}
			return {
				active: true,
				tokenIds,
				stopAll: false,
				oneStepPerTurn: mode === 'step',
				turnKey: turnKey(tokenIds),
			};
		}
		for (const entry of entries) {
			if (!entry || entry.isActive !== true || entry.delayed === true) continue;
			const tokenId = entry.tokenId;
			if (typeof tokenId === 'string' && tokenId !== '') tokenIds.add(tokenId);
		}
		return {
			active: true,
			tokenIds,
			stopAll: false,
			oneStepPerTurn: mode === 'step',
			turnKey: turnKey(tokenIds),
		};
	}

	// ---- Токены ----

	private refreshTokens(): void {
		this.syncScene();
		this.invalidateMapContext();
		const list = this.safeList();
		this.tokens = list;
		// Привязки токенов не чистим по текущему списку карты: при открытии сцены он может быть
		// ещё пустым или неполным (другой уровень/не догрузился), и сохранённые привязки потерялись бы.
		this.updateUi();
	}

	private onTokensChanged(): void {
		if (this.disposed) return;
		// Смена сцены обрабатывается всегда, в том числе во время движения.
		if (this.syncScene()) {
			if (this.refreshTimer !== null) {
				window.clearTimeout(this.refreshTimer);
				this.refreshTimer = null;
			}
			this.refreshTokens();
			return;
		}
		if (this.engine.isRunning()) return;
		if (this.refreshTimer !== null) return;
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			if (this.disposed || this.engine.isRunning()) return;
			this.refreshTokens();
		}, 250);
	}

	// ---- Рисование на карте ----

	private get isDrawing(): boolean {
		return this.drawArmed && !this.collapsed && !this.disposed;
	}

	private worldAt(event: { clientX: number; clientY: number }): { ctx: AtlasMapContext; world: Point } | null {
		const ctx = this.cachedMapContext();
		if (!ctx) return null;
		return { ctx, world: clientToWorld(ctx, event.clientX, event.clientY) };
	}

	/** Событие над canvas карты (а не над панелью или UI Atlas). */
	private canvasHit(event: { target: EventTarget | null; clientX: number; clientY: number }): { ctx: AtlasMapContext; world: Point } | null {
		if (!this.isDrawing) return null;
		const ctx = this.cachedMapContext();
		if (!ctx || event.target !== ctx.canvas) return null;
		return { ctx, world: clientToWorld(ctx, event.clientX, event.clientY) };
	}

	private onPointerDown = (event: PointerEvent): void => {
		if (!this.isDrawing || event.button !== 0) return;
		const hit = this.canvasHit(event);
		if (!hit) return;
		event.preventDefault();
		event.stopPropagation();
		let world = hit.world;
		if (this.snap) world = snapWorldPoint(hit.ctx, world);
		if (this.mode === 'path') {
			const route = this.selectedRoute();
			if (!route || event.detail >= 2) return;
			this.recordHistory();
			route.points.push(world);
			this.statusKey = '';
			this.updateUi();
			this.flushSceneSave();
			return;
		}
		const area = this.selectedArea();
		if (!area) return;
		if (area.shape === 'rect') {
			this.beginRectDrag(world);
			return;
		}
		if (event.detail >= 2) {
			this.closePolygon();
			return;
		}
		this.recordHistory();
		if (area.closed) {
			area.points = [];
			area.closed = false;
		}
		area.points.push(world);
		this.statusKey = '';
		this.updateUi();
		this.flushSceneSave();
	};

	private onWheel = (): void => {
		if (this.disposed || this.collapsed) return;
		this.svgDirty = true;
	};

	private onPointerMove = (event: PointerEvent): void => {
		if (!this.isDrawing) {
			// Перетаскивание/панорамирование карты в обычном режиме меняет привязку SVG.
			if (!this.collapsed && event.buttons !== 0) this.svgDirty = true;
			return;
		}
		const ctx = this.cachedMapContext();
		if (!ctx) return;
		if (event.target !== ctx.canvas && !this.rectDrag) {
			this.cursorWorld = null;
			this.svgDirty = true;
			return;
		}
		const world = clientToWorld(ctx, event.clientX, event.clientY);
		const snapped = this.snap ? snapWorldPoint(ctx, world) : world;
		if (this.rectDrag) this.rectDrag.current = snapped;
		if (event.target === ctx.canvas) this.cursorWorld = snapped;
		this.svgDirty = true;
	};

	private onDblClick = (event: MouseEvent): void => {
		if (!this.isDrawing) return;
		const hit = this.canvasHit(event);
		if (!hit) return;
		if (this.mode === 'path') {
			const route = this.selectedRoute();
			if (!route || route.points.length < 2) return;
			const segment = closestSegment(route.points, hit.world, false);
			if (!segment) return;
			event.preventDefault();
			event.stopPropagation();
			this.recordHistory();
			insertRoutePoint(route, segment.index, segment.point);
			this.statusKey = '';
			this.updateUi();
			this.flushSceneSave();
			return;
		}
		const area = this.selectedArea();
		if (!area || area.shape !== 'polygon') return;
		if (!area.closed) {
			event.preventDefault();
			event.stopPropagation();
			this.closePolygon();
			return;
		}
		if (area.points.length < 2) return;
		const segment = closestSegment(area.points, hit.world, true);
		if (!segment) return;
		event.preventDefault();
		event.stopPropagation();
		this.recordHistory();
		insertAreaPoint(area, segment.index, segment.point);
		this.statusKey = '';
		this.updateUi();
		this.flushSceneSave();
	};

	private closePolygon(): void {
		const area = this.selectedArea();
		if (!area || area.closed || area.points.length < 3) return;
		this.recordHistory();
		const eps = Math.max(1, this.cellSize() * 0.15);
		while (area.points.length > 3) {
			const last = area.points[area.points.length - 1]!;
			const previous = area.points[area.points.length - 2]!;
			if (dist(last, previous) <= eps) area.points.pop();
			else break;
		}
		if (area.points.length >= 3) {
			area.closed = true;
			this.updateUi();
			this.flushSceneSave();
		}
	}

	private beginRectDrag(start: Point): void {
		this.endRectDrag();
		this.rectDrag = { start, current: start };
		const onMove = (event: PointerEvent): void => {
			if (!this.rectDrag) return;
			const hit = this.worldAt(event);
			if (!hit) return;
			this.rectDrag.current = this.snap ? snapWorldPoint(hit.ctx, hit.world) : hit.world;
		};
		const onUp = (event: PointerEvent): void => {
			const drag = this.rectDrag;
			this.endRectDrag();
			if (!drag) return;
			const hit = this.worldAt(event);
			if (hit) drag.current = this.snap ? snapWorldPoint(hit.ctx, hit.world) : hit.world;
			const cell = hit?.ctx.grid.size ?? this.cellSize();
			const minSide = Math.max(1, cell * 0.1);
			const wideEnough = Math.abs(drag.current.x - drag.start.x) > minSide && Math.abs(drag.current.y - drag.start.y) > minSide;
			const area = this.selectedArea();
			if (wideEnough && area) {
				this.recordHistory();
				area.points = rectanglePolygon(drag.start, drag.current);
				area.closed = true;
				this.statusKey = '';
				this.flushSceneSave();
			} else {
				this.statusKey = 'status.areaTooSmall';
			}
			this.updateUi();
		};
		const onCancel = (): void => {
			this.endRectDrag();
			this.updateUi();
		};
		window.addEventListener('pointermove', onMove, true);
		window.addEventListener('pointerup', onUp, true);
		window.addEventListener('pointercancel', onCancel, true);
		this.stopRectDrag = () => {
			window.removeEventListener('pointermove', onMove, true);
			window.removeEventListener('pointerup', onUp, true);
			window.removeEventListener('pointercancel', onCancel, true);
			this.stopRectDrag = null;
		};
	}

	private endRectDrag(): void {
		this.rectDrag = null;
		this.stopRectDrag?.();
	}

	private onKeyDown = (event: KeyboardEvent): void => {
		if (this.disposed || this.collapsed) return;
		const target = event.target as HTMLElement | null;
		if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
		if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'z') {
			event.preventDefault();
			event.stopPropagation();
			if (event.shiftKey) this.redo();
			else this.undo();
			return;
		}
		if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'y') {
			event.preventDefault();
			event.stopPropagation();
			this.redo();
			return;
		}
		if (event.key !== 'Escape' || !this.drawArmed) return;
		if (this.mode === 'area') {
			const area = this.selectedArea();
			if (area && !area.closed && (area.points.length > 0 || this.rectDrag)) {
				this.recordHistory();
				area.points = [];
				this.endRectDrag();
				this.updateUi();
				this.flushSceneSave();
				event.stopPropagation();
			} else {
				this.setDrawArmed(false);
			}
			return;
		}
		const route = this.selectedRoute();
		if (route && route.points.length > 0) {
			this.recordHistory();
			route.points.pop();
			this.updateUi();
			this.flushSceneSave();
			event.stopPropagation();
		} else {
			this.setDrawArmed(false);
		}
	};

	// ---- Запуск движения ----

	private startOrStopSelectedRoute(): void {
		const route = this.selectedRoute();
		if (!route) return;
		if (this.engine.isRunning(route.id)) {
			this.engine.stop(route.id);
			return;
		}
		this.startRoute(route);
	}

	private startRoute(route: Route): void {
		const ctx = this.cachedMapContext();
		if (!ctx) {
			this.setStatus('status.mapNotFound');
			return;
		}
		if (this.turnGate()?.stopAll) {
			this.setStatus('status.initiativeStopped');
			return;
		}
		const targets = this.safeList().filter((token) => route.tokenIds.has(token.id));
		if (targets.length === 0) {
			this.setStatus('status.routeNoTokens');
			return;
		}
		if (route.points.length === 0) {
			this.setStatus('status.routeNoPoints');
			return;
		}
		if ((route.loop || route.reverse) && route.points.length < 2) {
			this.setStatus('status.routeNeedTwoPoints');
			return;
		}
		const cell = this.cellSize();
		const timing: MotionTiming = {
			mode: route.moveMode,
			speedPxPerSec: Math.max(0.1, route.speedCellsPerSec) * cell,
			stepSeconds: Math.max(0.05, route.stepSeconds),
		};
		const spread = Math.max(0, route.startSpread);
		const entries = targets.map((token) => {
			const settings = getTokenMoveSettings(route.tokenSettings, token.id);
			const factor = settings.speedFactor > 0 ? settings.speedFactor : 1;
			const tokenTiming: MotionTiming = route.moveMode === 'step'
				? { mode: 'step', speedPxPerSec: timing.speedPxPerSec, stepSeconds: Math.max(0.05, route.stepSeconds / factor) }
				: { mode: 'speed', speedPxPerSec: Math.max(0.1, route.speedCellsPerSec * factor) * cell, stepSeconds: timing.stepSeconds };
			const delay = Math.max(0, settings.startDelay) + (spread > 0 ? Math.random() * spread : 0);
			return {
				id: token.id,
				from: { x: token.x, y: token.y },
				waypoints: route.points,
				timing: tokenTiming,
				startDelay: delay,
			};
		});
		const plan = makeMotionPlan(entries, route.loop || route.reverse, timing, route.reverse);
		if (!this.engine.start(route.id, plan, route.name)) {
			this.setStatus('status.routeStartFailed');
			return;
		}
		this.drawArmed = false;
		this.cursorWorld = null;
		this.endRectDrag();
		this.statusKey = '';
		this.updateUi();
	}

	private startAreaMotion(): void {
		const ctx = this.cachedMapContext();
		if (!ctx) {
			this.setStatus('status.mapNotFound');
			return;
		}
		const area = this.selectedArea();
		if (!area) {
			this.setStatus('status.areaCreateFirst');
			return;
		}
		if (this.engine.isRunning(area.id)) {
			this.engine.stop(area.id);
			return;
		}
		if (this.turnGate()?.stopAll) {
			this.setStatus('status.initiativeStopped');
			return;
		}
		if (!area.closed || area.points.length < 3 || polygonArea(area.points) <= 0) {
			this.setStatus('status.areaNotClosed');
			return;
		}
		const targets = this.safeList().filter((token) => area.tokenIds.has(token.id));
		if (targets.length === 0) {
			this.setStatus('status.areaNoTokens');
			return;
		}
		const cell = this.cellSize();
		const polygon = area.points;
		const avoidOtherTokens = area.avoidOtherTokens !== false;
		const avoidDistanceCells = Math.max(0, area.avoidDistanceCells ?? 1);
		const minDistance = avoidOtherTokens ? Math.max(cell * 0.8, avoidDistanceCells * cell) : cell * 0.8;
		const snapTargets = area.snap;
		// Для квадратной сетки один раз собираем центры клеток внутри области:
		// это быстрее и точнее, чем до 600 случайных попыток привязки на каждую цель.
		const snapCandidates = snapTargets && ctx.grid.type === 'square'
			? gridCentersInPolygon(polygon, ctx.grid.size, ctx.grid.offsetX, ctx.grid.offsetY)
			: [];
		const sampleTarget = (avoid: readonly Point[]): Point | null => {
			if (!snapTargets) {
				const sampled = pickRandomPointsInPolygon(polygon, { count: 1, minDistance, avoid });
				return sampled[0] ?? null;
			}
			if (snapCandidates.length > 0) {
				let farEnough = snapCandidates.filter((candidate) => {
					for (const other of avoid) {
						if (dist(candidate, other) < minDistance) return false;
					}
					return true;
				});
				if (farEnough.length === 0) farEnough = snapCandidates;
				return farEnough[Math.floor(Math.random() * farEnough.length)]!;
			}
			// Неквадратная сетка или область без центров клеток — запасной вариант
			// через GridSystem Atlas с последующей проверкой попадания в область.
			for (let attempt = 0; attempt < 600; attempt++) {
				const raw = pickRandomPointsInPolygon(polygon, { count: 1 })[0];
				if (!raw) return null;
				const snapped = snapWorldPoint(ctx, raw);
				if (!pointInPolygon(snapped, polygon)) continue;
				let tooClose = false;
				for (const other of avoid) {
					if (dist(snapped, other) < minDistance) {
						tooClose = true;
						break;
					}
				}
				if (!tooClose) return snapped;
			}
			const raw = pickRandomPointsInPolygon(polygon, { count: 1 })[0];
			if (!raw) return null;
			const snapped = snapWorldPoint(ctx, raw);
			return pointInPolygon(snapped, polygon) ? snapped : raw;
		};
		const defaults = this.routeDefaults();
		const timing: MotionTiming = { mode: 'speed', speedPxPerSec: Math.max(0.1, defaults.speedCellsPerSec) * cell, stepSeconds: 1 };
		const runIds = new Set(targets.map((token) => token.id));
		const waitRange: readonly [number, number] | null = area.loop && area.randomWait
			? [Math.max(0, area.waitMin), Math.max(0, area.waitMax)]
			: null;
		const spread = Math.max(0, area.startSpread);
		const config: WanderConfig = {
			tokens: targets.map((token) => {
				const settings = getTokenMoveSettings(area.tokenSettings, token.id);
				const factor = settings.speedFactor > 0 ? settings.speedFactor : 1;
				const delay = Math.max(0, settings.startDelay) + (spread > 0 ? Math.random() * spread : 0);
				return {
					id: token.id,
					from: { x: token.x, y: token.y },
					timing: { mode: 'speed', speedPxPerSec: Math.max(0.01, timing.speedPxPerSec * factor), stepSeconds: timing.stepSeconds },
					startDelay: delay,
				};
			}),
			pickTarget: sampleTarget,
			timing,
			loop: area.loop,
			waitRange,
			runIds,
			avoidOtherTokens,
		};
		const label = area.loop ? t('areas.runLoopLabel', { name: area.name }) : area.name;
		if (!this.engine.startWander(area.id, config, label)) {
			this.setStatus('status.areaStartFailed');
			return;
		}
		this.drawArmed = false;
		this.cursorWorld = null;
		this.endRectDrag();
		this.statusKey = '';
		this.updateUi();
	}

	// ---- Отрисовка ----

	private startLoop(): void {
		const loop = (): void => {
			if (this.disposed) return;
			if (!this.collapsed) {
				if (this.svgDirty || this.engine.isRunning()) {
					this.renderSvg();
					this.svgDirty = false;
				}
				this.updateLiveText();
			}
			this.updateMini();
			this.rafLoop = window.requestAnimationFrame(loop);
		};
		this.rafLoop = window.requestAnimationFrame(loop);
	}

	private renderSvg(): void {
		const nodes: SVGElement[] = [];
		const ctx = this.cachedMapContext();
		if (ctx && this.svg.isConnected) {
			const svgRect = this.svg.getBoundingClientRect();
			const canvasRect = ctx.canvas.getBoundingClientRect();
			const toSvg = (point: Point): Point => {
				const client = worldToClient(ctx, point.x, point.y, canvasRect);
				return { x: client.x - svgRect.left, y: client.y - svgRect.top };
			};
			const linePoints = (points: readonly Point[]): string =>
				points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
			const cell = this.cellSize();
			const cellStart = toSvg({ x: 0, y: 0 });
			const cellEnd = toSvg({ x: cell, y: 0 });
			const tokenRadius = Math.max(10, dist(cellStart, cellEnd) * 0.55);

			const pushLabel = (text: string, at: Point, color: string, strong: boolean): void => {
				if (!text) return;
				const label = svgEl('text', {
					class: `aam-map-label${strong ? ' is-selected' : ''}`,
					x: at.x.toFixed(1),
					y: at.y.toFixed(1),
					'text-anchor': 'middle',
					style: `fill:${color};`,
				});
				label.textContent = text;
				nodes.push(label);
			};
			const pushArrow = (from: Point, to: Point, color: string, strong: boolean): void => {
				const dx = to.x - from.x;
				const dy = to.y - from.y;
				const len = Math.hypot(dx, dy);
				if (len < 18) return;
				const ux = dx / len;
				const uy = dy / len;
				const size = strong ? 7 : 5.5;
				const midX = (from.x + to.x) / 2;
				const midY = (from.y + to.y) / 2;
				const tipX = midX + ux * size;
				const tipY = midY + uy * size;
				const baseX = midX - ux * size * 0.6;
				const baseY = midY - uy * size * 0.6;
				const px = -uy * size * 0.6;
				const py = ux * size * 0.6;
				nodes.push(svgEl('polygon', {
					class: 'aam-route-arrow',
					points: `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(baseX + px).toFixed(1)},${(baseY + py).toFixed(1)} ${(baseX - px).toFixed(1)},${(baseY - py).toFixed(1)}`,
					style: `fill:${color};`,
				}));
			};
			const pushTokenHighlights = (tokenIds: ReadonlySet<string>, color: string, strong: boolean): void => {
				for (const tokenId of tokenIds) {
					const token = this.tokens.find((item) => item.id === tokenId);
					if (!token) continue;
					const center = toSvg(token);
					const sizeCells = Math.max(0.25, (ctx.tokenSizes.get(tokenId) ?? 1) * 2 - 1);
					nodes.push(svgEl('circle', {
						class: `aam-token-highlight${strong ? ' is-selected' : ''}`,
						cx: center.x.toFixed(1),
						cy: center.y.toFixed(1),
						r: (tokenRadius * sizeCells * (strong ? 1 : 0.85)).toFixed(1),
						style: `stroke:${color};`,
					}));
				}
			};

			if (this.mode === 'path') {
				for (const route of this.routes) {
					if (route.points.length === 0) continue;
					const selected = route.id === this.selectedRouteId;
					const running = this.engine.isRunning(route.id);
					const strong = selected || running;
					const points = route.points.map((point) => toSvg(point));
					pushTokenHighlights(route.tokenIds, route.color, strong);
					if (points.length >= 2) {
						nodes.push(svgEl('polyline', {
							class: 'aam-route-line',
							points: linePoints(points),
							style: `stroke:${route.color};stroke-width:${strong ? 3 : 2};`,
						}));
						for (let i = 0; i < points.length - 1; i++) {
							pushArrow(route.reverse ? points[i + 1]! : points[i]!, route.reverse ? points[i]! : points[i + 1]!, route.color, strong);
						}
					}
					if (route.loop && points.length >= 2) {
						const first = points[0]!;
						const last = points[points.length - 1]!;
						nodes.push(svgEl('line', {
							class: 'aam-loop-line',
							x1: last.x.toFixed(1),
							y1: last.y.toFixed(1),
							x2: first.x.toFixed(1),
							y2: first.y.toFixed(1),
							style: `stroke:${route.color};`,
						}));
						pushArrow(route.reverse ? first : last, route.reverse ? last : first, route.color, strong);
					}
					const labelAt = points[0]!;
					pushLabel(route.name, { x: labelAt.x, y: labelAt.y - 20 }, route.color, selected);
					if (selected) {
						if (this.cursorWorld) {
							const last = points[points.length - 1]!;
							const cursor = toSvg(this.cursorWorld);
							nodes.push(svgEl('line', {
								class: 'aam-preview-line',
								x1: last.x.toFixed(1),
								y1: last.y.toFixed(1),
								x2: cursor.x.toFixed(1),
								y2: cursor.y.toFixed(1),
							}));
						}
						points.forEach((point, index) => {
							nodes.push(svgEl('circle', {
								class: 'aam-waypoint aam-drag-handle',
								cx: point.x.toFixed(1),
								cy: point.y.toFixed(1),
								r: 11,
								'data-aam-handle': 'route',
								'data-aam-index': index,
								style: `fill:${route.color};`,
							}));
							const label = svgEl('text', {
								class: 'aam-waypoint-text',
								x: point.x.toFixed(1),
								y: (point.y + 4).toFixed(1),
								'text-anchor': 'middle',
							});
							label.textContent = String(index + 1);
							nodes.push(label);
							const wait = route.points[index]?.wait ?? 0;
							if (wait > 0) {
								const waitLabel = svgEl('text', {
									class: 'aam-waypoint-wait',
									x: point.x.toFixed(1),
									y: (point.y + 25).toFixed(1),
									'text-anchor': 'middle',
								});
								waitLabel.textContent = t('units.waitBadge', { value: wait });
								nodes.push(waitLabel);
							}
						});
					} else {
						for (const point of points) {
							nodes.push(svgEl('circle', {
								class: 'aam-route-vertex',
								cx: point.x.toFixed(1),
								cy: point.y.toFixed(1),
								r: 4,
								style: `fill:${route.color};`,
							}));
						}
					}
				}
			} else {
				for (const area of this.areas) {
					const isSelected = area.id === this.selectedAreaId;
					const running = this.engine.isRunning(area.id);
					const strong = isSelected || running;
					const drag = isSelected ? this.rectDrag : null;
					const polygon = drag ? rectanglePolygon(drag.start, drag.current) : area.points;
					if (polygon.length === 0) continue;
					const points = polygon.map((point) => toSvg(point));
					const closed = drag ? true : area.closed;
					pushTokenHighlights(area.tokenIds, area.color, strong);
					nodes.push(svgEl(closed ? 'polygon' : 'polyline', {
						class: closed ? 'aam-area-polygon' : 'aam-area-draft',
						points: linePoints(points),
						style: `stroke:${area.color};stroke-width:${strong ? 2.5 : 1.5};${closed ? `fill:${area.color}22;` : ''}`,
					}));
					if (isSelected && !closed && this.cursorWorld) {
						const last = points[points.length - 1]!;
						const cursor = toSvg(this.cursorWorld);
						nodes.push(svgEl('line', {
							class: 'aam-preview-line',
							x1: last.x.toFixed(1),
							y1: last.y.toFixed(1),
							x2: cursor.x.toFixed(1),
							y2: cursor.y.toFixed(1),
						}));
					}
					const centroid = polygonCentroid(points);
					if (centroid) pushLabel(area.name, { x: centroid.x, y: centroid.y - 4 }, area.color, isSelected);
					points.forEach((point, index) => {
						const attrs: Record<string, string | number> = {
							class: `aam-area-vertex${isSelected ? ' aam-drag-handle' : ''}`,
							cx: point.x.toFixed(1),
							cy: point.y.toFixed(1),
							r: isSelected ? 5 : 3,
							style: `fill:${area.color};`,
						};
						if (isSelected) {
							attrs['data-aam-handle'] = 'area';
							attrs['data-aam-index'] = index;
						}
						nodes.push(svgEl('circle', attrs));
					});
				}
			}

			for (const target of this.engine.activeTargets()) {
				const point = toSvg({ x: target.x, y: target.y });
				const sizeCells = Math.max(0.25, (ctx.tokenSizes.get(target.tokenId) ?? 1) * 2 - 1);
				nodes.push(svgEl('circle', {
					class: 'aam-target-ring',
					cx: point.x.toFixed(1),
					cy: point.y.toFixed(1),
					r: (11 * sizeCells).toFixed(1),
				}));
				nodes.push(svgEl('circle', {
					class: 'aam-target-dot',
					cx: point.x.toFixed(1),
					cy: point.y.toFixed(1),
					r: 3,
				}));
			}

			const hoveredToken = this.hoveredTokenId
				? this.tokens.find((token) => token.id === this.hoveredTokenId)
				: undefined;
			if (hoveredToken) {
				const center = toSvg(hoveredToken);
				const sizeCells = Math.max(0.25, (ctx.tokenSizes.get(hoveredToken.id) ?? 1) * 2 - 1);
				nodes.push(svgEl('circle', {
					class: 'aam-token-hover',
					cx: center.x.toFixed(1),
					cy: center.y.toFixed(1),
					r: (tokenRadius * sizeCells * 1.08).toFixed(1),
				}));
			}
		}
		this.svg.replaceChildren(...nodes);
	}

	private updateLiveText(): void {
		for (const route of this.routes) {
			const el = this.routeStatusEls.get(route.id);
			if (!el) continue;
			let text = '';
			if (this.engine.isRunning(route.id)) text = t('common.runningPercent', { percent: Math.round(this.engine.progress(route.id) * 100) });
			else if (route.reverse && route.points.length >= 2) text = t('common.reverseShort');
			else if (route.loop && route.points.length >= 2) text = t('common.loopShort');
			if (el.textContent !== text) el.textContent = text;
		}
		for (const area of this.areas) {
			const el = this.areaStatusEls.get(area.id);
			if (!el) continue;
			let text = '';
			if (this.engine.isRunning(area.id)) text = t('common.runningPercent', { percent: Math.round(this.engine.progress(area.id) * 100) });
			else if (area.loop && area.closed && area.points.length >= 2) text = t('common.loopShort');
			if (el.textContent !== text) el.textContent = text;
		}
		const runs = this.engine.runsInfo();
		const statusText = runs.length > 0
			? runs.map((run) => `${run.label}: ${Math.round(run.progress * 100)}%`).join(' · ')
			: this.statusKey ? t(this.statusKey) : this.idleSummary();
		if (this.statusEl.textContent !== statusText) this.statusEl.textContent = statusText;
	}

	private idleSummary(): string {
		if (this.mode === 'path') {
			const route = this.selectedRoute();
			if (!route) return t('routes.summaryNone');
			const cell = this.cellSize();
			let length = 0;
			for (let i = 1; i < route.points.length; i++) length += dist(route.points[i - 1]!, route.points[i]!);
			const loop = route.loop && route.points.length >= 2;
			const reverse = route.reverse && route.points.length >= 2;
			if (loop) length += dist(route.points[route.points.length - 1]!, route.points[0]!);
			const mode = route.moveMode === 'step'
				? t('routes.modeStep', { value: route.stepSeconds })
				: t('routes.modeSpeed', { value: route.speedCellsPerSec });
			const suffix = reverse ? t('routes.summaryReverseSuffix') : loop ? t('routes.summaryLoopSuffix') : '';
			return t('routes.summary', {
				name: route.name,
				points: route.points.length,
				length: (length / cell).toFixed(1),
				cellUnit: t('units.cells'),
				mode,
				suffix,
			});
		}
		const cell = this.cellSize();
		const area = this.selectedArea();
		if (!area) return t('areas.summaryNone');
		const areaCells = area.points.length >= 3 ? (polygonArea(area.points) / (cell * cell)).toFixed(1) : '0';
		const state = area.closed ? t('areas.stateClosed') : t('areas.stateOpen');
		return t('areas.summary', {
			name: area.name,
			vertices: area.points.length,
			area: areaCells,
			areaUnit: t('units.cellsSquared'),
			state,
		});
	}

	private updateMini(): void {
		const count = this.engine.runsInfo().length;
		const text = count > 0 ? t('common.miniRunning', { count }) : t('common.mini');
		if (text !== this.lastMiniText) {
			this.lastMiniText = text;
			this.miniBtn.textContent = text;
		}
	}

	private routesSig(): string {
		const parts = this.routes.map((route) => [
			route.id,
			route.name,
			route.color,
			route.points.length,
			route.loop ? 1 : 0,
			route.reverse ? 1 : 0,
			route.tokenIds.size,
			route.moveMode,
			route.speedCellsPerSec,
			route.stepSeconds,
		].join(':'));
		return `${parts.join('|')}#${this.selectedRouteId ?? ''}#${this.mode}`;
	}

	private areasSig(): string {
		const parts = this.areas.map((area) => [
			area.id,
			area.name,
			area.color,
			area.points.length,
			area.closed ? 1 : 0,
			area.shape,
			area.loop ? 1 : 0,
			area.snap ? 1 : 0,
			area.randomWait ? 1 : 0,
			area.waitMin,
			area.waitMax,
			area.tokenIds.size,
		].join(':'));
		return `${parts.join('|')}#${this.selectedAreaId ?? ''}#${this.mode}`;
	}

	private pointsSig(): string {
		const route = this.selectedRoute();
		if (!route) return '';
		return `${route.id}|${route.points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)},${point.wait ?? 0}`).join(';')}`;
	}

	private renderPointsList(): void {
		const route = this.selectedRoute();
		const rows: HTMLElement[] = [];
		if (!route || route.points.length === 0) {
			rows.push(make('div', 'aam-empty', route ? t('routes.noPointsYet') : t('routes.noRouteSelected')));
		} else {
			route.points.forEach((point, index) => {
				const row = make('div', 'aam-point-row');
				row.append(make('span', 'aam-point-num', `#${index + 1}`));
				const label = make('label', 'aam-field', t('routes.pointWaitLabel'));
				const input = make('input', 'aam-input');
				input.type = 'number';
				input.min = '0';
				input.step = '0.5';
				input.value = String(point.wait && point.wait > 0 ? point.wait : 0);
				input.title = t('routes.pointWaitTitle');
				input.addEventListener('change', () => {
					const value = Number(input.value);
					const wait = Number.isFinite(value) && value > 0 ? value : 0;
					if (wait > 0) point.wait = wait;
					else delete point.wait;
					this.statusKey = '';
					this.updateUi();
				});
				label.append(input, make('span', 'aam-unit', t('units.seconds')));
				const insert = make('button', 'aam-icon-btn', '＋');
				insert.type = 'button';
				insert.title = t('routes.insertPointTitle');
				insert.addEventListener('click', () => {
					const current = this.selectedRoute();
					if (!current) return;
					this.recordHistory();
					insertRoutePoint(current, index, insertionPoint(current.points, index, this.cellSize()));
					this.statusKey = '';
					this.updateUi();
					this.flushSceneSave();
				});
				const remove = make('button', 'aam-icon-btn', '×');
				remove.type = 'button';
				remove.title = t('routes.deletePointTitle');
				remove.addEventListener('click', () => {
					const current = this.selectedRoute();
					if (!current) return;
					this.recordHistory();
					deleteRoutePoint(current, index);
					this.statusKey = '';
					this.updateUi();
					this.flushSceneSave();
				});
				row.append(label, insert, remove);
				rows.push(row);
			});
		}
		this.pointsListEl.replaceChildren(...rows);
	}

	private tokensSig(): string {
		const tokensPart = this.tokens.map((token) => `${token.id}:${token.name}`).join(',');
		const routesPart = this.routes.map((route) => `${route.id}:${[...route.tokenIds].sort().join('+')}`).join(';');
		const areasPart = this.areas.map((area) => `${area.id}:${[...area.tokenIds].sort().join('+')}`).join(';');
		const settingsPart = [...this.routes, ...this.areas]
			.map((item) => Object.entries(item.tokenSettings).sort(([a], [b]) => a.localeCompare(b))
				.map(([id, value]) => `${id}=${value.startDelay}/${value.speedFactor}`).join(','))
			.join('|');
		return `${this.mode}|${this.selectedRouteId ?? ''}|${this.selectedAreaId ?? ''}|${tokensPart}|${routesPart}|${areasPart}|${settingsPart}`;
	}

	private renderRoutes(): void {
		this.routeStatusEls.clear();
		const rows: HTMLElement[] = [];
		if (this.routes.length === 0) {
			rows.push(make('div', 'aam-empty', t('routes.noRoutes')));
		}
		for (const route of this.routes) {
			const row = make('div', 'aam-route');
			row.classList.toggle('is-selected', route.id === this.selectedRouteId);
			const dot = make('span', 'aam-route-dot');
			dot.style.background = route.color;
			const main = make('div', 'aam-route-main');
			const top = make('div', 'aam-route-top');
			top.append(make('span', 'aam-route-name', route.name));
			const status = make('span', 'aam-route-status', '');
			this.routeStatusEls.set(route.id, status);
			top.append(status);
			const infoBits = [
				t('routes.infoPoints', { count: route.points.length }),
				t('routes.infoTokens', { count: route.tokenIds.size }),
				route.moveMode === 'step'
					? t('routes.modeStep', { value: route.stepSeconds })
					: t('routes.modeSpeed', { value: route.speedCellsPerSec }),
			];
			if (route.reverse) infoBits.push(t('common.reverseShort'));
			else if (route.loop) infoBits.push(t('common.loopShort'));
			const info = make('div', 'aam-route-info', infoBits.join(' · '));
			main.append(top, info);
			const dup = make('button', 'aam-icon-btn', '⧉');
			dup.type = 'button';
			dup.title = t('routes.duplicateTitle');
			dup.addEventListener('click', (event) => {
				event.stopPropagation();
				this.duplicateRouteById(route.id);
			});
			const del = make('button', 'aam-icon-btn aam-route-del', '×');
			del.type = 'button';
			del.title = t('routes.deleteTitle');
			del.addEventListener('click', (event) => {
				event.stopPropagation();
				this.deleteRoute(route.id);
			});
			row.append(dot, main, dup, del);
			row.addEventListener('click', () => this.selectRoute(route.id));
			rows.push(row);
		}
		this.routesListEl.replaceChildren(...rows);
	}

	private renderAreas(): void {
		this.areaStatusEls.clear();
		const rows: HTMLElement[] = [];
		if (this.areas.length === 0) {
			rows.push(make('div', 'aam-empty', t('areas.noAreas')));
		}
		for (const area of this.areas) {
			const row = make('div', 'aam-route');
			row.classList.toggle('is-selected', area.id === this.selectedAreaId);
			const dot = make('span', 'aam-route-dot');
			dot.style.background = area.color;
			const main = make('div', 'aam-route-main');
			const top = make('div', 'aam-route-top');
			top.append(make('span', 'aam-route-name', area.name));
			const status = make('span', 'aam-route-status', '');
			this.areaStatusEls.set(area.id, status);
			top.append(status);
			const infoBits = [
				t('areas.infoVertices', { count: area.points.length }),
				t('areas.infoTokens', { count: area.tokenIds.size }),
				area.closed ? t('areas.infoClosed') : t('areas.infoOpen'),
			];
			if (area.loop) infoBits.push(t('common.loopShort'));
			if (area.snap) infoBits.push(t('areas.infoSnap'));
			if (area.randomWait) infoBits.push(t('areas.infoWait', { min: area.waitMin, max: area.waitMax }));
			const info = make('div', 'aam-route-info', infoBits.join(' · '));
			main.append(top, info);
			const dup = make('button', 'aam-icon-btn', '⧉');
			dup.type = 'button';
			dup.title = t('areas.duplicateTitle');
			dup.addEventListener('click', (event) => {
				event.stopPropagation();
				this.duplicateAreaById(area.id);
			});
			const del = make('button', 'aam-icon-btn aam-route-del', '×');
			del.type = 'button';
			del.title = t('areas.deleteTitle');
			del.addEventListener('click', (event) => {
				event.stopPropagation();
				this.deleteArea(area.id);
			});
			row.append(dot, main, dup, del);
			row.addEventListener('click', () => this.selectArea(area.id));
			rows.push(row);
		}
		this.areasListEl.replaceChildren(...rows);
	}

	/** Подсветка токена на карте при наведении на строку в списке выбора. */
	private setHoveredToken(tokenId: string | null): void {
		if (this.hoveredTokenId === tokenId) return;
		this.hoveredTokenId = tokenId;
		this.svgDirty = true;
	}

	private renderTokenLists(): void {
		this.hoveredTokenId = null;
		const selected = this.selectedRoute();
		const selectedArea = this.selectedArea();
		const pathRows: HTMLElement[] = [];
		const areaRows: HTMLElement[] = [];
		const onMapIds = new Set(this.tokens.map((token) => token.id));
		const attachTokenHover = (row: HTMLElement, tokenId: string): void => {
			row.addEventListener('mouseenter', () => this.setHoveredToken(tokenId));
			row.addEventListener('mouseleave', () => {
				if (this.hoveredTokenId === tokenId) this.setHoveredToken(null);
			});
		};
		const appendMissing = (
			rows: HTMLElement[],
			tokenIds: ReadonlySet<string>,
			unbind: (tokenId: string) => void,
			settings: TokenMoveSettingsMap | undefined,
		): void => {
			for (const tokenId of tokenIds) {
				if (onMapIds.has(tokenId)) continue;
				const row = make('div', 'aam-token aam-token-missing');
				row.append(make('span', 'aam-token-name', tokenId));
				row.append(make('span', 'aam-token-other', t('tokens.missingOnMap')));
				if (settings?.[tokenId]) row.append(this.makeTokenSettingsInputs(settings, tokenId));
				const remove = make('button', 'aam-icon-btn aam-route-del', '×');
				remove.type = 'button';
				remove.title = t('tokens.removeMissing');
				remove.addEventListener('click', () => {
					unbind(tokenId);
					this.updateUi();
					this.flushSceneSave();
				});
				row.append(remove);
				rows.push(row);
			}
		};

		if (this.tokens.length === 0) {
			pathRows.push(make('div', 'aam-empty', t('routes.noTokensOnMap')));
			areaRows.push(make('div', 'aam-empty', t('areas.noTokensOnMap')));
		} else {
			if (!selected) {
				pathRows.push(make('div', 'aam-empty', t('routes.noRouteTokenHint')));
			} else {
				for (const token of this.tokens) {
					const row = make('div', 'aam-token');
					const check = make('label', 'aam-token-check');
					const box = make('input');
					box.type = 'checkbox';
					box.checked = selected.tokenIds.has(token.id);
					box.addEventListener('change', () => {
						const current = this.selectedRoute();
						if (!current) return;
						if (box.checked) assignToken(this.routes, current.id, token.id);
						else unassignToken(this.routes, current.id, token.id);
						this.updateUi();
						this.flushSceneSave();
					});
					check.append(box, make('span', 'aam-token-name', token.name || token.id));
					row.append(check);
					const other = routeOfToken(this.routes, token.id);
					if (other && other.id !== selected.id) row.append(make('span', 'aam-token-other', `→ ${other.name}`));
					if (selected.tokenIds.has(token.id)) row.append(this.makeTokenSettingsInputs(selected.tokenSettings, token.id));
					attachTokenHover(row, token.id);
					pathRows.push(row);
				}
			}
			if (!selectedArea) {
				areaRows.push(make('div', 'aam-empty', t('areas.noAreaTokenHint')));
			} else {
				for (const token of this.tokens) {
					const row = make('div', 'aam-token');
					const check = make('label', 'aam-token-check');
					const box = make('input');
					box.type = 'checkbox';
					box.checked = selectedArea.tokenIds.has(token.id);
					box.addEventListener('change', () => {
						const current = this.selectedArea();
						if (!current) return;
						if (box.checked) assignAreaToken(this.areas, current.id, token.id);
						else unassignAreaToken(this.areas, current.id, token.id);
						this.updateUi();
						this.flushSceneSave();
					});
					check.append(box, make('span', 'aam-token-name', token.name || token.id));
					row.append(check);
					const other = areaOfToken(this.areas, token.id);
					if (other && other.id !== selectedArea.id) row.append(make('span', 'aam-token-other', `→ ${other.name}`));
					if (selectedArea.tokenIds.has(token.id)) row.append(this.makeTokenSettingsInputs(selectedArea.tokenSettings, token.id));
					attachTokenHover(row, token.id);
					areaRows.push(row);
				}
			}
		}
		if (selected) {
			appendMissing(pathRows, selected.tokenIds, (tokenId) => {
				const current = this.selectedRoute();
				if (current) unassignToken(this.routes, current.id, tokenId);
			}, selected.tokenSettings);
		}
		if (selectedArea) {
			appendMissing(areaRows, selectedArea.tokenIds, (tokenId) => {
				const current = this.selectedArea();
				if (current) unassignAreaToken(this.areas, current.id, tokenId);
			}, selectedArea.tokenSettings);
		}
		this.tokenListEl.replaceChildren(...pathRows);
		this.areaTokenListEl.replaceChildren(...areaRows);
	}

	private updateUi(): void {
		if (this.disposed) return;
		this.svgDirty = true;
		const selected = this.selectedRoute();
		this.tabPath.classList.toggle('is-active', this.mode === 'path');
		this.tabArea.classList.toggle('is-active', this.mode === 'area');
		this.pathSection.hidden = this.mode !== 'path';
		this.areaSection.hidden = this.mode !== 'area';

		this.drawBtn.classList.toggle('is-active', this.drawArmed);
		this.drawBtn.textContent = this.drawArmed ? t('panel.drawActive') : t('panel.draw');

		const routesSig = this.routesSig();
		if (routesSig !== this.lastRoutesSig) {
			this.lastRoutesSig = routesSig;
			this.renderRoutes();
		}

		this.routeEditorEl.hidden = !selected;
		const selectedRunning = !!selected && this.engine.isRunning(selected.id);
		this.routeNameInput.value = selected?.name ?? '';
		this.routeNameInput.disabled = !selected || selectedRunning;
		this.routeSpreadInput.value = String(selected?.startSpread ?? 0);
		this.routeSpreadInput.disabled = !selected || selectedRunning;
		this.loopInput.disabled = !selected || selectedRunning;
		this.loopInput.checked = selected?.loop ?? false;
		this.reverseInput.disabled = !selected || selectedRunning;
		this.reverseInput.checked = selected?.reverse ?? false;
		this.modeSelect.disabled = !selected || selectedRunning;
		this.modeValueInput.disabled = !selected || selectedRunning;
		if (selected) {
			this.modeSelect.value = selected.moveMode;
			const stepMode = selected.moveMode === 'step';
			this.modeValueInput.value = String(stepMode ? selected.stepSeconds : selected.speedCellsPerSec);
			this.modeValueUnit.textContent = stepMode ? t('units.seconds') : t('units.cellsPerSec');
			this.modeValueInput.title = stepMode ? t('routes.stepIntervalTitle') : t('routes.speedTitle');
		} else {
			this.modeSelect.value = 'speed';
			this.modeValueInput.value = '';
			this.modeValueUnit.textContent = t('units.cellsPerSec');
		}
		this.runPathBtn.textContent = selectedRunning ? t('common.stop') : t('common.start');
		this.runPathBtn.classList.toggle('aam-btn-danger', selectedRunning);
		this.runPathBtn.classList.toggle('aam-btn-primary', !selectedRunning);
		this.runPathBtn.disabled = !selected || (!selectedRunning && (selected.points.length === 0 || selected.tokenIds.size === 0));
		this.undoPathBtn.disabled = !selected || selectedRunning || selected.points.length === 0;
		this.clearPathBtn.disabled = !selected || selectedRunning || selected.points.length === 0;

		const areasSig = this.areasSig();
		if (areasSig !== this.lastAreasSig) {
			this.lastAreasSig = areasSig;
			this.renderAreas();
		}
		const area = this.selectedArea();
		this.areaEditorEl.hidden = !area;
		const areaRunning = !!area && this.engine.isRunning(area.id);
		const areaReady = !!area && area.closed && area.points.length >= 3 && polygonArea(area.points) > 0;
		this.areaNameInput.value = area?.name ?? '';
		this.areaNameInput.disabled = !area || areaRunning;
		this.areaSpreadInput.value = String(area?.startSpread ?? 0);
		this.areaSpreadInput.disabled = !area || areaRunning;
		this.areaAvoidInput.checked = area?.avoidOtherTokens !== false;
		this.areaAvoidInput.disabled = !area || areaRunning;
		this.areaAvoidDistanceInput.value = String(area?.avoidDistanceCells ?? 1);
		this.areaAvoidDistanceInput.disabled = !area || areaRunning || area?.avoidOtherTokens === false;
		this.runAreaBtn.textContent = areaRunning ? t('common.stop') : t('areas.run');
		this.runAreaBtn.classList.toggle('aam-btn-danger', areaRunning);
		this.runAreaBtn.classList.toggle('aam-btn-primary', !areaRunning);
		this.runAreaBtn.disabled = !area || (!areaRunning && (!areaReady || area.tokenIds.size === 0));
		this.clearAreaBtn.disabled = !area || (area.points.length === 0 && !area.closed && !this.rectDrag);
		this.closeAreaBtn.hidden = !area || area.shape !== 'polygon';
		this.closeAreaBtn.disabled = !area || area.closed || area.points.length < 3;

		this.areaShapeSelect.value = area?.shape ?? 'polygon';
		this.areaShapeSelect.disabled = !area || areaRunning;
		this.areaLoopInput.checked = area?.loop ?? false;
		this.areaLoopInput.disabled = !area || areaRunning;
		this.areaSnapInput.checked = area?.snap ?? false;
		this.areaSnapInput.disabled = !area || areaRunning;
		this.areaWaitInput.checked = area?.randomWait ?? false;
		this.areaWaitInput.disabled = !area || areaRunning;
		this.areaWaitMinInput.value = String(area?.waitMin ?? 1);
		this.areaWaitMaxInput.value = String(area?.waitMax ?? 5);
		this.areaWaitMinInput.disabled = !area || areaRunning || !area.randomWait;
		this.areaWaitMaxInput.disabled = !area || areaRunning || !area.randomWait;
		this.areaWaitInput.title = area?.loop ? t('areas.waitTitleActive') : t('areas.waitTitleInactive');

		const hasRuns = this.engine.isRunning();
		this.stopAllBtn.hidden = !hasRuns;
		this.stopAllBtn.disabled = !hasRuns;
		this.initiativeSelect.value = this.initiativeMode();
		this.undoBtn.disabled = hasRuns || !this.history.canUndo();
		this.redoBtn.disabled = hasRuns || !this.history.canRedo();

		const armed = this.isDrawing;
		this.pathHint.textContent = armed
			? (selected?.loop ? t('hint.pathArmedLoop') : t('hint.pathArmed'))
			: t('hint.pathIdle');
		this.areaHint.textContent = !armed
			? t('hint.areaIdle')
			: area?.shape === 'rect'
				? t('hint.areaRect')
				: t('hint.areaPolygon');

		const pointsSig = this.pointsSig();
		if (pointsSig !== this.lastPointsSig) {
			this.lastPointsSig = pointsSig;
			this.renderPointsList();
		}
		const areaPointsSig = this.areaPointsSig();
		if (areaPointsSig !== this.lastAreaPointsSig) {
			this.lastAreaPointsSig = areaPointsSig;
			this.renderAreaPointsList();
		}

		const tokensSig = this.tokensSig();
		if (tokensSig !== this.lastTokensSig) {
			this.lastTokensSig = tokensSig;
			this.renderTokenLists();
		}
		this.updateLiveText();
		this.updateMini();
		this.scheduleSceneSave();
	}
}
