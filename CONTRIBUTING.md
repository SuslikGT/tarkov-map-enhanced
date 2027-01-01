# Разработка Tarkov Map Enhanced

Этот файл для тех, кто собирает программу из исходников. Обычным пользователям он не нужен: скачивайте готовый установщик со страницы [Releases](../../releases).

## Что используется

- Electron 33 и обычный JavaScript без фреймворков.
- Данные карт и заданий лежат в JSON в папке `data/` и собираются скриптами из `scripts/`.
- Сборка идёт через electron-builder в форматах NSIS, portable и zip.

## Запуск

```bash
npm install
npm start
```

## Данные

| Файл | Что содержит | Скрипт сборки |
|---|---|---|
| `data/game-data.json` | локации, категории, иконки | `npm run fetch:data` |
| `data/maps-full.json` | метки, выходы, транзиты, спавны | `scripts/build-maps-full.js` |
| `data/tasks-full.json` | задания: описание, прохождение, награды, скриншоты | `scripts/build-tasks-full-v2.js` |
| `data/quest-tree.json` | дерево заданий по торговцам | `scripts/build-quest-tree.js` |
| `data/quest-exclusive.json` | пары взаимоисключающих заданий | собирается из данных tarkov.dev |

Исходные выгрузки лежат в `data/.cache/` и в репозиторий не входят.

## Версии

Номер состоит из трёх частей и счётчика исправлений: `1.0.6` и `21` дают `1.0.6.21`.

```bash
node scripts/bump-version.js fix     # исправление
node scripts/bump-version.js patch   # новая версия
```

## Сборка

```powershell
$env:ELECTRON_BUILDER_CACHE="$env:LOCALAPPDATA\eb-cache"
$env:CSC_IDENTITY_AUTO_DISCOVERY="false"
npx electron-builder --win --x64
```

При необходимости подпись выполняется вручную через `signtool.exe`. Затем артефакты переименовываются в номер версии, а `latest.yml` обновляется под итоговые имена файлов.

## Структура

```
src/main.js               главный процесс: окно, IPC, карты, обновления
src/preload.js            мост window.api
src/settings.js           настройки пользователя
src/screenshot-watcher.js наблюдение за папкой скриншотов
src/quest-log-parser.js   разбор логов Escape from Tarkov
src/quest-log-watcher.js  наблюдение за логами заданий
src/updates.js            сравнение версий
src/renderer/             интерфейс: карта, задания, дерево, история заданий
assets/markers/           иконки меток
data/                     данные карт, заданий и справочника
scripts/                  сборка данных и версий
```

## Публикация релиза

1. Соберите артефакты и проверьте их.
2. Создайте релиз с тегом `v<версия>` и приложите установщик, portable-версию, архив, `.blockmap` и `latest.yml`.
3. Описание релиза пишите для пользователей: что изменилось и как это заметно в игре.
4. Для бета-версии ставьте отметку prerelease и добавляйте «(beta)» в название.
