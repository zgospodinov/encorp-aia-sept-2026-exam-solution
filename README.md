# Smart Support Desk — HomeTech (EAIA изпит, септември 2026)

PoC уеб приложение за поддръжка на онлайн магазин за smart-home устройства. Клиентът подава запитване; системата проверява поръчката, определя отдел, настроение и спешност, подготвя отговор само от наръчника за поддръжка (RAG) и прилага политиката за връщане и гаранция. Служителите виждат всичко в табло на живо и одобряват случаите, които изискват човек.

> 🚧 В процес на изграждане. Планът е в [docs/implementation-plan.md](docs/implementation-plan.md).

## Документация
- [Анализ на изискванията](docs/requirements-analysis.md) — противоречия, неясноти и взети решения
- [План за изпълнение](docs/implementation-plan.md) — етапи P0–P7 и production
- [Архитектура](docs/architecture.md) — Mermaid диаграми
- [Резултати от тестовете](docs/test-results.md)
- [Процес на работа](CONTRIBUTING.md) — бранчове, commit и PR шаблони

## Архитектура накратко
Next.js (Vercel) → server-side API route → n8n webhook (Header Auth) → AI триаж + RAG + правила R1–R8 → Supabase (Postgres + pgvector, Auth, Realtime, Storage) → Gmail (одобрение и отговори) → табло на живо.

## n8n workflow-и
| Workflow | Тригер | Какво прави |
|---|---|---|
| WF-0 Error Handler | Error Trigger | Записва грешки в `error_log` и праща известие |
| WF-1 KB Ingest | Manual | Зарежда наръчника в `kb_documents` без дубликати |
| WF-2 Intake & Triage | Webhook (Header Auth) | Проверка на поръчката, injection, sentiment, отдел, RAG отговор, правила |
| WF-3 Approval & Reply | Execute Workflow | Човешко одобрение по Gmail и имейл с отговор |

## Променливи на средата
Само имената — вж. [.env.example](.env.example).

## Локално пускане
_Предстои (етап P2)._

## Корекция на плана на Claude Code
_Предстои._

## Ограничения и следващи стъпки
_Предстои._

## Code review и security review
_Предстои (етап P6)._
