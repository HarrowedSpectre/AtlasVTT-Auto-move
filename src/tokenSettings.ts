/** Индивидуальные настройки движения токена: задержка старта и множитель скорости. */
export interface TokenMoveSettings {
	startDelay: number;
	speedFactor: number;
}

export type TokenMoveSettingsMap = Record<string, TokenMoveSettings>;

export function defaultTokenMoveSettings(): TokenMoveSettings {
	return { startDelay: 0, speedFactor: 1 };
}

export function sanitizeStartDelay(value: unknown): number {
	const num = typeof value === 'number' && Number.isFinite(value) ? value : 0;
	return Math.max(0, num);
}

export function sanitizeSpeedFactor(value: unknown): number {
	const num = typeof value === 'number' && Number.isFinite(value) ? value : 1;
	return Math.max(0.05, num);
}

export function sanitizeSpread(value: unknown): number {
	const num = typeof value === 'number' && Number.isFinite(value) ? value : 0;
	return Math.max(0, num);
}

export function sanitizeAvoidDistance(value: unknown): number {
	const num = typeof value === 'number' && Number.isFinite(value) ? value : 1;
	return Math.max(0, num);
}

/** Приводит сохранённые настройки токенов к безопасному виду. */
export function sanitizeTokenMoveSettings(raw: unknown): TokenMoveSettingsMap {
	const result: TokenMoveSettingsMap = {};
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
	for (const [tokenId, value] of Object.entries(raw)) {
		if (!tokenId || !value || typeof value !== 'object') continue;
		const item = value as { startDelay?: unknown; speedFactor?: unknown };
		result[tokenId] = {
			startDelay: sanitizeStartDelay(item.startDelay),
			speedFactor: sanitizeSpeedFactor(item.speedFactor),
		};
	}
	return result;
}

export function getTokenMoveSettings(map: TokenMoveSettingsMap | undefined, tokenId: string): TokenMoveSettings {
	const saved = map?.[tokenId];
	if (!saved) return defaultTokenMoveSettings();
	return {
		startDelay: sanitizeStartDelay(saved.startDelay),
		speedFactor: sanitizeSpeedFactor(saved.speedFactor),
	};
}

export function setTokenMoveSettings(
	map: TokenMoveSettingsMap,
	tokenId: string,
	patch: Partial<TokenMoveSettings>,
): void {
	const current = getTokenMoveSettings(map, tokenId);
	map[tokenId] = {
		startDelay: sanitizeStartDelay(patch.startDelay ?? current.startDelay),
		speedFactor: sanitizeSpeedFactor(patch.speedFactor ?? current.speedFactor),
	};
}
