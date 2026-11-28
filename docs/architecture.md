# Архитектура — Smart Support Desk

## Компоненти

```mermaid
flowchart LR
    C["Клиент<br/>(браузър / телефон)"] -->|форма| FE["Next.js във Vercel<br/>публични страници"]
    S["Служител"] -->|вход| DB_UI["Next.js<br/>служебно табло"]
    FE -->|POST| API["API route<br/>/api/tickets (server-side)"]
    API -->|"X-Webhook-Key (Header Auth)"| WF2["n8n WF-2<br/>Intake & Triage"]
    WF2 --> PG[("Supabase Postgres<br/>orders · tickets · kb_documents<br/>security_log · error_log")]
    WF2 -->|Execute Workflow| WF3["n8n WF-3<br/>Approval & Reply"]
    WF3 -->|Send and Wait| GM["Gmail"]
    WF3 -->|отговор| C
    WF1["n8n WF-1<br/>KB Ingest"] --> PG
    WF0["n8n WF-0<br/>Error Handler"] --> PG
    WF0 --> GM
    PG -->|Realtime| DB_UI
    LLM["OpenRouter<br/>(chat, vision)"] -.-> WF2
    EMB["OpenAI<br/>(embeddings 1536)"] -.-> WF1
    EMB -.-> WF2
```

## Поток на запитване (WF-2)

```mermaid
flowchart TD
    A[Webhook POST + Header Auth] --> B[Валидация на полетата]
    B --> C[Postgres: поръчка по номер]
    C --> D{R1: има поръчка и<br/>имейлът съвпада?}
    D -- не --> D1[Respond 422: ясна грешка]
    D -- да --> E{Injection?<br/>евристики + LLM guard}
    E -- да --> E1[security_log + ticket Manual review]
    E1 --> E2[Respond: номер на запитване]
    E -- не --> F[Postgres: ticket New]
    F --> G[Respond: номер на запитване]
    G --> H[Sentiment Analysis]
    H --> I[Text Classifier: отдел]
    I --> J[AI Agent + PGVector tool<br/>Structured Output]
    J --> K[Set: policy facts от orders]
    K --> L{Switch правила}
    L -- "R6 negative ≥ 0.8" --> W[Waiting for approval, High]
    L -- "R2 ≤30 дни, ≤€100" --> AA[Auto-answered]
    L -- "R3 ≤30 дни, >€100" --> W
    L -- "R4 дефект, в гаранция" --> W
    L -- "R5 дефект, извън гаранция" --> RJ[Rejected + имейл]
    L -- "R7 Tech/Shipping, в KB" --> AA
    L -- "R8 друго" --> MR[Manual review]
    W --> WF3a[WF-3: одобрение по Gmail]
    AA --> WF3b[WF-3: имейл до клиента]
    RJ --> WF3b
```

## Сигурност — граници на доверие

```mermaid
flowchart LR
    subgraph Browser["Браузър (недоверен)"]
      F1[Форма]
      T1[Табло: anon key + сесия]
    end
    subgraph Vercel["Vercel (сървър)"]
      R1[API routes<br/>N8N_WEBHOOK_SECRET]
    end
    subgraph N8N["n8n"]
      W[Webhook-и с Header Auth<br/>Credentials]
    end
    subgraph SB["Supabase"]
      RLS[(RLS на всяка таблица)]
    end
    F1 --> R1 --> W --> RLS
    T1 -->|"select/update само ако is_staff()"| RLS
```
