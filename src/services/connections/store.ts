import { create } from 'zustand'
import { useSettings } from '../settings.js'
import { DEFAULT_PARAMETERS, type Connection, type Protocol } from './types.js'

export type ConnectionPreset = {
  id: string
  name: string
  protocol: Protocol
  baseUrl: string
  models: string[]
  docs?: string
}
export const CUSTOM_PRESET: ConnectionPreset = {
  id: 'custom',
  name: 'OpenAI compatible',
  protocol: 'openai-chat',
  baseUrl: '',
  models: [],
}
export const PRESETS: ConnectionPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'deepseek',
    baseUrl: 'https://api.deepseek.com',
    models: ['deepseek-flash', 'deepseek-v4-pro'],
    docs: 'https://api-docs.deepseek.com/zh-cn/',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    protocol: 'openai-responses',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-sol'],
    docs: 'https://platform.openai.com/docs',
  },
  {
    id: 'anthropic',
    name: 'Anthropic / Claude',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'],
    docs: 'https://platform.claude.com/docs',
  },
  {
    id: 'google',
    name: 'Google / Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: ['gemini-4-carbon', 'gemini-3.6-flash', 'gemini-2.5-pro'],
    docs: 'https://ai.google.dev/gemini-api/docs',
  },
  {
    id: 'alibaba-cn',
    name: '阿里云百炼 / Qwen（北京）',
    protocol: 'openai-chat',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen3.8-max', 'qwen3.8-flash', 'qwen-plus', 'qwen-flash'],
    docs: 'https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope',
  },
  {
    id: 'alibaba',
    name: 'Alibaba Cloud / Qwen（Singapore）',
    protocol: 'openai-chat',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    models: ['qwen3.8-max', 'qwen3.8-flash', 'qwen-plus', 'qwen-flash'],
    docs: 'https://www.alibabacloud.com/help/en/model-studio/models',
  },
  {
    id: 'moonshotai-cn',
    name: 'Kimi / Moonshot（国内）',
    protocol: 'openai-chat',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: ['kimi-k3.1-pro', 'kimi-k3'],
    docs: 'https://platform.kimi.com/docs/api/chat',
  },
  {
    id: 'moonshotai',
    name: 'Kimi / Moonshot（International）',
    protocol: 'openai-chat',
    baseUrl: 'https://api.moonshot.ai/v1',
    models: ['kimi-k3.1-pro', 'kimi-k3'],
    docs: 'https://platform.moonshot.ai/docs/api/chat',
  },
  {
    id: 'zhipuai',
    name: '智谱 / GLM',
    protocol: 'openai-chat',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-5.3', 'glm-5.3-flash', 'glm-4.7-flash'],
    docs: 'https://docs.bigmodel.cn/cn/guide/start/quick-start',
  },
  {
    id: 'minimax-cn',
    name: 'MiniMax（国内）',
    protocol: 'openai-chat',
    baseUrl: 'https://api.minimax.cn/v1',
    models: ['MiniMax-M3.1-Flash', 'MiniMax-M3'],
    docs: 'https://platform.minimax.cn/docs/api-reference/text-openai-api',
  },
  {
    id: 'minimax',
    name: 'MiniMax（International）',
    protocol: 'openai-chat',
    baseUrl: 'https://api.minimax.io/v1',
    models: ['MiniMax-M3.1-Flash', 'MiniMax-M3'],
    docs: 'https://platform.minimax.io/docs/api-reference/text-openai-api',
  },
  {
    id: 'volcengine',
    name: '火山引擎 / 豆包',
    protocol: 'openai-chat',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    models: ['doubao-seed-2-1-pro-260915', 'doubao-seed-2-0-lite-260428'],
    docs: 'https://www.volcengine.com/docs/82379/1330310',
  },
  {
    id: 'siliconflow-cn',
    name: '硅基流动 / SiliconFlow',
    protocol: 'openai-chat',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: ['deepseek-ai/DeepSeek-V4-Flash', 'moonshotai/Kimi-K3'],
    docs: 'https://docs.siliconflow.cn/cn/api-reference/chat-completions/chat-completions',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    protocol: 'openai-chat',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [],
    docs: 'https://openrouter.ai/docs/quickstart',
  },
  {
    id: 'xai',
    name: 'xAI / Grok',
    protocol: 'openai-chat',
    baseUrl: 'https://api.x.ai/v1',
    models: ['grok-4.7', 'grok-4.6'],
    docs: 'https://docs.x.ai/developers/quickstart',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    protocol: 'openai-chat',
    baseUrl: 'https://api.mistral.ai/v1',
    models: ['mistral-large-latest', 'mistral-small-latest', 'codestral-latest'],
    docs: 'https://docs.mistral.ai/getting-started/quickstart',
  },
  {
    id: 'groq',
    name: 'Groq',
    protocol: 'openai-chat',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    docs: 'https://console.groq.com/docs/openai',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    protocol: 'openai-chat',
    baseUrl: 'https://api.cerebras.ai/v1',
    models: ['gpt-oss-120b', 'qwen-3.8-27b'],
    docs: 'https://inference-docs.cerebras.ai/quickstart',
  },
  CUSTOM_PRESET,
]
export const newConnection = (preset = CUSTOM_PRESET): Connection => ({
  name: preset.name,
  protocol: preset.protocol,
  baseUrl: preset.baseUrl,
  id: crypto.randomUUID(),
  apiKey: '',
  models: [...preset.models],
  model: preset.models[0] ?? '',
  parameters: { ...DEFAULT_PARAMETERS },
  prices: {},
  priceModels: {},
  includeUsage: true,
})
const STORAGE_KEY = 'ds-chat:connections:v1'
const initial = (): { connections: Connection[]; activeId: string } => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (
      Array.isArray(saved?.connections) &&
      saved.connections.length &&
      saved.connections.every(
        (c: Connection) =>
          c &&
          typeof c.id === 'string' &&
          typeof c.name === 'string' &&
          typeof c.model === 'string' &&
          PRESETS.some((p) => p.protocol === c.protocol) &&
          typeof c.baseUrl === 'string' &&
          typeof c.apiKey === 'string' &&
          Array.isArray(c.models) &&
          c.models.every((m: unknown) => typeof m === 'string') &&
          c.parameters &&
          c.prices
      )
    ) {
      return {
        connections: saved.connections.map((c: Connection) => ({
          ...c,
          parameters: { ...DEFAULT_PARAMETERS, ...c.parameters },
          priceModels: c.priceModels ?? {},
          includeUsage: c.includeUsage !== false,
        })),
        activeId: saved.connections.some((c: Connection) => c.id === saved.activeId)
          ? saved.activeId
          : saved.connections[0].id,
      }
    }
  } catch {
    /* A damaged settings file must not prevent opening the app. */
  }
  const legacy = newConnection(PRESETS[0])
  legacy.id = 'deepseek-default'
  legacy.apiKey = useSettings.getState().apiKey ?? ''
  return { connections: [legacy], activeId: legacy.id }
}
export const useConnections = create(initial)
useConnections.subscribe((state) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    /* Remains usable in memory. */
  }
})
export const activeConnection = (): Connection => {
  const state = useConnections.getState()
  return state.connections.find((c) => c.id === state.activeId) ?? state.connections[0]
}
export const saveConnection = (connection: Connection, makeActive = true) =>
  useConnections.setState((state) => ({
    connections: state.connections.some((c) => c.id === connection.id)
      ? state.connections.map((c) => (c.id === connection.id ? connection : c))
      : [...state.connections, connection],
    activeId: makeActive ? connection.id : state.activeId,
  }))
export const removeConnection = (id: string) =>
  useConnections.setState((state) => {
    if (state.connections.length === 1) {
      return state
    }
    const connections = state.connections.filter((c) => c.id !== id)
    return { connections, activeId: state.activeId === id ? connections[0].id : state.activeId }
  })
export const selectConnection = (id: string) => useConnections.setState({ activeId: id })
export const validateBaseUrl = (value: string) => {
  try {
    const url = new URL(value)
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
  } catch {
    return false
  }
}
/** Accept a host, a versioned base, or an endpoint copied from a dashboard. */
export const endpoint = (base: string, path: string, protocol: Protocol) => {
  const trimmed = base.trim().replace(/\/+$/, '')
  const copiedEndpoint = /\/(chat\/completions|responses|messages|models)$/.test(trimmed)
  let url = trimmed.replace(/\/(chat\/completions|responses|messages|models)$/, '')
  if (protocol === 'deepseek') {
    url = url.replace(/\/(anthropic\/v1|anthropic|v1)$/, '')
    return `${url}/anthropic/v1/${path}`
  }
  if (!copiedEndpoint && !new URL(url).pathname.replace(/\//g, '')) {
    url += protocol === 'gemini' ? '/v1beta' : '/v1'
  }
  return `${url}/${path}`
}
