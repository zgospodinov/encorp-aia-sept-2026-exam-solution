# Change log — n8n workflow-и

Най-новите най-горе. SDK кодът на всеки WF е в `n8n/workflows/*.ts`, JSON експортите (за импорт) са в `n8n/workflows/*.json`.

## 2026-11-28 — P6 JSON експорти
- Експортирани публикуваните версии: WF-0 `bde8e45f`, WF-1 `9ee43196`, WF-2 v4 `75f08bd0`, WF-3 `c77ee7b1` → `n8n/workflows/*.json`.
- Почистени със `n8n/scripts/sanitize-export.mjs`: без ID на credentials (само имена), placeholders за `alert_to`, `approver_email`, `test_recipient` (празен) и Drive file ID; скриптът спира, ако остане имейл адрес.
- В n8n няма промени.

## 2026-11-28 — P4 тестове, публикуване на WF-2 v4
- WF-2 v4 публикуван (`75f08bd0`); сценарии 1–10 и граничните случаи 11–15 съвпадат (docs/test-results.md).
- Тест за невалиден AI изход: временна чернова `TEMP P4 - force invalid AI output` (не е публикувана), ръчно изпълнение 27799, после `v5 - revert` (съдържание = v4). Продукцията остана на v4 през цялото време.
- Тест за WF-0: временен CHECK в базата (не в n8n) → изпълнения 27797 (WF-2, error) и 27798 (WF-0, error_log + Gmail).

## 2026-11-28 — WF-2 v4: сума за частично връщане (P4)
- Досега `refund_amount` беше винаги цялата поръчка (сц. 1: €39.80 за връщане на 1 от 2 контакта).
- `Set Order Facts`: нови `order_quantity` (от „(N бр.)“ в `product`, иначе 1) и `unit_price`.
- `Agent: Draft Reply` + `Parse Agent Output`: ново задължително поле `refund_quantity` (integer ≥ 0, 0 = цялата поръчка или неясно); количеството е в ORDER FACTS; нов пример.
- `Set Policy Facts`: `refund_amount = unit_price × refund_quantity` при 1 ≤ q < order_quantity, иначе сумата на поръчката. Сумата никога не идва от AI; R2/R3 са непроменени (сумата на поръчката).

## 2026-11-28 — WF-2 v3: език на отговора + калибровка на sentiment (P4)
- `Agent: Draft Reply`: `draft_reply` изцяло на езика на клиента (досега `language` беше само изходно поле и при немско запитване отговорът излизаше на български — сц. 6, T-20261128-0006); името се пише както е в ORDER FACTS; нов пример на немски.
- `Analyze Sentiment`: скала за `strength` — спокойно съобщение за дефект или искане е 0.4–0.6; 0.8+ само при гняв (главни букви, `!!!`, заплахи, повторно писане). Досега сц. 3, 4 и 6 получаваха точно 0.8 → R6, а сц. 4 трябва да е R5 Rejected.
- Прагът `negative_strength_threshold = 0.8` и редът R6 → R2–R5 остават непроменени.

## 2026-11-28 — Публикуване
- WF-1 v2 пуснат ръчно (execution 27729): `kb_documents` = 10 реда, само `source = drive:EAIA_Izpit_Prilozhenia.xlsx#Наръчник (RAG)`, старите `handbook.md` са изтрити.
- WF-0 публикуван и избран като Error Workflow (`settings.errorWorkflow = GcGCqTdB2wRttuqf`) в WF-1, WF-2 и WF-3.
- Публикувани: WF-0, WF-1 (Drive тригерът вече следи файла), WF-3, WF-2.
- Production webhook: `POST https://n8n.gospodinov.dev/webhook/ssd-ticket`, header `X-Webhook-Key` → Vercel `N8N_TICKET_WEBHOOK_URL`.

## 2026-11-28 — WF-1 v2: наръчник от Google Drive + тригер при промяна
- Източник: Drive `EAIA_Izpit_Prilozhenia.xlsx`, лист `Наръчник (RAG)` (10 реда id / section / text) вместо GitHub raw `handbook.md`.
- Нов тригер `On Handbook Updated` (Google Drive Trigger, `fileUpdated`, 5 мин) до `On Manual Run`; работи само в публикуван WF.
- Нови нодове `Fetch Handbook From Drive`, `Extract Handbook Rows`, `Keep Handbook Rows`; махнати `Fetch Handbook From GitHub`, `Keep Handbook Sections`.
- `Delete Old Chunks` е след непразното извличане и трие и стария `source = handbook.md` (от ръчния пуск 27708 на v1).
- Credential `Google Drive - EAIE - Smart Support Desk` (OAuth, Testing → reconnect на 7 дни).
- Причина: заявка на потребителя — файлът вече е в Drive; заданието позволява Drive като източник.

## 2026-11-28 — P3: първо изграждане през n8n MCP
Папка `Smart Support Desk` (личен проект). Всички WF са **непубликувани**.

| WF | n8n ID | Версия | Бележка |
|---|---|---|---|
| WF-0 Error Handler | `GcGCqTdB2wRttuqf` | v1 - initial | Error Trigger → error_log → Gmail |
| WF-1 KB Ingest | `3wH4XWlmTyN0MCgB` | v1 - initial | GitHub raw handbook → delete by source → PGVector 1536 |
| WF-2 Intake & Triage | `bED1K3MoB6wO6bpf` | v1 - initial | 50 нода; test_workflow (сценарий 4, pin data) → R6 (underlying: R5), High |
| WF-3 Approval & Reply | `Tw9AsOxwGR4HDOzJ` | v2 - fix test recipient redirect | v1: полетата recipient/test_banner четяха съседни полета на същия Set (не работи) → изчисляват се в Gmail нодовете |

Отворено: правилните credentials (n8n закачи автоматично чужди), Error Workflow в Settings, `approver_email` / `test_recipient` / `alert_to`, първо пускане на WF-1, тестове P4.
