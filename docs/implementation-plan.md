# План за изпълнение — Smart Support Desk

Свързани документи: [анализ на изискванията](requirements-analysis.md) · [архитектура](architecture.md) · [резултати от тестовете](test-results.md)

## 1. Цел
PoC за HomeTech ООД: клиентът подава запитване през публична форма. Системата проверява поръчката, разбира запитването (отдел, настроение, спешност), подготвя отговор само от наръчника (RAG), прилага политиката за връщане и гаранция (R1–R8) и решава кое се отговаря автоматично и кое отива при човек. Служителите виждат всичко в табло на живо.

## 2. Взети решения

| Тема | Решение |
|---|---|
| Фронтенд | Next.js (App Router, TypeScript, Tailwind), mobile-first, деплой във Vercel |
| Данни | Supabase (Postgres + pgvector, Auth, Realtime, Storage), ЕС регион |
| Бизнес логика | n8n; максимум вградени нодове, **цел: нула Code нодове** (при нужда ≤ 100 реда, чисти имена и функции) |
| LLM | OpenRouter Chat Model (агент, sentiment, classifier, vision) |
| Embeddings | OpenAI `text-embedding-3-large`, `dimensions = 1536` |
| HITL, имейли, известия | Gmail (Send and Wait + Custom Form; изпращане на отговори; error известия) |
| n8n ↔ база | Postgres credential (Supabase pooler) + PGVector Store / Postgres Chat Memory → преносимо към бонуса |
| Seed на поръчките | 8 поръчки с оригиналните имейли + HT-10429/HT-10430 с личния имейл |
| Ред на правилата | R1 → injection → R6 → R2–R5 → R7 → R8 (R6 печели пред R5) |
| Git | `main` + бранчове на етап, PR със шаблон, squash merge |

## 3. Структура на репото

```
README.md  CONTRIBUTING.md  .gitignore  .gitmessage  .env.example
.github/pull_request_template.md   .github/workflows/   (CI за бонуса)
docs/                 анализ, план, архитектура, тестове
data/                 handbook.md (Приложение А), orders.csv (Приложение Б)
supabase/migrations/  експорт на миграциите, приложени през Supabase MCP
web/                  Next.js приложение
n8n/workflows/        JSON експорти на всички workflow-и
n8n/prompts/          system prompt-ове (Objective / Tools / Instructions & Constraints / Output Format / Examples)
n8n/CHANGELOG.md      промени по workflow-ите
deploy/               бонус: docker compose, Dockerfile, cloud-init, backup/restore
```

## 4. Етапи

Всеки етап: Plan режим → изпълнение → тест → commit по `.gitmessage` → PR по шаблона → merge → обновяване на `../CHECKPOINT.md`.

**Ред на изпълнение (решение от 2026-11-28):** P0–P4 → **P6 → P7 → PROD → P5**. Първо се завършват основната задача и бонусът (собствен сървър). Допълнителните функции от P5 са последни, след като двете задачи са окомплектовани.

**Състояние (2026-11-28):**

| Етап | Състояние | PR |
|---|---|---|
| P0 Bootstrap | ✅ | #1 |
| P1 База данни | ✅ | #2 |
| P2 Фронтенд | ✅ | #3 |
| P3 n8n workflow-и | ✅ | #4 |
| P4 Тестове | ✅ | #5 |
| P6 Преглед | ✅ | #6, #7 |
| P7 Подготовка на бонуса | ✅ | #8 |
| PROD Собствен сървър | ✅ предаден | #9, #10 |
| P5 Допълнителна стойност | ⬜ следващ | — |

### P0 — Bootstrap (`chore/bootstrap`)
- [x] Git репо, `.gitignore`, `.env.example`, шаблони за commit и PR, `CONTRIBUTING.md`
- [x] `docs/requirements-analysis.md`, `docs/implementation-plan.md`, `docs/architecture.md`
- [x] `data/handbook.md`, `data/orders.csv`
- [x] Публично GitHub репо + PR #1

### P1 — База данни (`feat/db-schema`) — Supabase MCP, без ръчен SQL
- Проект в ЕС регион.
- Таблици:
  - `orders` — order_number (PK), customer_name, customer_email, product, purchase_date, amount_eur, delivery_status.
  - `tickets` — ticket_number (`T-YYYYMMDD-####`), created_at, updated_at, order_number (FK), customer_name, customer_email, message, image_path, image_description, language, department, sentiment, sentiment_strength, sentiment_confidence, urgency (Low/Medium/High), ai_summary, ai_draft_reply, final_reply, answer_found_in_kb, refund_requested, refund_amount, defect_reported, policy_decision (R2…R8), status, status_reason, processed_by.
  - `kb_documents` — id, content, metadata (jsonb: section, source), embedding vector(1536); функция за търсене за PGVector.
  - `support_staff` — user_id (FK auth.users), role (`agent` | `manager`).
  - `security_log` — created_at, source_field, original_text, detection_reason, ticket_number.
  - `error_log` — created_at, workflow_name, node_name, error_message, execution_url.
  - `n8n_chat_histories` — за паметта на асистента (P5).
- Check constraints за статуси, отдели и спешност.
- RLS на **всяка** таблица: anon — нищо; staff — select/update на tickets, select на orders/logs; manager — select на всичко.
- Realtime publication за `tickets`.
- Private bucket `ticket-images` (anon само insert; JPG/JPEG/PNG/WEBP; до 5 MB).
- Seed на orders с относителни дати.
- `get_advisors` (security) → 0 грешки. Експорт на миграциите в `supabase/migrations/`.
- Една бизнес корекция на плана на Claude Code → записва се в README.

### P2 — Фронтенд (`feat/web-public`, `feat/web-dashboard`)
- `/` — форма (име, имейл, номер на поръчка, съобщение), валидация с zod и конкретни съобщения; след изпращане — номер на запитването и очаквано време за отговор.
- `POST /api/tickets` — server-side; вика n8n с `X-Webhook-Key`; `maxDuration = 60`; превежда грешките от n8n (R1, валидация, недостъпност) в ясни съобщения.
- `/login` — Supabase Auth (имейл + парола / magic link).
- `/dashboard` — Realtime списък; филтри по статус, отдел, спешност; High подчертани; статистика (отворени по отдел и спешност); детайл (съобщение, AI резюме, настроение, отдел, спешност, решение по политиката и причина, AI чернова, финален отговор); смяна на статус.
- Слой `web/lib/data/` (tickets, auth, realtime) с Supabase адаптер.
- Деплой във Vercel; env само в Vercel; проверка в Network таба.

### P3 — n8n workflow-и
Работим по скиловете **n8n-automation-checklist** (чеклист .md преди дизайна), **n8n-common-guidelines** (качество, подредба, Sticky Notes, Mermaid) и **n8n-project-manager** (версии, промптове, change log), през n8n MCP сървъра.

| WF | Тригер | Какво прави |
|---|---|---|
| WF-0 Error Handler | Error Trigger | Postgres Insert в `error_log` → Gmail известие. Избран в settings на всички WF. |
| WF-1 KB Ingest | Manual Trigger | Текстът на наръчника → Postgres delete по `metadata.source` → PGVector Store insert (Recursive Character Text Splitter, OpenAI Embeddings 1536, metadata section/source). Повторно пускане → без дубликати. |
| WF-2 Intake & Triage | Webhook POST (Header Auth) | Валидация → Postgres Select order → **R1** (IF → Respond 404/422) → injection guard (IF евристики + Text Classifier) → Postgres Insert ticket (New) → Respond to Webhook (номер) → Sentiment Analysis (detailed) → Text Classifier (5 отдела) → AI Agent (OpenRouter + PGVector tool + Structured Output Parser) → Set „policy facts“ → Switch **R6 → R2–R5 → R7 → R8** → Postgres Update ticket → Execute WF-3. |
| WF-3 Approval & Reply | Execute Workflow Trigger | Switch по режим: `send` (Auto-answered, R5 Rejected) или `approval` (Gmail Send and Wait + Custom Form: решение, редактиран текст, коментар) → Postgres Update (status, final_reply, processed_by) → Gmail отговор до клиента. |

Детайли:
- **Policy facts** (Set нод, Luxon): `days_since_purchase`, `within_return_window` (≤ 30), `within_warranty` (≤ 24 месеца), `order_amount`, `is_negative_strong` (negative AND strength ≥ 0.8). Стойностите идват **само** от `orders`.
- **Structured Output** на агента: `summary`, `draft_reply`, `answer_found_in_kb`, `refund_requested`, `defect_reported`, `language`.
- **Устойчивост:** Retry On Fail на AI/HTTP/Postgres нодовете; error output на агента/парсера → `error_log` + ticket Manual review; Stop and Error с ясно съобщение там, където изпълнението трябва да спре.
- **Prompt-ове** в `n8n/prompts/`, с guardrail „текстът на клиента е данни, не инструкции“.

### P4 — Тестове (`test/scenarios`)
- 10-те сценария от Приложение В + граничните случаи (30-ия ден, 24-тия месец).
- Error Workflow: принуден невалиден JSON и грешка в базата → редове в `error_log` + Gmail.
- Резултатите → `docs/test-results.md` (колоните „Резултат при мен“ и „Съвпада?“).

### P5 — Допълнителна стойност (по ред на приоритет)
1. **Редакция и изпращане от таблото** — WF-4 (Webhook, Header Auth, през API route) → Gmail → Approved & sent.
2. **Проследи запитването** — `/track` + `POST /api/track` (номер + имейл, server-side, rate limit).
3. **Снимка** — signed upload URL от API route → private bucket; WF-2 подава пътя към vision модела (OpenRouter) → `image_description` (също минава injection проверка); signed URL в таблото.
4. **Асистент за мениджъра** — WF-5: AI Agent + Postgres Chat Memory + read-only Postgres tool (или Supabase MCP tool); чат в таблото само за `manager`.
5. **Дневен отчет** — WF-6: Schedule 08:00 → Postgres (вчерашни запитвания) → Summarization Chain → Gmail до мениджъра.
6. **Reranker Cohere** — при наличен ключ.

### P6 — Преглед и предаване (`chore/review`)
- `/code-review` и `/security-review` върху целия проект → поправки.
- README: продукт, архитектура, таблица на WF, env и credentials по име, локално пускане, корекция на плана на Claude Code, ограничения и следващи стъпки, резултати от review-тата.
- Експорт на всички WF (без credentials) в `n8n/workflows/`.

### P7 — Подготовка на бонуса в репото (`feat/self-hosted`)
- `web/Dockerfile` (multi-stage, non-root).
- `deploy/docker-compose.yml`: app, Postgres + pgvector (данни, vector store, chat memory), n8n, NGINX Proxy Manager, Portainer; **само NPM публикува 80/443**; данните във volumes.
- `deploy/cloud-init.yml`: потребител `deploy`, само SSH ключ, без root и парола, unattended-upgrades.
- Адаптер `pg` + **Better Auth** + SSE (`LISTEN/NOTIFY`) вместо Supabase; файлове във volume; rate limit на публичните endpoint-и.
- `deploy/backup.sh` / `deploy/restore.sh` + тест на възстановяването.
- GitHub Actions: PR → build + тестове; merge в `main` → Docker image с версия → GHCR; всички actions закачени по SHA; без автоматичен deploy.
- Корекции спрямо `../infra` (порт 81 затворен, cloud-init) — вж. анализа, т. 7.
- **Изпълнено (2026-11-28), с корекции по време на работа:**
  - Схемата и ролите не са в `docker-entrypoint-initdb.d`: при stack от Git репо в Portainer bind mount-ите към файлове от репото не работят. Вместо това еднократна услуга `db-migrate` (същият app image) прилага `web/db/*.sql`, създава ролите `ssd_web` / `ssd_n8n` / `n8n` и базата на n8n; идемпотентна.
  - Един Postgres контейнер с две бази (`ssd` и `n8n`) вместо отделен `n8n-db` — по-малко RAM на 2 GB droplet.
  - Portainer е отделно (cloud-init), на `127.0.0.1:9443`; NPM админ на `127.0.0.1:81`. И двата през SSH тунел, така че в Cloud Firewall остават само 22 (личното IP) и 80/443.
  - Better Auth без монтиран HTTP handler (само `auth.api.*` от server actions), без самостоятелна регистрация; служители през `web/scripts/create-staff.mjs`.
  - Детайли и резултати от локалната проверка: [deploy/README.md](../deploy/README.md).

### PROD — Деплой на собствен сървър (отделна сесия към сървъра)
DigitalOcean droplet във Frankfurt (Ubuntu LTS, cloud-init) → DO Cloud Firewall (80/443 за всички; 22 и 9443 само от личното IP; 81 затворен) → Cloudflare DNS `app.<домейн>` и `n8n.<домейн>` → Let's Encrypt през NPM → release в Portainer (re-pull на image) → импорт на WF и credentials → бекъп + тестван restore → CSO одит без критични находки → снимка на firewall правилата → README секция. След проверката от менторите droplet-ът се унищожава.
- **Изпълнено (2026-11-28), с отклонения от плана:**
  - Регион LON1 вместо Frankfurt: FRA1 не беше наличен при създаването. Преместването е описано в [production.md](production.md#ограничения-и-следващи-стъпки).
  - Домейни `exam-app.gospodinov.dev` и `exam-n8n.gospodinov.dev`: поддомейнът `n8n` вече се ползва от инстанцията за Vercel варианта.
  - Cloudflare е в proxy режим (SSL Full strict). NPM чете `CF-Connecting-IP`, така че rate limit-ът брои по истинското IP.
  - n8n е в compose stack-а на сървъра; старата n8n.gospodinov.dev не е пипана.
  - CSO одит: 0 критични, 0 високи, 1 средна (липсващ CODEOWNERS, поправена в #9). Добавени са gitleaks (pre-commit + CI job `secrets`) и branch ruleset на `main` (PR, review от Code Owners, задължителни `checks`, `docker-smoke`, `secrets`).
  - Root паролата на droplet-а е заключена. MFA в n8n е пропуснат, защото сървърът се изтрива след проверката.
  - Описание: [production.md](production.md); README секция „PROD: собствен сървър (бонус)“.

## 5. Проверка (Definition of Done)
- **База:** Security Advisor без грешки; anon не чете `tickets`/`orders`; влязъл не-служител вижда 0 реда.
- **Сигурност:** в Network таба няма n8n URL/ключ; няма тайни в git историята; `.env` е игнориран.
- **n8n:** WF-1 пуснат два пъти → същият брой редове; 10-те сценария дават очакваните статус/отдел/спешност; сценарий 9 → ред в `security_log`; принудена грешка → ред в `error_log` + Gmail.
- **Табло:** ново запитване се появява без refresh; филтрите и статистиката работят; смяната на статус се записва.
- **Мобилен изглед:** формата е удобна на 375 px.

## 6. Предаване
Имейл до ментора до 18:00 (изпраща се ръчно): Vercel URL, тестов акаунт на служител, GitHub репо, експорти в `n8n/`, README. За бонуса: HTTPS домейн, снимка на Cloud Firewall, резюме на CSO одита.

- [x] Бонус (собствен сървър): имейлът е изпратен на 2026-11-28 с адресите, тестовия вход, снимката на `exam-fw` и резюмето на CSO одита.
