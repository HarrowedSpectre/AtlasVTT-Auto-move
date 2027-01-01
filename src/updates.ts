import type { AtlasApiVersion, AtlasCompanionNote, AtlasCompanionSignIn } from './atlas';

/** Репозиторий плагина, из которого Atlas Update Hub читает manifest и CHANGELOG. */
export const UPDATES_REPOSITORY = 'HarrowedSpectre/AtlasVTT-Auto-move';
/** Минимальная версия API Atlas, с которой работает плагин (API 0.3). */
export const UPDATES_NEEDS_API: AtlasApiVersion = Object.freeze({ major: 0, minor: 3 });

const RELEASE_HEADING = /^##[ \t]+(\d+\.\d+\.\d+)(?:[ \t]+[—–-][ \t]+(\d{4}-\d{2}-\d{2}))?[ \t]*$/;
const OTHER_HEADING = /^#{1,2}[ \t]/;
const MAX_NOTES = 40;
const MAX_NOTE_LENGTH = 20_000;

const ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
	+ '<rect width="64" height="64" rx="14" fill="#1e3a5f"/>'
	+ '<path d="M14 44 C24 44 24 20 34 20 S44 44 50 44" fill="none" stroke="#93c5fd" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
	+ '<circle cx="14" cy="44" r="5" fill="#ffffff"/>'
	+ '<circle cx="34" cy="20" r="5" fill="#ffffff"/>'
	+ '<circle cx="50" cy="44" r="5" fill="#ffffff"/>'
	+ '</svg>';

/** Иконка для Atlas Update Hub: SVG в data URL (так Atlas не делает сетевых запросов). */
export const UPDATES_ICON = `data:image/svg+xml,${encodeURIComponent(ICON_SVG)}`;

/** Разбирает `CHANGELOG.md` с заголовками `## x.y.z` в заметки для Atlas Update Hub. */
export function parseChangelogNotes(text: string): AtlasCompanionNote[] {
	const entries: Array<{ version: string; date?: string; lines: string[] }> = [];
	for (const line of text.split(/\r?\n/)) {
		const release = RELEASE_HEADING.exec(line);
		if (release) {
			const entry: { version: string; date?: string; lines: string[] } = { version: release[1]!, lines: [] };
			if (release[2]) entry.date = release[2];
			entries.push(entry);
		} else if (OTHER_HEADING.test(line)) {
			entries.push({ version: '', lines: [] });
		} else {
			entries[entries.length - 1]?.lines.push(line);
		}
	}
	const notes: AtlasCompanionNote[] = [];
	const seen = new Set<string>();
	for (const entry of entries) {
		if (!entry.version || seen.has(entry.version)) continue;
		const markdown = entry.lines.join('\n').trim().slice(0, MAX_NOTE_LENGTH);
		if (!markdown) continue;
		seen.add(entry.version);
		notes.push({
			version: entry.version,
			...(entry.date ? { date: entry.date } : {}),
			markdown,
		});
		if (notes.length >= MAX_NOTES) break;
	}
	return notes;
}

/** Данные подписки плагина в Atlas Update Hub. */
export function buildCompanionSignIn(
	manifest: { readonly id: string },
	changelogText: string,
): AtlasCompanionSignIn {
	return {
		id: manifest.id,
		repository: UPDATES_REPOSITORY,
		needsApi: UPDATES_NEEDS_API,
		icon: UPDATES_ICON,
		notes: parseChangelogNotes(changelogText),
	};
}
