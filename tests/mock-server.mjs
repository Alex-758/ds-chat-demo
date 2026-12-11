// Local-only browser test fixture. It never calls an external API or accepts a real key.
import { createServer } from 'node:http'

const frames = [
  { choices: [{ delta: { reasoning_content: '这是本地测试的思考内容，用于检查折叠展示。' } }] },
  { choices: [{ delta: { content: '你好！这是本地模拟接口的回复。\n\n' } }] },
  { choices: [{ delta: { content: '聊天、**Markdown**、思考内容和 Token 统计都已接通。\n\n' } }] },
  { choices: [{ delta: { content: '```js\nconsole.log("Hello, ds-chat-demo!")\n```' } }] },
  { choices: [{ delta: {}, finish_reason: 'stop' }] },
  {
    choices: [],
    usage: {
      prompt_tokens: 120,
      completion_tokens: 60,
      prompt_tokens_details: { cached_tokens: 20 },
      completion_tokens_details: { reasoning_tokens: 15 },
    },
  },
  '[DONE]',
]
createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }
  if (req.headers.authorization !== 'Bearer test-only-placeholder') {
    res.writeHead(401)
    res.end(
      JSON.stringify({
        error: { message: 'Use the test-only-placeholder key for this local fixture.' },
      })
    )
    return
  }
  if (req.url === '/v1/models' && req.method === 'GET') {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ data: [{ id: 'mock-chat' }, { id: 'mock-reasoner' }] }))
    return
  }
  if (req.url !== '/v1/chat/completions' || req.method !== 'POST') {
    res.writeHead(404)
    res.end()
    return
  }
  req.resume()
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
  let i = 0
  const timer = setInterval(() => {
    const frame = frames[i++]
    res.write(`data: ${typeof frame === 'string' ? frame : JSON.stringify(frame)}\n\n`)
    if (i === frames.length) {
      clearInterval(timer)
      res.end()
    }
  }, 80)
  res.on('close', () => clearInterval(timer))
}).listen(8091, '127.0.0.1', () => console.log('Local mock API: http://127.0.0.1:8091/v1'))
