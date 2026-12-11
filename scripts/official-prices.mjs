// Manually checked official standard text-token prices. Do not change the verification
// date when only refreshing models.dev: these figures require another source check.
const verifiedAt = '2026-11-29'
const cny = (input, output, cacheRead) => ({
  currency: 'CNY',
  input,
  output,
  ...(cacheRead === undefined ? {} : { cacheRead }),
})
const holidays = [
  '01-01',
  '01-02',
  '01-03',
  '02-15',
  '02-16',
  '02-17',
  '02-18',
  '02-19',
  '02-20',
  '02-21',
  '02-22',
  '02-23',
  '04-04',
  '04-05',
  '04-06',
  '05-01',
  '05-02',
  '05-03',
  '05-04',
  '05-05',
  '06-19',
  '06-20',
  '06-21',
  '09-25',
  '09-26',
  '09-27',
  '10-01',
  '10-02',
  '10-03',
  '10-04',
  '10-05',
  '10-06',
  '10-07',
].map((d) => `2026-${d}`)
const official = (rates, source, note, extra = {}) => ({
  ...rates,
  source,
  sourceKind: 'official',
  verifiedAt,
  note,
  ...extra,
})
const deepseekSource = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/'
const glmSource = 'https://docs.bigmodel.cn/cn/guide/start/pricing'
const miniSource = 'https://platform.minimax.cn/docs/pricing/overview'
const qwenSource = 'https://help.aliyun.com/zh/model-studio/model-pricing'
const glm = {
  'glm-5.3': [8, 28, 2],
  'glm-5.3-flash': [0.8, 2.8, 0.23],
  'glm-5.3-flashx': [2, 7, 0.57],
  'glm-5.3-flashx-legal': [2, 7, 0.57],
  'glm-5.2': [8, 28, 2],
  'glm-4.7-flashx': [0.5, 3, 0.1],
  'glm-4.7-flash': [0, 0, 0],
  'glm-4.6v-flash': [0, 0, 0],
  'glm-4.5-flash': [0, 0, 0],
  'glm-4-plus': [5, 5, 2.5],
  'glm-4-air-250414': [0.5, 0.5, 0.25],
  'glm-4-airx': [10, 10],
  'glm-4-long': [1, 1, 0.5],
  'glm-4-assistant': [5, 5],
}
export function officialPrice(provider, id) {
  if (
    provider === 'deepseek' &&
    [
      'deepseek-flash',
      'deepseek-v4-flash',
      'deepseek-v4-flash-vision-exp',
      'deepseek-v4-pro',
    ].includes(id)
  ) {
    const pro = id === 'deepseek-v4-pro'
    return official(
      cny(pro ? 4.5 : 1, pro ? 13.5 : 4, pro ? 0.15 : 0.02),
      deepseekSource,
      'Beijing time: Mon–Fri 09:00–12:00 / 14:00–18:00 peak, excluding public holidays; peak prices are doubled. Holiday calendar bundled for 2026; outside this year estimates use weekdays only. Calendar: https://timor.tech/api/holiday/year/2026',
      {
        peak: {
          utcOffsetMinutes: 480,
          weekdays: [1, 2, 3, 4, 5],
          hours: [
            [9, 12],
            [14, 18],
          ],
          holidays,
          calendarYear: 2026,
          rates: cny(pro ? 9 : 2, pro ? 27 : 8, pro ? 0.3 : 0.04),
        },
      }
    )
  }
  if (provider === 'zhipuai' && glm[id.toLowerCase()]) {
    return official(
      { ...cny(...glm[id.toLowerCase()]), cacheWrite: 0 },
      glmSource,
      'Standard CNY text-token rates. Cache storage currently free; tools excluded.'
    )
  }
  if (
    provider === 'zhipuai' &&
    ['glm-5.1', 'glm-5-turbo', 'glm-5', 'glm-5v-turbo', 'glm-4.6v'].includes(id)
  ) {
    const rates = {
      'glm-5.1': [
        [6, 24, 1.3],
        [8, 28, 2],
      ],
      'glm-5-turbo': [
        [5, 22, 1.2],
        [7, 26, 1.8],
      ],
      'glm-5': [
        [4, 18, 1],
        [6, 22, 1.5],
      ],
      'glm-5v-turbo': [
        [5, 22, 1.2],
        [7, 26, 1.8],
      ],
      'glm-4.6v': [
        [1, 3, 0.2],
        [2, 6, 0.4],
      ],
    }[id]
    return official(
      { ...cny(...rates[0]), cacheWrite: 0 },
      glmSource,
      'Standard CNY rates. Entire request enters higher tier at input >= 32K; cache storage currently free.',
      { tiers: [{ tokens: 31999, rates: { ...cny(...rates[1]), cacheWrite: 0 } }] }
    )
  }
  if (provider === 'minimax-cn' && id === 'MiniMax-M3.1-Flash')
    return official(
      cny(1, 4, 0.1),
      miniSource,
      'Standard mainland China CNY rates; priority tier excluded.'
    )
  if (provider === 'minimax-cn' && id === 'MiniMax-M3')
    return official(
      cny(2.1, 8.4, 0.42),
      miniSource,
      'Standard mainland China rates after permanent 50% discount; priority tier excluded.',
      { tiers: [{ tokens: 512000, rates: cny(4.2, 16.8, 0.84) }] }
    )
  if (provider === 'alibaba-cn' && ['qwen-max', 'qwen3.8-max', 'qwen3.8-flash'].includes(id)) {
    const rates = { 'qwen-max': [2.4, 9.6], 'qwen3.8-max': [12, 36], 'qwen3.8-flash': [0.8, 2.7] }[
      id
    ]
    return official(
      cny(...rates),
      qwenSource,
      'Beijing standard CNY input/output rates; cache pricing is separate and not assumed when unspecified.'
    )
  }
  return undefined
}
export const PRICING_SOURCES = {
  openai: 'https://developers.openai.com/api/docs/pricing',
  anthropic: 'https://platform.claude.com/docs/en/about-claude/pricing',
  google: 'https://ai.google.dev/gemini-api/docs/pricing',
  deepseek: deepseekSource,
  alibaba: 'https://www.alibabacloud.com/help/en/model-studio/model-pricing',
  'alibaba-cn': qwenSource,
  moonshotai: 'https://platform.moonshot.ai/docs/pricing/chat',
  'moonshotai-cn': 'https://platform.kimi.com/docs/pricing/chat',
  zhipuai: glmSource,
  minimax: 'https://platform.minimax.io/docs/pricing/overview',
  'minimax-cn': miniSource,
  xai: 'https://docs.x.ai/developers/models',
  mistral: 'https://mistral.ai/pricing',
  volcengine: 'https://www.volcengine.com/docs/82379/1544106',
  'siliconflow-cn': 'https://cloud.siliconflow.cn/models',
  groq: 'https://groq.com/pricing',
  cerebras: 'https://www.cerebras.ai/pricing',
}
