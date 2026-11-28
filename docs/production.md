# PROD: собствен сървър (бонус, лекция 7)

Същият Smart Support Desk, пуснат на собствен DigitalOcean droplet без Vercel и без Supabase: Next.js приложение, Postgres с pgvector, n8n и NGINX Proxy Manager в един docker compose stack, управляван от Portainer.

| | URL |
|---|---|
| Приложение (форма + служебно табло) | https://exam-app.gospodinov.dev |
| n8n | https://exam-n8n.gospodinov.dev |

Тестовият вход за служител е изпратен в имейла за предаване (не е в репото).

## Архитектура

```
Браузър ──HTTPS──► Cloudflare (proxy, SSL Full strict)
                       │
                       ▼  80/443 (Cloud Firewall)
              NGINX Proxy Manager (Let's Encrypt, Force SSL, HSTS, HTTP/2)
                 │                         │
                 ▼                         ▼
          app:3000 (Next.js)        n8n:5678 (редактор, Send and Wait)
                 │  POST http://n8n:5678/webhook/ssd-ticket
                 │  + X-Webhook-Key (вътрешна Docker мрежа)
                 ▼
          postgres:5432 (pgvector) ◄── n8n (WF-0…WF-3)
          бази: ssd (приложение, kb_documents, логове), n8n (данните на n8n)
```

Браузърът говори само с API route-а на приложението. Адресът на webhook-а и тайният header никога не стигат до браузъра. Postgres, n8n и приложението са само във вътрешната мрежа `ssd_internal`. Единственият контейнер с публикувани портове е NPM (80/443). Админ панелът му (81) е вързан към `127.0.0.1`.

## Инфраструктура

| Компонент | Конфигурация |
|---|---|
| Droplet | Ubuntu 24.04 LTS, 2 GB RAM + 2 GB swap, регион LON1 (вж. „Ограничения“) |
| Достъп | потребител `deploy` (sudo, docker); вход само със SSH ключ; `PermitRootLogin no`, `PasswordAuthentication no` |
| Обновления | `unattended-upgrades` включен (security обновления всеки ден) |
| DigitalOcean Cloud Firewall | 80/443 за всички; 22 и 9443 само от моето IP; всичко останало затворено (81 не е отворен) |
| ufw | 22, 80, 443 (втори слой; филтърът по IP е в Cloud Firewall-а) |
| DNS | Cloudflare A записи `exam-app` и `exam-n8n` → droplet-а, proxied; SSL режим Full (strict) |
| TLS | Let's Encrypt през NPM за двата домейна; Force SSL, HTTP/2, HSTS |

**Домейни.** Заданието предлага `app.<домейн>` и `n8n.<домейн>`. На gospodinov.dev поддомейнът `n8n` вече се ползва от съществуваща n8n инстанция, която обслужва Vercel варианта. Затова бонус деплойментът е на `exam-app.gospodinov.dev` и `exam-n8n.gospodinov.dev`. Двете инстанции не споделят нищо помежду си: нито база, нито credentials, нито workflow-и.

**Истинско IP зад Cloudflare.** NPM вярва на IP диапазоните на Cloudflare и чете `CF-Connecting-IP` (`/data/nginx/custom/server_proxy.conf`). Така rate limit-ът на публичните endpoint-и брои по истинското IP на клиента, а не по IP на Cloudflare.

## Контейнери (`deploy/docker-compose.yml`, stack `prod`)

| Контейнер | Image | Потребител | Портове |
|---|---|---|---|
| `npm` | `jc21/nginx-proxy-manager:2.17.0` | root (изисква го image-ът) | 80, 443; 81 само на 127.0.0.1 |
| `postgres` | `pgvector/pgvector:0.8.1-pg17` | `postgres` | няма |
| `db-migrate` | app image | `nextjs` | няма; пуска се при всеки deploy и спира с 0 |
| `app` | `ghcr.io/zgospodinov/encorp-aia-sept-2026-exam-solution:0.1.0` | `nextjs` | няма (3000 вътре) |
| `n8n` | `docker.n8n.io/n8nio/n8n:2.49.8` | `node` | няма (5678 вътре) |
| `portainer` (отделно) | `portainer/portainer-ce:2.45.4` | root (Docker socket) | 9443 само на 127.0.0.1 |

Всички image-и са с точна версия, без `:latest`. `app` и `db-migrate` са с `cap_drop: ALL`. `app`, `db-migrate`, `postgres` и `n8n` са с `no-new-privileges`. NPM е без тези ограничения: image-ът стартира като root и сам сменя потребителя на процесите си. Данните са в named volumes: `pg_data`, `n8n_data`, `app_uploads`, `npm_data`, `npm_letsencrypt`.

**Замяна на Supabase.** Таблиците, vector store-ът (`kb_documents`, 1536 измерения) и паметта на чата са в собствения Postgres. `db-migrate` създава роли с минимални права: `ssd_web` за приложението, `ssd_n8n` за n8n credential-а (без достъп до таблиците на Better Auth) и `n8n` за собствената база на n8n. Входът за служители е с Better Auth: self sign-up е изключен, а акаунтите се създават със `scripts/create-staff.mjs`. Служебните страници не са достъпни без вход.

**Portainer извън stack-а.** Заданието изброява Portainer в общия compose stack. При нас той е отделен контейнер, вързан само към `127.0.0.1:9443` и достъпен през SSH тунел. Той управлява stack-а `prod` от това репо (`deploy/docker-compose.yml`). Причината е, че Portainer не може надеждно да обновява stack-а, в който работи самият той: при „Update the stack“ би рестартирал сам себе си по средата на release-а. Отделен, той прави release и rollback без прекъсване на собствения си UI. Cloud Firewall-ът оставя 9443 отворен само за моето IP, както иска заданието, но портът е вързан към 127.0.0.1, така че отвън не е достъпен дори от това IP.

## Release и rollback

1. Pull request → GitHub Actions (`ci.yml`), задължителни проверки за merge в `main`:
   - `secrets`: gitleaks върху цялата git история;
   - `checks`: lint, typecheck, тестове, build;
   - `docker-smoke`: build на image-а и пускане срещу истински pgvector Postgres (`db-migrate` два пъти, `/login` 200, `/dashboard` 307, stream 401, CSP header).

   Branch ruleset на `main`: само през PR, review от Code Owners за `.github/`, `deploy/` и `web/Dockerfile` ([CODEOWNERS](../.github/CODEOWNERS)), без force push и изтриване.
2. Merge в `main` или таг `vX.Y.Z` → `docker-publish.yml` build-ва image-а и го публикува в GHCR с версия.
3. Release (ръчно, без автоматичен deploy): Portainer → Stacks → `prod` → `APP_IMAGE` = новият таг → **Update the stack** с **Re-pull image**. `db-migrate` е идемпотентен и минава при всеки deploy.
4. Rollback: същото, с предишния таг.

Всеки GitHub action е закачен за конкретен commit SHA (с версията в коментар).

## Тайни

- Production env е в `/opt/stack/.env` на сървъра (`chmod 600`) и в средата на stack-а в Portainer. Всички тайни са генерирани на сървъра с `openssl rand -hex 32` и не са минавали през git или чат.
- В репото е само `deploy/.env.example` с имената на променливите.
- GitHub Actions не ползва собствени тайни: публикуването в GHCR е с автоматичния `GITHUB_TOKEN` (`packages: write` само в `docker-publish.yml`).
- Проверка за тайни с gitleaks ([`.gitleaks.toml`](../.gitleaks.toml)): pre-commit hook локално (`git config core.hooksPath .githooks`) и job `secrets` в CI.
- `N8N_ENCRYPTION_KEY` има копие извън сървъра: без него credentials в n8n не се разшифроват след restore.
- В n8n ключовете са само в Credentials. Експортите на workflow-ите съдържат само имената им.

## Бекъп и restore

- `deploy/backup.sh` прави `pg_dump -Fc` на базата на приложението (`ssd`) и на базата на n8n и проверява, че всеки dump започва с `PGDMP`. Пази 14 дни.
- Cron на сървъра: `15 3 * * * /opt/stack/backup.sh >> /opt/stack/backups/backup.log 2>&1` (03:15 UTC).
- Копие на dump-овете се сваля извън droplet-а със `scp`.
- `deploy/restore.sh <dump>` по подразбиране възстановява в отделна база `ssd_restore_test`, сравнява броя редове с живата база и я изтрива. `--production` замества живата база след потвърждение.

**Тест на restore (28.11.2026):**

| Таблица | Жива база | Възстановена |
|---|---|---|
| orders | 13 | 13 |
| tickets | 14 | 14 |
| kb_documents | 10 | 10 |
| support_staff / user / account | 1 / 1 / 1 | 1 / 1 / 1 |
| security_log / error_log | 1 / 0 | 1 / 0 |
| n8n: workflows / credentials | 4 / 6 | 4 / 6 |

## Проверки (28.11.2026)

| Проверка | Резултат |
|---|---|
| `curl -I https://exam-app.gospodinov.dev` | 200, `server: cloudflare` |
| `curl -I http://exam-app.gospodinov.dev` | 301 към https |
| `/dashboard` без вход · `/api/health` | 307 към `/login` · 200 |
| Security headers | CSP с nonce (само `'self'`), `X-Frame-Options: DENY`, HSTS |
| Сертификати | Let's Encrypt, валидни до 26.02.2027 |
| `Test-NetConnection` на 5432 (Postgres), 5678 (n8n), 81 (NPM), 9443 (Portainer) | False и на четирите |
| `docker ps` | всички Up; `app` и `postgres` healthy; `db-migrate` Exited (0) |
| Webhook на WF-2 без ключ / с грешен ключ | 403 |
| Тестови сценарии 1–10 от Приложение В + 5 гранични (30/31 дни, 23/24/24+1 месеца) | 15/15 с очаквания статус; 0 реда в `error_log` |

## Чеклист на менторите

| Изискване | Как е изпълнено |
|---|---|
| Няма тайни в кода и в историята на git | само `.env.example`; тайните са на сървъра; gitleaks върху цялата история: no leaks found (pre-commit + CI) |
| 80/443 за всички; SSH и Portainer само от моето IP | Cloud Firewall `exam-fw` (снимка в имейла) |
| Контейнерите без root, където image-ът позволява | `app`/`db-migrate` като `nextjs`, `n8n` като `node`, Postgres като `postgres`; NPM и Portainer изискват root |
| Postgres и n8n не се виждат от интернет | без публикувани портове; n8n само през NPM; проверено с `Test-NetConnection` |
| API-то на workflow-а изисква ключ и има rate limit | Header Auth `X-Webhook-Key`; 5 заявки/мин на IP в API route-а |
| URL-ът на n8n webhook-а не присъства в браузъра | app → n8n само вътре в Docker мрежата (`http://n8n:5678/...`) |
| GitHub Actions с фиксирани версии; без автоматичен deploy | actions по SHA, gitleaks image по digest; release ръчно в Portainer; ruleset + CODEOWNERS на `main` |
| Бекъп на базата с тестван restore | вж. „Бекъп и restore“ |

## CSO одит

Одит със `/cso` (gstack, v2) на 28.11.2026, всички фази 0–14 в дневен режим: докладват се само находки с увереност поне 8/10. Обхват: кодът, git историята, зависимостите, CI/CD, Docker и compose, n8n workflow-ите, AI частта и инсталираните Claude Code скилове и hooks.

| # | Находка | Тежест | Какво е направено |
|---|---|---|---|
| 1 | Няма CODEOWNERS за workflow файловете; `docker-publish.yml` има `packages: write` и публикува image-а, който сървърът тегли | Средна | Поправено (PR #9): `.github/CODEOWNERS` за `.github/`, `deploy/`, `web/Dockerfile` + branch ruleset на `main` (PR, review от Code Owners, задължителни проверки, без force push) |
| 2 | Няма проверка за тайни преди commit и в CI | Под прага (препоръка) | Поправено (PR #9): gitleaks v8.30.1, pre-commit hook + CI job `secrets` върху цялата история |
| 3 | Rate limit-ът по IP зад Cloudflare прокси би броил IP-тата на Cloudflare | Под прага | Поправено: NPM чете `CF-Connecting-IP` само от диапазоните на Cloudflare (вж. „Инфраструктура“) |
| 4 | Редакторът на n8n е публичен на `exam-n8n.gospodinov.dev` | Под прага | Приет риск: Send and Wait формите и OAuth callback-ите трябва да са публични; вход само с owner акаунт, без регистрация |
| 5 | Текстът на клиента може да повлияе на автоматичния AI отговор (R2/R7) | Под прага | Приет риск: получателят е фиксиран на имейла от поръчката (R1), имейлът е plain text, има injection проверка; агентът има само инструмент за търсене в наръчника |
| 6 | `ssd_n8n` има `CREATE` в схемата `public` (нужно за PGVector) | Под прага | Приет риск: тригерните функции са със `search_path = ''`; ролята няма достъп до таблиците на Better Auth |

Проверено без находки: тайни в историята (17 commit-а), `npm audit --omit=dev` (0 уязвимости), actions по SHA, без `pull_request_target`, контейнерите без root където image-ът позволява, параметризиран SQL, проверка на правата на сървъра преди всяка заявка, глобалните скилове и hooks.

**Финален одит: 0 критични, 0 високи, 1 средна (поправена).**

## Ограничения и следващи стъпки

- **Регион.** Droplet-ът е в LON1 (Лондон), а не във Frankfurt, както предлага заданието. При създаването му FRA1 не беше наличен за избор, а LON1 се предлагаше сред европейските региони. Обединеното кралство обаче не е в ЕС, така че изискването „данните в ЕС“ формално не е изпълнено. Преместването е лесно: нов droplet във FRA1 или AMS3 с `deploy/cloud-init.yml`, същият stack в Portainer, restore на `ssd_*.dump` и `n8n_*.dump` (със същия `N8N_ENCRYPTION_KEY`) и смяна на A записите в Cloudflare. Кодът и конфигурацията не се променят.
- **Cloudflare и datacenter IP-та.** Заявки от IP-та на облачни доставчици (например от самия droplet) получават Cloudflare challenge. Браузъри и домашни връзки минават нормално. Тестовите скриптове се пускат от сървъра срещу вътрешния адрес `http://app:3000`.
- **Google OAuth в режим Testing.** Gmail и Drive credentials в n8n изтичат на 7 дни и трябва reconnect. За продукция OAuth приложението трябва да мине verification.
- **Един сървър, 2 GB RAM.** Няма висока достъпност. При натоварване следващата стъпка е по-голям droplet (resize само на CPU и RAM).
- **Бекъпът е ръчно копиран извън сървъра.** Следваща стъпка: автоматичен upload в DigitalOcean Spaces или друго S3-съвместимо хранилище.
- След проверката от менторите droplet-ът се унищожава.
