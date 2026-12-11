# ds-chat-demo

**Live app on Cloudflare Pages: [ds-chat-demo-aqj.pages.dev](https://ds-chat-demo-aqj.pages.dev/)**

A personal modification of the DeepSeek chat-demo interface for users who want one lightweight browser client for official APIs and OpenAI-compatible gateways. It is a static web app: chat requests go directly from the browser to the model service configured by the user.

[GitHub repository](https://github.com/Alex-758/ds-chat-demo) · [简体中文](README.zh-CN.md)

> The live demo contains no preconfigured API key. Enter keys only on devices and origins you trust.

## Project status and origin

This project is a personal modification based on the open-source [DeepSeek chat-demo](https://github.com/deepseek-ai/chat-demo). It keeps part of the upstream code and interaction structure while adding multi-provider connections, model controls, local usage records and price estimates.

**This is not an official DeepSeek product, client, release or service. It is not created, maintained, sponsored, authorized, endorsed or supported by DeepSeek.** ds-chat-demo identifies this personal project and its origin only. DeepSeek, Chat Demo, model names, provider names, trademarks and logos belong to their respective owners; provider names are mentioned only to describe API compatibility.

The upstream project uses the MIT License. This repository keeps [LICENSE](LICENSE) and documents additional sources, including the model catalog, in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Keep these files and any notices required by dependencies when copying, modifying or distributing the source or build.

## Features

- **Multiple connections**: presets for DeepSeek, OpenAI, Claude, Gemini, Qwen, Kimi, Zhipu, MiniMax, Volcengine, SiliconFlow, OpenRouter, Grok, Mistral, Groq and Cerebras, plus custom connections.
- **Multiple protocols**: OpenAI Chat Completions, OpenAI Responses, Claude Messages, Gemini native streaming and the extended DeepSeek protocol.
- **Chat workflow**: sessions, prompt editing, answer branches, stop, continue, retry, regeneration, attachments, Markdown, code highlighting, math and Mermaid diagrams.
- **Model controls**: reasoning effort, thinking budget, temperature, Top P, maximum output tokens, context rounds and system prompt. Actual support depends on the selected model and API.
- **Usage ledger**: per-request model, connection, input/output tokens, cache reads/writes, reasoning tokens, duration, status and estimated CNY cost.
- **Price catalog**: a lightweight local model catalog with CNY/USD switching, connection-level overrides, alias binding and import/export.
- **Exchange rates**: public USD/CNY data from Frankfurter, cached locally with a request-time snapshot.
- **Backups**: chat archives, attachment metadata, price catalogs and usage records can be imported or exported separately.
- **Desktop and mobile**: Chinese/English, light/dark themes and responsive layout for use from an HTTPS mobile URL.

## Quick start

Requirements: Node.js 24+ and pnpm.

    pnpm install --frozen-lockfile
    pnpm dev

Open http://localhost:8090 and go to **Settings → Connections**:

1. Choose a provider preset or create a custom connection.
2. Enter the API URL, API key, protocol and model ID.
3. Save the connection and choose it above the chat input.
4. Adjust reasoning, temperature and other parameters when needed.

Models can be fetched from the service or entered manually. Gateways may implement only part of a protocol; follow the gateway's documentation. If a Chat Completions endpoint rejects stream_options, turn off **Request usage**.

## Build and deploy

The production output is static. No Node.js process, database or application backend is required after the build:

    pnpm build
    pnpm preview

The output is in dist/; preview it at http://127.0.0.1:4173. Upload the contents of dist/ to any static host. Use an HTTP(S) origin instead of opening index.html directly, because browser storage and file:// CORS behavior can be inconsistent.

### Cloudflare Pages

    pnpm build
    npx wrangler pages deploy dist --project-name ds-chat-demo

You can also use **Direct Upload** in the Cloudflare Pages dashboard. The current public demo is [ds-chat-demo-aqj.pages.dev](https://ds-chat-demo-aqj.pages.dev/).

### Other static hosts

Vercel, Netlify, GitHub Pages and an Nginx static directory can all serve dist/. The configured model API must allow browser requests from the deployed origin (CORS); a static host cannot change a third-party API's CORS policy.

## Connections, protocols and attachments

Each connection stores its own URL, key, model list, default parameters and price overrides. URLs may be a host URL, a versioned base URL or a full endpoint from the provider documentation. Changing the URL clears the draft key and custom rates so an old configuration is not accidentally reused.

| Protocol | Typical use |
| --- | --- |
| OpenAI Chat Completions | OpenAI-compatible gateways and compatible official endpoints |
| OpenAI Responses | OpenAI Responses and services implementing that protocol |
| Claude Messages | Anthropic's native Messages API |
| Gemini | Google's native streaming generateContent API |
| DeepSeek Messages | The extended protocol used by the upstream demo |

Images and text files are sent directly through the selected protocol. PDF support for Claude, Gemini and Responses depends on the model. Smart search, link reading, speech and Office parsing are DeepSeek extensions and are enabled only when the selected connection supports them.

## Usage and pricing

The usage page can filter by today, month, all time, connection and model, and export JSON. Expand a request to inspect input, output and reasoning tokens; cache reads and writes; duration, status and generation parameters; model price, source, original currency and FX rate; and the estimated CNY amount calculated from the request-time price and rate.

The bundled catalog contains **332 text models from 17 providers**, with a snapshot date of **2026-11-29**. DeepSeek and selected entries use manually checked official prices; other entries use models.dev reference data with source links. Estimates are not invoices. Tools, images, cache storage, plan discounts and account-level pricing may be billed separately.

Import or export the catalog from Settings. Maintainers can refresh the snapshot with:

    pnpm models:update YYYY-MM-DD

Exchange-rate requests retrieve public USD/CNY data only; they do not include API keys, chat content or usage records.

## Data and privacy

- Connections, keys and preferences are stored in the current browser's localStorage.
- Chats, attachment originals and the usage ledger are stored in IndexedDB for the current site origin.
- The project has no chat backend. Prompts, context and attachments go directly to the API service you select.
- API keys are excluded from chat ZIP archives, price-catalog exports and usage exports, and are not synced to a project-operated cloud.
- This project does not manage, proxy or host model keys for users. Clearing site data also clears the local connections, chats and usage records.

Use API keys only on devices and origins you trust. A public deployment provides the frontend page; it does not expose another user's browser storage.

## Development and verification

| Command | Purpose |
| --- | --- |
| pnpm dev | Start the development server on port 8090 |
| pnpm build | Build the production static files |
| pnpm preview | Preview dist/ on port 4173 |
| pnpm type | Run TypeScript checks |
| pnpm lint | Run source lint |
| pnpm test | Run mock protocol, pricing, persistence and history tests without paid APIs |
| pnpm models:update YYYY-MM-DD | Refresh the model catalog snapshot |

You can test the chat flow without a real key:

    node tests/mock-server.mjs

Add http://127.0.0.1:8091/v1, select OpenAI Chat Completions, and use key test-only-placeholder with model mock-chat. The fixture never calls an external model.

## License and sources

This repository is distributed under the [MIT License](LICENSE). When distributing source or builds, keep [LICENSE](LICENSE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and notices required by dependencies and data sources. The history archive format is documented in [src/services/chat/history/README.md](src/services/chat/history/README.md).

Model prices change over time. Check each provider's official pricing page and your account billing for the final amount.
