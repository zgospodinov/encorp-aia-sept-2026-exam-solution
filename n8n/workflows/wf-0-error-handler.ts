import { workflow, node, trigger, sticky, placeholder, newCredential, expr } from '@n8n/workflow-sdk';

const onWorkflowError = trigger({
  type: 'n8n-nodes-base.errorTrigger',
  version: 1,
  config: { name: 'On Workflow Error', position: [0, 300] },
  output: [{
    execution: { id: '231', url: 'https://example.app.n8n.cloud/workflow/abc/executions/231', lastNodeExecuted: 'Save Triage Result', error: { message: 'connection terminated unexpectedly' }, mode: 'webhook' },
    workflow: { id: 'abc', name: 'Smart Support Desk | WF-2 | Intake & Triage' }
  }]
});

const setErrorFields = node({
  type: 'n8n-nodes-base.set',
  version: 3.5,
  config: {
    name: 'Set Error Fields',
    position: [260, 300],
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'wf-name', name: 'workflow_name', value: expr('{{ $json.workflow?.name ?? "unknown workflow" }}'), type: 'string' },
          { id: 'node-name', name: 'node_name', value: expr('{{ $json.execution?.lastNodeExecuted ?? "" }}'), type: 'string' },
          { id: 'error-message', name: 'error_message', value: expr('{{ String($json.execution?.error?.message ?? $json.trigger?.error?.message ?? "Unknown error").slice(0, 2000) }}'), type: 'string' },
          { id: 'execution-url', name: 'execution_url', value: expr('{{ $json.execution?.url ?? "" }}'), type: 'string' },
          { id: 'execution-id', name: 'execution_id', value: expr('{{ $json.execution?.id ?? "" }}'), type: 'string' },
          { id: 'occurred-at', name: 'occurred_at', value: expr('{{ $now.setZone("Europe/Sofia").toFormat("yyyy-MM-dd HH:mm:ss") }}'), type: 'string' },
          { id: 'alert-to', name: 'alert_to', value: placeholder('Alert recipient e-mail (owner)'), type: 'string' }
        ]
      }
    }
  },
  output: [{ workflow_name: 'Smart Support Desk | WF-2 | Intake & Triage', node_name: 'Save Triage Result', error_message: 'connection terminated unexpectedly', execution_url: 'https://example.app.n8n.cloud/workflow/abc/executions/231', execution_id: '231', occurred_at: '2026-11-28 12:00:00', alert_to: 'owner@example.com' }]
});

const saveErrorToLog = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.7,
  config: {
    name: 'Save Error To Log',
    position: [520, 300],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    onError: 'continueErrorOutput',
    credentials: { postgres: newCredential('Postgres – Supabase SSD') },
    parameters: {
      operation: 'insert',
      schema: { __rl: true, mode: 'list', value: 'public' },
      table: { __rl: true, mode: 'name', value: 'error_log' },
      columns: {
        mappingMode: 'defineBelow',
        value: {
          workflow_name: expr('{{ $json.workflow_name }}'),
          node_name: expr('{{ $json.node_name }}'),
          error_message: expr('{{ $json.error_message }}'),
          execution_url: expr('{{ $json.execution_url }}')
        },
        matchingColumns: [],
        schema: [
          { id: 'workflow_name', displayName: 'workflow_name', required: true, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'node_name', displayName: 'node_name', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'error_message', displayName: 'error_message', required: true, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'execution_url', displayName: 'execution_url', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }
        ]
      },
      options: { replaceEmptyStrings: true }
    }
  },
  output: [{ id: 1, workflow_name: 'Smart Support Desk | WF-2 | Intake & Triage' }]
});

const sendErrorAlert = node({
  type: 'n8n-nodes-base.gmail',
  version: 2.2,
  config: {
    name: 'Send Error Alert',
    position: [780, 300],
    credentials: { gmailOAuth2: newCredential('Gmail – Smart Support Desk') },
    parameters: {
      resource: 'message',
      operation: 'send',
      sendTo: expr('{{ $("Set Error Fields").item.json.alert_to }}'),
      subject: expr('[SSD] Грешка в {{ $("Set Error Fields").item.json.workflow_name }}'),
      emailType: 'text',
      message: expr('Workflow: {{ $("Set Error Fields").item.json.workflow_name }}\nНод: {{ $("Set Error Fields").item.json.node_name || "—" }}\nГрешка: {{ $("Set Error Fields").item.json.error_message }}\nИзпълнение: {{ $("Set Error Fields").item.json.execution_id }} {{ $("Set Error Fields").item.json.execution_url }}\nВреме: {{ $("Set Error Fields").item.json.occurred_at }} (Europe/Sofia)\nЗапис в error_log: {{ $json.id ? "да" : "НЕ (базата върна грешка)" }}'),
      options: { appendAttribution: false }
    }
  },
  output: [{ id: 'msg-1', threadId: 'thr-1' }]
});

const noteOverview = sticky(
  '## Smart Support Desk | WF-0 | Error Handler\nError Workflow за WF-1…WF-3. Записва всяка грешка в `error_log` и праща Gmail известие до собственика.\nСъдържание на известието: workflow, нод, съобщение, ID и URL на изпълнението, време. Без входни данни на клиента.',
  [],
  { name: 'Note - Overview', color: 4, position: [-60, -260], width: 520, height: 220 }
);

const noteErrors = sticky(
  '## Стратегия за грешки\n- `Save Error To Log`: retry 3 × 2 s; при провал error output пак води към имейла (базата може да е причината).\n- `Send Error Alert`: без retry; ако Gmail падне, грешката се вижда в Executions.\n- WF-0 няма собствен Error Workflow (без цикъл).\n- Работи само за production изпълнения и само ако WF-0 е публикуван.',
  [],
  { name: 'Note - Error Strategy', color: 3, position: [480, -260], width: 520, height: 220 }
);

const notePrerequisites = sticky(
  '## Prerequisites\n1. Credentials: `Postgres – Supabase SSD` (session pooler, SSL), `Gmail – Smart Support Desk` (OAuth2).\n2. Таблица `public.error_log` (supabase/migrations).\n3. `alert_to` в **Set Error Fields**.\n4. Публикуван; избран като Error Workflow в WF-1, WF-2, WF-3.',
  [],
  { name: 'Note - Prerequisites', color: 6, position: [1020, -260], width: 520, height: 220 }
);

export default workflow('ssd-wf-0', 'Smart Support Desk | WF-0 | Error Handler', { timezone: 'Europe/Sofia', executionOrder: 'v1' })
  .add(onWorkflowError)
  .to(setErrorFields)
  .to(saveErrorToLog.to(sendErrorAlert).onError(sendErrorAlert))
  .add(noteOverview)
  .add(noteErrors)
  .add(notePrerequisites)
  .group('Log And Notify', [setErrorFields, saveErrorToLog, sendErrorAlert], {
    description: 'Нормализира грешката, записва я в error_log и праща Gmail известие до собственика.'
  });
