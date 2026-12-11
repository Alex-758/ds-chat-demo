import type { MessageUsage, StopReason } from '../../api/types.js'
import type { ChatConfiguration, ConnectionSnapshot, Parameters } from '../../connections/types.js'

export type ReplyMetadata = {
  model: string | null
  connection?: ConnectionSnapshot
  parameters?: Parameters
  usage?: MessageUsage
  requestIds?: string[]
  stopReason?: StopReason
}
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid metadata')
  }
  return value as Record<string, unknown>
}
const text = (value: unknown): string => {
  if (typeof value !== 'string') {
    throw new Error('Invalid metadata')
  }
  return value
}
const count = (value: unknown): number => {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new Error('Invalid metadata')
  }
  return value as number
}
const choice = <const T extends string>(value: unknown, choices: readonly T[]): T => {
  if (!choices.includes(value as T)) {
    throw new Error('Invalid metadata')
  }
  return value as T
}
const parameters = (value: unknown): Parameters => {
  const p = object(value)
  const result: Parameters = {
    effort: choice(p.effort, [
      'default',
      'none',
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
    ]),
    systemPrompt: text(p.systemPrompt),
  }
  for (const key of [
    'temperature',
    'topP',
    'maxOutputTokens',
    'thinkingBudget',
    'contextRounds',
  ] as const) {
    const n = p[key]
    if (n === undefined) {
      continue
    }
    if (
      typeof n !== 'number' ||
      !Number.isFinite(n) ||
      n < 0 ||
      (key === 'temperature' && n > 2) ||
      (key === 'topP' && n > 1) ||
      (key === 'contextRounds' && (!Number.isSafeInteger(n) || n < 1 || n > 1000)) ||
      (key === 'maxOutputTokens' && (!Number.isSafeInteger(n) || n < 1)) ||
      (key === 'thinkingBudget' && !Number.isSafeInteger(n))
    ) {
      throw new Error('Invalid metadata')
    }
    result[key] = n
  }
  return result
}
export function readConfiguration(value: unknown): ChatConfiguration {
  const v = object(value)
  return {
    connectionId: text(v.connectionId),
    model: text(v.model),
    parameters: parameters(v.parameters),
  }
}
export function readReplyMetadata(value: unknown): ReplyMetadata {
  const v = object(value)
  const result: ReplyMetadata = { model: v.model === null ? null : text(v.model) }
  if (v.connection !== undefined) {
    const c = object(v.connection)
    const baseUrl = text(c.baseUrl)
    const url = new URL(baseUrl)
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new Error('Invalid metadata')
    }
    result.connection = {
      id: text(c.id),
      name: text(c.name),
      baseUrl,
      protocol: choice(c.protocol, [
        'deepseek',
        'openai-chat',
        'openai-responses',
        'anthropic',
        'gemini',
      ]),
    }
  }
  if (v.parameters !== undefined) {
    result.parameters = parameters(v.parameters)
  }
  if (v.requestIds !== undefined) {
    if (!Array.isArray(v.requestIds)) {
      throw new Error('Invalid metadata')
    }
    result.requestIds = v.requestIds.map(text)
  }
  if (v.stopReason !== undefined) {
    result.stopReason = choice(v.stopReason, ['end_turn', 'max_tokens', 'refusal', 'tool_use'])
  }
  if (v.usage !== undefined) {
    const u = object(v.usage)
    result.usage = {
      input_tokens: count(u.input_tokens),
      output_tokens: count(u.output_tokens),
      cache_read_input_tokens: count(u.cache_read_input_tokens),
      cache_creation_input_tokens: count(u.cache_creation_input_tokens),
    }
    for (const key of ['reasoning_tokens', 'cache_creation_long_tokens'] as const) {
      if (u[key] !== undefined) {
        result.usage[key] = count(u[key])
      }
    }
    if (u.complete !== undefined) {
      if (typeof u.complete !== 'boolean') {
        throw new Error('Invalid metadata')
      }
      result.usage.complete = u.complete
    }
    if (u.cache_reported !== undefined) {
      if (typeof u.cache_reported !== 'boolean') {
        throw new Error('Invalid metadata')
      }
      result.usage.cache_reported = u.cache_reported
    }
    if (
      (result.usage.cache_creation_long_tokens ?? 0) > result.usage.cache_creation_input_tokens ||
      (result.usage.reasoning_tokens ?? 0) > result.usage.output_tokens
    ) {
      throw new Error('Invalid metadata')
    }
  }
  return result
}
