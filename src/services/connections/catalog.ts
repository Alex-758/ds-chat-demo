import { create } from 'zustand'
import { MODEL_CATALOG, CATALOG_DATE } from './catalog.generated.js'
import type { Connection, Effort, ModelEntry, Price } from './types.js'
import { PRESETS, validateBaseUrl } from './store.js'

export { CATALOG_DATE }
export const canToggleReasoning = (info?: ModelEntry) =>
  !info || (info.reasoning !== false && info.efforts?.includes('none') === true)
export const reasoningEnabled = (info: ModelEntry | undefined, effort: Effort, enabled: boolean) =>
  info?.reasoning === false
    ? false
    : info?.reasoning && !canToggleReasoning(info)
      ? true
      : effort === 'none'
        ? false
        : effort === 'default'
          ? enabled
          : true
export const useCatalog = create<{ models: ModelEntry[] }>(() => {
  try {
    const extra = JSON.parse(localStorage.getItem('ds-chat:catalog:v1') ?? '[]')
    return { models: mergeCatalog(MODEL_CATALOG, readCatalog(extra)) }
  } catch {
    return { models: MODEL_CATALOG }
  }
})
function mergeCatalog(base: ModelEntry[], extra: ModelEntry[]) {
  const entries = new Map(base.map((m) => [`${m.provider}/${m.id}`, m]))
  extra.forEach((m) => entries.set(`${m.provider}/${m.id}`, m))
  return [...entries.values()]
}
export function readCatalog(value: unknown): ModelEntry[] {
  if (!Array.isArray(value) || value.length > 5000) {
    throw new Error('Invalid catalog')
  }
  return value.map((m) => {
    if (
      !m ||
      typeof m.id !== 'string' ||
      !m.id ||
      m.id.length > 200 ||
      typeof m.provider !== 'string' ||
      !m.provider ||
      m.provider.length > 100 ||
      typeof m.temperature !== 'boolean' ||
      typeof m.vision !== 'boolean' ||
      (m.reasoning !== undefined && typeof m.reasoning !== 'boolean') ||
      (m.deprecated !== undefined && typeof m.deprecated !== 'boolean') ||
      (m.thinking !== undefined &&
        !['effort', 'budget', 'adaptive', 'toggle'].includes(m.thinking)) ||
      (m.aliases !== undefined &&
        (!Array.isArray(m.aliases) ||
          m.aliases.length > 100 ||
          m.aliases.some((a: unknown) => typeof a !== 'string'))) ||
      [m.maxOutput, m.budgetMin, m.budgetMax].some(
        (v) => v !== undefined && (!Number.isSafeInteger(v) || v < 0)
      ) ||
      (m.price && !validPrice(m.price)) ||
      (m.efforts &&
        (!Array.isArray(m.efforts) ||
          m.efforts.some(
            (e: unknown) =>
              !['default', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(
                String(e)
              )
          )))
    ) {
      throw new Error('Invalid catalog')
    }
    return m as ModelEntry
  })
}
export function validPrice(price: unknown): price is Price {
  if (!price || typeof price !== 'object') {
    return false
  }
  const p = price as Price
  return (
    ['USD', 'CNY'].includes(p.currency) &&
    [p.input, p.output].every((v) => Number.isFinite(v) && v >= 0) &&
    [p.cacheRead, p.cacheWrite, p.cacheWriteLong].every(
      (v) => v === undefined || (Number.isFinite(v) && v >= 0)
    ) &&
    [p.source, p.reference, p.note, p.verifiedAt].every(
      (v) => v === undefined || (typeof v === 'string' && v.length <= 4000)
    ) &&
    (p.sourceKind === undefined || ['official', 'reference'].includes(p.sourceKind)) &&
    (!p.peak ||
      (Number.isInteger(p.peak.utcOffsetMinutes) &&
        Math.abs(p.peak.utcOffsetMinutes) <= 840 &&
        Array.isArray(p.peak.weekdays) &&
        p.peak.weekdays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) &&
        Array.isArray(p.peak.hours) &&
        p.peak.hours.length <= 10 &&
        p.peak.hours.every(
          (h) =>
            Array.isArray(h) &&
            h.length === 2 &&
            h.every((n) => Number.isFinite(n) && n >= 0 && n <= 24) &&
            h[0] < h[1]
        ) &&
        Array.isArray(p.peak.holidays) &&
        p.peak.holidays.length <= 366 &&
        p.peak.holidays.every((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) &&
        Number.isInteger(p.peak.calendarYear) &&
        validPrice(p.peak.rates))) &&
    (!p.tiers ||
      (Array.isArray(p.tiers) &&
        p.tiers.length <= 20 &&
        p.tiers.every((t) => Number.isFinite(t.tokens) && t.tokens >= 0 && validPrice(t.rates)))) &&
    (!p.above || (Number.isFinite(p.above.tokens) && validPrice(p.above.rates))) &&
    (!p.scheduled ||
      (Number.isFinite(Date.parse(p.scheduled.from)) && validPrice(p.scheduled.rates)))
  )
}
export function importCatalog(value: unknown) {
  const models = readCatalog(value)
  const merged = mergeCatalog(useCatalog.getState().models, models)
  localStorage.setItem('ds-chat:catalog:v1', JSON.stringify(merged))
  useCatalog.setState({ models: merged })
  return models.length
}
export function findModel(id: string, connection?: Connection) {
  const mapped = connection?.priceModels?.[id] ?? id
  const entries = useCatalog.getState().models
  const exact = entries.filter(
    (m) => m.id === mapped || `${m.provider}/${m.id}` === mapped || m.aliases?.includes(mapped)
  )
  const hostProvider =
    connection && validateBaseUrl(connection.baseUrl)
      ? PRESETS.find(
          (p) =>
            p.baseUrl &&
            p.id !== 'custom' &&
            new URL(p.baseUrl).hostname === new URL(connection.baseUrl).hostname
        )?.id
      : undefined
  const provider =
    hostProvider ??
    (connection?.protocol === 'deepseek'
      ? 'deepseek'
      : connection?.protocol === 'anthropic'
        ? 'anthropic'
        : connection?.protocol === 'gemini'
          ? 'google'
          : /^(gpt-|chatgpt-|o\d)/i.test(mapped)
            ? 'openai'
            : /^claude/i.test(mapped)
              ? 'anthropic'
              : /^gemini/i.test(mapped)
                ? 'google'
                : /^deepseek/i.test(mapped)
                  ? 'deepseek'
                  : /^(kimi|moonshot)/i.test(mapped)
                    ? 'moonshotai'
                    : /^(glm|chatglm)/i.test(mapped)
                      ? 'zhipuai'
                      : /^qwen/i.test(mapped)
                        ? 'alibaba'
                        : /^minimax/i.test(mapped)
                          ? 'minimax'
                          : /^grok/i.test(mapped)
                            ? 'xai'
                            : undefined)
  return exact.find((m) => m.provider === provider) ?? exact[0]
}
export function modelPrice(connection: Connection, model: string) {
  const custom = connection.prices[model]
  return custom
    ? { price: structuredClone(custom), source: 'custom' as const }
    : { price: structuredClone(findModel(model, connection)?.price), source: 'reference' as const }
}
