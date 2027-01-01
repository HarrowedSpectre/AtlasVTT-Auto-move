# Changelog / История изменений

## 0.1.6

**Русский:**
- Подсветка токена на карте при наведении на строку в списках «Токены маршрута» и «Токены области».

**English:**
- Highlights the token on the map when hovering over its row in the "Route tokens" and "Area tokens" token pickers.

## 0.1.5

**Русский:**
- Совместимость с Atlas VTT 0.26.x: учёт `currentApi`, проверенные версии 0.26.2 и 0.26.3-beta.0.
- Пользовательские стороны боя и равные броски порядка сторон в пошаговом режиме инициативы.
- Подсветка привязанных токенов и текущей цели с учётом размера токена (включая крупные и 3D-токены).
- Отдельное сохранение маршрутов и областей для каждого уровня многоуровневой сцены с запасным чтением старых сохранений.
- Интеграция с Atlas Update Hub: плагин отображается в окне обновлений Atlas вместе с заметками из CHANGELOG.md.

**English:**
- Compatibility with Atlas VTT 0.26.x: `currentApi` support, tested versions 0.26.2 and 0.26.3-beta.0.
- Custom combat sides and tied side-order rolls in initiative step mode.
- Bound-token and current-target highlighting scaled to token size (including large and 3D tokens).
- Routes and areas are stored separately for each level of a multi-level scene, with fallback to older shared saves.
- Atlas Update Hub integration: the plugin appears in Atlas's updates window with notes from CHANGELOG.md.

## 0.1.4

**Русский:**
- Форма обратной связи в настройках плагина.
- Проверка версии Atlas VTT и API с понятным уведомлением при несовместимости.

**English:**
- Feedback form in the plugin settings.
- Atlas VTT and API version check with a clear notification on incompatibility.

## 0.1.3

**Русский:**
- Редактирование маршрутов и областей: переименование, дублирование, перетаскивание точек и вершин мышью, вставка и удаление точек, отмена и повтор действий (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`).
- Индивидуальные настройки токенов: задержка старта, множитель скорости, случайный разброс времени старта, избегание других токенов с настраиваемой дистанцией.
- Пошаговый режим «Один переход за ход» для инициативы Atlas.
- Подписи имён маршрутов и областей, стрелки направления, подсветка привязанных токенов и текущих целей на карте.
- Автотесты UI-сценариев, редактора, настроек токенов и движка, добавлен CI.

**English:**
- Route and area editing: rename, duplicate, drag points and vertices with the mouse, insert and delete points, undo and redo actions (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`).
- Per-token settings: start delay, speed multiplier, random start-time spread, avoid other tokens with a configurable distance.
- "One segment per turn" step mode for Atlas initiative.
- Route and area name labels, direction arrows, bound-token and current-target highlighting on the map.
- Automated UI-scenario, editor, token-settings and engine tests; CI added.

## 0.1.2

**Русский:**
- Накопление активного времени по `dt` с ограничением больших пропусков кадров.
- Перерисовка SVG только при изменениях или во время движения, кэширование контекста карты и `getBoundingClientRect`.
- Гейт инициативы без перебора вкладок Obsidian каждый кадр.
- Предрасчёт центров клеток сетки внутри области и обновление списка токенов после завершения прогонов.

**English:**
- Active time accumulation by `dt` with a cap on large frame gaps.
- SVG redraws only on changes or during movement; map context and `getBoundingClientRect` caching.
- Initiative gate without scanning Obsidian tabs every frame.
- Precomputed grid cell centres inside an area for random movement and token list refresh after runs finish.

## 0.1.1

**Русский:**
- Общая транзакция истории Atlas для нескольких одновременных прогонов.
- Последовательная очередь сохранения сцены и немедленное сохранение важных изменений.
- Проверка совместимости Atlas VTT и уведомление о непроверенной версии.
- Показ привязанных токенов, отсутствующих на карте, с возможностью снять привязку.

**English:**
- Shared Atlas history transaction for multiple simultaneous runs.
- Sequential scene save queue and immediate saving of important changes.
- Atlas VTT compatibility check and untested-version notification.
- Shows bound tokens missing from the map with an option to unbind them.

## 0.1.0

**Русский:**
- Маршруты с несколькими точками, ожиданием на точках, циклом и обратным ходом.
- Случайное движение токенов в полигоне или прямоугольной области.
- Сохранение маршрутов и областей по сценам Atlas, перетаскиваемая свёрнутая плашка.
- Русский и английский интерфейс.

**English:**
- Multi-point routes with per-point waits, loop and reverse movement.
- Random token movement inside a polygon or rectangle area.
- Routes and areas saved per Atlas scene; draggable collapsed badge.
- Russian and English interface.

## 0.0.1

**Русский:**
- Первая версия плагина «Авто-движение токенов (Atlas VTT)».

**English:**
- Initial release of the Token Auto-Move (Atlas VTT) plugin.
