# Договор между уеб приложението и n8n

Браузърът **никога** не вика n8n. Всички извиквания минават през server-side API route-ове във Vercel, които добавят тайния header. URL-ите и тайната са само в env на сървъра (`N8N_*`).

## WF-2 Intake & Triage — `POST {N8N_TICKET_WEBHOOK_URL}`

Вика се от `POST /api/tickets` ([web/src/app/api/tickets/route.ts](../web/src/app/api/tickets/route.ts)) след валидация със zod.

**Headers:** `Content-Type: application/json`, `{N8N_WEBHOOK_HEADER_NAME}: {N8N_WEBHOOK_SECRET}` (n8n Header Auth credential).

**Тяло:**
```json
{
  "customer_name": "Мария Петрова",
  "customer_email": "maria.petrova@example.com",
  "order_number": "HT-10421",
  "message": "…",
  "submitted_at": "2026-11-28T10:00:00.000Z"
}
```
Имейлът е с малки букви, номерът на поръчката — с главни (нормализирани от API route-а).

**Отговори на n8n (Respond to Webhook):**

| Случай | HTTP | Тяло | Какво вижда клиентът |
|---|---|---|---|
| Записано запитване (вкл. injection → Manual review) | 200 | `{ "ticket_number": "T-20261128-0001" }` | номер + очаквано време за отговор |
| R1: няма такава поръчка | 422 | `{ "error": { "code": "ORDER_NOT_FOUND" } }` | „Не намираме поръчка с този номер и имейл…“ |
| R1: имейлът не съвпада | 422 | `{ "error": { "code": "EMAIL_MISMATCH" } }` | същото съобщение (не издаваме кои поръчки съществуват) |
| Невалидно поле | 422 | `{ "error": { "code": "VALIDATION", "field": "message" } }` | полето е отбелязано във формата |
| Грешен ключ | 401/403 | — | „В момента не можем да приемем запитването…“ |
| n8n недостъпен / неактивен WF / 5xx | — | — | същото, HTTP 503 |
| Над 55 s | — | — | „Обработката отне твърде дълго…“, HTTP 504 |

n8n отговаря **веднага след R1, injection проверката и записа със статус New**; AI стъпките продължават в същото изпълнение и таблото се обновява на живо (Realtime).

Мапването е в [web/src/lib/tickets/submit.ts](../web/src/lib/tickets/submit.ts) и е покрито от unit тестове.

## Защити на публичния endpoint
- Валидация със zod (същата схема в браузъра и на сървъра).
- Honeypot поле `website`.
- Rate limit 5 заявки/минута на IP (в паметта на инстанцията; best effort във Vercel).
- `maxDuration = 60`, timeout към n8n 55 s.
