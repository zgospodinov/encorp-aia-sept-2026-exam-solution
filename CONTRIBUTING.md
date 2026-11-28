# Процес на работа

## Бранчове
- `main` — винаги работещо състояние; промени само чрез Pull Request (squash merge).
- `chore/<тема>`, `docs/<тема>`, `feat/<тема>`, `fix/<тема>`, `n8n/<workflow>`, `test/<тема>`.
- Един етап от `docs/implementation-plan.md` = един (или няколко малки) PR.

## Commit съобщения
Conventional Commits със структурирано тяло — шаблонът е в [`.gitmessage`](.gitmessage):

```powershell
git config commit.template .gitmessage
```

```
feat(wf-2): add policy switch for rules R2–R5

Why:
- rules must be deterministic from orders data, not AI output

What:
- Set node computes days_since_purchase and in_warranty
- Switch routes to statuses per R2–R5

Refs:
- P3, R2–R5
```

## Pull Requests
Описанието следва [`.github/pull_request_template.md`](.github/pull_request_template.md): Summary → Етап и изисквания → Промени → Как е тествано → Сигурност → Чеклист.

## Тайни
- Никога в git: `.env*` са в `.gitignore`; в репото има само `.env.example` с имена.
- n8n ключовете са в n8n Credentials, не в нодове.
