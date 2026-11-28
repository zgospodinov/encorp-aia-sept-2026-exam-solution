# Чеклист: Smart Support Desk | WF-3 | Approval & Reply

## 0. Обща информация
- Цел: изпраща отговора на клиента автоматично (R2, R5, R7) или след одобрение от служител през Gmail Send and Wait (R3, R4, R6).
- Тригер: Execute Workflow Trigger (вика се от WF-2 без изчакване).
- Вход: `ticket_number, mode, customer_email, customer_first_name, language, draft_reply, summary, department, urgency, policy_decision, order_number, product`.
- Резултат: имейл до клиента (или до `test_recipient`), update на ticket (`final_reply`, `status`, `processed_by`, `status_reason`).
- Външни системи: `Gmail – Smart Support Desk`, `Postgres – Supabase SSD`.
- Версия на n8n: облачна инстанция.

## 1. Хепи пат
- [x] send: Set Reply Config → Fetch Ticket State → Is Ticket Pending? → Route By Reply Mode → Send Reply Email → Save Sent Status
- [x] approval: … → Request Staff Approval → Fetch Ticket After Approval → Route By Staff Decision → Set Final Reply → Send Approved Reply Email → Save Approved Status
- [x] Пример: сценарий 2 (R3) → имейл до одобряващия с форма; „Approve“ без редакция → клиентът получава черновата, статус Approved & sent
- [ ] `test_workflow` (Gmail нодовете с pin data)

## 2. Едж кейсове
| Случай | Очаквано поведение | Нод | Покрит |
|---|---|---|---|
| Празно „Edited reply“ | изпраща се черновата | Set Final Reply | [x] |
| Reject | Rejected + коментар, без имейл | Save Rejected Status | [x] |
| Изтекло изчакване (3 дни) | Manual review, `status_reason = approval timed out` | Route By Staff Decision | [x] |
| Статусът е сменен в таблото междувременно | без имейл, без промяна | Route By Staff Decision | [x] |
| WF-3 пуснат два пъти за същия ticket | вторият спира (final_reply вече има) | Is Ticket Pending? | [x] |
| Seed имейли `example.com` | всичко отива към `test_recipient`, ако е зададен | Set Reply Config | [x] |
| Немски клиент | черновата е на немски; темата е двуезична | Send Reply Email | [x] |
| Много елементи | N/A - един ticket | — | N/A |
| Часови зони | N/A - няма изчисления с дати | — | N/A |

## 3. Обработка на грешки
- [x] Входът идва от WF-2 (типизирани полета на тригера)
- [x] Класификация долу
- [x] Postgres retry; Gmail без retry (не дублираме имейли)
- [x] Error Workflow = WF-0
- [x] Webhook: N/A
- [x] Повторно изпълнение не праща втори имейл (Is Ticket Pending?)

| Нод | Какво може да се обърка | Клас | Поведение | Настройки |
|---|---|---|---|---|
| Send Reply Email / Send Approved Reply Email | Gmail OAuth, квота | фатална | WF-0; ticket остава с предишния статус | без retry |
| Request Staff Approval | Gmail | фатална | WF-0; ticket остава Waiting for approval | без retry, limitWaitTime 3 дни |
| Save * Status | база | преходна | retry → WF-0 (имейлът вече е пратен — видимо в error_log) | retryOnFail 3 / 2000 |

## 4. Имена на нодовете
On Reply Requested · Set Reply Config · Fetch Ticket State · Is Ticket Pending? · Route By Reply Mode · Send Reply Email · Save Sent Status · Request Staff Approval · Fetch Ticket After Approval · Route By Staff Decision · Set Final Reply · Send Approved Reply Email · Save Approved Status · Save Rejected Status · Save Manual Review Status

- [x] По стандарта
- [ ] Скриптът минава (след изграждане)

## 5. Code нодове
- [x] Няма Code нодове
