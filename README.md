# AtlasVTT Auto-move

Плагин для Obsidian, который расширяет возможности Atlas VTT автоматическим движением токенов по маршрутам и в заданных областях.
Obsidian plugin that adds automatic token movement along routes and within selected areas to Atlas VTT.

## Русский

### Возможности

- **Маршруты токенов**
  - несколько независимых маршрутов: у каждого свой цвет, точки, настройки и набор токенов;
  - ожидание на точках, цикл и обратный ход («туда-обратно»);
  - режимы движения: постоянная скорость (клеток в секунду) или «шаг раз в N секунд»;
  - работа при свёрнутой панели, раздельный запуск и остановка маршрутов.
- **Случайно в области**
  - несколько областей в форме полигона или прямоугольника;
  - постоянное движение по циклу, привязка случайных целей к сетке, случайное ожидание на позиции с диапазоном «от/до»;
  - одновременный запуск нескольких областей с независимыми наборами токенов.
- **Редактирование и индивидуальные настройки**
  - переименование и дублирование маршрутов и областей;
  - перетаскивание точек и вершин мышью, вставка и удаление точек (кнопками или двойным кликом по отрезку);
  - отмена и повтор действий рисования: `Ctrl+Z`, `Ctrl+Shift+Z`, `Ctrl+Y` и кнопки в заголовке панели;
  - для каждого токена: задержка старта и множитель скорости; случайный разброс времени старта;
  - для области: «избегать других токенов» с настраиваемой дистанцией в клетках.
- **Сцены Atlas**
  - сохранение маршрутов, областей и привязанных к ним токенов для каждой сцены;
  - для многоуровневых сцен данные хранятся отдельно для каждого уровня (`mapPath#levelId`); старые общие сохранения по `mapPath` подхватываются как запасной вариант;
  - автоматическое открытие панели в сцене, где уже есть сохранённые маршруты или области;
  - автоматическая смена данных при переключении сцен и уровней.
- **Пошаговый режим Atlas (инициатива)**
  - «Двигаться в свой ход» — токены ждут своего хода и продолжают движение в него;
  - «Один переход за ход» — за ход инициативы выполняется один сегмент маршрута или перехода;
  - «Остановить всё авто-движение» — при активной инициативе движение останавливается;
  - поддерживаются пользовательские стороны боя и равные броски порядка сторон (ходят все стороны с лучшим результатом).
- **Наглядность на карте**
  - подписи имён маршрутов и областей, стрелки направления движения;
  - подсветка привязанных токенов с учётом размера токена (включая крупные и 3D-токены) и подсветка текущей цели.
- **Интерфейс**
  - компактная перетаскиваемая плашка для свёрнутой панели, её позиция запоминается;
  - русский и английский языки: выбор в настройках или автоопределение по языку Obsidian;
  - настройки скорости и шага по умолчанию, привязки к сетке, поведения при инициативе и автооткрытия панели;
  - форма обратной связи в настройках плагина;
  - интеграция с Atlas Update Hub (Atlas VTT 0.25+ / API 0.4+): плагин отображается в окне обновлений Atlas вместе с заметками из `CHANGELOG.md`.

### Требования

- Obsidian 1.8.7 или новее (только настольные системы).
- Atlas VTT 0.26.2 и выше (проверено на 0.26.2 и 0.26.3-beta.0; API 0.3+ в пределах major 0).

### Установка через BRAT
1. Установите BRAT из плагинов сообщества Obsidian.
2. BRAT → Add beta plugin → вставьте https://github.com/HarrowedSpectre/atlas-auto-move.
3. Включите LSS → «Авто-движение токенов (Atlas VTT)» в Настройки → Сторонние плагины.

#### Ручная установка
1. Скачайте `main.js`, `manifest.json` и `styles.css` из релиза.
2. Поместите файлы в папку `<хранилище>/.obsidian/plugins/atlas-auto-move/`.
3. Включите плагин «Авто-движение токенов (Atlas VTT)» в настройках Obsidian → Сторонние плагины.

### Кратко о работе

- Откройте панель через иконку на ленте, команду «Открыть панель авто-движения токенов» или контекстное меню токена.
- На вкладке «Маршруты» нарисуйте точки на карте, отметьте токены и настройте параметры движения.
- На вкладке «Случайно в области» нарисуйте полигон или прямоугольник, выберите токены и параметры случайного перемещения.
- Маршруты, области и привязки токенов сохраняются автоматически для текущей сцены (и уровня карты для многоуровневых сцен).

## English

### Features

- **Token routes**
  - multiple independent routes, each with its own colour, points, settings and tokens;
  - wait timers at points, loop and reverse movement (there and back);
  - movement modes: constant speed (cells per second) or "step every N seconds";
  - keeps running while the panel is collapsed; start and stop routes independently.
- **Random in area**
  - multiple polygon or rectangle areas;
  - continuous loop movement, grid snapping for random targets, optional random wait with a min/max range;
  - run several areas at once with separate token sets.
- **Editing and per-token settings**
  - rename and duplicate routes and areas;
  - drag points and vertices with the mouse, insert and delete points (buttons or double-click on a segment);
  - undo and redo drawing actions: `Ctrl+Z`, `Ctrl+Shift+Z`, `Ctrl+Y` and header buttons;
  - per-token start delay and speed multiplier; random start-time spread;
  - per-area "avoid other tokens" with a configurable distance in cells.
- **Atlas scenes**
  - routes, areas and bound tokens are saved per scene;
  - multi-level scenes store data separately for every level (`mapPath#levelId`); older scene-wide `mapPath` saves are used as a fallback;
  - the panel opens automatically in scenes that already contain saved routes or areas;
  - scene data switches automatically when changing maps and levels.
- **Atlas step mode (initiative)**
  - "Move on its turn" — tokens wait for their turn and continue moving during it;
  - "One segment per turn" — each initiative turn performs one segment of a route or transition;
  - "Stop all auto-move" — movement stops while initiative is active;
  - custom combat sides and tied side-order rolls are supported (all sides with the best roll act).
- **Map visuals**
  - route and area name labels, movement direction arrows;
  - bound-token highlighting scaled to token size (including large and 3D tokens) and current-target highlighting.
- **Interface**
  - compact draggable badge for the collapsed panel with remembered position;
  - Russian and English localisation, selectable in settings or auto-detected from Obsidian's language;
  - defaults for speed and step interval, grid snapping, initiative behaviour and panel auto-open;
  - feedback form in the plugin settings;
  - Atlas Update Hub integration (Atlas VTT 0.25+ / API 0.4+): the plugin appears in Atlas's updates window with notes from `CHANGELOG.md`.

### Requirements

- Obsidian 1.8.7 or newer (desktop only).
- Atlas VTT 0.26.2 or newer (tested on 0.26.2 and 0.26.3-beta.0; API 0.3+ within major 0).

### Installation
Install:
1. install BRAT from Obsidian's community plugins.
2. BRAT → Add beta plugin → Paste https://github.com/HarrowedSpectre/atlas-auto-move
3. Enable «Авто-движение токенов (Atlas VTT)» in Settings → Community plugins.

#### Manual installation
1. Download `main.js`, `manifest.json` and `styles.css` from the release.
2. Put the files into `<vault>/.obsidian/plugins/atlas-auto-move/`.
3. Enable "Авто-движение токенов (Atlas VTT)" in Obsidian Settings → Community plugins.

### Quick usage

- Open the panel from the ribbon icon, the "Open Token Auto-Move panel" command, or the token context menu.
- On the "Routes" tab, draw points on the map, select tokens and configure movement.
- On the "Random in area" tab, draw a polygon or rectangle, select tokens and configure random movement.
- Routes, areas and token bindings are saved automatically for the current scene (and map level for multi-level scenes).
