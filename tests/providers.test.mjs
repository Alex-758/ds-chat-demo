import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRequest, normalizeUsage, streamProvider } from '../src/services/api/providers.ts'
import {
  newConnection,
  endpoint,
  saveConnection,
  useConnections,
} from '../src/services/connections/store.ts'
import { DEFAULT_PARAMETERS } from '../src/services/connections/types.ts'
import {
  findModel,
  modelPrice,
  readCatalog,
  useCatalog,
  canToggleReasoning,
  reasoningEnabled,
} from '../src/services/connections/catalog.ts'
import {
  estimateCost,
  inputTokens,
  totalTokens,
  useUsage,
  clearUsage,
  flushUsage,
} from '../src/services/usage.ts'
import { applyEvent, getReplyText } from '../src/services/chat/reply.ts'
import {
  initChat,
  sendMessage,
  continueReply,
  regenerateReply,
  removeSession,
  useChatStore,
} from '../src/services/chat/store.ts'
import { setDraftText } from '../src/services/chat/drafts.ts'
import { openDB } from 'idb'
import { toSessionFile } from '../src/services/chat/history/toArchive.ts'
import { readSessionFile } from '../src/services/chat/history/schema.ts'
import { toLocalSession } from '../src/services/chat/history/toLocal.ts'
import { saveFiles } from '../src/services/chat/db.ts'
import { uploadAttachment, useUploads } from '../src/services/attachments.ts'

const connection = (protocol = 'openai-chat', model = 'test-model') => ({
  ...newConnection(),
  protocol,
  model,
  models: [model],
  baseUrl: 'https://test.invalid/v1',
  name: 'Test connection',
  apiKey: 'test-only-placeholder',
})
const question = { id: 'q', role: 'user', content: '你好', files: [], createdAt: 1 }
const request = { history: [], question, thinking: false, search: false, title: false }
const reply = () => ({
  id: 'a',
  role: 'assistant',
  model: 'test-model',
  createdAt: 1,
  prefix: true,
  status: 'pending',
  blocks: [],
})
const usage = {
  prompt_tokens: 100,
  prompt_tokens_details: { cached_tokens: 40 },
  completion_tokens: 20,
  completion_tokens_details: { reasoning_tokens: 5 },
}
const price = { currency: 'USD', input: 2, output: 10, cacheRead: 0.2 }
function sse(frames) {
  const bytes = new TextEncoder().encode(
    frames
      .map((frame) => `data: ${typeof frame === 'string' ? frame : JSON.stringify(frame)}\r\n\r\n`)
      .join('')
  )
  return new Response(
    new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
        controller.close()
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } }
  )
}
const chatFrames = (finish = 'stop', text = '你好，世界') => [
  { choices: [{ delta: { reasoning_content: '思考内容' } }] },
  { choices: [{ delta: { content: text } }] },
  { choices: [{ delta: {}, finish_reason: finish }] },
  { choices: [], usage },
  '[DONE]',
]
async function consume(c, frames, t) {
  t.mock.method(globalThis, 'fetch', async () => sse(frames))
  let result = reply()
  const indexes = new Map()
  const events = []
  for await (const event of streamProvider(
    c,
    c.model,
    DEFAULT_PARAMETERS,
    request,
    new AbortController().signal
  )) {
    events.push(event)
    result = applyEvent(result, event, Date.now(), indexes)
  }
  return { result, events }
}

test('normalizes cache and reasoning tokens without double-counting', () => {
  const openai = normalizeUsage(usage, 'openai-chat')
  assert.equal(inputTokens(openai), 100)
  assert.equal(totalTokens(openai), 120)
  assert.equal(openai.reasoning_tokens, 5)
  const gemini = normalizeUsage(
    {
      promptTokenCount: 100,
      cachedContentTokenCount: 40,
      candidatesTokenCount: 20,
      thoughtsTokenCount: 5,
    },
    'gemini'
  )
  assert.equal(totalTokens(gemini), 125)
  const claude = normalizeUsage(
    {
      input_tokens: 60,
      cache_read_input_tokens: 30,
      cache_creation_input_tokens: 10,
      output_tokens: 20,
    },
    'anthropic'
  )
  assert.equal(totalTokens(claude), 120)
  assert.equal(claude.complete, true)
})
test('incomplete or inconsistent usage cannot become a zero-price bill', () => {
  for (const raw of [
    {},
    { prompt_tokens: 100 },
    { prompt_tokens: 20, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 30 } },
  ]) {
    const normalized = normalizeUsage(raw, 'openai-chat')
    assert.equal(normalized.complete, false)
    assert.equal(estimateCost({ usage: normalized, price, createdAt: 1 }), null)
  }
})
test('prices standard, cached, tiered, and long-lived cache buckets separately', () => {
  const normalized = normalizeUsage(usage, 'openai-chat')
  assert.equal(
    estimateCost({ price, usage: normalized, createdAt: 1 }).amount,
    (60 * 2 + 40 * 0.2 + 20 * 10) / 1e6
  )
  assert.equal(
    estimateCost({
      price: { currency: 'USD', input: 2, output: 10 },
      usage: normalized,
      createdAt: 1,
    }),
    null
  )
  const tiered = { ...price, tiers: [{ tokens: 100, rates: { ...price, output: 20 } }] }
  assert.equal(
    estimateCost({ price: tiered, usage: normalized, createdAt: 1 }).amount,
    estimateCost({ price, usage: normalized, createdAt: 1 }).amount
  )
  assert.equal(
    estimateCost({ price: tiered, usage: { ...normalized, input_tokens: 61 }, createdAt: 1 })
      .amount,
    (61 * 2 + 40 * 0.2 + 20 * 20) / 1e6
  )
  const cached = normalizeUsage(
    {
      input_tokens: 60,
      cache_creation_input_tokens: 10,
      cache_creation: { ephemeral_1h_input_tokens: 4 },
      output_tokens: 20,
    },
    'anthropic'
  )
  assert.equal(
    estimateCost({
      price: { ...price, cacheWrite: 2.5, cacheWriteLong: 4 },
      usage: cached,
      createdAt: 1,
    }).amount,
    (60 * 2 + 6 * 2.5 + 4 * 4 + 20 * 10) / 1e6
  )
})
test('normalizes copied hosts, versioned bases, and endpoint URLs', () => {
  for (const base of [
    'https://test.invalid',
    'https://test.invalid/v1/',
    'https://test.invalid/v1/chat/completions',
  ]) {
    assert.equal(
      endpoint(base, 'chat/completions', 'openai-chat'),
      'https://test.invalid/v1/chat/completions'
    )
  }
  assert.equal(
    endpoint('https://test.invalid/anthropic/v1/messages', 'messages', 'deepseek'),
    'https://test.invalid/anthropic/v1/messages'
  )
  assert.equal(
    endpoint('https://test.invalid/custom/v2', 'responses', 'openai-responses'),
    'https://test.invalid/custom/v2/responses'
  )
  assert.equal(
    endpoint('https://test.invalid/proxy', 'chat/completions', 'openai-chat'),
    'https://test.invalid/proxy/chat/completions'
  )
  assert.equal(
    endpoint('https://test.invalid/chat/completions', 'chat/completions', 'openai-chat'),
    'https://test.invalid/chat/completions'
  )
})
test('default chat payload stays minimal and uses simple text for gateway compatibility', async () => {
  const c = connection()
  const { body } = await buildRequest(c, c.model, DEFAULT_PARAMETERS, request)
  assert.deepEqual(body.messages, [{ role: 'user', content: '你好' }])
  assert.equal(body.temperature, undefined)
  assert.equal(body.reasoning_effort, undefined)
  assert.deepEqual(body.stream_options, { include_usage: true })
  const disabled = await buildRequest(
    { ...c, includeUsage: false },
    c.model,
    DEFAULT_PARAMETERS,
    request
  )
  assert.equal(disabled.body.stream_options, undefined)
})
test('context limits select recent usable rounds and local text attachments reach the payload', async () => {
  const file = new File(['本地文件内容'], 'notes.md', { type: 'text/markdown' })
  await saveFiles([{ id: 'local-text', blob: file }])
  const c = connection()
  const history = [
    { ...question, id: 'old-q', content: '旧问题' },
    { ...reply(), id: 'old-a', status: 'done', blocks: [{ type: 'text', text: '旧回答' }] },
    { ...question, id: 'new-q', content: '最近问题' },
    { ...reply(), id: 'new-a', status: 'done', blocks: [{ type: 'text', text: '最近回答' }] },
  ]
  const { body } = await buildRequest(
    c,
    c.model,
    { ...DEFAULT_PARAMETERS, contextRounds: 1 },
    {
      ...request,
      history,
      question: {
        ...question,
        files: [
          {
            id: 'local-text',
            serverId: null,
            name: file.name,
            size: file.size,
            mimeType: file.type,
            isImage: false,
          },
        ],
      },
    }
  )
  assert.equal(body.messages.length, 3)
  assert.equal(body.messages[0].content, '最近问题')
  assert.equal(body.messages[1].content, '最近回答')
  assert.equal(body.messages[2].content.includes('本地文件内容'), true)
  assert.equal(JSON.stringify(body).includes('旧问题'), false)
})
test('concurrent attachment uploads do not reuse IDs across two connections', async (t) => {
  const a = connection('deepseek')
  const b = connection('deepseek')
  a.baseUrl = 'https://a.invalid'
  b.baseUrl = 'https://b.invalid'
  const urls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(url)
    return new Response(JSON.stringify({ id: url.includes('a.invalid') ? 'file-a' : 'file-b' }), {
      headers: { 'content-type': 'application/json' },
    })
  })
  const blob = new Blob(['test'], { type: 'text/plain' })
  const [first, second] = await Promise.all([
    uploadAttachment(a.apiKey, 'shared-file', blob, 'note.txt', false, a),
    uploadAttachment(b.apiKey, 'shared-file', blob, 'note.txt', false, b),
  ])
  assert.equal(first, 'file-a')
  assert.equal(second, 'file-b')
  assert.equal(urls.length, 2)
  assert.equal(useUploads.getState().tasks['shared-file'].connectionId, b.id)
})
test('maps configurable parameters to each native protocol', async () => {
  const original = useCatalog.getState().models
  useCatalog.setState({
    models: [
      {
        id: 'claude-test',
        provider: 'anthropic',
        temperature: true,
        vision: true,
        reasoning: true,
        thinking: 'adaptive',
        efforts: ['default', 'low', 'medium', 'high'],
      },
      {
        id: 'gemini-test',
        provider: 'google',
        temperature: true,
        vision: true,
        reasoning: true,
        thinking: 'budget',
      },
    ],
  })
  try {
    let c = connection('openai-responses', 'gpt-test')
    let spec = await buildRequest(
      c,
      c.model,
      { ...DEFAULT_PARAMETERS, effort: 'high', maxOutputTokens: 500, systemPrompt: 'Be concise.' },
      request
    )
    assert.equal(spec.body.reasoning.effort, 'high')
    assert.equal(spec.body.max_output_tokens, 500)
    assert.equal(spec.body.instructions, 'Be concise.')
    assert.equal(spec.body.store, false)
    c = connection('anthropic', 'claude-test')
    spec = await buildRequest(
      c,
      c.model,
      { ...DEFAULT_PARAMETERS, effort: 'high', temperature: 0.8 },
      request
    )
    assert.deepEqual(spec.body.thinking, { type: 'adaptive' })
    assert.equal(spec.body.output_config.effort, 'high')
    assert.equal(spec.body.temperature, undefined)
    c = connection('gemini', 'gemini-test')
    spec = await buildRequest(
      c,
      c.model,
      { ...DEFAULT_PARAMETERS, effort: 'high', thinkingBudget: 1024 },
      request
    )
    assert.equal(spec.body.generationConfig.thinkingConfig.thinkingBudget, 1024)
    assert.equal(spec.body.contents[0].role, 'user')
  } finally {
    useCatalog.setState({ models: original })
  }
})
test('mandatory reasoning cannot be disabled and toggle models expose the off option', () => {
  const forced = { reasoning: true, efforts: ['default', 'low', 'medium', 'high'] }
  assert.equal(canToggleReasoning(forced), false)
  assert.equal(reasoningEnabled(forced, 'default', false), true)
  const toggle = { reasoning: true, efforts: ['default', 'none', 'high'] }
  assert.equal(canToggleReasoning(toggle), true)
  assert.equal(reasoningEnabled(toggle, 'none', true), false)
  assert.equal(reasoningEnabled({ reasoning: false }, 'default', true), false)
})
test('OpenAI reads usage after finish_reason and handles UTF-8 split across stream chunks', async (t) => {
  const { result } = await consume(connection(), chatFrames('length'), t)
  assert.equal(getReplyText(result), '你好，世界')
  assert.equal(result.stopReason, 'max_tokens')
  assert.equal(totalTokens(result.usage), 120)
  assert.equal(result.usage.complete, true)
  assert.equal(result.blocks.find((b) => b.type === 'thinking').thinking, '思考内容')
})
test('Responses handles reasoning summaries, output, and incomplete completion', async (t) => {
  const { result } = await consume(
    connection('openai-responses'),
    [
      { type: 'response.reasoning_summary_text.delta', delta: '想一想' },
      { type: 'response.output_text.delta', delta: '答复' },
      {
        type: 'response.incomplete',
        response: {
          incomplete_details: { reason: 'max_output_tokens' },
          usage: {
            input_tokens: 100,
            output_tokens: 20,
            input_tokens_details: { cached_tokens: 40 },
            output_tokens_details: { reasoning_tokens: 5 },
          },
        },
      },
    ],
    t
  )
  assert.equal(getReplyText(result), '答复')
  assert.equal(result.stopReason, 'max_tokens')
  assert.equal(totalTokens(result.usage), 120)
})
test('Claude merges input from message_start with final output-only usage', async (t) => {
  const { result } = await consume(
    connection('anthropic'),
    [
      {
        type: 'message_start',
        message: {
          id: 'claude',
          usage: {
            input_tokens: 60,
            cache_read_input_tokens: 30,
            cache_creation_input_tokens: 10,
            output_tokens: 0,
          },
        },
      },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '你好' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 20 } },
      { type: 'message_stop' },
    ],
    t
  )
  assert.equal(getReplyText(result), '你好')
  assert.equal(totalTokens(result.usage), 120)
  assert.equal(result.usage.complete, true)
})
test('Gemini counts thought tokens and accepts final usage-only frames', async (t) => {
  const { result } = await consume(
    connection('gemini'),
    [
      { candidates: [{ content: { parts: [{ text: '想法', thought: true }, { text: '答复' }] } }] },
      { candidates: [{ finishReason: 'STOP' }] },
      {
        usageMetadata: {
          promptTokenCount: 100,
          candidatesTokenCount: 20,
          thoughtsTokenCount: 5,
          cachedContentTokenCount: 40,
        },
      },
    ],
    t
  )
  assert.equal(getReplyText(result), '答复')
  assert.equal(totalTokens(result.usage), 125)
  assert.equal(result.usage.complete, true)
})
test('DeepSeek keeps native extensions and marks final usage complete', async (t) => {
  let body
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    body = JSON.parse(init.body)
    return sse([
      { type: 'message_start', message: { id: 'ds', model: 'deepseek-flash' } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '原有接口' } },
      {
        type: 'message_delta',
        delta: { stop_reason: 'end_turn', title: '原有标题' },
        usage: {
          input_tokens: 100,
          output_tokens: 20,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
        },
      },
      { type: 'message_stop' },
    ])
  })
  const c = connection('deepseek', 'deepseek-flash')
  const events = []
  for await (const e of streamProvider(
    c,
    c.model,
    DEFAULT_PARAMETERS,
    { ...request, search: true, title: true },
    new AbortController().signal
  ))
    events.push(e)
  assert.equal(
    body.tools.some((tool) => tool.name === 'deepseek_web_search'),
    true
  )
  assert.equal(body.title.enabled, true)
  assert.equal(events.find((e) => e.type === 'message_delta').usage.complete, true)
})
test('missing usage remains unknown while stream errors and disconnects surface', async (t) => {
  const { result } = await consume(
    connection(),
    [{ choices: [{ delta: { content: '答复' }, finish_reason: 'stop' }] }, '[DONE]'],
    t
  )
  assert.equal(result.usage, undefined)
  t.mock.restoreAll()
  for (const frames of [
    [{ choices: [{ delta: { content: '半句' } }], usage }],
    [{ error: { message: 'quota reached' } }],
  ]) {
    t.mock.method(globalThis, 'fetch', async () => sse(frames))
    await assert.rejects(async () => {
      for await (const _ of streamProvider(
        connection(),
        'test-model',
        DEFAULT_PARAMETERS,
        request,
        new AbortController().signal
      )) {
        /* consume */
      }
    }, /completion|quota reached/)
    t.mock.restoreAll()
  }
})
test('aborting a stream releases the reader and preserves an interrupted state', async (t) => {
  let cancelled = false
  const controller = new AbortController()
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          start(stream) {
            stream.enqueue(
              new TextEncoder().encode('data: {"choices":[{"delta":{"content":"半句"}}]}\n\n')
            )
          },
          cancel() {
            cancelled = true
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } }
      )
  )
  await assert.rejects(
    async () => {
      for await (const event of streamProvider(
        connection(),
        'test-model',
        DEFAULT_PARAMETERS,
        request,
        controller.signal
      )) {
        if (event.type === 'content_block_delta') controller.abort()
      }
    },
    { name: 'AbortError' }
  )
  assert.equal(cancelled, true)
})
test('history preserves connection, model, parameters and usage without exporting credentials', () => {
  const c = connection()
  const a = {
    ...reply(),
    parentId: 'q',
    connection: { id: c.id, name: c.name, protocol: c.protocol, baseUrl: c.baseUrl },
    parameters: { ...DEFAULT_PARAMETERS, effort: 'high' },
    status: 'done',
    stopReason: 'max_tokens',
    usage: normalizeUsage(usage, c.protocol),
    requestIds: ['request-1'],
    blocks: [{ type: 'text', text: '回答' }],
  }
  const config = { connectionId: c.id, model: c.model, parameters: { ...DEFAULT_PARAMETERS } }
  const session = {
    id: 'session',
    title: '测试',
    createdAt: 1,
    updatedAt: 2,
    messages: [{ ...question, parentId: null, selectedChildId: a.id }, a],
    rootMessageId: 'q',
    configuration: config,
  }
  const archive = toSessionFile(session, () => null)
  assert.equal(JSON.stringify(archive).includes(c.apiKey), false)
  const restored = toLocalSession(readSessionFile(JSON.parse(JSON.stringify(archive)))).session
  assert.deepEqual(restored.configuration, config)
  const answer = restored.messages.find((m) => m.role === 'assistant')
  assert.equal(answer.model, c.model)
  assert.equal(answer.parameters.effort, 'high')
  assert.deepEqual(answer.usage, a.usage)
  assert.equal(answer.stopReason, 'max_tokens')
  assert.deepEqual(answer.requestIds, ['request-1'])
  const corrupted = structuredClone(archive)
  corrupted.messages[1].ds_chat.usage.output_tokens = -1
  assert.throws(() => readSessionFile(corrupted))
  const legacy = structuredClone(archive)
  delete legacy.ds_chat
  legacy.messages.forEach((m) => delete m.ds_chat)
  assert.equal(toLocalSession(readSessionFile(legacy)).session.configuration, undefined)
})
test('catalog import rejects invalid prices, snapshots are immutable, and price edits keep the active connection', () => {
  assert.throws(() =>
    readCatalog([
      {
        id: 'x',
        provider: 'test',
        temperature: true,
        vision: false,
        price: { currency: 'USD', input: -1, output: 1 },
      },
    ])
  )
  const c = connection()
  c.prices[c.model] = { ...price }
  const snapshot = modelPrice(c, c.model)
  c.prices[c.model].input = 999
  assert.equal(snapshot.price.input, 2)
  const ref = useCatalog.getState().models.find((m) => m.price)
  if (ref) {
    const snap = modelPrice(c, `${ref.provider}/${ref.id}`)
    assert.notEqual(snap.price, ref.price)
    assert.equal(findModel(`${ref.provider}/${ref.id}`).id, ref.id)
  }
  saveConnection(c)
  const another = connection()
  saveConnection(another, false)
  assert.equal(useConnections.getState().activeId, c.id)
})
test('send, continue, regenerate, and delete retain separate requests and durable final usage', async (t) => {
  await initChat()
  await clearUsage()
  const c = connection()
  c.prices[c.model] = { ...price }
  saveConnection(c)
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = JSON.parse(init.body)
    assert.equal(body.model, c.model)
    requests += 1
    return sse(chatFrames(requests === 1 ? 'length' : 'stop', `第${requests}次答复`))
  })
  const idle = async () => {
    for (let i = 0; i < 200; i++) {
      if (!Object.keys(useChatStore.getState().streaming).length) return
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    assert.fail('stream did not settle')
  }
  setDraftText(null, '测试聊天')
  sendMessage(null)
  const id = useChatStore.getState().activeId
  await idle()
  let session = useChatStore.getState().sessionCache[id]
  let answer = session.messages.find((m) => m.role === 'assistant')
  assert.equal(answer.stopReason, 'max_tokens')
  continueReply(id, answer.id)
  await idle()
  session = useChatStore.getState().sessionCache[id]
  answer = session.messages.find((m) => m.id === answer.id)
  assert.equal(answer.requestIds.length, 2)
  assert.equal(getReplyText(answer).includes('第2次答复'), true)
  regenerateReply(id, answer.id)
  await idle()
  assert.equal(requests, 3)
  const records = useUsage.getState().records
  assert.equal(records.length, 3)
  assert.ok(records.every((r) => r.exchangeRate?.usdToCny > 0 && r.exchangeRate.date))
  assert.equal(
    records.every((r) => r.status === 'done'),
    true
  )
  assert.equal(
    records.reduce((n, r) => n + totalTokens(r.usage), 0),
    360
  )
  assert.equal(JSON.stringify(records).includes(c.apiKey), false)
  await flushUsage()
  const db = await openDB('ds-chat-usage', 1)
  const stored = await db.getAll('requests')
  db.close()
  assert.equal(stored.length, 3)
  assert.equal(
    stored.every((r) => r.status === 'done' && r.usage?.complete),
    true
  )
  await removeSession(id)
  assert.equal(useUsage.getState().records.length, 3)
})
