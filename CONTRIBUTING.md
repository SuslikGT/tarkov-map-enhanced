# Разработка Tarkov Map Enhanced

Этот файл — для тех, кто собирает программу из исходников. Обычным пользователям он не нужен: скачивайте готовый установщик со страницы [Releases](../../releases).

## Стек

- Electron 33, чистый JavaScript без фреймворков
- Данные карт и заданий — JSON в `data/`, собираются скриптами из `scripts/`
- Сборка — electron-builder, NSIS + portable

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
| `data/quest-tree.json` | древо заданий по торговцам | `scripts/build-quest-tree.js` |

Исходные выгрузки лежат в `data/.cache/` и в репозиторий не входят.

## Версии

Номер состоит из трёх частей плюс счётчик исправлений: `1.0.6` + `21` → `1.0.6.21`.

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

Подпись выполняется вручную `signtool.exe` с сертификатом `CN=SuslikGT`, затем артефакты переименовываются в четырёхчастный номер и обновляется `dist/latest.yml`.

## Структура

```
src/main.js              главный процесс: окно, IPC, карты, обновления
src/preload.js           мост window.api
src/settings.js          настройки пользователя
src/screenshot-watcher.js наблюдение за папкой скриншотов
src/updates.js           сравнение версий
src/quest-parse.js       разбор страниц заданий
src/renderer/            интерфейс: карта, задания, древо
assets/markers/          иконки меток
data/                    данные карт и заданий
scripts/                 сборка данных и версий
```

## Публикация релиза

1. Соберите и подпишите артефакты.
2. Создайте релиз с тегом `v<версия>` и приложите `-x64.exe`, `-portable.exe`, `.blockmap`, `latest.yml`.
3. Описание релиза — для пользователей: что изменилось и как это заметно в игре.
