import { request, ApiError, streamMessage } from './client.js'
import { readMessageEvent } from './parseEvent.js'
import { readServerSentEvents } from './sse.js'
import type { MessageStreamEvent, MessageUsage, StopReason, CreateMessageRequest } from './types.js'
import { endpoint } from '../connections/store.js'
import { findModel, reasoningEnabled } from '../connections/catalog.js'
import type { Connection, Parameters } from '../connections/types.js'
import type { AssistantMessage, FileAttachment, Message, UserMessage } from '../chat/types.js'
import { getContextRounds, getReplyText, toRequestMessages } from '../chat/reply.js'
import { loadFile } from '../chat/db.js'

// Wire payloads vary by provider; all are checked before entering the typed chat state.
// Recursive wire values are validated at their conversion boundary, including all token counts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Wire = Record<string, any>
const num = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
const tokenCount = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
export function normalizeUsage(
  raw: Wire,
  protocol: Connection['protocol'],
  complete = true
): MessageUsage {
  let input = 0,
    output = 0,
    read = 0,
    write = 0,
    reasoning = 0,
    long = 0
  if (protocol === 'anthropic' || protocol === 'deepseek') {
    complete &&= tokenCount(raw.input_tokens) && tokenCount(raw.output_tokens)
    input = num(raw.input_tokens)
    output = num(raw.output_tokens)
    read = num(raw.cache_read_input_tokens)
    write = num(raw.cache_creation_input_tokens)
    long = num(raw.cache_creation?.ephemeral_1h_input_tokens)
  } else if (protocol === 'gemini') {
    complete &&=
      tokenCount(raw.promptTokenCount) &&
      (tokenCount(raw.candidatesTokenCount) || tokenCount(raw.totalTokenCount))
    read = num(raw.cachedContentTokenCount)
    input = Math.max(0, num(raw.promptTokenCount) - read)
    reasoning = num(raw.thoughtsTokenCount)
    output = tokenCount(raw.candidatesTokenCount)
      ? num(raw.candidatesTokenCount) + reasoning
      : Math.max(0, num(raw.totalTokenCount) - num(raw.promptTokenCount))
    complete &&= read <= num(raw.promptTokenCount)
  } else {
    complete &&=
      tokenCount(raw.prompt_tokens ?? raw.input_tokens) &&
      tokenCount(raw.completion_tokens ?? raw.output_tokens)
    read = num(
      raw.prompt_tokens_details?.cached_tokens ??
        raw.input_tokens_details?.cached_tokens ??
        raw.prompt_cache_hit_tokens
    )
    write = num(raw.cache_creation_input_tokens)
    input = Math.max(0, num(raw.prompt_tokens ?? raw.input_tokens) - read - write)
    output = num(raw.completion_tokens ?? raw.output_tokens)
    reasoning = num(
      raw.completion_tokens_details?.reasoning_tokens ?? raw.output_tokens_details?.reasoning_tokens
    )
    complete &&= read + write <= num(raw.prompt_tokens ?? raw.input_tokens)
  }
  complete &&= long <= write && reasoning <= output
  return {
    input_tokens: input,
    output_tokens: output,
    cache_read_input_tokens: read,
    cache_creation_input_tokens: write,
    reasoning_tokens: reasoning,
    cache_creation_long_tokens: long,
    complete,
    cache_reported:
      protocol === 'anthropic' || protocol === 'deepseek'
        ? raw.cache_read_input_tokens !== undefined || raw.cache_creation_input_tokens !== undefined
        : protocol === 'gemini'
          ? raw.cachedContentTokenCount !== undefined
          : raw.prompt_tokens_details?.cached_tokens !== undefined ||
            raw.input_tokens_details?.cached_tokens !== undefined ||
            raw.prompt_cache_hit_tokens !== undefined ||
            raw.cache_creation_input_tokens !== undefined,
  }
}
export const authHeaders = (c: Connection): Record<string, string> =>
  c.protocol === 'gemini'
    ? { 'x-goog-api-key': c.apiKey }
    : c.protocol === 'anthropic'
      ? {
          'x-api-key': c.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        }
      : { Authorization: `Bearer ${c.apiKey}` }

export async function fetchModels(c: Connection, signal?: AbortSignal): Promise<string[]> {
  if (c.protocol === 'deepseek') {
    const base = endpoint(c.baseUrl, 'messages', 'deepseek').replace(
      /\/anthropic\/v1\/messages$/,
      ''
    )
    const response = await request(`${base}/models`, {
      method: 'GET',
      headers: authHeaders(c),
      signal,
    })
    const body = (await response.json()) as Wire
    return (body.data ?? []).map((m: Wire) => m.id).filter((id: unknown) => typeof id === 'string')
  }
  const response = await request(endpoint(c.baseUrl, 'models', c.protocol), {
    method: 'GET',
    headers: authHeaders(c),
    signal,
  })
  const body = (await response.json()) as Wire
  return (body.data ?? body.models ?? [])
    .filter(
      (m: Wire) =>
        c.protocol !== 'gemini' || m.supportedGenerationMethods?.includes('generateContent')
    )
    .map((m: Wire) => m.id ?? m.name?.replace(/^models\//, ''))
    .filter((id: unknown) => typeof id === 'string')
    .sort()
}
export type ProviderRequest = {
  history: Message[]
  question: UserMessage
  prefix?: AssistantMessage
  reminder?: string
  thinking: boolean
  search: boolean
  title: boolean
}
type Part =
  | { type: 'text'; text: string }
  | { type: 'image' | 'document'; mime: string; data: string }
type Turn = { role: 'user' | 'assistant'; parts: Part[] }
const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
async function filePart(
  file: FileAttachment,
  protocol: Connection['protocol']
): Promise<Part | null> {
  const blob = await loadFile(file.id)
  if (!blob) {
    return null
  }
  if (file.isImage) {
    return {
      type: 'image',
      mime: blob.type || file.mimeType || 'image/png',
      data: await toBase64(blob),
    }
  }
  if (/\.pdf$/i.test(file.name) && protocol !== 'openai-chat') {
    return { type: 'document', mime: 'application/pdf', data: await toBase64(blob) }
  }
  if (
    /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|html|css|js|jsx|ts|tsx|py|rs|go|java|c|cpp|h|sh|yaml|yml|log|sql|toml|ini)$/i.test(
      file.name
    )
  ) {
    return {
      type: 'text',
      text: `\n<attachment name=${JSON.stringify(file.name)}>\n${await blob.text()}\n</attachment>\n`,
    }
  }
  throw new ApiError(
    'protocol',
    `The selected connection cannot read ${file.name}. Use an image, text file${protocol === 'openai-chat' ? '' : ', or PDF'}.`
  )
}
async function turns(c: Connection, p: Parameters, req: ProviderRequest): Promise<Turn[]> {
  const rounds = getContextRounds(req.history)
  const selected = p.contextRounds === undefined ? rounds : rounds.slice(-p.contextRounds)
  const result: Turn[] = []
  const user = async (m: UserMessage, current = false) => {
    const parts: Part[] = m.content ? [{ type: 'text', text: m.content }] : []
    for (const file of m.files) {
      const part = await filePart(file, c.protocol)
      if (part) {
        parts.push(part)
      } else if (current) {
        throw new ApiError('protocol', `Attachment is unavailable locally: ${file.name}`)
      }
    }
    return {
      role: 'user' as const,
      parts: parts.length ? parts : [{ type: 'text' as const, text: '(attachment unavailable)' }],
    }
  }
  for (const [question, reply] of selected) {
    result.push(await user(question), {
      role: 'assistant',
      parts: [{ type: 'text', text: getReplyText(reply) }],
    })
  }
  result.push(await user(req.question, true))
  if (req.prefix) {
    result.push({ role: 'assistant', parts: [{ type: 'text', text: getReplyText(req.prefix) }] })
    result.push({
      role: 'user',
      parts: [
        {
          type: 'text',
          text: 'Continue exactly where the previous answer stopped. Do not repeat it.',
        },
      ],
    })
  }
  return result
}
export function sampling(c: Connection, model: string, p: Parameters, thinking: boolean): Wire {
  const info = findModel(model, c)
  const on = reasoningEnabled(info, p.effort, thinking)
  const temperatureAllowed =
    info?.temperature !== false &&
    !(on && (c.protocol === 'anthropic' || c.protocol === 'deepseek' || /^deepseek/.test(model)))
  return {
    ...(temperatureAllowed && p.temperature !== undefined ? { temperature: p.temperature } : {}),
    ...(temperatureAllowed && p.topP !== undefined ? { top_p: p.topP } : {}),
  }
}
function thinkingConfig(c: Connection, model: string, p: Parameters, enabled: boolean): Wire {
  const info = findModel(model, c)
  if (info?.reasoning === false) {
    return {}
  }
  const on = reasoningEnabled(info, p.effort, enabled)
  if (c.protocol === 'anthropic') {
    if (p.effort === 'default' && !on) {
      return {}
    }
    if (!on) {
      return { thinking: { type: 'disabled' } }
    }
    if (info?.thinking === 'adaptive') {
      return {
        thinking: { type: 'adaptive' },
        ...(p.effort !== 'default' ? { output_config: { effort: p.effort } } : {}),
      }
    }
    const budgets: Record<string, number> = { low: 2048, medium: 8192, high: 16384, max: 32768 }
    if ((p.maxOutputTokens ?? 32768) <= 1024) {
      throw new ApiError(
        'protocol',
        'Extended thinking requires maximum output tokens greater than 1024.'
      )
    }
    const budget = p.thinkingBudget ?? budgets[p.effort] ?? 8192
    return {
      thinking: {
        type: 'enabled',
        budget_tokens: Math.max(1024, Math.min(budget, (p.maxOutputTokens ?? 32768) - 1)),
      },
    }
  }
  if (c.protocol === 'gemini') {
    const config: Wire = { includeThoughts: true }
    if (info?.thinking === 'budget' || p.thinkingBudget !== undefined) {
      const budgets: Record<string, number> = { low: 2048, medium: 8192, high: 24576 }
      const budget = p.thinkingBudget ?? budgets[p.effort]
      config.thinkingBudget = !on
        ? 0
        : budget === undefined
          ? -1
          : Math.max(info?.budgetMin ?? 0, Math.min(budget, info?.budgetMax ?? 32768))
    } else if (p.effort !== 'default') {
      config.thinkingLevel = (p.effort === 'none' ? 'minimal' : p.effort).toUpperCase()
    }
    return info?.reasoning || p.effort !== 'default' || enabled ? { thinkingConfig: config } : {}
  }
  if (/^(deepseek|kimi|qwen|glm)/i.test(model) || info?.thinking === 'toggle') {
    return {
      ...(/^deepseek|^kimi/.test(model)
        ? { thinking: { type: on ? 'enabled' : 'disabled' } }
        : /^qwen/.test(model)
          ? { enable_thinking: on }
          : {}),
      ...(p.effort !== 'default' && on && info?.efforts?.includes(p.effort)
        ? { reasoning_effort: p.effort }
        : {}),
    }
  }
  const effort =
    p.effort !== 'default' && (p.effort !== 'none' || !on)
      ? p.effort
      : enabled && info?.efforts?.includes('medium')
        ? 'medium'
        : undefined
  if (c.protocol === 'openai-responses') {
    return effort || (info?.reasoning && on)
      ? { reasoning: { ...(effort ? { effort } : {}), ...(on ? { summary: 'auto' } : {}) } }
      : {}
  }
  return effort ? { reasoning_effort: effort } : {}
}
export async function buildRequest(
  c: Connection,
  model: string,
  p: Parameters,
  req: ProviderRequest
) {
  const history = await turns(c, p, req)
  const sample = sampling(c, model, p, req.thinking)
  const think = thinkingConfig(c, model, p, req.thinking)
  const system = p.systemPrompt.trim()
  const max = p.maxOutputTokens
  if (c.protocol === 'openai-chat') {
    const messages: Wire[] = system ? [{ role: 'system', content: system }] : []
    for (const turn of history) {
      messages.push({
        role: turn.role,
        content: turn.parts.every((part) => part.type === 'text')
          ? turn.parts.map((part) => (part as { type: 'text'; text: string }).text).join('\n')
          : turn.parts.map((part) =>
              part.type === 'text'
                ? part
                : { type: 'image_url', image_url: { url: `data:${part.mime};base64,${part.data}` } }
            ),
      })
    }
    const reasoningModel = /^(o\d|gpt-[5-9])/.test(model)
    return {
      url: endpoint(c.baseUrl, 'chat/completions', c.protocol),
      body: {
        model,
        messages,
        stream: true,
        ...(c.includeUsage ? { stream_options: { include_usage: true } } : {}),
        ...sample,
        ...think,
        ...(max ? { [reasoningModel ? 'max_completion_tokens' : 'max_tokens']: max } : {}),
      },
    }
  }
  if (c.protocol === 'openai-responses') {
    return {
      url: endpoint(c.baseUrl, 'responses', c.protocol),
      body: {
        model,
        stream: true,
        store: false,
        ...(system ? { instructions: system } : {}),
        ...sample,
        ...think,
        ...(max ? { max_output_tokens: max } : {}),
        input: history.map((t) => ({
          role: t.role,
          content: t.parts.map((part) =>
            part.type === 'text'
              ? { type: t.role === 'assistant' ? 'output_text' : 'input_text', text: part.text }
              : part.type === 'image'
                ? { type: 'input_image', image_url: `data:${part.mime};base64,${part.data}` }
                : {
                    type: 'input_file',
                    filename: 'attachment.pdf',
                    file_data: `data:${part.mime};base64,${part.data}`,
                  }
          ),
        })),
      },
    }
  }
  if (c.protocol === 'anthropic') {
    return {
      url: endpoint(c.baseUrl, 'messages', c.protocol),
      body: {
        model,
        stream: true,
        max_tokens: max ?? 32768,
        ...(system ? { system } : {}),
        ...sample,
        ...think,
        messages: history.map((t) => ({
          role: t.role,
          content: t.parts.map((part) =>
            part.type === 'text'
              ? part
              : {
                  type: part.type,
                  source: { type: 'base64', media_type: part.mime, data: part.data },
                }
          ),
        })),
      },
    }
  }
  const generationConfig = {
    ...(sample.temperature === undefined ? {} : { temperature: sample.temperature }),
    ...(sample.top_p === undefined ? {} : { topP: sample.top_p }),
    ...(max ? { maxOutputTokens: max } : {}),
    ...think,
  }
  return {
    url: endpoint(
      c.baseUrl,
      `models/${encodeURIComponent(model.replace(/^models\//, ''))}:streamGenerateContent?alt=sse`,
      c.protocol
    ),
    body: {
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      generationConfig,
      contents: history.map((t) => ({
        role: t.role === 'assistant' ? 'model' : 'user',
        parts: t.parts.map((part) =>
          part.type === 'text'
            ? { text: part.text }
            : { inlineData: { mimeType: part.mime, data: part.data } }
        ),
      })),
    },
  }
}
const finishEvent = (stop: StopReason, usage?: MessageUsage): MessageStreamEvent => ({
  type: 'message_delta',
  delta: { stop_reason: stop, stop_sequence: null },
  usage,
})

export async function* streamProvider(
  c: Connection,
  model: string,
  p: Parameters,
  req: ProviderRequest,
  signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  if (!c.apiKey.trim()) {
    throw new ApiError('http', 'Configure the API key for this connection.', 401)
  }
  if (c.protocol === 'deepseek') {
    const rounds =
      p.contextRounds === undefined
        ? req.history
        : getContextRounds(req.history).slice(-p.contextRounds).flat()
    const enabled = reasoningEnabled(findModel(model, c), p.effort, req.thinking)
    const body: CreateMessageRequest = {
      model,
      system: p.systemPrompt || '该助手为DeepSeek，由深度求索公司创造。',
      messages: toRequestMessages(rounds, req.question, req.prefix, enabled, req.reminder),
      thinking: { type: enabled ? 'enabled' : 'disabled' },
      safety_check: { level: 'high' },
      tools: [
        { type: 'deepseek_read_url', name: 'deepseek_read_url' },
        ...(req.search
          ? [{ type: 'deepseek_web_search', name: 'deepseek_web_search' } as const]
          : []),
      ],
      ...(req.title ? { title: { enabled: true } } : {}),
      ...sampling(c, model, p, enabled),
      ...(p.maxOutputTokens ? { max_tokens: p.maxOutputTokens } : {}),
      ...(p.effort !== 'default' && enabled ? { reasoning_effort: p.effort } : {}),
    }
    yield* streamMessage(c.apiKey, body, signal, c)
    return
  }
  const spec = await buildRequest(c, model, p, req)
  signal.throwIfAborted()
  const response = await request(spec.url, {
    method: 'POST',
    headers: { ...authHeaders(c), 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(spec.body),
    signal,
  })
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
    throw new ApiError('protocol', 'Expected a streaming SSE response.')
  }
  let stop: StopReason = 'end_turn',
    completed = false,
    usage: MessageUsage | undefined,
    rawUsage: Wire = {},
    index = 0
  let nativeStop = false
  let currentBlock: { kind: 'text' | 'thinking'; index: number } | undefined
  function* append(kind: 'text' | 'thinking', value: unknown): Generator<MessageStreamEvent> {
    if (typeof value !== 'string' || !value) {
      return
    }
    if (currentBlock?.kind !== kind) {
      if (currentBlock) {
        yield { type: 'content_block_stop', index: currentBlock.index }
      }
      currentBlock = { kind, index: index++ }
      yield {
        type: 'content_block_start',
        index: currentBlock.index,
        content_block:
          kind === 'text'
            ? { type: 'text', text: '' }
            : { type: 'thinking', thinking: '', signature: '' },
      }
    }
    yield {
      type: 'content_block_delta',
      index: currentBlock.index,
      delta:
        kind === 'text'
          ? { type: 'text_delta', text: value }
          : { type: 'thinking_delta', thinking: value },
    }
  }
  yield { type: 'message_start', message: { id: crypto.randomUUID(), model } }
  for await (const { data } of readServerSentEvents(response.body, signal)) {
    if (data === '[DONE]') {
      completed = true
      break
    }
    let raw: Wire
    try {
      raw = JSON.parse(data)
    } catch {
      throw new ApiError('protocol', 'Invalid JSON in the response stream.')
    }
    if (raw.error || raw.type === 'error') {
      throw new ApiError('stream', raw.error?.message ?? raw.message ?? JSON.stringify(raw.error))
    }
    if (c.protocol === 'anthropic') {
      if (raw.type === 'message_start') {
        rawUsage = { ...rawUsage, ...raw.message?.usage }
        usage = normalizeUsage(rawUsage, c.protocol, false)
        yield { type: 'message_start', message: { id: raw.message?.id ?? '', model, usage } }
      } else if (raw.type === 'message_delta') {
        rawUsage = { ...rawUsage, ...raw.usage }
        usage = normalizeUsage(
          rawUsage,
          c.protocol,
          rawUsage.input_tokens !== undefined && rawUsage.output_tokens !== undefined
        )
        stop =
          raw.delta?.stop_reason === 'max_tokens'
            ? 'max_tokens'
            : raw.delta?.stop_reason === 'refusal'
              ? 'refusal'
              : raw.delta?.stop_reason === 'tool_use'
                ? 'tool_use'
                : 'end_turn'
        yield { type: 'message_start', message: { id: '', model, usage } }
      } else if (raw.type === 'message_stop') {
        completed = true
        nativeStop = true
        break
      } else {
        const event = readMessageEvent(raw)
        if (event) {
          yield event
        }
      }
      continue
    }
    if (c.protocol === 'openai-chat') {
      if (raw.usage) {
        rawUsage = { ...rawUsage, ...raw.usage }
        usage = normalizeUsage(rawUsage, c.protocol, false)
        yield { type: 'message_start', message: { id: '', model, usage } }
      }
      const choice = raw.choices?.[0]
      yield* append('thinking', choice?.delta?.reasoning_content ?? choice?.delta?.reasoning)
      yield* append('text', choice?.delta?.content)
      if (choice?.finish_reason) {
        completed = true
        stop =
          choice.finish_reason === 'length'
            ? 'max_tokens'
            : choice.finish_reason === 'content_filter'
              ? 'refusal'
              : choice.finish_reason === 'tool_calls'
                ? 'tool_use'
                : 'end_turn'
      }
    } else if (c.protocol === 'openai-responses') {
      if (raw.type === 'response.output_text.delta') {
        yield* append('text', raw.delta)
      }
      if (
        raw.type === 'response.reasoning_summary_text.delta' ||
        raw.type === 'response.reasoning_text.delta'
      ) {
        yield* append('thinking', raw.delta)
      }
      if (raw.type === 'response.refusal.delta') {
        stop = 'refusal'
        yield* append('text', raw.delta)
      }
      if (raw.type === 'response.failed') {
        throw new ApiError('stream', raw.response?.error?.message ?? 'Response failed')
      }
      if (raw.type === 'response.completed' || raw.type === 'response.incomplete') {
        completed = true
        if (raw.type === 'response.incomplete') {
          stop =
            raw.response?.incomplete_details?.reason === 'content_filter' ? 'refusal' : 'max_tokens'
        }
        if (raw.response?.usage) {
          usage = normalizeUsage(raw.response.usage, c.protocol)
        }
        break
      }
    } else {
      for (const part of raw.candidates?.[0]?.content?.parts ?? []) {
        yield* append(part.thought ? 'thinking' : 'text', part.text)
      }
      const reason = raw.candidates?.[0]?.finishReason
      if (raw.usageMetadata) {
        rawUsage = { ...rawUsage, ...raw.usageMetadata }
        usage = normalizeUsage(rawUsage, c.protocol, false)
        yield { type: 'message_start', message: { id: '', model, usage } }
      }
      if (reason) {
        completed = true
        stop =
          reason === 'MAX_TOKENS'
            ? 'max_tokens'
            : ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT'].includes(reason)
              ? 'refusal'
              : 'end_turn'
      }
      if (raw.promptFeedback?.blockReason) {
        completed = true
        stop = 'refusal'
      }
    }
  }
  signal.throwIfAborted()
  if (!completed) {
    throw new ApiError('interrupted', 'The response stream ended before completion.')
  }
  if (usage && (c.protocol === 'openai-chat' || c.protocol === 'gemini')) {
    usage = normalizeUsage(rawUsage, c.protocol)
  }
  if (!nativeStop && currentBlock) {
    yield { type: 'content_block_stop', index: currentBlock.index }
  }
  yield finishEvent(stop, usage)
  yield { type: 'message_stop' }
}
