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
- **Сцены Atlas**
  - сохранение маршрутов, областей и привязанных к ним токенов для каждой сцены;
  - автоматическое открытие панели в сцене, где уже есть сохранённые маршруты или области;
  - автоматическая смена данных при переключении сцен.
- **Пошаговый режим Atlas (инициатива)**
  - «Двигаться в свой ход» — токены ждут своего хода и продолжают движение в него;
  - «Остановить всё авто-движение» — при активной инициативе движение останавливается.
- **Интерфейс**
  - компактная перетаскиваемая плашка для свёрнутой панели, её позиция запоминается;
  - русский и английский языки: выбор в настройках или автоопределение по языку Obsidian;
  - настройки скорости и шага по умолчанию, привязки к сетке, поведения при инициативе и автооткрытия панели.

### Требования

- Obsidian 1.8.7 или новее (только настольные системы).
- Atlas VTT 0.25.0-beta.0 и выше.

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
- Маршруты, области и привязки токенов сохраняются автоматически для текущей сцены.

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
- **Atlas scenes**
  - routes, areas and bound tokens are saved per scene;
  - the panel opens automatically in scenes that already contain saved routes or areas;
  - scene data switches automatically when changing maps.
- **Atlas step mode (initiative)**
  - "Move on its turn" — tokens wait for their turn and continue moving during it;
  - "Stop all auto-move" — movement stops while initiative is active.
- **Interface**
  - compact draggable badge for the collapsed panel with remembered position;
  - Russian and English localisation, selectable in settings or auto-detected from Obsidian's language;
  - defaults for speed and step interval, grid snapping, initiative behaviour and panel auto-open.

### Requirements

- Obsidian 1.8.7 or newer (desktop only).
- Atlas VTT 0.25.0-beta.0 or newer.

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
- Routes, areas and token bindings are saved automatically for the current scene.
