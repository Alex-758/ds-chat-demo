export type Protocol = 'deepseek' | 'openai-chat' | 'openai-responses' | 'anthropic' | 'gemini'
export type Effort = 'default' | 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type Parameters = {
  effort: Effort
  temperature?: number
  topP?: number
  maxOutputTokens?: number
  thinkingBudget?: number
  contextRounds?: number
  systemPrompt: string
}
export type Rates = {
  currency: 'USD' | 'CNY'
  input: number
  output: number
  cacheRead?: number
  cacheWrite?: number
  cacheWriteLong?: number
}
export type Price = Rates & {
  above?: { tokens: number; rates: Rates }
  tiers?: { tokens: number; rates: Rates }[]
  scheduled?: { from: string; rates: Rates }
  source?: string
  verifiedAt?: string
  note?: string
  sourceKind?: 'official' | 'reference'
  reference?: string
  peak?: {
    utcOffsetMinutes: number
    weekdays: number[]
    hours: [number, number][]
    holidays: string[]
    calendarYear: number
    rates: Rates
  }
}
export type Connection = {
  id: string
  name: string
  protocol: Protocol
  baseUrl: string
  apiKey: string
  models: string[]
  model: string
  parameters: Parameters
  prices: Record<string, Price>
  priceModels: Record<string, string>
  includeUsage: boolean
}
/** Request history never stores credentials. */
export type ConnectionSnapshot = Pick<Connection, 'id' | 'name' | 'protocol' | 'baseUrl'>
export type ChatConfiguration = { connectionId: string; model: string; parameters: Parameters }
export type ModelEntry = {
  id: string
  provider: string
  aliases?: string[]
  price?: Price
  temperature: boolean
  vision: boolean
  efforts?: Effort[]
  thinking?: 'effort' | 'budget' | 'adaptive' | 'toggle'
  maxOutput?: number
  budgetMin?: number
  budgetMax?: number
  deprecated?: boolean
  reasoning?: boolean
}
export const DEFAULT_PARAMETERS: Parameters = { effort: 'default', systemPrompt: '' }
