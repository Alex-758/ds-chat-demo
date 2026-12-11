import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('.js') && specifier.startsWith('.') && context.parentURL) {
      const url = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL)
      if (existsSync(fileURLToPath(url))) return next(url.href, context)
    }
    return next(specifier, context)
  },
})
globalThis.__API_ORIGIN__ = 'https://api.deepseek.com'
const storage = new Map()
globalThis.localStorage = {
  getItem: (k) => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, v),
  removeItem: (k) => storage.delete(k),
}
globalThis.document = { visibilityState: 'hidden' }
globalThis.requestAnimationFrame = (cb) => Number(setTimeout(cb, 0))
globalThis.cancelAnimationFrame = (handle) => clearTimeout(handle)
globalThis.fetch = () => {
  throw new Error('Unexpected network request in tests')
}
