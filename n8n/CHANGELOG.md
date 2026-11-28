# Change log — n8n workflow-и

Най-новите най-горе. SDK кодът на всеки WF е в `n8n/workflows/*.ts`; JSON експортите идват в P6.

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
