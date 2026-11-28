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
- Проверка за тайни с [gitleaks](https://github.com/gitleaks/gitleaks), правила в [`.gitleaks.toml`](.gitleaks.toml):
  - локално преди всеки commit: включва се веднъж за клонинга с `git config core.hooksPath .githooks`. Ползва `gitleaks`, ако е инсталиран, иначе закачения image през Docker или Podman;
  - в CI: job `secrets` сканира цялата git история при всеки PR и push към `main`.
- Фалшиво сработване се добавя в `.gitleaks.toml`, не се заобикаля с `--no-verify`.
