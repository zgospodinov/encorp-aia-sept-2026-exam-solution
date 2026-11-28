# Собствен сървър (бонус) — runbook

Същото приложение като на Vercel, но без Supabase: **Postgres + pgvector**, **Better Auth** (вход), **SSE през `LISTEN/NOTIFY`** (таблото на живо) и n8n в същия стек. Изборът е с `DATA_BACKEND=postgres`; кодът е един и същ ([web/src/lib/data/](../web/src/lib/data/)).

```mermaid
flowchart LR
  I((Интернет)) -->|80/443| NPM[NGINX Proxy Manager<br/>Let's Encrypt]
  NPM -->|app.домейн| APP[app<br/>Next.js, non-root]
  NPM -->|n8n.домейн| N8N[n8n]
  APP -->|ssd_web| PG[(postgres<br/>pgvector)]
  N8N -->|ssd_n8n · база ssd| PG
  N8N -->|n8n · база n8n| PG
  APP -->|http://n8n:5678/webhook<br/>X-Webhook-Key| N8N
  PG -.->|NOTIFY ticket_changes| APP
  APP -.->|SSE /api/tickets/stream| B[Табло]
  M[db-migrate<br/>еднократно] -->|owner| PG
```

## Файлове

| Файл | Какво прави |
|---|---|
| [docker-compose.yml](docker-compose.yml) | stack `prod`: `npm`, `postgres`, `db-migrate`, `n8n`, `app`. Само NPM публикува 80/443; админ UI 81 е на `127.0.0.1`. Данните са в named volumes. |
| [.env.example](.env.example) | имената на променливите за Portainer / `.env` на сървъра. Стойностите се генерират на сървъра. |
| [cloud-init.yml](cloud-init.yml) | User data на droplet-а: потребител `deploy` само със SSH ключ, без root и пароли, unattended-upgrades, fail2ban, swap, Docker, Portainer на `127.0.0.1:9443`. |
| [backup.sh](backup.sh) / [restore.sh](restore.sh) | `pg_dump` на двете бази; restore по подразбиране е **тестов** (в отделна база + сравнение на редовете). |
| [../web/Dockerfile](../web/Dockerfile) | multi-stage, standalone, потребител `nextjs` (uid 1001), healthcheck `/api/health`. |
| [../web/db/](../web/db/) | схемата (миграция 001). [db-migrate.mjs](../web/scripts/db-migrate.mjs) я прилага, създава ролите и базата на n8n. Идемпотентен, пуска се при всеки deploy. |
| [../web/scripts/create-staff.mjs](../web/scripts/create-staff.mjs) | създава служител (Better Auth няма самостоятелна регистрация). Печата SQL, паролата не е в argv. |
| [../.github/workflows/](../.github/workflows/) | CI на всеки PR (lint, typecheck, тестове, build + smoke тест на image-а срещу pgvector) и publish в GHCR при merge в `main`. Всички actions са закачени по SHA. Без автоматичен deploy. |

## Роли в базата (least privilege)

| Роля | Кой | Права |
|---|---|---|
| `POSTGRES_USER` (owner) | `db-migrate`, бекъп | всичко; не се ползва от приложенията |
| `ssd_web` | Next.js | `select` на `tickets`, `orders`, `support_staff`; `update` само на `status`, `status_reason`, `processed_by`; таблиците на Better Auth. Не вижда `kb_documents`, логовете и паметта на чата. |
| `ssd_n8n` | credential `Postgres` в n8n | каквото ползват WF-0…WF-3; **няма** достъп до таблиците на Better Auth |
| `n8n` | самият n8n | само своята база `n8n` |

Разлики спрямо Supabase: няма RLS, защото базата не е достъпна извън Docker мрежата и браузърът никога не говори с нея. Проверката „служител ли е“ се прави в сървъра преди всяка заявка (страницата на таблото, server action-ите, SSE route-а). `processed_by` се записва от сървъра по сесията, не от клиента.

**Компромис:** нодовете PGVector Store и Postgres Chat Memory пускат `CREATE TABLE IF NOT EXISTS`, а Postgres иска `CREATE` на схемата дори когато таблицата съществува. Затова `ssd_n8n` има `CREATE` на `public`. Ролята не може да чете или променя чужди таблици.

## Първи deploy

1. **Droplet** (Frankfurt, Ubuntu 24.04, ≥2 GB): User data = [cloud-init.yml](cloud-init.yml) със своя публичен ключ.
2. **DO Cloud Firewall:** 22 само от моето IP; 80 и 443 за всички. **81 и 9443 не се отварят** — до тях се стига през SSH тунел:
   ```powershell
   ssh -L 8181:127.0.0.1:81 -L 9443:127.0.0.1:9443 deploy@<IP>
   ```
3. **Cloudflare DNS:** `app` и `n8n` A записи към IP-то (сив облак до издаването на сертификатите).
4. **Image:** merge в `main` → Actions „Docker publish“ → `ghcr.io/zgospodinov/encorp-aia-sept-2026-exam-solution:<версия от web/package.json>`.
5. **Portainer** (`https://localhost:9443` през тунела; admin до 5 мин след старта) → Stacks → Add stack `prod` → Repository: това репо, Compose path `deploy/docker-compose.yml` → Environment variables (Advanced mode) → попълненият production env. Тайните се генерират на сървъра: `openssl rand -hex 32`. **`N8N_ENCRYPTION_KEY` се пази и извън сървъра.**
6. **NPM** (`http://localhost:8181`): proxy hosts `app.домейн → app:3000` и `n8n.домейн → n8n:5678` (Websockets ✔ за n8n), Let's Encrypt, Force SSL, HTTP/2, HSTS. Таблото ползва SSE: route-ът праща `X-Accel-Buffering: no`, така че NPM не буферира.
7. **Служител:**
   ```bash
   read -rs STAFF_PASSWORD && export STAFF_PASSWORD
   docker exec -i -e STAFF_PASSWORD app node scripts/create-staff.mjs --email agent@example.com --name "Име Фамилия" --role agent \
     | docker exec -i postgres sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
   unset STAFF_PASSWORD
   ```
8. **n8n:** owner акаунт → credentials със същите имена като в Supabase варианта, но `Postgres - EAIE - Smart Support Desk` сочи към `postgres:5432`, база `ssd`, потребител `ssd_n8n`, без SSL → импорт на WF-0 → WF-1 → WF-3 → WF-2 (README, „Импорт в нова n8n инстанция“) → WF-1 ръчно веднъж → публикуване. `Header Auth` = `N8N_WEBHOOK_SECRET`.
9. **Бекъп:** `cp` на `backup.sh`/`restore.sh` в `/opt/stack`, cron `15 3 * * * /opt/stack/backup.sh >> /opt/stack/backups/backup.log 2>&1`, после **тестов restore**: `./restore.sh backups/ssd_<ts>.dump`.
10. **Cloudflare:** оранжев облак, SSL **Full (strict)**.

## Release и rollback
1. Вдигни `version` в `web/package.json` → PR → CI зелено → squash merge → Actions публикува `:<версия>` (вече публикувана версия не се презаписва).
2. Portainer → Stacks → `prod` → `APP_IMAGE=...:<версия>` → **Update the stack** с ✔ Re-pull image.
3. `db-migrate` минава пръв (идемпотентен), после `app`. Containers → `app` → Logs.
4. Проблем → предишният таг в `APP_IMAGE` → Update the stack.

## Проверено локално (Podman, 2026-11-28)
- `db-migrate` върху празна база и второ пускане → без грешки; правата на ролите (n8n не чете `"user"`, app не може да пише `final_reply` и не вижда `kb_documents`).
- `app` (non-root): `/` 200, `/login` 200, `/dashboard` без сесия → 307, `/api/tickets/stream` без сесия → 401, CSP само `'self'`.
- Вход с Better Auth със служител от `create-staff.mjs`; тикет, вкаран като `ssd_n8n`, се появява в таблото без refresh; смяна на статус → `processed_by` = имейлът от сесията; рестарт на app по време на промяна → след reconnect таблото получава snapshot с пропуснатия тикет.
- `backup.sh` → `restore.sh` (тестов: еднакъв брой редове) и `--production` (ред, добавен след бекъпа, изчезва; app се връща healthy).
- Не е проверено локално: n8n контейнерът (лимит на Docker Hub при pull), NPM и Let's Encrypt — правят се на сървъра (PROD).
