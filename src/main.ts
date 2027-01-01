import { App, Notice, Plugin, PluginSettingTab, Setting, getLanguage } from 'obsidian';
import type { AtlasApi, AtlasOverlayHost } from './atlas';
import {
	EXPECTED_API_VERSION,
	TESTED_ATLAS_VERSION,
	atlasViewMapPath,
	atlasViewSceneKey,
	checkAtlasCompatibility,
	getActiveAtlasView,
	getAtlasApi,
} from './atlas';
import { FeedbackModal } from './feedbackModal';
import { resolveLanguage, setLanguage, t } from './i18n';
import type { StoredScene } from './scenes';
import type { AutoMoveMode, AutoMoveSettings, MiniPosition } from './ui';
import { AutoMoveController } from './ui';
import { buildCompanionSignIn } from './updates';
import changelogText from '../CHANGELOG.md';

const DEFAULT_SETTINGS: AutoMoveSettings = {
	speedCellsPerSec: 6,
	stepSeconds: 1,
	snapToGrid: false,
	miniPosition: null,
	initiativeMode: 'continue',
	autoOpen: true,
	language: 'auto',
};

function parseMiniPosition(raw: unknown): MiniPosition | null {
	if (!raw || typeof raw !== 'object') return null;
	const left = (raw as { left?: unknown }).left;
	const top = (raw as { top?: unknown }).top;
	if (typeof left !== 'number' || !Number.isFinite(left)) return null;
	if (typeof top !== 'number' || !Number.isFinite(top)) return null;
	return { left, top };
}

/** Язык, выбранный в настройках Obsidian (API `getLanguage`, с запасным вариантом внутри i18n). */
function readObsidianLanguage(): string | null {
	try {
		if (typeof getLanguage === 'function') return getLanguage();
	} catch {
		/* ignore */
	}
	return null;
}

export default class AtlasAutoMovePlugin extends Plugin {
	settings: AutoMoveSettings = { ...DEFAULT_SETTINGS };
	private readonly controllers = new Map<HTMLElement, AutoMoveController>();
	private scenes: Record<string, StoredScene> = {};
	private sceneSaveTimer: number | null = null;
	private menuRemovers: Array<() => void> = [];
	private registeredApi: AtlasApi | null = null;
	private companionSignOut: (() => void) | null = null;
	private autoOpenPending = false;
	private lastAutoOpenAttempt = 0;
	private lastCompatibilityKey = '';
	private saveQueue: Promise<void> = Promise.resolve();
	private ribbonEl: HTMLElement | null = null;
	private commandRegistered = false;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new AutoMoveSettingTab(this.app, this));
		this.ribbonEl = this.addRibbonIcon('move', t('plugin.name'), () => {
			void this.openPanel();
		});
		this.registerOpenPanelCommand();
		this.ensureAtlasIntegration();
		this.registerInterval(window.setInterval(() => this.ensureAtlasIntegration(), 1000));
		this.registerEvent(this.app.workspace.on('layout-change', () => this.ensureAtlasIntegration()));
	}

	onunload(): void {
		this.unregisterMenus();
		this.unregisterCompanionSignIn();
		for (const controller of [...this.controllers.values()]) controller.dispose();
		this.controllers.clear();
		if (this.sceneSaveTimer !== null) {
			window.clearTimeout(this.sceneSaveTimer);
			this.sceneSaveTimer = null;
		}
		void this.saveSettings();
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as (Partial<AutoMoveSettings> & { scenes?: Record<string, unknown> }) | null;
		this.settings = {
			speedCellsPerSec: sanitizeSpeed(saved?.speedCellsPerSec, DEFAULT_SETTINGS.speedCellsPerSec),
			stepSeconds: sanitizeSpeed(saved?.stepSeconds, DEFAULT_SETTINGS.stepSeconds),
			snapToGrid: saved?.snapToGrid === true,
			miniPosition: parseMiniPosition(saved?.miniPosition),
			initiativeMode: saved?.initiativeMode === 'stop' ? 'stop' : saved?.initiativeMode === 'step' ? 'step' : 'continue',
			autoOpen: saved?.autoOpen !== false,
			language: saved?.language === 'ru' || saved?.language === 'en' ? saved.language : 'auto',
		};
		setLanguage(resolveLanguage(this.settings.language, readObsidianLanguage()));
		this.scenes = {};
		const rawScenes = saved?.scenes;
		if (rawScenes && typeof rawScenes === 'object' && !Array.isArray(rawScenes)) {
			for (const [key, value] of Object.entries(rawScenes)) {
				if (value && typeof value === 'object') this.scenes[key] = value as StoredScene;
			}
		}
	}

	async saveSettings(): Promise<void> {
		return this.enqueueSave();
	}

	/** Последовательная запись data.json, чтобы быстрые сохранения не перезаписывали друг друга. */
	private enqueueSave(): Promise<void> {
		const snapshot = JSON.parse(JSON.stringify({ ...this.settings, scenes: this.scenes }));
		const next = this.saveQueue
			.then(() => this.saveData(snapshot))
			.catch((error) => {
				console.error('[atlas-auto-move] Failed to save data:', error);
			});
		this.saveQueue = next;
		return next;
	}

	/** Применяет выбранный язык (или язык Obsidian в режиме «Авто») ко всем элементам плагина. */
	onLanguageChanged(): void {
		setLanguage(resolveLanguage(this.settings.language, readObsidianLanguage()));
		this.updateRibbonTitle();
		this.registerOpenPanelCommand();
		this.unregisterMenus();
		this.registeredApi = null;
		this.ensureAtlasIntegration();
		for (const controller of this.controllers.values()) controller.refreshLanguage();
	}

	private updateRibbonTitle(): void {
		if (!this.ribbonEl) return;
		const title = t('plugin.name');
		this.ribbonEl.setAttribute('aria-label', title);
		this.ribbonEl.setAttribute('data-tooltip', title);
	}

	private registerOpenPanelCommand(): void {
		if (this.commandRegistered) {
			try {
				if (typeof this.removeCommand === 'function') this.removeCommand('open-panel');
			} catch {
				/* ignore */
			}
		}
		this.addCommand({
			id: 'open-panel',
			name: t('plugin.openPanelCommand'),
			callback: () => {
				void this.openPanel();
			},
		});
		this.commandRegistered = true;
	}

	/** Сохраняет состояние сцены в память; `immediate` — записать data.json без задержки. */
	private saveSceneData(key: string, data: StoredScene, immediate = false): void {
		this.scenes[key] = data;
		if (this.sceneSaveTimer !== null) {
			window.clearTimeout(this.sceneSaveTimer);
			this.sceneSaveTimer = null;
		}
		if (immediate) {
			void this.saveSettings();
			return;
		}
		this.sceneSaveTimer = window.setTimeout(() => {
			this.sceneSaveTimer = null;
			void this.saveSettings();
		}, 200);
	}

	/** Возвращает свёрнутую плашку на стандартное место (справа сверху). */
	resetMiniPosition(): void {
		this.settings.miniPosition = null;
		for (const controller of this.controllers.values()) controller.setMiniPosition(null);
		void this.saveSettings();
	}

	/** Регистрирует пункты контекстного меню токена, когда API Atlas доступен (и перерегистрирует при смене API). */
	private ensureAtlasIntegration(): void {
		const api = getAtlasApi(this.app);
		if (api !== this.registeredApi) {
			this.unregisterMenus();
			this.unregisterCompanionSignIn();
			this.registeredApi = api;
			this.lastCompatibilityKey = '';
			if (api) {
				this.registerMenus(api);
				this.registerCompanionSignIn(api);
			}
		}
		if (api) this.ensureCompatibilityNotice(api);
		this.ensureAutoOpen(api);
	}

	/** Показывает одно понятное уведомление, если Atlas/API новее или отличается от протестированных. */
	private ensureCompatibilityNotice(api: AtlasApi): void {
		const compat = checkAtlasCompatibility(api);
		const key = `${compat.atlasVersion}|${compat.apiVersion}|${compat.apiMatches ? 1 : 0}`;
		if (key === this.lastCompatibilityKey) return;
		this.lastCompatibilityKey = key;
		if (compat.tested) return;
		console.warn('[atlas-auto-move] Atlas VTT compatibility:', compat);
		if (compat.apiMatches) {
			new Notice(t('notice.atlasVersionUntested', {
				expected: TESTED_ATLAS_VERSION,
				atlasVersion: compat.atlasVersion,
			}), 10000);
		} else {
			new Notice(t('notice.atlasApiMismatch', {
				apiVersion: compat.apiVersion,
				expectedApi: `${EXPECTED_API_VERSION.major}.${EXPECTED_API_VERSION.minor}`,
				atlasVersion: compat.atlasVersion,
			}), 12000);
		}
	}

	private registerMenus(api: AtlasApi): void {
		const tokens = api.tokens;
		if (typeof tokens?.addMenuItem !== 'function') {
			console.warn('[atlas-auto-move] API Atlas without tokens.addMenuItem — token menu is unavailable');
			return;
		}
		try {
			this.menuRemovers.push(tokens.addMenuItem({
				title: t('menu.route'),
				icon: 'route',
				onClick: (_token, selected) => {
					void this.openPanel(selected.map((token) => token.id), 'path');
				},
			}));
			this.menuRemovers.push(tokens.addMenuItem({
				title: t('menu.area'),
				icon: 'shuffle',
				onClick: (_token, selected) => {
					void this.openPanel(selected.map((token) => token.id), 'area');
				},
			}));
		} catch (error) {
			console.error('[atlas-auto-move] Failed to add token menu items:', error);
		}
	}

	/** Автоматически открывает панель на активной сцене Atlas с сохранёнными маршрутами или областями. */
	private ensureAutoOpen(api: AtlasApi | null): void {
		if (!api || this.settings.autoOpen === false || this.autoOpenPending) return;
		const view = getActiveAtlasView(this.app);
		if (!view) return;
		const mapPath = atlasViewMapPath(view);
		const sceneKey = atlasViewSceneKey(view);
		if (!sceneKey) return;
		const hasSavedData = this.sceneHasSavedData(sceneKey)
			|| (mapPath !== null && mapPath !== sceneKey && this.sceneHasSavedData(mapPath));
		if (!hasSavedData) return;
		const parent = view.containerEl?.parentElement ?? view.containerEl ?? null;
		if (parent) {
			for (const controller of this.controllers.values()) {
				const hostEl = controller.hostElement();
				if (hostEl && hostEl.parentElement === parent) return;
			}
		}
		const now = Date.now();
		if (now - this.lastAutoOpenAttempt < 500) return;
		this.lastAutoOpenAttempt = now;
		this.autoOpenPending = true;
		void this.openPanelSilently().finally(() => {
			this.autoOpenPending = false;
		});
	}

	/** Есть ли в сохранённой сцене маршруты или области с точками/токенами. */
	private sceneHasSavedData(key: string): boolean {
		const raw = this.scenes[key] as unknown;
		if (!raw || typeof raw !== 'object') return false;
		const scene = raw as { routes?: unknown; areas?: unknown; area?: unknown };
		if (Array.isArray(scene.routes) && scene.routes.some((item) => hasPointsOrTokens(item))) return true;
		if (Array.isArray(scene.areas) && scene.areas.some((item) => hasPointsOrTokens(item))) return true;
		// Совместимость со старым форматом одиночной области.
		return hasPointsOrTokens(scene.area);
	}

	private unregisterMenus(): void {
		for (const remove of this.menuRemovers.splice(0)) {
			try {
				remove();
			} catch {
				/* ignore */
			}
		}
	}

	/** Подписывает плагин в Atlas Update Hub (API 0.4+), чтобы Atlas показывал его обновления и заметки. */
	private registerCompanionSignIn(api: AtlasApi): void {
		const companions = api.companions;
		if (!companions || typeof companions.signIn !== 'function') return;
		try {
			const remove = companions.signIn(buildCompanionSignIn(this.manifest, changelogText));
			this.companionSignOut = typeof remove === 'function' ? remove : null;
		} catch (error) {
			console.warn('[atlas-auto-move] Atlas Update Hub sign-in failed:', error);
		}
	}

	private unregisterCompanionSignIn(): void {
		const remove = this.companionSignOut;
		this.companionSignOut = null;
		if (!remove) return;
		try {
			remove();
		} catch {
			/* ignore */
		}
	}

	async openPanel(tokenIds?: readonly string[], mode?: AutoMoveMode): Promise<void> {
		const controller = await this.resolveController(true);
		if (!controller) return;
		controller.openWith(tokenIds, mode);
	}

	private async openPanelSilently(): Promise<void> {
		const controller = await this.resolveController(false);
		if (controller) controller.openWith();
	}

	private async resolveController(notify: boolean): Promise<AutoMoveController | null> {
		const api = getAtlasApi(this.app);
		if (!api) {
			if (notify) new Notice(t('notice.atlasNotFound'));
			return null;
		}
		let host: AtlasOverlayHost | null = null;
		try {
			host = await api.views.overlayHost();
		} catch (error) {
			console.error('[atlas-auto-move] views.overlayHost:', error);
		}
		if (!host) {
			if (notify) new Notice(t('notice.overlayFailed'));
			return null;
		}
		const hostEl = host.el;
		let controller = this.controllers.get(hostEl);
		if (!controller) {
			controller = new AutoMoveController({
				app: this.app,
				api,
				host,
				getSettings: () => this.settings,
				patchSettings: (patch) => {
					Object.assign(this.settings, patch);
					void this.saveSettings();
				},
				readScene: (key) => this.scenes[key],
				saveScene: (key, data, immediate) => this.saveSceneData(key, data, immediate),
				onClosed: () => {
					this.controllers.delete(hostEl);
				},
			});
			this.controllers.set(hostEl, controller);
			host.onGone(() => {
				const current = this.controllers.get(hostEl);
				if (current) current.dispose();
			});
		}
		return controller;
	}
}

function hasPointsOrTokens(value: unknown): boolean {
	if (!value || typeof value !== 'object') return false;
	const item = value as { points?: unknown; tokenIds?: unknown };
	const hasPoints = Array.isArray(item.points) && item.points.length > 0;
	const hasTokens = Array.isArray(item.tokenIds) && item.tokenIds.length > 0;
	return hasPoints || hasTokens;
}

function sanitizeSpeed(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

class AutoMoveSettingTab extends PluginSettingTab {
	private readonly plugin: AtlasAutoMovePlugin;

	constructor(app: App, plugin: AtlasAutoMovePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		new Setting(containerEl)
			.setName(t('settings.language.name'))
			.setDesc(t('settings.language.desc'))
			.addDropdown((dropdown) => dropdown
				.addOption('auto', t('language.auto'))
				.addOption('ru', t('language.ru'))
				.addOption('en', t('language.en'))
				.setValue(this.plugin.settings.language ?? 'auto')
				.onChange((value) => {
					this.plugin.settings.language = value === 'ru' || value === 'en' ? value : 'auto';
					void this.plugin.saveSettings();
					this.plugin.onLanguageChanged();
					this.display();
				}));
		new Setting(containerEl)
			.setName(t('settings.speed.name'))
			.setDesc(t('settings.speed.desc'))
			.addText((text) => text
				.setPlaceholder('6')
				.setValue(String(this.plugin.settings.speedCellsPerSec))
				.onChange((value) => {
					const parsed = Number(value);
					if (Number.isFinite(parsed) && parsed > 0) {
						this.plugin.settings.speedCellsPerSec = parsed;
						void this.plugin.saveSettings();
					}
				}));
		new Setting(containerEl)
			.setName(t('settings.step.name'))
			.setDesc(t('settings.step.desc'))
			.addText((text) => text
				.setPlaceholder('1')
				.setValue(String(this.plugin.settings.stepSeconds))
				.onChange((value) => {
					const parsed = Number(value);
					if (Number.isFinite(parsed) && parsed > 0) {
						this.plugin.settings.stepSeconds = parsed;
						void this.plugin.saveSettings();
					}
				}));
		new Setting(containerEl)
			.setName(t('settings.snap.name'))
			.setDesc(t('settings.snap.desc'))
			.addToggle((toggle) => toggle
				.setValue(this.plugin.settings.snapToGrid)
				.onChange((value) => {
					this.plugin.settings.snapToGrid = value;
					void this.plugin.saveSettings();
				}));
		new Setting(containerEl)
			.setName(t('settings.autoOpen.name'))
			.setDesc(t('settings.autoOpen.desc'))
			.addToggle((toggle) => toggle
				.setValue(this.plugin.settings.autoOpen !== false)
				.onChange((value) => {
					this.plugin.settings.autoOpen = value;
					void this.plugin.saveSettings();
				}));
		new Setting(containerEl)
			.setName(t('settings.initiative.name'))
			.setDesc(t('settings.initiative.desc'))
			.addDropdown((dropdown) => dropdown
				.addOption('continue', t('settings.initiative.continue'))
				.addOption('stop', t('settings.initiative.stop'))
				.addOption('step', t('settings.initiative.step'))
				.setValue(this.plugin.settings.initiativeMode ?? 'continue')
				.onChange((value) => {
					this.plugin.settings.initiativeMode = value === 'stop' ? 'stop' : value === 'step' ? 'step' : 'continue';
					void this.plugin.saveSettings();
				}));
		new Setting(containerEl)
			.setName(t('settings.mini.name'))
			.setDesc(t('settings.mini.desc'))
			.addButton((button) => button
				.setButtonText(t('settings.mini.reset'))
				.onClick(() => this.plugin.resetMiniPosition()));
		new Setting(containerEl)
			.setName(t('feedback.heading'))
			.setHeading();
		new Setting(containerEl)
			.setName(t('feedback.setting.name'))
			.setDesc(t('feedback.setting.desc'))
			.addButton((button) => button
				.setButtonText(t('feedback.button'))
				.setCta()
				.onClick(() => new FeedbackModal(this.app, this.plugin.manifest).open()));
	}
}
