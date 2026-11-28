# Supabase

Проект: `smart-support-desk` · регион `eu-central-1` (Frankfurt).

Миграциите в `migrations/` са **приложени през Supabase MCP** с промптове на естествен език в Claude Code (без ръчно писан SQL). Тук са експортирани за справка и за възпроизвеждане.

| Миграция | Съдържание |
|---|---|
| 01_core_tables | `orders`, `support_staff`, `tickets` (номер `T-YYYYMMDD-####`, проверки за статус/отдел/спешност), тригер за `updated_at` |
| 02_kb_logs_memory | `kb_documents` (vector 1536, HNSW cosine), `security_log`, `error_log`, `n8n_chat_histories` |
| 03_rls_policies | RLS на всяка таблица; `private.is_staff()` / `private.is_manager()`; anon без достъп; staff чете и обновява само работните полета на запитване; Realtime за `tickets` |
| 04_storage_ticket_images | Private bucket `ticket-images` (JPG/PNG/WEBP, ≤ 5 MB); anon само качва в `uploads/`; staff чете |
| 05_seed_orders | Поръчки HT-10421…HT-10428 с дати спрямо деня на зареждане |
| 06_advisor_fixes | Изричен deny за server-only таблици; индекс за FK |

Поръчките HT-10429/HT-10430 (копия с личния имейл за реални имейли) се добавят извън миграциите, за да няма лични данни в git.

## Модел на достъп

| Роля | orders | tickets | kb_documents | security_log / error_log | ticket-images |
|---|---|---|---|---|---|
| anon | — | — | — | — | само insert в `uploads/` |
| authenticated, не е в `support_staff` | 0 реда | 0 реда | — | 0 реда | — |
| staff (`agent`) | select | select + update (status, status_reason, final_reply, processed_by) | — | — | select |
| `manager` | select | като staff | — | select | select |
| n8n / server (postgres / service role) | пълен | пълен | пълен | пълен | пълен |

## Проверки
- Security Advisor: **0 находки**.
- `anon` → `permission denied` за `orders`.
- Влязъл не-служител → 0 видими поръчки и запитвания.

## Добавяне на служител
1. Authentication → Users → Add user (имейл + парола), с изключена самостоятелна регистрация.
2. Ред в `support_staff` с `user_id` на потребителя и роля `agent` или `manager`.
