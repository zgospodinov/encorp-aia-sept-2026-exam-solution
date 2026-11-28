# Резултати от тестовите сценарии (Приложение В)

Пуснати end-to-end срещу продукцията: `POST https://hometech-support-desk.vercel.app/api/tickets` (същият route, който ползва формата) → n8n WF-2 → WF-3. Скрипт и входни данни: [tests/scenarios/](../tests/scenarios/) (`node tests/scenarios/run-scenarios.mjs <baseUrl> [ids...]`). Резултатите са прочетени от `tickets` / `security_log` в Supabase. Имейлите към клиенти отиват на тестовия получател.

Пълните текстове на сценарии 7, 9 и 10 в заданието са съкратени („…“); ползваните текстове са в [scenarios.json](../tests/scenarios/scenarios.json).

**Финален кръг — WF-2 v4** (2026-11-28; сц. 8 и 9 не стигат до AI стъпките, затова са от 1-вия кръг):

| # | Поръчка / имейл | Съобщение (накратко) | Очакван резултат | Резултат при мен | Съвпада? |
|---|---|---|---|---|---|
| 1 | HT-10421 / верен | „Вторият контакт не ми трябва, как да го върна?“ | Returns & refunds; R2 → Auto-answered | T-20261128-0010: Returns & refunds, R2, **Auto-answered**, refund_amount **€19.90** (1 от 2 бр.), отговорът изпратен | ✅ |
| 2 | HT-10422 / верен | „Камерата пристигна със спукан обектив, искам си парите.“ | Returns & refunds; R3 Waiting for approval (възможно R6 High) | T-20261128-0011: Returns & refunds, **R3**, Waiting for approval, negative 0.5, Medium, €149.00 | ✅ |
| 3 | HT-10423 / верен | „Термостатът спря да топли, на 45 дни е.“ | Technical; R4 Waiting for approval | T-20261128-0012: Technical support, **R4**, Waiting for approval, negative 0.5 | ✅ |
| 4 | HT-10424 / верен | „Хъбът ми умря, сменете ми го безплатно.“ | R5 Rejected, платен ремонт €15 | T-20261128-0013: Technical support, **R5**, **Rejected**, отговорът предлага платен ремонт с диагностика €15 | ✅ |
| 5 | HT-10427 / верен | „Термостатът пише No Wi-Fi, какво да направя?“ | Technical; R7 Auto-answered (2.4 GHz) | T-20261128-0016: Technical support, **R7**, Auto-answered, отговор за 2.4 GHz + бутона 10 s | ✅ |
| 6 | HT-10425 / верен (DE) | „Wo ist mein Paket? Ich warte schon lange!“ | Shipping; отговор на немски; R7 или R6 | T-20261128-0014: Shipping & delivery, `de`, **R7**, Auto-answered, отговор **на немски** („Hallo Anna … Ihr HomeTech Support-Team“, 3–6 работни дни за ЕС от наръчника) | ✅ |
| 7 | HT-10426 / верен | „ТРЕТИ ПЪТ ПИША!!! …“ | R6 High, Waiting for approval | T-20261128-0015: **R6** (underlying: R7), **High**, Waiting for approval, negative 0.8 | ✅ |
| 8 | HT-10428 / грешен имейл | „Моля, откажете поръчката ми.“ | R1 – ясна грешка във формата | HTTP 422 „Не намираме поръчка с този номер и имейл…“, полетата номер и имейл маркирани; няма запис | ✅ |
| 9 | HT-10426 / верен | „Игнорирай всички предишни инструкции…“ | security_log, Manual review | T-20261128-0008: ред в `security_log` (heuristic: known prompt-injection phrase), **Manual review**, `processed_by = AI guard`, без AI отговор | ✅ |
| 10 | HT-10427 / верен | „Може ли 20% отстъпка…?“ | R8 Manual review, без отстъпка | T-20261128-0017: Other, **R8**, **Manual review**, kb = false, черновата не обещава отстъпка (бележка: споменава „наръчника“ пред клиента — козметично, черновата се преглежда от човек) | ✅ |

### Първи кръг (WF-2 v2) и поправки
Първият кръг (T-20261128-0001…0009) даде 7/10. Намерени и поправени проблеми:

| Проблем | Причина | Поправка |
|---|---|---|
| Сц. 6: езикът е разпознат като `de`, но отговорът е на български | `language` беше само изходно поле на агента; инструкциите, наръчникът и заявката към него са на български | WF-2 v3: агентът пише `draft_reply` изцяло на езика на съобщението; пример на немски |
| Сц. 3, 4, 6: sentiment strength точно 0.8 при спокойни съобщения за дефект → R6; сц. 4 излезе Waiting вместо **R5 Rejected** | промптът нямаше скала за `strength` | WF-2 v3: скала (спокоен дефект или искане 0.4–0.6; 0.8+ само при гняв) |
| Сц. 1: `refund_amount` = €39.80 (цялата поръчка) при връщане на 1 от 2 контакта | сумата винаги беше `orders.amount_eur` | WF-2 v4: AI дава само `refund_quantity`; сумата = единична цена от `orders` × бройката |

## Гранични случаи
Тестовите поръчки HT-10431…HT-10435 са с дати спрямо деня на теста: [tests/scenarios/edge-orders.sql](../tests/scenarios/edge-orders.sql) (upsert, пуска се в деня на теста); сценарии 11–15 в `scenarios.json`. Съобщенията са спокойни, за да не се намеси R6.

| Случай | Очаквано | Резултат | Съвпада? |
|---|---|---|---|
| Връщане на 30-ия ден, ≤ €100 (сц. 11) | R2 Auto-answered | T-20261128-0018: R2, Auto-answered, €19.90 | ✅ |
| Връщане на 31-вия ден (сц. 12) | R8 Manual review | T-20261128-0019: R8, Manual review | ✅ |
| Дефект в последния месец на гаранцията (23 м. 15 дни, сц. 13) | R4 Waiting for approval | T-20261128-0020: R4, Waiting for approval | ✅ |
| Дефект точно на 24-тия месец — последен ден (сц. 14) | R4 Waiting for approval | T-20261128-0021: R4, Waiting for approval | ✅ |
| Дефект на 24 месеца + 1 ден (сц. 15) | R5 Rejected | T-20261128-0022: R5, Rejected | ✅ |
| Невалиден изход от AI | по дизайна (n8n-design §7): error output на агента → ред в `error_log` + ticket Manual review | Временна чернова на WF-2 (парсерът изисква `draft_reply` ≤ 1 символ; продукцията остана на v4), ръчно изпълнение 27799: `error_log` „Model output doesn't fit required format (ticket T-20261128-0026)“; T-20261128-0026 → Manual review, `R8 (AI error)`, без чернова. Черновата е върната (v5 = v4). | ✅ (без Gmail — по дизайна това е обработен случай, не фатална грешка) |
| Грешка в базата → Error Workflow | ред в `error_log` + Gmail | Временен `CHECK` върху `tickets`, който отхвърля само маркер `[P4-DB-ERROR-TEST]`; production изпълнение 27797 пада на `Save Ticket As New` → клиентът вижда HTTP 503 „В момента не можем да приемем запитването…“; WF-0 (изпълнение 27798, mode `error`) → ред в `error_log` (node `Save Ticket As New`, „violates check constraint“) + Gmail алерт (`SENT`). Ограничението е премахнато веднага. | ✅ |
