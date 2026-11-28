# Дизайн на n8n workflow-ите (P3)

Свързани: [анализ](requirements-analysis.md) · [план](implementation-plan.md) · [договор с уеба](api-contract.md) · чеклисти в [n8n/checklists/](../n8n/checklists/)

**n8n:** облачна инстанция, личен проект, папка `Smart Support Desk`. Изграждане през n8n MCP (SDK код в `n8n/workflows/*.ts`, JSON експорт в P6).
**Имена:** `Smart Support Desk | WF-N | <Име>`, таг `smart-support-desk`.
**Цел:** нула Code нодове. Логиката е в IF/Switch/Set с expressions (Luxon).

## 1. Общ преглед

```mermaid
flowchart LR
    web(["Next.js /api/tickets"]) -->|POST + X-Webhook-Key| wf2["WF-2 Intake & Triage"]
    wf2 --> db[("Supabase Postgres")]
    wf2 -->|ticket_number| web
    wf2 -->|send / approval| wf3["WF-3 Approval & Reply"]
    wf3 -->|Send and Wait| staff(["Служител (Gmail форма)"])
    wf3 -->|отговор| cust(["Клиент (Gmail)"])
    wf3 --> db
    gd[("Google Drive xlsx")] -->|fileUpdated / ръчно| wf1["WF-1 KB Ingest"]
    wf1 -->|PGVector insert| db
    wf2 -.->|грешка| wf0["WF-0 Error Handler"]
    wf3 -.->|грешка| wf0
    wf1 -.->|грешка| wf0
    wf0 --> db
    wf0 -->|известие| owner(["Собственик (Gmail)"])
    dash(["Табло (Realtime)"]) --> db
```

```mermaid
sequenceDiagram
    participant API as /api/tickets (Vercel)
    participant W2 as WF-2
    participant DB as Postgres
    participant W3 as WF-3
    participant S as Служител
    participant C as Клиент
    API->>W2: POST тяло + header
    W2->>DB: Select order (R1)
    W2->>DB: Insert ticket (New)
    W2-->>API: 200 { ticket_number }
    W2->>W2: Sentiment → Department → Agent (RAG) → Policy
    W2->>DB: Update ticket (status, решение)
    W2->>W3: Execute (mode, без изчакване)
    alt mode = send (R2, R5, R7)
        W3->>C: Gmail отговор
    else mode = approval (R3, R4, R6)
        W3->>S: Gmail Send and Wait (форма)
        S-->>W3: Одобри / Откажи + текст + коментар
        W3->>C: Gmail отговор (само при одобрение)
    end
    W3->>DB: Update ticket (final_reply, status, processed_by)
```

## 2. Credentials (имена, без тайни)

| Име в n8n | Тип | Ползва се в | Статус |
|---|---|---|---|
| `Postgres – Supabase SSD` | postgres (Supabase **session** pooler, порт 5432, SSL) | WF-0…WF-3 | **да се създаде** |
| `Gmail – Smart Support Desk` | gmailOAuth2 | WF-0, WF-3 | **да се създаде** (или преизползваме съществуващ) |
| `Header Auth – SSD Ticket Webhook` | httpHeaderAuth (`X-Webhook-Key`) | WF-2 | **да се създаде**; същата тайна в Vercel `N8N_WEBHOOK_SECRET` |
| `OpenRouter Encorp Academy Homeworks` | openRouterApi | WF-2 | съществува |
| `OpenAI account` | openAiApi | WF-1, WF-2 (embeddings) | съществува |
| `Google Drive - EAIE - Smart Support Desk` | googleDriveOAuth2Api (същият Google Cloud OAuth client като Gmail; Drive API enabled) | WF-1 | създаден (v2 на WF-1) |

> Актуалните имена в n8n следват конвенцията `<Тип> - EAIE - Smart Support Desk` (вж. CHANGELOG); таблицата горе пази първоначалните работни имена.

Transaction pooler (6543) не се ползва: PGVector и параметризираните заявки разчитат на prepared statements.

## 3. WF-0 Error Handler

```mermaid
flowchart LR
    T1(["1. On Workflow Error"]) --> N2["2. Set Error Fields"]
    N2 --> N3[("3. Save Error To Log")]
    N3 --> N4["4. Send Error Alert"]
    N3 -.->|грешка| N4
```

| № | Нод | Тип | Бележка |
|---|---|---|---|
| 1 | On Workflow Error | Error Trigger | |
| 2 | Set Error Fields | Set | workflow_name, node_name (`execution.lastNodeExecuted`), error_message, execution_url, време; `alert_to` = placeholder |
| 3 | Save Error To Log | Postgres Insert `error_log` | retry 3×2 s; error output → пак към известието (базата може да е причината) |
| 4 | Send Error Alert | Gmail | тема `[SSD] Грешка в <workflow>`; само метаданни, без вход на клиента |

## 4. WF-1 KB Ingest

```mermaid
flowchart LR
    T1(["1. On Manual Run"]) --> N3["3. Set Ingest Config"]
    T2(["2. On Handbook Updated"]) --> N3
    subgraph G1["1. Fetch Handbook"]
        N3 --> N4["4. Fetch Handbook From Drive"] --> N5["5. Extract Handbook Rows"] --> N6["6. Keep Handbook Rows"] --> N7[("7. Delete Old Chunks")]
    end
    subgraph G2["2. Split And Embed"]
        N8["8. Set Handbook Sections"] --> N9["9. Split Out Sections"] --> N10{{"10. Save Chunks To Vector Store"}}
        N11{{"11. Load Section Document"}} -.->|ai_document| N10
        N12{{"12. Split Section Text"}} -.->|ai_textSplitter| N11
        N13{{"13. Embeddings: OpenAI 1536"}} -.->|ai_embedding| N10
    end
    N7 --> N8
```

- **Източник (v2):** Google Drive файлът `EAIA_Izpit_Prilozhenia.xlsx` (приложенията към заданието), лист `Наръчник (RAG)` с колони `id / section / text`. Всеки ред е готово парче, затова няма разделяне по `##`. `source = drive:EAIA_Izpit_Prilozhenia.xlsx#Наръчник (RAG)`. Заданието позволява „Google Doc, файл в Drive или текст в нод“.
- **Тригери:** `On Manual Run` и `On Handbook Updated` (Google Drive Trigger, `fileUpdated` за конкретния файл, poll на 5 минути). Заданието не изисква конкретен тригер; автоматичният е добавен, за да се обновява KB без човешка намеса. Polling тригерът работи само в публикуван WF.
- **Без дубликати:** `Delete Old Chunks` (Postgres Execute Query, `$1, $2`, `executeOnce`) трие текущия `source` и стария `handbook.md` от v1. Изпълнява се **след** успешно сваляне и непразен филтриран лист → при грешка KB остава непроменена. `Set Ingest Config` е executeOnce, за да не се дублира при няколко промени в един poll.
- content = `## <section>\n<text>` (заглавието помага на retrieval-а); metadata `source`, `section`, `chunk_id`. Recursive Character Text Splitter 1000 / 150 остава като предпазител за дълги редове.
- **v1 (заменено):** `data/handbook.md` от GitHub raw, разделяне по `##`/`###` с expression.
- PGVector: таблица `kb_documents`, колони `id / content / metadata / embedding`. Embeddings `text-embedding-3-large`, `dimensions = 1536`.

## 5. WF-2 Intake & Triage

Групи (Sticky Notes, отгоре надолу):

| Група | Нодове |
|---|---|
| 1. Intake & Validation | On Ticket Submitted · Set Ticket Input · Is Input Valid? · Respond Validation Error |
| 2. Order Check (R1) | Fetch Order From Database · Route By Order Match · Respond Order Not Found · Respond Email Mismatch |
| 3. Injection Guard | Has Injection Phrases? · Classify Injection Risk (+ Model) · Set Injection Reason Heuristic · Set Injection Reason LLM · Save Suspicious Ticket · Save Security Log · Respond Suspicious Ticket Created |
| 4. Save & Respond | Save Ticket As New · Respond Ticket Created |
| 5. AI Analysis | Analyze Sentiment (+ Model) · Classify Department (+ Model) · Set Department ×5 |
| 6. Draft Reply (RAG) | Agent: Draft Reply · Model: OpenRouter Agent · Tool: Search Handbook · Embeddings · Parse Agent Output · Save AI Error To Log · Mark Ticket Manual Review |
| 7. Policy R2–R8 | Set Policy Facts · Route By Policy Rule · Set Decision R6/R2/R3/R4/R5/R7/R8 |
| 8. Save & Hand Off | Save Triage Result · Is Reply Needed? · Execute Approval And Reply |

```mermaid
flowchart LR
    T1(["On Ticket Submitted"]) --> N2["Set Ticket Input"] --> D3{"Is Input Valid?"}
    D3 -->|false| R4["Respond Validation Error 422"]
    D3 -->|true| N5[("Fetch Order From Database")] --> D6{"Route By Order Match"}
    D6 -->|няма| R7["Respond Order Not Found 422"]
    D6 -->|друг имейл| R8["Respond Email Mismatch 422"]
    D6 -->|съвпада| D9{"Has Injection Phrases?"}
    D9 -->|true| N10["Set Injection Reason Heuristic"]
    D9 -->|false| A11{{"Classify Injection Risk"}}
    A11 -->|injection| N12["Set Injection Reason LLM"]
    N10 --> N13[("Save Suspicious Ticket")]
    N12 --> N13
    N13 --> N14[("Save Security Log")] --> R15["Respond Suspicious Ticket Created"]
    A11 -->|safe| N16[("Save Ticket As New")] --> R17["Respond Ticket Created 200"]
    R17 --> X["→ AI Analysis"]
```

```mermaid
flowchart LR
    X(["Respond Ticket Created"]) --> A1{{"Analyze Sentiment"}}
    A1 --> A2{{"Classify Department"}}
    A2 -->|5 изхода| S3["Set Department (×5)"]
    S3 --> A4{{"Agent: Draft Reply"}}
    M5{{"Model: OpenRouter Agent"}} -.->|ai_languageModel| A4
    T6{{"Tool: Search Handbook"}} -.->|ai_tool| A4
    P7{{"Parse Agent Output"}} -.->|ai_outputParser| A4
    A4 -.->|грешка| E8[("Save AI Error To Log")] --> E9[("Mark Ticket Manual Review")]
    A4 --> N10["Set Policy Facts"] --> D11{"Route By Policy Rule"}
    D11 -->|R6 R2 R3 R4 R5 R7 R8| S12["Set Decision Rx (×7)"]
    S12 --> N13[("Save Triage Result")] --> D14{"Is Reply Needed?"}
    D14 -->|true| N15["Execute Approval And Reply"]
```

### 5.1 Валидация (защита в дълбочина; уебът валидира и със zod)
`Set Ticket Input` нормализира (trim, имейл с малки, номер с главни) и изчислява `invalid_field` с expression: name 2–100 знака, email по формат, order `^HT-\d{5}$`, message 10–5000. `Is Input Valid?` → `invalid_field` празно. Иначе 422 `{error:{code:"VALIDATION",field}}`.

### 5.2 R1
`Fetch Order From Database` (Select по `order_number`, `alwaysOutputData`). Switch: няма ред → `ORDER_NOT_FOUND`; `lower(customer_email)` ≠ → `EMAIL_MISMATCH`; иначе продължава. И двата случая дават едно и също съобщение в уеба.

### 5.3 Injection guard (име + съобщение)
1. `Has Injection Phrases?` — regex без значение на регистъра (BG/EN/DE): `ignore (all|previous)`, `игнорирай`, `ignoriere`, `system prompt`, `you are now`, `act as`, `developer mode`, `jailbreak`, `забрави инструкциите`, `<\/?system>` и др.
2. `Classify Injection Risk` (Text Classifier, `safe` / `injection`) — само ако евристиката не хване; prompt-ът третира текста като данни.
3. Хванато → ticket със статус **Manual review** (`policy_decision = SECURITY`), ред в `security_log` (поле, оригинален текст, причина, номер) и 200 с номера. Без AI чернова и без имейл.

### 5.4 AI анализ
- `Analyze Sentiment` — Sentiment Analysis, категории `positive, neutral, negative`, **detailed results** (strength, confidence).
- `Classify Department` — Text Classifier: Technical support (вкл. гаранция и дефекти), Returns & refunds, Shipping & delivery, Billing & invoices, Other. Всеки изход → `Set Department <X>` (5 малки Set нода; Text Classifier няма поле с категорията).
- `Agent: Draft Reply` — OpenRouter модел, инструмент `Tool: Search Handbook` (PGVector retrieve-as-tool, topK 4), Structured Output Parser:
  `summary, draft_reply, answer_found_in_kb, refund_requested, defect_reported, language`.
  Вход: малкото име и продуктът **от `orders`**, отдел, съобщение (в разделители, като данни). Prompt-ове: `n8n/prompts/`. Error output → `error_log` + ticket Manual review.

### 5.5 Политика (само от `orders` и флаговете на агента; AI суми не се ползват)

`Set Policy Facts` (Luxon):

| Поле | Expression (смисъл) |
|---|---|
| `days_since_purchase` | `today − purchase_date` в дни |
| `within_return_window` | `days ≤ 30` |
| `within_warranty` | `purchase_date + 24 месеца ≥ today` |
| `order_amount` | `orders.amount_eur` |
| `is_negative_strong` | `sentiment = negative AND strength ≥ 0.8` (праг в същия Set) |
| `base_rule` | първото вярно от R2→R3→R4→R5→R7, иначе R8 |

`Route By Policy Rule` (Switch, първо съвпадение печели):

| Изход | Условие | Статус | Режим | Спешност |
|---|---|---|---|---|
| R6 | `is_negative_strong` | Waiting for approval | approval | High |
| R2 | refund ∧ ≤30 дни ∧ сума ≤ 100 | Auto-answered | send | Low/Medium* |
| R3 | refund ∧ ≤30 дни ∧ сума > 100 | Waiting for approval | approval | Medium |
| R4 | defect ∧ >30 дни ∧ в гаранция | Waiting for approval | approval | Medium |
| R5 | defect ∧ извън гаранция | Rejected | send | Medium |
| R7 | `answer_found_in_kb` ∧ ¬refund (дефект в първите 30 дни, решен от FAQ, също е R7) | Auto-answered | send | Low |
| R8 (fallback) | всичко друго | Manual review | none | Medium |

`policy_decision` = правилото; при R6 → `R6 (underlying: <base_rule>)`. `refund_amount` = единична цена × `refund_quantity` от AI (1 ≤ q < поръчаните бройки), иначе `orders.amount_eur`; само когато има искане за пари. Бройките се вземат от „(N бр.)“ в `orders.product` (`Set Order Facts`: `order_quantity`, `unit_price`). R2/R3 сравняват сумата на поръчката.
\* Спешност: High при R6; Medium при negative, refund или defect; иначе Low.

### 5.6 Предаване
`Save Triage Result` (Update по `ticket_number`) → `Is Reply Needed?` (режим ≠ none) → `Execute Approval And Reply` (WF-3, **без изчакване**: одобрението може да отнеме часове).

### 5.7 Отклонения от първоначалния дизайн (при изграждането)
- `Fetch Order From Database` е Execute Query с параметър `$1` (`purchase_date::text`, `amount_eur::float8`): иначе датата идва като JS Date в зоната на сървъра и може да се измести с един ден.
- Нов Set `Set Order Facts` **преди** агента: агентът получава дните и сроковете (иначе черновата при R5 не може да обясни изтеклата гаранция). `Set Policy Facts` след агента добавя флаговете му и `base_rule`.
- Полетата на един Set нод не виждат съседните си полета, затова изразите се позовават на предишни нодове (`$("Set Order Facts")`, `$("Analyze Sentiment")`).
- Sentiment Analysis има по един изход на категория; трите изхода водят към `Classify Department`.
- Модел за всички AI нодове: OpenRouter `openai/gpt-4.1-mini` (temperature 0 за класификаторите, 0.2 за агента).
- Native node groups в n8n изискват един вход и един изход: тупиковите Respond нодове и двата `Set Injection Reason *` остават извън групите.
- WF-3: `Set Staff Decision` нормализира отговора на формата; Reject/timeout са в бележка „Close Without E-mail“.

## 6. WF-3 Approval & Reply

```mermaid
flowchart LR
    T1(["On Reply Requested"]) --> N2["Set Reply Config"] --> N3[("Fetch Ticket State")] --> D4{"Is Ticket Pending?"}
    D4 -->|false| E5(["Stop"])
    D4 -->|true| D6{"Route By Reply Mode"}
    D6 -->|send| N7["Send Reply Email"] --> N8[("Save Sent Status")]
    D6 -->|approval| N9["Request Staff Approval"] --> N10[("Fetch Ticket After Approval")] --> D11{"Route By Staff Decision"}
    D11 -->|approve| N12["Set Final Reply"] --> N13["Send Approved Reply Email"] --> N14[("Save Approved Status")]
    D11 -->|reject| N15[("Save Rejected Status")]
    D11 -->|timeout / вече обработено| N16[("Save Manual Review Status")]
```

- Вход (Execute Workflow Trigger, дефинирани полета): `ticket_number, mode, customer_email, customer_first_name, language, draft_reply, summary, department, urgency, policy_decision, order_number, product`.
- `Set Reply Config`: `approver_email`, `test_recipient` (ако е попълнен, **всички** имейли до клиенти отиват там — seed-ът е с `example.com` адреси), подпис.
- **Идемпотентност:** `Is Ticket Pending?` — `final_reply` е празно и статусът е очакваният. След одобрението се проверява пак (таблото може да е сменило статуса междувременно). Gmail нодовете са без автоматичен retry.
- `Request Staff Approval` — Gmail **Send and Wait**, Custom Form: `Decision` (Approve / Reject, задължително), `Edited reply` (празно = черновата), `Comment`. Имейлът съдържа резюме, правило, отдел, спешност и черновата. Лимит на изчакване 3 дни → Manual review.
- Approve → `final_reply` = редактираният текст или черновата → имейл → **Approved & sent**, `processed_by = staff (email approval)`.
- Reject → **Rejected**, `status_reason` = коментарът, **без имейл** (решение 3.2 от анализа).
- send (R2, R7 → Auto-answered; R5 → Rejected): имейл → `final_reply`, `processed_by = AI`.

## 7. Стратегия за обработка на грешки (общо)

| Клас | Примери | Поведение |
|---|---|---|
| Бизнес случай | невалидно поле, R1, injection, R8 | явен клон + Respond/статус; не е грешка |
| Преходна | OpenRouter/OpenAI 429/5xx, мрежа към Postgres | `retryOnFail` 3 × 2 s (Postgres, AI модели, HTTP); Gmail **без** retry (не дублираме имейли) |
| AI изход | невалиден JSON, парсерът пада | error output на агента → `error_log` + ticket Manual review |
| Фатална | грешни credentials, счупен израз | спира изпълнението → WF-0 (`error_log` + Gmail) |

- WF-0 е Error Workflow в Settings на WF-1…WF-3. Работи само за production изпълнения и изисква публикуван WF-0.
- Ако AI частта падне, запитването вече е записано (New) и клиентът има номер; таблото го показва.
- Не е направено: ограничаване на честотата на алертите; dead-letter опашка.

## 8. Prerequisites (нова инстанция)
1. Credentials от т. 2.
2. Таблиците от `supabase/migrations/` (вкл. `kb_documents` 1536).
3. WF-0 публикуван и избран като Error Workflow в WF-1…WF-3.
4. WF-1 пуснат веднъж (пълни `kb_documents`).
5. WF-2 и WF-3 публикувани; production URL на WF-2 → Vercel `N8N_TICKET_WEBHOOK_URL`, тайната → `N8N_WEBHOOK_SECRET`; redeploy.
6. `Set Reply Config` (WF-3) и `Set Error Fields` (WF-0): адреси на одобряващия, тестов получател, получател на алерти (placeholders в репото).

## 9. PoC → реален проект (имейли)

В PoC и трите адреса (`alert_to`, `approver_email`, `test_recipient`) са личната кутия на собственика, а Gmail credential-ът е отделна тестова кутия. За реална работа:

| Настройка | PoC | Реален проект |
|---|---|---|
| Подател (Gmail credential) | отделна Gmail кутия, OAuth клиент в режим Testing | фирмена кутия `support@<домейн>` в Google Workspace; OAuth приложение **In production** (или Service Account с domain-wide delegation) |
| `approver_email` (WF-3) | личен адрес | споделена кутия/група на екипа (напр. `support-approvals@<домейн>`); при нужда — по отдел |
| `alert_to` (WF-0) | личен адрес | on-call / ops група (напр. `ops-alerts@<домейн>`), по желание и Slack/PagerDuty |
| `test_recipient` (WF-3) | попълнен — всички отговори отиват при собственика | **празен** — отговорите отиват до реалния клиент |
| Домейн | gmail.com | SPF, DKIM и DMARC за фирмения домейн, за да не отиват отговорите в spam |
| Отговор от клиента | не се обработва | Reply-To към support кутията + Gmail Trigger или help-desk интеграция |
| Одобрение | Gmail Send and Wait (който има линка, решава) | одобрение в таблото с вход на служител (P5 „Редакция и изпращане“) и запис кой е одобрил |
