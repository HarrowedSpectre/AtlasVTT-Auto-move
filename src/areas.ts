import type { Point } from './geometry';
import { t } from './i18n';
import { ROUTE_COLORS } from './routes';
import type { TokenMoveSettingsMap } from './tokenSettings';

export type AreaShape = 'polygon' | 'rect';

/** Область случайного перемещения токенов («Случайно в области»). */
export interface Area {
	id: string;
	name: string;
	color: string;
	points: Point[];
	closed: boolean;
	shape: AreaShape;
	/** Постоянно выбирать новые случайные точки в области. */
	loop: boolean;
	/** Привязка случайных целей к центру клетки. */
	snap: boolean;
	/** Случайное ожидание на точке прибытия (работает при цикле). */
	randomWait: boolean;
	waitMin: number;
	waitMax: number;
	tokenIds: Set<string>;
	/** Индивидуальные настройки токенов (задержка старта, множитель скорости). */
	tokenSettings: TokenMoveSettingsMap;
	/** Случайный разброс времени старта токенов, секунд. */
	startSpread: number;
	/** Учитывать другие токены как препятствия при выборе случайной цели. */
	avoidOtherTokens: boolean;
	/** Минимальная дистанция до других токенов, клеток. */
	avoidDistanceCells: number;
}

export const AREA_COLORS: readonly string[] = ROUTE_COLORS;

let areaSeq = 0;

export function nextAreaId(): string {
	areaSeq += 1;
	return `area-${Date.now().toString(36)}-${areaSeq}`;
}

export function createArea(areas: readonly Area[], tokenIds: readonly string[] = []): Area {
	const usedColors = new Set(areas.map((area) => area.color));
	const color = AREA_COLORS.find((item) => !usedColors.has(item)) ?? AREA_COLORS[areas.length % AREA_COLORS.length]!;
	const names = new Set(areas.map((area) => area.name));
	let num = areas.length + 1;
	let name = t('areas.defaultName', { n: num });
	while (names.has(name)) {
		num++;
		name = t('areas.defaultName', { n: num });
	}
	const area: Area = {
		id: nextAreaId(),
		name,
		color,
		points: [],
		closed: false,
		shape: 'polygon',
		loop: false,
		snap: false,
		randomWait: false,
		waitMin: 1,
		waitMax: 5,
		tokenIds: new Set(),
		tokenSettings: {},
		startSpread: 0,
		avoidOtherTokens: true,
		avoidDistanceCells: 1,
	};
	for (const tokenId of tokenIds) area.tokenIds.add(tokenId);
	return area;
}

/** Добавляет новую область; указанные токены забираются из других областей. */
export function addArea(areas: Area[], tokenIds: readonly string[] = []): Area {
	const area = createArea(areas, []);
	areas.push(area);
	for (const tokenId of tokenIds) assignAreaToken(areas, area.id, tokenId);
	return area;
}

/** Закрепляет токен за областью, убирая его из остальных (один токен — одна область). */
export function assignAreaToken(areas: readonly Area[], areaId: string, tokenId: string): void {
	for (const area of areas) {
		if (area.id === areaId) area.tokenIds.add(tokenId);
		else area.tokenIds.delete(tokenId);
	}
}

export function unassignAreaToken(areas: readonly Area[], areaId: string, tokenId: string): void {
	areas.find((area) => area.id === areaId)?.tokenIds.delete(tokenId);
}

export function areaOfToken(areas: readonly Area[], tokenId: string): Area | undefined {
	return areas.find((area) => area.tokenIds.has(tokenId));
}

export function removeArea(areas: Area[], areaId: string): boolean {
	const index = areas.findIndex((area) => area.id === areaId);
	if (index < 0) return false;
	areas.splice(index, 1);
	return true;
}

/** Убирает из областей токены, которых больше нет на карте. */
export function pruneMissingAreaTokens(areas: readonly Area[], existing: ReadonlySet<string>): void {
	for (const area of areas) {
		for (const tokenId of [...area.tokenIds]) {
			if (!existing.has(tokenId)) area.tokenIds.delete(tokenId);
		}
	}
}
