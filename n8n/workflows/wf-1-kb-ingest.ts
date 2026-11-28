import { workflow, node, trigger, sticky, newCredential, embeddings, vectorStore, documentLoader, textSplitter, expr } from '@n8n/workflow-sdk';

// v2: източникът е Google Drive файлът EAIA_Izpit_Prilozhenia.xlsx, лист "Наръчник (RAG)" (редове id / section / text).
// Тригери: ръчно и при промяна на файла (Google Drive Trigger, проверка на 5 минути, само в публикуван WF).
// ID-то на файла е в Set Ingest Config; в n8n credentials са закачени по ID.

const HANDBOOK_FILE_ID = '1zzQyq80ChqFGpsySKZu7XbuE_EpMhu2j';
const HANDBOOK_SHEET = 'Наръчник (RAG)';
const HANDBOOK_SOURCE = 'drive:EAIA_Izpit_Prilozhenia.xlsx#Наръчник (RAG)';
const DRIVE_CREDENTIAL = { googleDriveOAuth2Api: newCredential('Google Drive - EAIE - Smart Support Desk') };
const POSTGRES_CREDENTIAL = { postgres: newCredential('Postgres - EAIE - Smart Support Desk') };

const onManualRun = trigger({
  type: 'n8n-nodes-base.manualTrigger',
  version: 1,
  config: { name: 'On Manual Run', position: [0, 180] },
  output: [{}]
});

const onHandbookUpdated = trigger({
  type: 'n8n-nodes-base.googleDriveTrigger',
  version: 1,
  config: {
    name: 'On Handbook Updated',
    position: [0, 420],
    credentials: DRIVE_CREDENTIAL,
    parameters: {
      pollTimes: { item: [{ mode: 'everyX', value: 5, unit: 'minutes' }] },
      authentication: 'oAuth2',
      triggerOn: 'specificFile',
      fileToWatch: { __rl: true, mode: 'id', value: HANDBOOK_FILE_ID },
      event: 'fileUpdated'
    }
  },
  output: [{ id: HANDBOOK_FILE_ID, name: 'EAIA_Izpit_Prilozhenia.xlsx' }]
});

const setIngestConfig = node({
  type: 'n8n-nodes-base.set',
  version: 3.5,
  config: {
    name: 'Set Ingest Config',
    position: [260, 300],
    executeOnce: true,
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'file-id', name: 'handbook_file_id', value: HANDBOOK_FILE_ID, type: 'string' },
          { id: 'sheet-name', name: 'sheet_name', value: HANDBOOK_SHEET, type: 'string' },
          { id: 'source', name: 'source', value: HANDBOOK_SOURCE, type: 'string' },
          { id: 'legacy-source', name: 'legacy_source', value: 'handbook.md', type: 'string' },
          { id: 'min-chars', name: 'min_section_chars', value: 40, type: 'number' }
        ]
      },
      options: {}
    }
  },
  output: [{ handbook_file_id: HANDBOOK_FILE_ID, sheet_name: HANDBOOK_SHEET, source: HANDBOOK_SOURCE, legacy_source: 'handbook.md', min_section_chars: 40 }]
});

const fetchHandbookFromDrive = node({
  type: 'n8n-nodes-base.googleDrive',
  version: 3,
  config: {
    name: 'Fetch Handbook From Drive',
    position: [520, 300],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    credentials: DRIVE_CREDENTIAL,
    parameters: {
      authentication: 'oAuth2',
      resource: 'file',
      operation: 'download',
      fileId: { __rl: true, mode: 'id', value: expr('{{ $json.handbook_file_id }}') },
      options: { binaryPropertyName: 'data' }
    }
  },
  output: [{ id: HANDBOOK_FILE_ID, name: 'EAIA_Izpit_Prilozhenia.xlsx' }]
});

const extractHandbookRows = node({
  type: 'n8n-nodes-base.extractFromFile',
  version: 1.1,
  config: {
    name: 'Extract Handbook Rows',
    position: [780, 300],
    parameters: {
      operation: 'xlsx',
      binaryPropertyName: 'data',
      options: { sheetName: expr('{{ $("Set Ingest Config").first().json.sheet_name }}'), headerRow: true }
    }
  },
  output: [{ id: 1, section: '1. Работно време и контакти', text: 'Поддръжката работи от понеделник до петък, 09:00–18:00...' }]
});

const keepHandbookRows = node({
  type: 'n8n-nodes-base.filter',
  version: 2.3,
  config: {
    name: 'Keep Handbook Rows',
    position: [1040, 300],
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [
          { id: 'has-section', leftValue: expr("{{ String($json.section ?? '').trim() }}"), operator: { type: 'string', operation: 'notEmpty', singleValue: true }, rightValue: '' },
          { id: 'has-body', leftValue: expr("{{ String($json.text ?? '').trim().length }}"), operator: { type: 'number', operation: 'gte' }, rightValue: expr('{{ $("Set Ingest Config").first().json.min_section_chars }}') }
        ],
        combinator: 'and'
      }
    }
  },
  output: [{ id: 1, section: '1. Работно време и контакти', text: 'Поддръжката работи от понеделник до петък, 09:00–18:00...' }]
});

const deleteOldChunks = node({
  type: 'n8n-nodes-base.postgres',
  version: 2.7,
  config: {
    name: 'Delete Old Chunks',
    position: [1300, 300],
    executeOnce: true,
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    credentials: POSTGRES_CREDENTIAL,
    parameters: {
      operation: 'executeQuery',
      query: "delete from public.kb_documents where metadata->>'source' in ($1, $2)",
      options: { queryReplacement: expr('{{ $("Set Ingest Config").first().json.source }},{{ $("Set Ingest Config").first().json.legacy_source }}') }
    }
  },
  output: [{ success: true }]
});

const setHandbookSections = node({
  type: 'n8n-nodes-base.set',
  version: 3.5,
  config: {
    name: 'Set Handbook Sections',
    position: [1560, 300],
    executeOnce: true,
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'sections', name: 'sections', value: expr('{{ $("Keep Handbook Rows").all().map(row => ({ chunk_id: String(row.json.id), section: String(row.json.section).trim(), text: "## " + String(row.json.section).trim() + "\\n" + String(row.json.text).trim(), source: $("Set Ingest Config").first().json.source })) }}'), type: 'array' }
        ]
      }
    }
  },
  output: [{ sections: [{ chunk_id: '1', section: '1. Работно време и контакти', text: '## 1. Работно време и контакти\nПоддръжката работи...', source: HANDBOOK_SOURCE }] }]
});

const splitOutSections = node({
  type: 'n8n-nodes-base.splitOut',
  version: 1,
  config: {
    name: 'Split Out Sections',
    position: [1820, 300],
    parameters: { fieldToSplitOut: 'sections', include: 'noOtherFields' }
  },
  output: [{ chunk_id: '1', section: '1. Работно време и контакти', text: '## 1. Работно време и контакти\nПоддръжката работи...', source: HANDBOOK_SOURCE }]
});

const splitSectionText = textSplitter({
  type: '@n8n/n8n-nodes-langchain.textSplitterRecursiveCharacterTextSplitter',
  version: 1,
  config: {
    name: 'Split Section Text',
    position: [2080, 700],
    parameters: { chunkSize: 1000, chunkOverlap: 150, options: { splitCode: 'markdown' } }
  }
});

const loadSectionDocument = documentLoader({
  type: '@n8n/n8n-nodes-langchain.documentDefaultDataLoader',
  version: 1.1,
  config: {
    name: 'Load Section Document',
    position: [2080, 530],
    parameters: {
      dataType: 'json',
      jsonMode: 'expressionData',
      jsonData: expr('{{ $json.text }}'),
      textSplittingMode: 'custom',
      options: {
        metadata: {
          metadataValues: [
            { name: 'source', value: expr('{{ $json.source }}') },
            { name: 'section', value: expr('{{ $json.section }}') },
            { name: 'chunk_id', value: expr('{{ $json.chunk_id }}') }
          ]
        }
      }
    },
    subnodes: { textSplitter: splitSectionText }
  }
});

const embeddingsOpenAi1536 = embeddings({
  type: '@n8n/n8n-nodes-langchain.embeddingsOpenAi',
  version: 1.2,
  config: {
    name: 'Embeddings: OpenAI 1536',
    position: [2340, 530],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    credentials: { openAiApi: newCredential('OpenAI account') },
    parameters: { model: 'text-embedding-3-large', options: { dimensions: 1536 } }
  }
});

const saveChunksToVectorStore = vectorStore({
  type: '@n8n/n8n-nodes-langchain.vectorStorePGVector',
  version: 1.3,
  config: {
    name: 'Save Chunks To Vector Store',
    position: [2080, 300],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 2000,
    credentials: POSTGRES_CREDENTIAL,
    parameters: {
      mode: 'insert',
      tableName: 'kb_documents',
      embeddingBatchSize: 50,
      options: {
        columnNames: { values: { idColumnName: 'id', vectorColumnName: 'embedding', contentColumnName: 'content', metadataColumnName: 'metadata' } }
      }
    },
    subnodes: { embedding: embeddingsOpenAi1536, documentLoader: loadSectionDocument }
  },
  output: [{ metadata: { source: HANDBOOK_SOURCE, section: '1. Работно време и контакти', chunk_id: '1' }, pageContent: '## 1. Работно време и контакти...' }]
});

const noteOverview = sticky(
  '## Smart Support Desk | WF-1 | KB Ingest\nИндексира наръчника (Приложение А) в `kb_documents` за RAG на агента в WF-2.\nИзточник: Google Drive `EAIA_Izpit_Prilozhenia.xlsx`, лист `Наръчник (RAG)` (редове id / section / text). Всеки ред е едно парче; metadata `source`, `section`, `chunk_id`; embeddings `text-embedding-3-large`, 1536.\n**Тригери:** ръчно (`On Manual Run`) или автоматично при промяна на файла (`On Handbook Updated`, проверка на 5 мин, само когато WF е публикуван).\n**Без дубликати:** преди вмъкване трие редовете със същия `source` (и стария `handbook.md`).',
  [],
  { name: 'Note - Overview', color: 4, position: [-60, -360], width: 640, height: 320 }
);

const noteErrors = sticky(
  '## Стратегия за грешки\n- Drive, Postgres и embeddings: retry 3 × 2 s; после WF-0 (`error_log` + Gmail).\n- Delete е **след** успешно сваляне и непразен лист: при грешка или празен лист старите парчета остават.\n- Ако insert падне по средата: пусни отново (delete + insert е идемпотентно).\n- Drive OAuth в Testing режим: токенът изтича на 7 дни → тригерът спира с грешка, reconnect на credential-а.\n- Не е направено: транзакция за delete + insert.',
  [],
  { name: 'Note - Error Strategy', color: 3, position: [620, -360], width: 640, height: 320 }
);

const notePrerequisites = sticky(
  '## Prerequisites\n1. Credentials: `Google Drive - EAIE - Smart Support Desk`, `Postgres - EAIE - Smart Support Desk`, `OpenAI account`.\n2. Файл в Drive с лист `Наръчник (RAG)` и колони `id`, `section`, `text` (ID в `Set Ingest Config`).\n3. Таблица `public.kb_documents` (id, content, metadata, embedding vector(1536)) — supabase/migrations.\n4. Error Workflow = WF-0 в Settings.\n5. Пусни ръчно веднъж преди първия тест на WF-2; публикувай WF-1, за да работи Drive тригерът.',
  [],
  { name: 'Note - Prerequisites', color: 6, position: [1300, -360], width: 640, height: 320 }
);

export default workflow('ssd-wf-1', 'Smart Support Desk | WF-1 | KB Ingest', { timezone: 'Europe/Sofia', executionOrder: 'v1' })
  .add(onManualRun)
  .to(setIngestConfig)
  .to(fetchHandbookFromDrive)
  .to(extractHandbookRows)
  .to(keepHandbookRows)
  .to(deleteOldChunks)
  .to(setHandbookSections)
  .to(splitOutSections)
  .to(saveChunksToVectorStore)
  .add(onHandbookUpdated)
  .to(setIngestConfig)
  .add(noteOverview)
  .add(noteErrors)
  .add(notePrerequisites)
  .group('1. Fetch Handbook', [setIngestConfig, fetchHandbookFromDrive, extractHandbookRows, keepHandbookRows, deleteOldChunks], {
    description: 'Сваля xlsx от Drive, чете лист Наръчник (RAG), пази непразните редове и трие старите парчета.'
  })
  .group('2. Split And Embed', [setHandbookSections, splitOutSections, saveChunksToVectorStore, loadSectionDocument, splitSectionText, embeddingsOpenAi1536], {
    description: 'Добавя заглавие и metadata към всеки ред и записва embeddings 1536 в kb_documents.'
  });
