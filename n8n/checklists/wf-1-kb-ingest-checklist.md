# Чеклист: Smart Support Desk | WF-1 | KB Ingest

## 0. Обща информация
- Цел: наръчникът (Приложение А) се индексира в `kb_documents` за RAG, без дубликати.
- Тригери (v2): Manual Trigger и Google Drive Trigger (`fileUpdated` на конкретния файл, проверка на 5 минути; работи само когато WF-1 е публикуван).
- Вход: Google Drive файл `EAIA_Izpit_Prilozhenia.xlsx`, лист `Наръчник (RAG)` (колони `id`, `section`, `text`; 10 реда, всеки е готово парче). ID на файла е в `Set Ingest Config`.
- Резултат: изтрити стари парчета с `source = drive:EAIA_Izpit_Prilozhenia.xlsx#Наръчник (RAG)` (и стария `handbook.md` от v1), вмъкнати нови с embeddings 1536.
- Външни системи: `Google Drive - EAIE - Smart Support Desk` (OAuth2), `Postgres - EAIE - Smart Support Desk`, `OpenAI account` (embeddings).
- Версия на n8n: self-hosted `n8n.gospodinov.dev`.

## 1. Хепи пат
- [x] On Manual Run / On Handbook Updated → Set Ingest Config → Fetch Handbook From Drive → Extract Handbook Rows → Keep Handbook Rows → Delete Old Chunks → Set Handbook Sections → Split Out Sections → Save Chunks To Vector Store
- [x] Пример: 10 реда в листа → 10 реда в `kb_documents`, content `## <section>\n<text>`, metadata `{source, section, chunk_id}`
- [x] Успех: втори пуск дава същия брой редове
- [x] v1 (GitHub): ръчен пуск 27708 успешен, 11 секции
- [ ] v2 (Drive): ръчен пуск и проверка на броя редове
- [ ] `test_workflow`

## 2. Едж кейсове
| Случай | Очаквано поведение | Нод | Покрит |
|---|---|---|---|
| Файлът липсва / няма достъп / изтекъл OAuth токен | Drive грешка → WF-0; старите парчета **не** са изтрити | Fetch Handbook From Drive | [x] |
| Листът е преименуван или празен | Extract пада или връща 0 реда → delete не се изпълнява, старите парчета остават | Extract Handbook Rows, Keep Handbook Rows | [x] |
| Празни или много къси редове | филтрират се (`section` непразно, `text` ≥ 40 знака) | Keep Handbook Rows | [x] |
| Повторно пускане / тригерът хване няколко промени | `Set Ingest Config` е executeOnce; delete по source → без дубликати | Set Ingest Config, Delete Old Chunks | [x] |
| Редове от v1 (`source = handbook.md`) | трият се заедно с текущия source | Delete Old Chunks | [x] |
| Дълъг ред | Recursive splitter 1000/150 | Split Section Text | [x] |
| Unicode (кирилица, „“) | UTF-8 от xlsx, без промяна | — | [x] |
| OpenAI 429 | retry | Embeddings: OpenAI 1536 | [x] |
| Частичен провал при insert | WF пада → WF-0; пусни отново (delete + insert е идемпотентно) | Save Chunks To Vector Store | [x] |
| Дати / часови зони | N/A | — | N/A |
| Едновременни пускания (ръчно + тригер) | рядко; последното пускане печели, тъй като всяко трие и презаписва целия source | — | [x] |

## 3. Обработка на грешки
- [x] Вход: delete е **след** успешно сваляне и непразен филтриран лист, така че при грешка старите парчета остават
- [x] Drive, Postgres, embeddings: retry 3 × 2 s
- [x] Error Workflow = WF-0 (да се зададе в Settings при публикуването)
- [x] Webhook: N/A
- [x] Повторно изпълнение не дублира

| Нод | Какво може да се обърка | Клас | Поведение | Настройки |
|---|---|---|---|---|
| On Handbook Updated | изтекъл OAuth токен (Testing режим, 7 дни) | фатална | тригерът спира → reconnect на credential-а | poll на 5 мин |
| Fetch Handbook From Drive | 404 / достъп / мрежа | преходна/фатална | retry → WF-0 | retryOnFail 3 / 2000 |
| Extract Handbook Rows | грешен лист / формат | фатална | WF-0 | — |
| Delete Old Chunks | база | преходна | retry → WF-0 | retryOnFail 3 / 2000, executeOnce |
| Save Chunks To Vector Store | база / OpenAI | преходна | retry → WF-0 | retryOnFail 3 / 2000 |

## 4. Имена на нодовете
| № | Име | Тип | По стандарта |
|---|---|---|---|
| 1 | On Manual Run | manualTrigger | [x] |
| 2 | On Handbook Updated | googleDriveTrigger | [x] |
| 3 | Set Ingest Config | set | [x] |
| 4 | Fetch Handbook From Drive | googleDrive (download) | [x] |
| 5 | Extract Handbook Rows | extractFromFile (xlsx) | [x] |
| 6 | Keep Handbook Rows | filter | [x] |
| 7 | Delete Old Chunks | postgres | [x] |
| 8 | Set Handbook Sections | set | [x] |
| 9 | Split Out Sections | splitOut | [x] |
| 10 | Save Chunks To Vector Store | vectorStorePGVector | [x] |
| 11 | Load Section Document | documentDefaultDataLoader | [x] |
| 12 | Split Section Text | textSplitterRecursiveCharacterTextSplitter | [x] |
| 13 | Embeddings: OpenAI 1536 | embeddingsOpenAi | [x] |

## 5. Code нодове
- [x] Няма Code нодове
