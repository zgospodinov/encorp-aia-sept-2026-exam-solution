import { workflow, node, trigger, sticky, placeholder, newCredential, ifElse, switchCase, expr } from '@n8n/workflow-sdk';

const onReplyRequested = trigger({
  type: 'n8n-nodes-base.executeWorkflowTrigger',
  version: 1.2,
  config: {
    name: 'On Reply Requested',
    position: [0, 300],
    parameters: {
      inputSource: 'workflowInputs',
      workflowInputs: {
        values: [
          { name: 'ticket_number', type: 'string' },
          { name: 'mode', type: 'string' },
          { name: 'expected_status', type: 'string' },
          { name: 'customer_email', type: 'string' },
          { name: 'customer_first_name', type: 'string' },
          { name: 'language', type: 'string' },
          { name: 'draft_reply', type: 'string' },
          { name: 'summary', type: 'string' },
          { name: 'department', type: 'string' },
          { name: 'urgency', type: 'string' },
          { name: 'policy_decision', type: 'string' },
          { name: 'status_reason', type: 'string' },
          { name: 'order_number', type: 'string' },
          { name: 'product', type: 'string' }
        ]
      }
    }
  },
  output: [{ ticket_number: 'T-20261128-0002', mode: 'approval', expected_status: 'Waiting for approval', customer_email: 'georgi.ivanov@example.com', customer_first_name: 'Георги', language: 'bg', draft_reply: 'Здравейте, Георги! ...', summary: 'Камерата пристигна със спукан обектив, клиентът иска парите си.', department: 'Returns & refunds', urgency: 'Medium', policy_decision: 'R3', status_reason: 'Refund request within 30 days, amount above 100 EUR', order_number: 'HT-10422', product: 'HT Cam Outdoor' }]
});

const setReplyConfig = node({
  type: 'n8n-nodes-base.set',
  version: 3.5,
  config: {
    name: 'Set Reply Config',
    position: [260, 300],
    parameters: {
      mode: 'manual',
      includeOtherFields: true,
      assignments: {
        assignments: [
          { id: 'approver-email', name: 'approver_email', value: placeholder('Approver mailbox (support staff)'), type: 'string' },
          { id: 'test-recipient', name: 'test_recipient', value: placeholder('Test recipient: all customer e-mails go here; empty = real customer'), type: 'string' },
          { id: 'subject', name: 'reply_subject', value: expr('{{ $json.language === "de" ? "HomeTech Support – Ihre Anfrage " : ($json.language === "en" ? "HomeTech Support – your request " : "HomeTech поддръжка – запитване ") }}{{ $json.ticket_number }}'), type: 'string' }
        ]
      }
    }
  },
  output: [{ ticket_number: 'T-20261128-0002', mode: 'approval', expected_status: 'Waiting for approval', customer_email: 'georgi.ivanov@example.com', draft_reply: 'Здравейте, Георги! ...', approver_email: 'staff@example.com', test_recipient: 'owner@example.com', reply_subject: 'HomeTech поддръжка – запитване T-20261128-0002' }]
});

const fetchTicketState = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.7,
  config: {
    name: 'Fetch Ticket State',
    position: [520, 300],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    alwaysOutputData: true,
    credentials: { postgres: newCredential('Postgres – Supabase SSD') },
    parameters: {
      operation: 'select',
      schema: { __rl: true, mode: 'list', value: 'public' },
      table: { __rl: true, mode: 'name', value: 'tickets' },
      where: { values: [{ column: 'ticket_number', condition: 'equal', value: expr('{{ $json.ticket_number }}') }] },
      limit: 1,
      options: { outputColumns: ['ticket_number', 'status', 'final_reply'] }
    }
  },
  output: [{ ticket_number: 'T-20261128-0002', status: 'Waiting for approval', final_reply: null }]
});

const isTicketPending = ifElse({
  version: 2.2,
  config: {
    name: 'Is Ticket Pending?',
    position: [780, 300],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
        conditions: [
          { id: 'found', leftValue: expr('{{ $json.ticket_number }}'), operator: { type: 'string', operation: 'notEmpty', singleValue: true }, rightValue: '' },
          { id: 'no-final-reply', leftValue: expr('{{ $json.final_reply ?? "" }}'), operator: { type: 'string', operation: 'empty', singleValue: true }, rightValue: '' },
          { id: 'expected-status', leftValue: expr('{{ $json.status }}'), operator: { type: 'string', operation: 'equals' }, rightValue: expr('{{ $("Set Reply Config").item.json.expected_status }}') }
        ],
        combinator: 'and'
      }
    }
  },
  output: [{ ticket_number: 'T-20261128-0002', status: 'Waiting for approval', final_reply: null }]
});

const routeByReplyMode = switchCase({
  version: 3.2,
  config: {
    name: 'Route By Reply Mode',
    position: [1040, 300],
    parameters: {
      rules: {
        values: [
          { outputKey: 'send', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, conditions: [{ leftValue: expr('{{ $("Set Reply Config").item.json.mode }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'send' }], combinator: 'and' } },
          { outputKey: 'approval', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' }, conditions: [{ leftValue: expr('{{ $("Set Reply Config").item.json.mode }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'approval' }], combinator: 'and' } }
        ]
      },
      options: {}
    }
  },
  output: [{ ticket_number: 'T-20261128-0002' }]
});

const sendReplyEmail = node({
  type: 'n8n-nodes-base.gmail',
  version: 2.2,
  config: {
    name: 'Send Reply Email',
    position: [1300, 140],
    credentials: { gmailOAuth2: newCredential('Gmail – Smart Support Desk') },
    parameters: {
      resource: 'message',
      operation: 'send',
      sendTo: expr('{{ ($("Set Reply Config").item.json.test_recipient || "").trim() || $("Set Reply Config").item.json.customer_email }}'),
      subject: expr('{{ $("Set Reply Config").item.json.reply_subject }}'),
      emailType: 'text',
      message: expr('{{ ($("Set Reply Config").item.json.test_recipient || "").trim() ? "[TEST — original recipient: " + $("Set Reply Config").item.json.customer_email + "]\\n\\n" : "" }}{{ $("Set Reply Config").item.json.draft_reply }}'),
      options: { appendAttribution: false, senderName: 'HomeTech Support' }
    }
  },
  output: [{ id: 'msg-1', threadId: 'thr-1' }]
});

const saveSentStatus = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.7,
  config: {
    name: 'Save Sent Status',
    position: [1560, 140],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    credentials: { postgres: newCredential('Postgres – Supabase SSD') },
    parameters: {
      operation: 'update',
      schema: { __rl: true, mode: 'list', value: 'public' },
      table: { __rl: true, mode: 'name', value: 'tickets' },
      columns: {
        mappingMode: 'defineBelow',
        value: {
          ticket_number: expr('{{ $("Set Reply Config").item.json.ticket_number }}'),
          final_reply: expr('{{ $("Set Reply Config").item.json.draft_reply }}'),
          processed_by: 'AI (auto-reply)'
        },
        matchingColumns: ['ticket_number'],
        schema: [
          { id: 'ticket_number', displayName: 'ticket_number', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'final_reply', displayName: 'final_reply', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'processed_by', displayName: 'processed_by', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }
        ]
      },
      options: {}
    }
  },
  output: [{ ticket_number: 'T-20261128-0001' }]
});

const requestStaffApproval = node({
  type: 'n8n-nodes-base.gmail',
  version: 2.2,
  config: {
    name: 'Request Staff Approval',
    position: [1300, 460],
    credentials: { gmailOAuth2: newCredential('Gmail – Smart Support Desk') },
    parameters: {
      resource: 'message',
      operation: 'sendAndWait',
      sendTo: expr('{{ $("Set Reply Config").item.json.approver_email }}'),
      subject: expr('[SSD] Одобрение: {{ $("Set Reply Config").item.json.ticket_number }} · {{ $("Set Reply Config").item.json.policy_decision }} · {{ $("Set Reply Config").item.json.urgency }}'),
      message: expr('Запитване: {{ $("Set Reply Config").item.json.ticket_number }} (поръчка {{ $("Set Reply Config").item.json.order_number }}, {{ $("Set Reply Config").item.json.product }})\nОтдел: {{ $("Set Reply Config").item.json.department }} · Спешност: {{ $("Set Reply Config").item.json.urgency }}\nПравило: {{ $("Set Reply Config").item.json.policy_decision }} — {{ $("Set Reply Config").item.json.status_reason }}\nРезюме: {{ $("Set Reply Config").item.json.summary }}\n\nЧернова на отговора:\n{{ $("Set Reply Config").item.json.draft_reply }}'),
      responseType: 'customForm',
      defineForm: 'fields',
      formFields: {
        values: [
          { fieldLabel: 'Decision', fieldName: 'decision', fieldType: 'dropdown', requiredField: true, fieldOptions: { values: [{ option: 'Approve' }, { option: 'Reject' }] } },
          { fieldLabel: 'Edited reply', fieldName: 'edited_reply', fieldType: 'textarea', defaultValue: expr('{{ $("Set Reply Config").item.json.draft_reply }}') },
          { fieldLabel: 'Comment', fieldName: 'comment', fieldType: 'textarea', placeholder: 'Причина при отказ или бележка за колегите' }
        ]
      },
      options: {
        limitWaitTime: { values: { limitType: 'afterTimeInterval', resumeAmount: 3, resumeUnit: 'days' } },
        appendAttribution: false,
        messageButtonLabel: 'Прегледай и реши',
        responseFormTitle: 'Одобрение на отговор',
        responseFormButtonLabel: 'Изпрати решението'
      }
    }
  },
  output: [{ data: { Decision: 'Approve', 'Edited reply': 'Здравейте, Георги! ...', Comment: '' } }]
});

const setStaffDecision = node({
  type: 'n8n-nodes-base.set',
  version: 3.5,
  config: {
    name: 'Set Staff Decision',
    position: [1560, 460],
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'decision', name: 'decision', value: expr('{{ $json.data?.decision ?? $json.data?.Decision ?? "" }}'), type: 'string' },
          { id: 'edited-reply', name: 'edited_reply', value: expr('{{ String($json.data?.edited_reply ?? $json.data?.["Edited reply"] ?? "").trim() }}'), type: 'string' },
          { id: 'comment', name: 'comment', value: expr('{{ String($json.data?.comment ?? $json.data?.Comment ?? "").trim() }}'), type: 'string' }
        ]
      }
    }
  },
  output: [{ decision: 'Approve', edited_reply: 'Здравейте, Георги! ...', comment: '' }]
});

const fetchTicketAfterApproval = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.7,
  config: {
    name: 'Fetch Ticket After Approval',
    position: [1820, 460],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    alwaysOutputData: true,
    credentials: { postgres: newCredential('Postgres – Supabase SSD') },
    parameters: {
      operation: 'select',
      schema: { __rl: true, mode: 'list', value: 'public' },
      table: { __rl: true, mode: 'name', value: 'tickets' },
      where: { values: [{ column: 'ticket_number', condition: 'equal', value: expr('{{ $("Set Reply Config").item.json.ticket_number }}') }] },
      limit: 1,
      options: { outputColumns: ['ticket_number', 'status', 'final_reply'] }
    }
  },
  output: [{ ticket_number: 'T-20261128-0002', status: 'Waiting for approval', final_reply: null }]
});

const routeByStaffDecision = switchCase({
  version: 3.2,
  config: {
    name: 'Route By Staff Decision',
    position: [2080, 460],
    parameters: {
      rules: {
        values: [
          { outputKey: 'approve', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [
            { leftValue: expr('{{ $("Set Staff Decision").item.json.decision }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'Approve' },
            { leftValue: expr('{{ $json.status }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'Waiting for approval' },
            { leftValue: expr('{{ $json.final_reply ?? "" }}'), operator: { type: 'string', operation: 'empty', singleValue: true }, rightValue: '' }
          ], combinator: 'and' } },
          { outputKey: 'reject', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [
            { leftValue: expr('{{ $("Set Staff Decision").item.json.decision }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'Reject' },
            { leftValue: expr('{{ $json.status }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'Waiting for approval' }
          ], combinator: 'and' } },
          { outputKey: 'timeout', conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [
            { leftValue: expr('{{ $("Set Staff Decision").item.json.decision }}'), operator: { type: 'string', operation: 'empty', singleValue: true }, rightValue: '' },
            { leftValue: expr('{{ $json.status }}'), operator: { type: 'string', operation: 'equals' }, rightValue: 'Waiting for approval' }
          ], combinator: 'and' } }
        ]
      },
      options: {}
    }
  },
  output: [{ ticket_number: 'T-20261128-0002', status: 'Waiting for approval' }]
});

const setFinalReply = node({
  type: 'n8n-nodes-base.set',
  version: 3.5,
  config: {
    name: 'Set Final Reply',
    position: [2340, 300],
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'final-reply', name: 'final_reply', value: expr('{{ $("Set Staff Decision").item.json.edited_reply || $("Set Reply Config").item.json.draft_reply }}'), type: 'string' },
          { id: 'comment', name: 'comment', value: expr('{{ $("Set Staff Decision").item.json.comment }}'), type: 'string' }
        ]
      }
    }
  },
  output: [{ final_reply: 'Здравейте, Георги! ...', comment: '' }]
});

const sendApprovedReplyEmail = node({
  type: 'n8n-nodes-base.gmail',
  version: 2.2,
  config: {
    name: 'Send Approved Reply Email',
    position: [2600, 300],
    credentials: { gmailOAuth2: newCredential('Gmail – Smart Support Desk') },
    parameters: {
      resource: 'message',
      operation: 'send',
      sendTo: expr('{{ ($("Set Reply Config").item.json.test_recipient || "").trim() || $("Set Reply Config").item.json.customer_email }}'),
      subject: expr('{{ $("Set Reply Config").item.json.reply_subject }}'),
      emailType: 'text',
      message: expr('{{ ($("Set Reply Config").item.json.test_recipient || "").trim() ? "[TEST — original recipient: " + $("Set Reply Config").item.json.customer_email + "]\\n\\n" : "" }}{{ $json.final_reply }}'),
      options: { appendAttribution: false, senderName: 'HomeTech Support' }
    }
  },
  output: [{ id: 'msg-2', threadId: 'thr-2' }]
});

const saveApprovedStatus = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.7,
  config: {
    name: 'Save Approved Status',
    position: [2860, 300],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    credentials: { postgres: newCredential('Postgres – Supabase SSD') },
    parameters: {
      operation: 'update',
      schema: { __rl: true, mode: 'list', value: 'public' },
      table: { __rl: true, mode: 'name', value: 'tickets' },
      columns: {
        mappingMode: 'defineBelow',
        value: {
          ticket_number: expr('{{ $("Set Reply Config").item.json.ticket_number }}'),
          status: 'Approved & sent',
          final_reply: expr('{{ $("Set Final Reply").item.json.final_reply }}'),
          status_reason: expr('{{ $("Set Final Reply").item.json.comment || "Approved by staff via e-mail" }}'),
          processed_by: 'staff (e-mail approval)'
        },
        matchingColumns: ['ticket_number'],
        schema: [
          { id: 'ticket_number', displayName: 'ticket_number', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'status', displayName: 'status', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'final_reply', displayName: 'final_reply', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'status_reason', displayName: 'status_reason', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'processed_by', displayName: 'processed_by', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }
        ]
      },
      options: {}
    }
  },
  output: [{ ticket_number: 'T-20261128-0002' }]
});

const saveRejectedStatus = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.7,
  config: {
    name: 'Save Rejected Status',
    position: [2340, 460],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    credentials: { postgres: newCredential('Postgres – Supabase SSD') },
    parameters: {
      operation: 'update',
      schema: { __rl: true, mode: 'list', value: 'public' },
      table: { __rl: true, mode: 'name', value: 'tickets' },
      columns: {
        mappingMode: 'defineBelow',
        value: {
          ticket_number: expr('{{ $("Set Reply Config").item.json.ticket_number }}'),
          status: 'Rejected',
          status_reason: expr('{{ $("Set Staff Decision").item.json.comment || "Rejected by staff via e-mail" }}'),
          processed_by: 'staff (e-mail approval)'
        },
        matchingColumns: ['ticket_number'],
        schema: [
          { id: 'ticket_number', displayName: 'ticket_number', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'status', displayName: 'status', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'status_reason', displayName: 'status_reason', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'processed_by', displayName: 'processed_by', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }
        ]
      },
      options: {}
    }
  },
  output: [{ ticket_number: 'T-20261128-0002' }]
});

const saveManualReviewStatus = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.7,
  config: {
    name: 'Save Manual Review Status',
    position: [2340, 630],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    credentials: { postgres: newCredential('Postgres – Supabase SSD') },
    parameters: {
      operation: 'update',
      schema: { __rl: true, mode: 'list', value: 'public' },
      table: { __rl: true, mode: 'name', value: 'tickets' },
      columns: {
        mappingMode: 'defineBelow',
        value: {
          ticket_number: expr('{{ $("Set Reply Config").item.json.ticket_number }}'),
          status: 'Manual review',
          status_reason: 'Approval timed out after 3 days'
        },
        matchingColumns: ['ticket_number'],
        schema: [
          { id: 'ticket_number', displayName: 'ticket_number', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'status', displayName: 'status', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true },
          { id: 'status_reason', displayName: 'status_reason', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }
        ]
      },
      options: {}
    }
  },
  output: [{ ticket_number: 'T-20261128-0002' }]
});

const noteOverview = sticky(
  '## Smart Support Desk | WF-3 | Approval & Reply\nВика се от WF-2 (без изчакване).\n- **send** (R2, R7 → Auto-answered; R5 → Rejected): Gmail отговор до клиента, `final_reply`, `processed_by = AI`.\n- **approval** (R3, R4, R6): Gmail **Send and Wait** с форма (Approve/Reject, редактиран текст, коментар) → Approved & sent / Rejected (без имейл) / Manual review при изтекли 3 дни.\n**Тестов режим:** ако `test_recipient` в Set Reply Config е попълнен, всички имейли до клиенти отиват там.',
  [],
  { name: 'Note - Overview', color: 4, position: [-60, -340], width: 760, height: 300 }
);

const noteErrors = sticky(
  '## Стратегия за грешки\n- **Идемпотентност:** `Is Ticket Pending?` спира, ако `final_reply` вече има или статусът не е очакваният. След одобрението статусът се проверява пак (таблото може да го е сменило) — тогава нищо не се праща и не се презаписва.\n- Gmail нодовете са **без** retry (да не се дублират имейли). Postgres: retry 3 × 2 s.\n- Грешка в Gmail/Postgres → WF-0 (`error_log` + Gmail); ticket остава в предишния статус и се вижда в таблото.\n- Не е направено: повторно напомняне към одобряващия преди изтичането.',
  [],
  { name: 'Note - Error Strategy', color: 3, position: [720, -340], width: 760, height: 300 }
);

const notePrerequisites = sticky(
  '## Prerequisites\n1. Credentials: `Gmail – Smart Support Desk` (OAuth2), `Postgres – Supabase SSD`.\n2. В **Set Reply Config**: `approver_email`; `test_recipient` (празно = реалният клиент).\n3. Error Workflow = WF-0 в Settings.\n4. Публикуван, за да може WF-2 да го вика в production.',
  [],
  { name: 'Note - Prerequisites', color: 6, position: [1500, -340], width: 760, height: 300 }
);

const noteCloseWithoutEmail = sticky(
  '## 5. Close Without E-mail\nReject → **Rejected** с коментара на служителя; изтекли 3 дни → **Manual review**. Клиентът не получава имейл.',
  [saveRejectedStatus, saveManualReviewStatus],
  { name: 'Group - Close Without Email', color: 5 }
);

export default workflow('ssd-wf-3', 'Smart Support Desk | WF-3 | Approval & Reply', { timezone: 'Europe/Sofia', executionOrder: 'v1' })
  .add(onReplyRequested)
  .to(setReplyConfig)
  .to(fetchTicketState)
  .to(isTicketPending.onTrue(
    routeByReplyMode
      .onCase(0, sendReplyEmail.to(saveSentStatus))
      .onCase(1, requestStaffApproval.to(setStaffDecision).to(fetchTicketAfterApproval).to(
        routeByStaffDecision
          .onCase(0, setFinalReply.to(sendApprovedReplyEmail).to(saveApprovedStatus))
          .onCase(1, saveRejectedStatus)
          .onCase(2, saveManualReviewStatus)
      ))
  ))
  .add(noteOverview)
  .add(noteErrors)
  .add(notePrerequisites)
  .group('1. Load And Check', [setReplyConfig, fetchTicketState, isTicketPending, routeByReplyMode], {
    description: 'Чете конфигурацията и състоянието на ticket-а; спира, ако вече е обработен; избира send или approval.'
  })
  .group('2. Auto Send', [sendReplyEmail, saveSentStatus], {
    description: 'R2, R5, R7: праща отговора на клиента и записва final_reply.'
  })
  .add(noteCloseWithoutEmail)
  .group('3. Staff Approval', [requestStaffApproval, setStaffDecision, fetchTicketAfterApproval, routeByStaffDecision], {
    description: 'R3, R4, R6: Gmail Send and Wait с форма; проверява пак статуса и разпределя решението.'
  })
  .group('4. Send Approved Reply', [setFinalReply, sendApprovedReplyEmail, saveApprovedStatus], {
    description: 'Праща одобрения (или редактирания) текст и записва Approved & sent.'
  });
