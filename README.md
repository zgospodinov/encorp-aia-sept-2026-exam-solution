# Smart Support Desk — HomeTech (EAIA изпит, септември 2026)

PoC уеб приложение за поддръжка на онлайн магазин за smart-home устройства. Клиентът подава запитване през публична форма. Системата проверява поръчката, определя отдел, настроение и спешност, подготвя отговор **само от наръчника** (RAG) и прилага политиката за връщане и гаранция (R1–R8). Решава кое се отговаря автоматично и кое отива при човек. Служителите виждат всичко в табло на живо и одобряват случаите, които изискват човешко решение.

| | |
|---|---|
| Приложение | https://hometech-support-desk.vercel.app (форма) · `/login` · `/dashboard` |
| Тестов служител | `spaska.angelova@mailsac.com` (роля `agent`), паролата се изпраща отделно |
| n8n | self-hosted, 4 публикувани workflow-а, експорти в [n8n/workflows/](n8n/workflows/) |
| База | Supabase (eu-central-1): Postgres + pgvector, Auth, Realtime, Storage |
| Собствен сървър (бонус) | https://exam-app.gospodinov.dev · n8n: https://exam-n8n.gospodinov.dev — Docker stack на DigitalOcean, [docs/production.md](docs/production.md) |

## Документация
- [Анализ на изискванията](docs/requirements-analysis.md): противоречия, неясноти и взети решения
- [План за изпълнение](docs/implementation-plan.md): етапи P0–P7 и production
- [Архитектура](docs/architecture.md): Mermaid диаграми и граници на доверие
- [Дизайн на n8n](docs/n8n-design.md): възли, правила, стратегия за грешки
- [Договор уеб ↔ n8n](docs/api-contract.md)
- [Резултати от тестовете](docs/test-results.md): 10/10 сценария + 5/5 гранични случая + грешки
- [PROD на собствен сървър](docs/production.md): инфраструктура, контейнери, тайни, бекъп и restore, проверки, CSO одит
- [Собствен сървър: runbook](deploy/README.md): compose, роли в базата, cloud-init, бекъп/restore, release/rollback
- [n8n change log](n8n/CHANGELOG.md) · [Процес на работа](CONTRIBUTING.md)

## Архитектура накратко

```mermaid
flowchart LR
  C[Клиент] -->|форма| W[Next.js на Vercel]
  W -->|POST /api/tickets<br/>server-side, X-Webhook-Key| WF2[n8n WF-2<br/>Intake & Triage]
  WF2 -->|R1, injection, sentiment,<br/>отдел, RAG, R2–R8| DB[(Supabase<br/>Postgres + pgvector)]
  WF2 --> WF3[n8n WF-3<br/>Approval & Reply]
  WF3 -->|Gmail Send and Wait| S[Служител]
  WF3 -->|Gmail отговор| C
  DB -->|Realtime, RLS| D[Табло /dashboard]
  WF1[n8n WF-1<br/>KB Ingest] -->|embeddings 1536| DB
  WF0[n8n WF-0<br/>Error Handler] -->|error_log + Gmail| DB
```

- Браузърът никога не вижда n8n URL-а или ключа: формата вика собствения API route, който говори с n8n server-side.
- Сумите, сроковете и правилата идват **само** от `orders` (Set нод с Luxon), не от AI. AI дава само флагове (`refund_requested`, `defect_reported`, `refund_quantity`).
- Ред на правилата: R1 → injection → R6 → R2–R5 → R7 → R8 (R6 печели пред R5, вж. анализа, т. 2.1).

## n8n workflow-и

| Workflow | Тригер | Какво прави |
|---|---|---|
| WF-0 Error Handler | Error Trigger | Записва грешката в `error_log` и праща Gmail известие. Избран като Error Workflow в WF-1/2/3. |
| WF-1 KB Ingest | Ръчен + Google Drive (при промяна на файла) | Наръчникът (лист `Наръчник (RAG)`) → изтриване по `metadata.source` → PGVector (OpenAI `text-embedding-3-large`, 1536). Повторно пускане → без дубликати. |
| WF-2 Intake & Triage | Webhook POST (Header Auth) | Валидация → R1 → injection guard (евристики + classifier) → запис New → отговор с номер → sentiment, отдел, AI агент с RAG tool и Structured Output → policy facts → R6/R2–R5/R7/R8 → запис → WF-3. |
| WF-3 Approval & Reply | Execute Workflow | `send`: отговор до клиента (Auto-answered, R5 Rejected). `approval`: Gmail Send and Wait с форма (решение, редактиран текст, коментар) → Approved & sent / Rejected / Manual review при изтекли 3 дни. Идемпотентен. |

Код на workflow-ите: [n8n/workflows/*.ts](n8n/workflows/) (n8n SDK) и [*.json](n8n/workflows/) (импорт). Промптове: [n8n/prompts/](n8n/prompts/). Чеклисти: [n8n/checklists/](n8n/checklists/).

### Импорт в нова n8n инстанция
1. Създай credentials със същите имена (таблицата долу). Експортите пазят само **името** на credential-а, без ID и без тайни; при импорт n8n иска да ги избереш.
2. Импортирай в ред WF-0 → WF-1 → WF-3 → WF-2.
3. Попълни placeholders: `alert_to` (WF-0 · Set Error Fields), `approver_email` и `test_recipient` (WF-3 · Set Reply Config), Drive file ID (WF-1 · Set Ingest Config и Drive тригера).
   > ⚠️ `test_recipient` е празен в експорта, тоест отговорите отиват до **реалния** имейл на клиента. За тест попълни своя адрес.
4. Settings → Error Workflow = WF-0 (за WF-1/2/3). В WF-2 избери WF-3 в нода, който го вика (ID-тата са различни в новата инстанция).
5. Пусни WF-1 ръчно веднъж, после публикувай WF-0, WF-1, WF-3, WF-2. Production webhook URL-ът на WF-2 отива в `N8N_TICKET_WEBHOOK_URL`.

Експортите се правят с [n8n/scripts/sanitize-export.mjs](n8n/scripts/sanitize-export.mjs). Скриптът маха ID-тата на credentials, заменя личните адреси и Drive ID с placeholders и спира с грешка, ако в файла остане имейл адрес.

### Credentials (само имена)

| Име | За какво |
|---|---|
| `Postgres - EAIE - Smart Support Desk` | Supabase session pooler, SSL: заявки, PGVector Store |
| `Header Auth - EAIE - Smart Support Desk` | header `X-Webhook-Key` на webhook-а на WF-2 |
| `OpenRouter Encorp Academy Homeworks` | chat модели: агент, sentiment, classifier, guard |
| `OpenAI account` | embeddings `text-embedding-3-large`, dimensions 1536 |
| `Gmail - EAIE - Smart Support Desk` | отговори, Send and Wait, известия за грешки (OAuth) |
| `Google Drive - EAIE - Smart Support Desk` | източник на наръчника за WF-1 (OAuth) |

## Сигурност
- **RLS на всяка таблица.** `anon` няма права върху таблиците. Влязъл потребител, който не е в `support_staff`, вижда 0 реда. Служителят чете `tickets`/`orders` и може да променя само `status`, `status_reason`, `processed_by`. `processed_by` се записва от тригер от JWT-то. Мениджърът чете и `security_log`/`error_log`. `kb_documents` и `n8n_chat_histories` са само за сървъра.
- **Тайни:** само в Vercel env и n8n Credentials; `.env*` са в `.gitignore`; в историята на git няма ключове (проверено в P6).
- **n8n:** webhook с Header Auth; SQL само с параметри (`$1`); текстът на клиента минава injection проверка, а в промптовете е маркиран като данни, не инструкции; имейлите са plain text.
- **Уеб:** валидация със zod и в браузъра, и в API route-а; honeypot поле; rate limit 5/мин на IP (по `x-vercel-forwarded-for` / `x-real-ip`); security headers (`nosniff`, `DENY` frame, referrer, permissions); Content-Security-Policy с nonce на всяка заявка (`proxy.ts`, `lib/csp.ts`): скриптове само със nonce, връзки само към Supabase, без iframe вграждане; R1 не издава дали поръчката съществува.
- **Вход:** само за служители (`support_staff` + RLS); 10 опита за 15 мин на IP и на акаунт (над лимитите на Supabase Auth); съобщението не казва дали акаунтът съществува.

## Променливи на средата
Само имената, вж. [.env.example](.env.example).

| Променлива | Къде | Бележка |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | браузър + сървър | publishable ключ; достъпът се пази от RLS |
| `N8N_TICKET_WEBHOOK_URL` | само сървър (Vercel) | production webhook на WF-2 |
| `N8N_WEBHOOK_HEADER_NAME`, `N8N_WEBHOOK_SECRET` | само сървър (Vercel) | същите като Header Auth credential-а в n8n |
| `N8N_SEND_REPLY_WEBHOOK_URL`, `N8N_ASSISTANT_WEBHOOK_URL`, `SUPABASE_SERVICE_ROLE_KEY` | само сървър | за допълнителните функции (P5), още не се ползват |
| `DATA_BACKEND` | само сървър | `supabase` (по подразбиране, Vercel) или `postgres` (собствен сървър) |
| `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | само сървър | само при `DATA_BACKEND=postgres`; задават се от [deploy/docker-compose.yml](deploy/docker-compose.yml) |

## Локално пускане
```powershell
cd web
```
```powershell
npm ci
```
```powershell
Copy-Item ..\.env.example .env.local
```
Попълни `.env.local` (Supabase URL и publishable ключ; за подаване на запитвания и n8n променливите).
```powershell
npm run dev
```
Проверки: `npm run typecheck`, `npm run lint`, `npm test` (35 теста, Vitest), `npm run build`. Същите минават в GitHub Actions на всеки PR, плюс smoke тест на Docker image-а срещу pgvector.

Без n8n променливите формата връща „В момента не можем да приемем запитването…“ (HTTP 503) — така е по дизайна.

Тестови сценарии срещу работеща среда (вж. [tests/scenarios/](tests/scenarios/)):
```powershell
node tests/scenarios/run-scenarios.mjs https://hometech-support-desk.vercel.app 1 2 3
```

## Корекция на плана на Claude Code
- **Seed на поръчките (P1).** Първоначалният план беше да заредим `orders` точно както са в Excel-а, където три поръчки са с личния имейл. Корекция с бизнес забележка: тестовите сценарии на менторите ползват оригиналните имейли, така че R1 би отхвърлил сценарии 2, 4, 7 и 9. Затова заредихме оригиналните имейли и добавихме две копия (HT-10429/HT-10430) с личния имейл само за проверка на реалните имейли.
- **Сума при частично връщане (P4).** Планът даваше `refund_amount` = сумата на поръчката. При сценарий 1 (връщане на 1 от 2 контакта) това е €39.80 вместо €19.90. Корекция: AI дава само броя бройки, а сумата се смята от единичната цена в `orders`. R2/R3 остават по сумата на поръчката.

## Code review и security review (P6)
Прегледан е целият проект: `web/src`, миграциите, n8n експортите, тестовете. Намерени и поправени:

| # | Находка | Поправка |
|---|---|---|
| 1 | Таблото пазеше стария статус в панела с детайли. Ако AI смени статуса на живо, „Запиши“ връщаше стария. | Оптимистична проверка: записът минава само ако статусът е още този, който служителят е видял. Иначе дава ясно съобщение. Панелът се обновява при смяна на статуса. |
| 2 | Нерегистриран n8n webhook (404 с JSON на n8n) се показваше като грешка в данните на клиента (422). | 404 без формата `{ error: { code } }` от договора → 503 „опитайте по-късно“. |
| 3 | Служител можеше да пише `final_reply` директно през Data API. Така WF-3 спира отговора към клиента. `processed_by` можеше да се подправи. | `revoke update (final_reply)`; тригер записва `processed_by` от JWT-то (миграция 07). |
| 4 | Rate limit по първия `X-Forwarded-For`, който клиентът контролира зад прокси (заобикаля се). | IP от `x-vercel-forwarded-for` / `x-real-ip`. |
| 5 | Анонимен upload направо в bucket-а `ticket-images`. | Политиката е махната; снимките (P5) ще минават през signed upload URL от API route-а. |
| 6 | Не-JSON отговор (напр. timeout страница на платформата) се показваше като „няма интернет“. | Показва се съобщение за проблем на сървъра. |
| 7 | Съобщението при timeout обещаваше имейл с номер, който никой не праща. Клиентът изпращаше пак и се правеше дубликат. | Текстът казва, че запитването може вече да е прието. |
| 8 | Таблото и статистиката виждаха само последните 200 запитвания; старите отворени изчезваха. | Винаги се зареждат всички отворени плюс последните 200. |
| 9 | Таймерите за „светване“ на ред не се чистеха при unmount. | Чистят се в cleanup на ефекта. |
| 10 | (security) Нямаше Content-Security-Policy. | CSP с nonce за всяка страница; страниците се рендерират при заявка. |
| 11 | (security) Входът нямаше собствена защита срещу налучкване на пароли. | Лимит 10 опита / 15 мин на IP и на акаунт. |
| 12 | (security) В Supabase Auth беше разрешена публична регистрация. | Изключена в Auth настройките. Самостоятелно регистриран акаунт и без това не вижда нищо (всяка политика минава през `is_staff()`). |

Supabase Security Advisor след поправките: 0 грешки, 1 предупреждение (Leaked Password Protection, настройка в Auth). В историята на git няма тайни.

## PROD: собствен сървър (бонус)
Същото приложение без Vercel и Supabase, на DigitalOcean droplet: Next.js (`DATA_BACKEND=postgres`, Better Auth, SSE вместо Realtime), Postgres + pgvector, n8n и NGINX Proxy Manager в един docker compose stack, управляван от Portainer. Подробно: [docs/production.md](docs/production.md).

- **Мрежа:** публични са само 80/443 през NPM (Let's Encrypt, HSTS) зад Cloudflare. Postgres и n8n нямат публикувани портове. SSH и Portainer са достъпни само от едно IP и през SSH тунел.
- **Контейнери:** точни версии, `app`/`db-migrate` като `nextjs` с `cap_drop: ALL`, роли в базата с минимални права.
- **Release:** PR → CI (`secrets`, `checks`, `docker-smoke`) → GHCR image с версия → ръчно в Portainer. Rollback е предишният таг.
- **Бекъп:** всяка нощ `pg_dump` на двете бази; restore е тестван в отделна база.
- **CSO одит (28.11.2026):** 0 критични, 0 високи, 1 средна (поправена: CODEOWNERS + branch ruleset); добавен gitleaks в pre-commit и CI.

## Ограничения и следващи стъпки
- **Gmail и Drive OAuth са в режим Testing:** токените изтичат на 7 дни → reconnect преди демо. За реална работа: фирмена кутия и OAuth приложение In production ([n8n-design §9](docs/n8n-design.md)).
- **Тестов режим на имейлите:** в PoC всички отговори до клиенти отиват на `test_recipient`.
- **Одобрението е по Gmail линк:** който има линка, решава. Следва одобрение и редакция от таблото с вход (P5, WF-4).
- **Rate limit-ът е в паметта.** На Vercel е за една serverless инстанция (първа линия срещу спам). На собствения сървър app-ът е един контейнер, така че лимитът важи за всички заявки; при няколко реплики трябва споделен store.
- **Leaked Password Protection** (проверка срещу HaveIBeenPwned) е само в платения план на Supabase; проектът е на Free. Приет риск: акаунтите се създават от администратор със силна парола, а входът има лимит на опитите. Включва се с един ключ при Pro план.
- **Отговор от клиента** по имейл не се обработва (няма Gmail Trigger).
- **PROD на собствен сървър:** ограниченията (регион LON1, един сървър, ръчно копиран бекъп) са в [docs/production.md](docs/production.md#ограничения-и-следващи-стъпки).
- **Предстои:** P5 (редакция и изпращане от таблото, проследяване, снимка, асистент за мениджъра, дневен отчет, reranker).
