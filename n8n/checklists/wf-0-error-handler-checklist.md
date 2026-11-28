# Чеклист: Smart Support Desk | WF-0 | Error Handler

## 0. Обща информация
- Цел: всяка грешка в WF-1…WF-3 се записва в `error_log` и собственикът получава имейл.
- Тригер: Error Trigger (избран като Error Workflow в Settings на останалите WF).
- Вход: обектът на Error Trigger (`execution`, `workflow`).
- Резултат: ред в `error_log`; Gmail известие.
- Външни системи: `Postgres – Supabase SSD` (postgres), `Gmail – Smart Support Desk` (gmailOAuth2).
- Версия на n8n: облачна инстанция (версиите на нодовете от `get_node_types`).

## 1. Хепи пат
- [x] On Workflow Error → Set Error Fields → Save Error To Log → Send Error Alert
- [x] Пример: грешка в `Save Triage Result` на WF-2 → ред `{workflow_name: "Smart Support Desk | WF-2 | Intake & Triage", node_name: "Save Triage Result", error_message, execution_url}` + имейл
- [x] Успех: редът е в `error_log` и имейлът е получен
- [ ] `test_workflow` със симулиран вход на Error Trigger

## 2. Едж кейсове
| Случай | Очаквано поведение | Нод | Покрит |
|---|---|---|---|
| Липсва `execution.url` (ръчно изпълнение) | празно поле, записът продължава | Set Error Fields | [x] |
| Липсва `lastNodeExecuted` (грешка в тригера) | `node_name = null` | Set Error Fields | [x] |
| Много дълго съобщение | съкращава се до 2000 знака | Set Error Fields | [x] |
| Базата е недостъпна | error output → пак се праща имейл | Save Error To Log | [x] |
| Дублирани записи | N/A - всяка грешка е отделно изпълнение | — | N/A |
| Много елементи / пагинация | N/A - един елемент | — | N/A |
| Дати | `created_at` по default на базата (UTC) | — | [x] |
| Едновременни изпълнения | независими insert-и | — | [x] |
| Невалиден формат / Unicode | текстът се записва като е | — | [x] |

## 3. Обработка на грешки
- [x] Вход: N/A - идва от n8n, не от потребител
- [x] Класификация в таблицата долу
- [x] Postgres retry 3 × 2 s
- [x] Самият WF-0 няма Error Workflow (избягваме цикъл)
- [x] Известие: workflow, нод, съобщение, ID и URL на изпълнението, време; без вход на клиента
- [x] Няма продължаване без явна обработка
- [x] Webhook: N/A
- [x] Повторно изпълнение: N/A - няма повторение на Error Trigger

| Нод | Какво може да се обърка | Клас | Поведение | Настройки |
|---|---|---|---|---|
| Save Error To Log | база недостъпна | преходна | retry, после error output към имейла | retryOnFail 3 / 2000, onError continueErrorOutput |
| Send Error Alert | Gmail OAuth изтекъл | фатална | изпълнението пада (видимо в Executions) | без retry |

## 4. Имена на нодовете
- [x] По стандарта
- [ ] Скриптът минава (след изграждане)

| № | Име | Тип | По стандарта |
|---|---|---|---|
| 1 | On Workflow Error | errorTrigger | [x] |
| 2 | Set Error Fields | set | [x] |
| 3 | Save Error To Log | postgres | [x] |
| 4 | Send Error Alert | gmail | [x] |

## 5. Code нодове
- [x] Няма Code нодове
