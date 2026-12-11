# ds-chat-demo

A personal project based on the open-source DeepSeek chat-demo. It keeps the original interface style and chat workflow while adding multiple provider connections, model controls and local usage tracking. Use official APIs or OpenAI-compatible gateways from a static website on desktop and mobile browsers.

[Cloudflare Pages · Live app](https://ds-chat-demo-aqj.pages.dev/) · [简体中文](README.md) / **[English](README.en.md)**

## About this project

This independently maintained project builds on [deepseek-ai/chat-demo](https://github.com/deepseek-ai/chat-demo). It retains part of the upstream code and interface structure, with a focus on multiple chat APIs, connection management, model controls and cost estimates.

**This is a personal modification, not an official DeepSeek product, client or release. It is not maintained, sponsored, endorsed or supported by DeepSeek.** DeepSeek, Chat Demo and other provider names, trademarks and marks belong to their respective owners. They are mentioned only to identify the project origin and API compatibility, without implying a partnership.

The project retains the upstream MIT license and third-party source notices. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Features

| Feature                    | Description                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| Multiple connections       | Save API URLs, keys, models and defaults, and switch between them while chatting                      |
| Official APIs and gateways | OpenAI-compatible APIs, Responses, Claude, Gemini and DeepSeek extensions                             |
| Model controls             | Reasoning effort, thinking budget, temperature, Top P, output limit, context rounds and system prompt |
| Chat workflow              | Sessions, prompt editing, answer branches, stop, continue and regenerate                              |
| Content rendering          | Markdown, code highlighting, math, Mermaid diagrams and attachments                                   |
| Usage ledger               | Per-request model, tokens, cache reads/writes, duration, status and estimated CNY cost                |
| Prices and exchange rates  | Bundled catalog, custom rates, model aliases, CNY/USD conversion and automatic FX refresh             |
| Local data                 | Chat ZIP import/export, price catalog import/export and usage JSON export                             |
| Desktop and mobile         | Responsive layout, Chinese/English and light/dark themes                                              |

## Getting started

### Use the hosted app

Open the Cloudflare Pages link above and go to **Settings → Connections**:

1. Choose a provider preset or add a custom OpenAI-compatible connection.
2. Enter the API URL, your API key, the protocol and a model ID.
3. Fetch the model list or add models manually, then save the connection.
4. Select the connection and model above the chat input, adjust parameters if needed, and start chatting.

The hosted app includes no preconfigured key or API credits. Parameter and attachment support depends on the selected service, protocol and model.

### Run locally

Install Node.js 24+ and pnpm, then run these commands in the project directory:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://localhost:8090> and configure a connection as described above.

### Use on a phone

Open the same Cloudflare Pages URL in a mobile browser. Your computer does not need to stay on. You can also save a shortcut using the browser's “Add to Home Screen” feature.

Phone and desktop data stays in each browser and does not sync automatically. Different browsers, domains and ports also have separate site storage. Export the content you need before moving to another origin.

## Connections and models

Presets include DeepSeek, OpenAI, Anthropic/Claude, Google/Gemini, Qwen, Kimi/Moonshot, Zhipu/GLM, MiniMax, Volcengine, SiliconFlow, OpenRouter, xAI/Grok, Mistral, Groq and Cerebras. Some providers have separate mainland China and international endpoints. Presets remain editable, and custom URLs and model IDs are supported.

| Protocol                | Typical use                                              |
| ----------------------- | -------------------------------------------------------- |
| OpenAI Chat Completions | OpenAI-compatible gateways and compatible official APIs  |
| OpenAI Responses        | OpenAI Responses and gateways implementing that protocol |
| Claude Messages         | Anthropic native Messages protocol                       |
| Gemini                  | Google native streaming `generateContent` protocol       |
| DeepSeek Messages       | The extended protocol used by the upstream demo          |

Each connection stores its own URL, key, models, parameters and price overrides. Host URLs, versioned base URLs and full Chat, Responses or Messages endpoints are supported. Changing a URL clears the draft key and custom rates; review and re-enter those values before saving.

Known models expose controls based on catalog capabilities. Unknown models can be configured manually, and gateway aliases can be mapped to catalog models. Blank parameters use API defaults; reasoning cannot be disabled for models that require it.

Images and text attachments are sent through the selected protocol. PDF support in Claude, Gemini and Responses depends on the model. Smart search, link reading, speech and Office parsing depend on DeepSeek extension services and are available with that connection type.

## Usage and pricing

The usage page shows request count, token totals, estimated CNY cost and weighted cache hit rate. Filter by today, this month, all time, connection or model. Expand a request to inspect its model, input/output tokens, cache reads/writes, reported reasoning tokens, duration, status, generation parameters, pricing source and exchange rate.

- Generation, continuation and regeneration each create a separate request record. Deleting a chat does not delete the independent ledger.
- Input totals include cached input. Ordinary input, cache reads and cache writes are priced separately; reasoning tokens already included in output are not counted twice.
- Incomplete usage reports remain unknown rather than being treated as zero consumption.
- Prices default to CNY and can be displayed in USD. Gateway rates can be overridden. New requests keep their price and FX snapshots, so later price edits do not change those records. Legacy records without an FX snapshot explicitly use the current reference rate.

The bundled catalog snapshot is dated **2026-11-29**, with **17 provider/region entries and 332 text models**. Selected entries use manually checked official prices; others use models.dev reference data. Sources, original currencies and dates are retained. This is the bundled snapshot date; model prices do not automatically refresh at runtime.

USD/CNY rates come from Frankfurter using ECB data, with a six-hour cache and manual refresh. Failed requests retain the last successful observation. A first offline visit uses the bundled reference and displays its status. FX requests include no API keys, chats or usage records.

**Costs are local estimates; the provider's actual bill is authoritative.** Tools, images, cache storage, regional rates, plan discounts and account offers can affect the final amount.

## Storage and backups

The project has no chat backend. The browser sends prompts, context and selected attachments directly to the API service you configure. Speech and file processing also send the content required by their respective services.

| Data                                         | Storage or export                                                                                                           |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| API keys, connections and preferences        | `localStorage` in the current browser                                                                                       |
| Chats, attachment originals and usage ledger | IndexedDB for the current site origin                                                                                       |
| Chat backup                                  | ZIP import/export preserving message branches; includes available image originals, with metadata only for other attachments |
| Price catalog                                | JSON import/export                                                                                                          |
| Usage records                                | JSON export, separate from chat backups                                                                                     |

API keys stay in browser site data without application-level encryption and are not automatically synced to a project cloud. Connection credentials are excluded from chat archives, catalog exports and usage exports. Sensitive information you type in message text remains part of that text and may be saved or exported. Use keys only on trusted devices and origins.

Clearing site data deletes local connections, chats and usage records. After validation, chat import replaces existing chats and local attachments; saved connections and the usage ledger remain separate. See the [history format documentation](src/services/chat/history/README.md) for details.

## Build and deploy

```sh
pnpm build
pnpm preview
```

The output is in `dist/`, with a local preview at <http://127.0.0.1:4173>. Production hosting serves static files only and does not require a Node.js process, database or application backend.

### Cloudflare Pages

Create a Pages project in your own Cloudflare account, then upload the built files from `dist/`, or authenticate and deploy using Wrangler:

```sh
npx wrangler login
npx wrangler pages deploy dist --project-name your-project-name --branch main
```

Replace `your-project-name` with your Pages project name and match `--branch` to its configured production branch. The current live demo uses direct upload: pushing to GitHub does not update that deployment automatically. Rebuild and upload to publish an update.

Other static hosts or Nginx can also serve `dist/`. Use HTTP(S); opening a `file://` page directly may encounter browser storage and cross-origin restrictions.

## Common questions

### Why does a valid URL and key still fail to connect?

Check the protocol, model ID, network and whether the API allows browser requests from the website origin (CORS). A static host cannot change a third-party API's CORS policy. HTTPS pages may also block HTTP API requests, so prefer a provider's HTTPS endpoint.

### What if a gateway rejects a request parameter?

Confirm the selected protocol is supported and reset optional generation parameters to their defaults. If a Chat Completions endpoint rejects `stream_options`, turn off **Request usage**; complete token reports may then be unavailable.

### Why are tokens or costs unknown?

Token counts depend on the API response, and cost estimates also need a matching model price. Check whether the provider reports usage and whether the model alias maps to a catalog entry or has custom rates.

## Development and maintenance

| Command                         | Purpose                                                                   |
| ------------------------------- | ------------------------------------------------------------------------- |
| `pnpm dev`                      | Start the development server on port 8090                                 |
| `pnpm build`                    | Build production static files                                             |
| `pnpm preview`                  | Preview `dist/` on port 4173                                              |
| `pnpm type`                     | Run TypeScript checks                                                     |
| `pnpm lint`                     | Run source lint                                                           |
| `pnpm test`                     | Test protocols, pricing, persistence and history without paid model calls |
| `pnpm models:update YYYY-MM-DD` | Fetch a new model catalog snapshot as a maintainer                        |

Manual official-price overrides live in `scripts/official-prices.mjs`; refreshing the catalog does not advance their verification dates. DeepSeek time-based estimates use Beijing time and request timestamps. The bundled holiday data currently covers 2026; maintain it for other years, which otherwise use weekday estimates.

For local mock chat, run `node tests/mock-server.mjs` and add URL `http://127.0.0.1:8091/v1`, protocol OpenAI Chat Completions, key `test-only-placeholder` and model `mock-chat`. The fixture does not call a real model.

## License and acknowledgments

Thanks to [DeepSeek chat-demo](https://github.com/deepseek-ai/chat-demo) for the open-source foundation, and to models.dev, Frankfurter and the project's dependencies for their data and tools.

This repository uses the [MIT License](LICENSE). When copying or distributing the source, modifications or builds, retain the license, [third-party notices](THIRD_PARTY_NOTICES.md) and notices required by dependencies. The MIT license does not grant rights to third-party trademarks, brands or official status.
