import { App, Modal, Notice, Platform, PluginManifest, Setting, apiVersion } from 'obsidian';
import {
	buildFeedbackIssueUrl,
	formatFeedbackForClipboard,
	type FeedbackReport,
	type FeedbackType,
} from './feedback';
import { t } from './i18n';

function getAtlasVersion(app: App): string | null {
	try {
		const registry = (app as unknown as {
			plugins?: {
				plugins?: Record<string, { manifest?: { version?: string }; api?: { atlasVersion?: string } }>;
				manifests?: Record<string, { version?: string }>;
			};
		}).plugins;
		const plugin = registry?.plugins?.['atlas-vtt'];
		const apiVersion = plugin?.api?.atlasVersion;
		if (typeof apiVersion === 'string' && apiVersion.trim()) return apiVersion.trim();
		const version = plugin?.manifest?.version;
		if (typeof version === 'string' && version.trim()) return version.trim();
		const manifestVersion = registry?.manifests?.['atlas-vtt']?.version;
		if (typeof manifestVersion === 'string' && manifestVersion.trim()) return manifestVersion.trim();
	} catch {
		/* ignore */
	}
	return null;
}

function environmentText(manifest: PluginManifest, atlasVersion: string | null): string {
	let os = 'Unknown OS';
	if (Platform.isWin) os = 'Windows';
	else if (Platform.isMacOS) os = 'macOS';
	else if (Platform.isLinux) os = 'Linux';
	const proc = (globalThis as { process?: { arch?: string; versions?: { electron?: string } } }).process;
	const obsidian = proc?.versions?.electron
		? `${apiVersion} (Electron ${proc.versions.electron})`
		: apiVersion;
	const system = proc?.arch ? `${os} ${proc.arch}` : os;
	const language = typeof navigator === 'undefined' ? 'unknown' : navigator.language;
	return [
		`- ${manifest.name}: ${manifest.version}`,
		`- Obsidian: ${obsidian}`,
		`- System: ${system}, language ${language}`,
		`- Atlas VTT: ${atlasVersion ?? t('feedback.environment.atlasMissing')}`,
	].join('\n');
}

/** Форма обратной связи: открывает новое GitHub-обращение с уже заполненными полями. */
export class FeedbackModal extends Modal {
	private type: FeedbackType = 'bug';
	private title = '';
	private description = '';
	private steps = '';
	private includeEnvironment = true;
	private descriptionSetting?: Setting;
	private stepsSetting?: Setting;
	private environmentSummary?: HTMLElement;
	private environmentPre?: HTMLElement;
	private readonly environment: string;

	constructor(app: App, manifest: PluginManifest) {
		super(app);
		this.environment = environmentText(manifest, getAtlasVersion(app));
	}

	onOpen(): void {
		const { contentEl } = this;
		this.setTitle(t('feedback.title'));
		this.modalEl.addClass('aam-feedback-modal');
		contentEl.createEl('p', {
			cls: 'aam-feedback-intro',
			text: t('feedback.intro'),
		});

		new Setting(contentEl)
			.setName(t('feedback.type.name'))
			.setClass('aam-feedback-field')
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({
						bug: t('feedback.type.bug'),
						feature: t('feedback.type.feature'),
					})
					.setValue(this.type)
					.onChange((value) => {
						this.type = value === 'feature' ? 'feature' : 'bug';
						this.applyWording();
					}),
			);

		const titleSetting = new Setting(contentEl)
			.setName(t('feedback.title.name'))
			.setDesc(t('feedback.title.desc'))
			.setClass('aam-feedback-field');
		const input = titleSetting.controlEl.createEl('input', {
			cls: 'aam-feedback-input',
			type: 'text',
			attr: {
				maxlength: '120',
				placeholder: t('feedback.title.placeholder'),
			},
		});
		input.addEventListener('input', () => {
			this.title = input.value;
		});

		this.descriptionSetting = this.createTextarea(
			t('feedback.description.bug.name'),
			t('feedback.description.bug.desc'),
			6,
			(value) => {
				this.description = value;
			},
		);
		this.stepsSetting = this.createTextarea(
			t('feedback.steps.bug.name'),
			t('feedback.steps.bug.desc'),
			5,
			(value) => {
				this.steps = value;
			},
		);

		new Setting(contentEl)
			.setName(t('feedback.environment.toggle.name'))
			.setDesc(t('feedback.environment.toggle.desc'))
			.addToggle((toggle) =>
				toggle.setValue(this.includeEnvironment).onChange((value) => {
					this.includeEnvironment = value;
					this.updateEnvironmentPreview();
				}),
			);

		const details = contentEl.createEl('details', { cls: 'aam-feedback-environment' });
		this.environmentSummary = details.createEl('summary');
		this.environmentPre = details.createEl('pre', { text: this.environment });
		this.updateEnvironmentPreview();

		const actions = contentEl.createDiv({ cls: 'aam-feedback-actions' });
		const copyButton = actions.createEl('button', { text: t('feedback.copy') });
		copyButton.addEventListener('click', () => {
			void this.copyReport();
		});
		const openButton = actions.createEl('button', {
			text: t('feedback.open'),
			cls: 'mod-cta',
		});
		openButton.addEventListener('click', () => this.openIssue());
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private createTextarea(
		name: string,
		desc: string,
		rows: number,
		onInput: (value: string) => void,
	): Setting {
		const setting = new Setting(this.contentEl)
			.setName(name)
			.setDesc(desc)
			.setClass('aam-feedback-field');
		const textarea = setting.controlEl.createEl('textarea', {
			cls: 'aam-feedback-input',
			attr: { rows: String(rows) },
		});
		textarea.addEventListener('input', () => onInput(textarea.value));
		return setting;
	}

	private updateEnvironmentPreview(): void {
		if (this.environmentSummary) {
			this.environmentSummary.setText(
				`${t('feedback.environment.summary')} ${this.includeEnvironment ? t('feedback.environment.included') : t('feedback.environment.excluded')}`,
			);
		}
		if (this.environmentPre) this.environmentPre.hidden = !this.includeEnvironment;
	}

	private applyWording(): void {
		const bug = this.type === 'bug';
		this.descriptionSetting
			?.setName(t(bug ? 'feedback.description.bug.name' : 'feedback.description.feature.name'))
			.setDesc(t(bug ? 'feedback.description.bug.desc' : 'feedback.description.feature.desc'));
		this.stepsSetting
			?.setName(t(bug ? 'feedback.steps.bug.name' : 'feedback.steps.feature.name'))
			.setDesc(t(bug ? 'feedback.steps.bug.desc' : 'feedback.steps.feature.desc'));
	}

	private validate(): FeedbackReport | null {
		if (!this.title.trim() || !this.description.trim()) {
			new Notice(t('feedback.missing'));
			return null;
		}
		return {
			type: this.type,
			title: this.title,
			description: this.description,
			steps: this.steps,
			environment: this.includeEnvironment ? this.environment : '',
		};
	}

	private async copyReport(): Promise<void> {
		const report = this.validate();
		if (!report) return;
		try {
			await navigator.clipboard.writeText(formatFeedbackForClipboard(report));
			new Notice(t('feedback.copied'));
		} catch {
			new Notice(t('feedback.copyFailed'));
		}
	}

	private openIssue(): void {
		const report = this.validate();
		if (!report) return;
		window.open(buildFeedbackIssueUrl(report), '_blank');
		new Notice(t('feedback.openNotice'));
		this.close();
	}
}
