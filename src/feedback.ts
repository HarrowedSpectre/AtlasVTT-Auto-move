import { t } from './i18n';

/** Формирование обращения в GitHub для формы обратной связи. */

export type FeedbackType = 'bug' | 'feature';

export interface FeedbackReport {
	type: FeedbackType;
	title: string;
	description: string;
	steps: string;
	environment: string;
}

export const FEEDBACK_REPOSITORY = 'HarrowedSpectre/AtlasVTT-Auto-move';

const ISSUE_LABELS: Record<FeedbackType, string> = {
	bug: 'bug',
	feature: 'enhancement',
};

/** Текст обращения для GitHub: без служебных заголовков формы, только содержимое. */
export function formatFeedbackReport(report: FeedbackReport): string {
	const descriptionHeading = report.type === 'bug'
		? t('feedback.report.bug.description')
		: t('feedback.report.feature.description');
	const stepsHeading = report.type === 'bug'
		? t('feedback.report.bug.steps')
		: t('feedback.report.feature.steps');
	const lines = [`## ${descriptionHeading}`, '', report.description.trim()];
	if (report.steps.trim()) lines.push('', `## ${stepsHeading}`, '', report.steps.trim());
	if (report.environment.trim()) lines.push('', `## ${t('feedback.report.environment')}`, '', report.environment.trim());
	return `${lines.join('\n').trim()}\n`;
}

/** Ссылка на новое обращение в репозитории плагина с заполненными заголовком, текстом и меткой. */
export function buildFeedbackIssueUrl(report: FeedbackReport): string {
	const url = new URL(`https://github.com/${FEEDBACK_REPOSITORY}/issues/new`);
	url.searchParams.set('title', report.title.trim());
	url.searchParams.set('body', formatFeedbackReport(report));
	url.searchParams.set('labels', ISSUE_LABELS[report.type]);
	return url.toString();
}

/** Markdown-версия для буфера обмена. */
export function formatFeedbackForClipboard(report: FeedbackReport): string {
	return `# ${report.title.trim()}\n\n${formatFeedbackReport(report)}`;
}
