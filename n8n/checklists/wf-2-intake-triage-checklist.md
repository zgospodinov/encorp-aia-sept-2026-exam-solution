# Чеклист: Smart Support Desk | WF-2 | Intake & Triage

## 0. Обща информация
- Цел: приема запитване от уеба, проверява поръчката (R1) и injection, записва го, отговаря с номер, после го анализира с AI и прилага R2–R8.
- Тригер: Webhook POST (Header Auth `X-Webhook-Key`), Respond to Webhook нодове.
- Вход: JSON по [docs/api-contract.md](../../docs/api-contract.md).
- Резултат: ред в `tickets` (New → краен статус), `security_log` при injection, `error_log` при AI грешка; извикване на WF-3.
- Външни системи: `Postgres – Supabase SSD`, `OpenRouter Encorp Academy Homeworks`, `OpenAI account`, `Header Auth – SSD Ticket Webhook`.
- Версия на n8n: облачна инстанция.

## 1. Хепи пат
- [x] Webhook → Set Ticket Input → Is Input Valid? → Fetch Order → Route By Order Match → Has Injection Phrases? → Classify Injection Risk → Save Ticket As New → Respond Ticket Created → Analyze Sentiment → Classify Department → Set Department → Agent: Draft Reply → Set Policy Facts → Route By Policy Rule → Set Decision Rx → Save Triage Result → Is Reply Needed? → Execute Approval And Reply
- [x] Пример: сценарий 5 (HT-10427, „No Wi-Fi“) → 200 `{ticket_number}`; после Technical support, R7, Auto-answered, WF-3 mode=send
- [x] Успех: 10-те сценария от Приложение В дават очакваните статус/отдел/спешност (P4)
- [ ] `test_workflow` с pin data за всеки клон

## 2. Едж кейсове
| Случай | Очаквано поведение | Нод | Покрит |
|---|---|---|---|
| Празно/липсващо поле | 422 VALIDATION + field | Is Input Valid? | [x] |
| Невалиден имейл / номер | 422 VALIDATION | Is Input Valid? | [x] |
| Главни букви в имейла, интервали | нормализира се | Set Ticket Input | [x] |
| Няма такава поръчка | 422 ORDER_NOT_FOUND | Route By Order Match | [x] |
| Имейлът не съвпада (сценарий 8) | 422 EMAIL_MISMATCH | Route By Order Match | [x] |
| Injection в името или съобщението (сценарий 9) | Manual review + security_log, 200 с номер | Injection Guard | [x] |
| Сума в текста (€500) | игнорира се; ползва се `orders.amount_eur` | Set Policy Facts | [x] |
| Ден 30 / ден 31 | ≤ 30 → в срока | Set Policy Facts | [x] |
| Точно 24 месеца | в гаранция (`plus({months:24}) ≥ today`) | Set Policy Facts | [x] |
| Силно негативно + извън гаранция (сценарий 4) | R6 печели, `R6 (underlying: R5)` | Route By Policy Rule | [x] |
| Немски текст (сценарий 6) | отговор на немски | Agent: Draft Reply | [x] |
| Искане за отстъпка (сценарий 10) | answer_found_in_kb=false → R8 | Route By Policy Rule | [x] |
| Невалиден JSON от агента | error output → error_log + Manual review | Agent: Draft Reply | [x] |
| OpenRouter 429/5xx | retry 3 × 2 s | модели | [x] |
| Повторно изпращане на същото запитване | нов ticket (допустимо за PoC; rate limit в уеба) | — | [x] |
| Много елементи / пагинация | N/A - един елемент на заявка | — | N/A |
| Часови зони | `$today` по зоната на workflow-а (Europe/Sofia в settings) | Set Policy Facts | [x] |
| Едновременни заявки | номерът идва от sequence в базата | Save Ticket As New | [x] |

## 3. Обработка на грешки
- [x] Валидация в началото (Set + IF), невалидното → 422
- [x] Класификация долу
- [x] Retry на Postgres и AI моделите
- [x] Error Workflow = WF-0
- [x] Известие: от WF-0
- [x] Няма продължаване без обработка: агентът е с continueErrorOutput и явен клон
- [x] Webhook: 200 / 422 със стандартното тяло `{error:{code,field?}}`; 401/403 от Header Auth
- [x] Повторно изпълнение: AI частта само update-ва съществуващия ticket по номер

| Нод | Какво може да се обърка | Клас | Поведение | Настройки |
|---|---|---|---|---|
| Fetch Order From Database | база | преходна | retry → WF-0 (уебът показва 503/504) | retryOnFail 3 / 2000, alwaysOutputData |
| Save Ticket As New | база | преходна | retry → WF-0 | retryOnFail 3 / 2000 |
| Classify Injection Risk | модел недостъпен | преходна | retry → WF-0 | retry в модела |
| Analyze Sentiment / Classify Department | модел | преходна | retry → WF-0; ticket остава New | retry в модела |
| Agent: Draft Reply | невалиден изход | AI изход | error_log + Manual review | onError continueErrorOutput |
| Save Triage Result | база | преходна | retry → WF-0 | retryOnFail 3 / 2000 |

## 4. Имена на нодовете
On Ticket Submitted · Set Ticket Input · Is Input Valid? · Respond Validation Error · Fetch Order From Database · Route By Order Match · Respond Order Not Found · Respond Email Mismatch · Has Injection Phrases? · Classify Injection Risk · Model: OpenRouter Guard · Set Injection Reason Heuristic · Set Injection Reason LLM · Save Suspicious Ticket · Save Security Log · Respond Suspicious Ticket Created · Save Ticket As New · Respond Ticket Created · Analyze Sentiment · Model: OpenRouter Sentiment · Classify Department · Model: OpenRouter Classifier · Set Department Technical · Set Department Returns · Set Department Shipping · Set Department Billing · Set Department Other · Agent: Draft Reply · Model: OpenRouter Agent · Tool: Search Handbook · Embeddings: OpenAI 1536 · Parse Agent Output · Save AI Error To Log · Mark Ticket Manual Review · Set Policy Facts · Route By Policy Rule · Set Decision R6 · Set Decision R2 · Set Decision R3 · Set Decision R4 · Set Decision R5 · Set Decision R7 · Set Decision R8 · Save Triage Result · Is Reply Needed? · Execute Approval And Reply

- [x] По стандарта
- [ ] Скриптът минава (след изграждане)

## 5. Code нодове
- [x] Няма Code нодове
