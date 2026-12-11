# ds-chat-demo

English | [简体中文](README.zh-CN.md)

## Project status and origin

This is a personal modification based on the open-source [DeepSeek chat-demo](https://github.com/deepseek-ai/chat-demo). It retains some upstream code and interface structure while adding multi-provider connections, model parameters, usage tracking and price estimates.

**This is not an official DeepSeek product, client or release. It is not created, maintained, sponsored, endorsed or supported by DeepSeek.** The name ds-chat-demo identifies this personal project and its origin only. DeepSeek, Chat Demo and other provider names, trademarks and marks belong to their respective owners. Provider names are mentioned only to describe API compatibility; they do not imply partnership, authorization or recommendation.

The upstream repository is distributed under the MIT License. This project retains the upstream license text and records additional sources such as the model catalog in [third-party notices](THIRD_PARTY_NOTICES.md). When copying or distributing the source or build, retain [LICENSE](LICENSE), the third-party notices and any notices required by included dependencies.

## Features at a glance

- Static web chat: the browser connects directly to the model service you configure; this project does not require its own backend.
- Multiple providers and protocols: OpenAI-compatible gateways and several native APIs, with separate saved connections, models and parameters.
- Chat workflow: session management, prompt editing, answer branches, stop/continue/retry, attachments, voice features, Markdown, math and diagrams.
- Local usage ledger: per-request tokens, cache details and CNY cost estimates; manage the price catalog, exchange rate and connection-specific prices.
- Local backups: export/import chat history and usage records separately; API keys are excluded from chat archives.
- Desktop and mobile: English/Chinese, light/dark themes and the upstream interface's base interaction layout.

## Run locally

Use Node.js 24+ and pnpm:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:8090. In **Settings → Connections**, add an API URL, key, protocol and model. Models can be fetched or entered manually. Saved connections and models are selectable above the chat input.

```sh
pnpm build
pnpm preview
```

The production output is entirely static in `dist/`; preview it at http://127.0.0.1:4173. Upload the contents of `dist/` to a static web host. No Node.js process, database server or application backend is needed in production. Your API service must permit browser requests (CORS). A static host cannot change the API service's CORS policy. Directly opening `dist/index.html` also depends on browser storage and API support for `file://` origins; an HTTP(S) host is recommended.

## Connections and parameters

The dropdown contains 18 provider/region presets plus a custom OpenAI-compatible option: DeepSeek, OpenAI, Anthropic/Claude, Google/Gemini, Qwen, Kimi/Moonshot, Zhipu/GLM, MiniMax, Volcengine, SiliconFlow, OpenRouter, xAI/Grok, Mistral, Groq and Cerebras. Qwen, Kimi and MiniMax distinguish mainland China and international endpoints/prices. Preset values remain editable; changing the URL clears the draft key and custom rates.

| Protocol                | Typical use                                                  |
| ----------------------- | ------------------------------------------------------------ |
| OpenAI Chat Completions | OpenAI-compatible gateways and official compatible endpoints |
| OpenAI Responses        | Official OpenAI Responses and gateways implementing it       |
| Claude Messages         | Anthropic native Messages                                    |
| Gemini                  | Google native generateContent streaming                      |
| DeepSeek Messages       | The original demo's extended DeepSeek protocol               |

Each connection stores its own URL, key, model list, defaults and price overrides. Host URLs, versioned base URLs and copied Chat/Responses/Messages endpoints are normalized. A gateway may implement only part of a protocol: choose the appropriate protocol, enter the exact model ID and disable **Request usage** if its Chat endpoint rejects `stream_options`.

The parameter dialog supports reasoning effort, thinking budget (where applicable), temperature, Top P, output limit, recent context rounds and a system prompt. Blank values use provider defaults. Known model capabilities determine available controls; models requiring reasoning keep it enabled. Gateway aliases can be bound to a catalog model. Unknown models remain available for manual configuration.

Editing prompts, answer branches, stop/continue, regeneration, Markdown, code, math, Mermaid, Chinese/English and light/dark themes remain available. Smart search, link reading and speech rely on DeepSeek extensions and are enabled only for that protocol. Other protocols send images and text files directly; native Claude/Gemini/Responses also support PDF payloads when the selected model supports them. Word/PowerPoint parsing remains a DeepSeek service capability.

## Usage and pricing

- Every generation, continuation and regeneration has a separate local request record. Deleting chats does not erase those records. Statistics can be filtered by today/month/all time, connection and model, exported as JSON, or cleared explicitly.
- Message footers show input/output tokens, estimated cost and expandable request details including cache reads/writes, reported reasoning tokens, duration and generation parameters.
- Input totals include cached input. Cache and ordinary input are priced in separate buckets. Reasoning tokens already included in output are not counted twice. Missing or incomplete reports remain unknown.
- The bundled catalog contains **332 text models from 17 providers**, dated **2026-11-29**. Checked official CNY rates take priority for DeepSeek and selected Zhipu, mainland MiniMax and mainland Qwen models. Other entries use models.dev reference data with links to official pricing. Original currency, source and date are preserved; set actual gateway rates in Settings.
- Pricing, the editor and usage default to CNY. Switching currency converts values. New requests retain both their original price and FX snapshots, so price edits or rate updates do not change past estimates. Legacy records without FX snapshots use the current reference rate and say so in their details. Context tiers, cache reads/writes and long cache writes are accounted for where available; tools, images, cache storage and account discounts may be billed separately.
- Import/export the catalog in Settings, or update the bundled snapshot with `pnpm models:update YYYY-MM-DD`. Updating requires network access; normal app use loads the catalog locally.

- Usage icons show requests, tokens, CNY estimates and weighted cache hit rate. Individual expandable requests list model, connection, time, status, input/output, cache reads/writes, reasoning tokens, duration, pricing source, FX rate and generation parameters, with 20 requests per page.
- USD/CNY rates update automatically using [Frankfurter](https://frankfurter.dev/) with ECB data, cached for 6 hours and checked on page visibility/network recovery and before chat requests. Manual refresh is available. The publication date is shown; weekends/holidays use the latest published observation. Failures keep the last successful rate, or bundled verified reference data when first opened offline. Fallback/stale states are visible. FX requests carry no API keys, chat or usage data.
- Manually verified official rates live in `scripts/official-prices.mjs`; refreshing models.dev does not advance their verification dates. DeepSeek peak/off-peak estimates use Beijing time and the request timestamp. The holiday calendar covers 2026; maintain it for other years, which otherwise use weekday estimates.
- General settings retain theme and language. Location and read-aloud voice selection have been removed. New requests and continued older chats omit saved location fields; DeepSeek read-aloud uses its default voice.

## Local data

Keys, connections and preferences are stored in the browser's localStorage. Chats, attachment originals and the independent usage ledger use IndexedDB. Data is isolated by browser profile and site origin. This project has no chat backend: prompts, conversation context and selected attachments go directly to the configured API service; voice and file processing also send the content needed by the selected service. Runtime exchange-rate requests retrieve public rate data only and do not include API keys, chat or usage records.

API keys remain in the current browser's site data and are not encrypted or synced to a project-operated cloud. Enter keys only on devices and origins you trust. Clearing site data also removes local chats, connections and usage records. Keys are excluded from chat archives, pricing catalog exports and usage exports.

Chat history ZIP import/export preserves message branches and adds optional `ds_chat` metadata for connection snapshots, model IDs, parameters, reported usage and request IDs. Older archives remain readable. Importing replaces chats and locally stored attachments after validation; saved connections and the usage ledger are separate. Export usage records separately if needed. Original non-image attachments are not included in ZIP archives, following the upstream format. See [history format details](src/services/chat/history/README.md).

## Development

| Command                         | Purpose                                                                     |
| ------------------------------- | --------------------------------------------------------------------------- |
| `pnpm dev`                      | Development server on 8090                                                  |
| `pnpm build`                    | Static production build                                                     |
| `pnpm preview`                  | Serve `dist/` locally on 4173                                               |
| `pnpm type`                     | TypeScript checks                                                           |
| `pnpm lint`                     | Source lint                                                                 |
| `pnpm test`                     | Mock protocol, pricing, persistence and history tests; no paid API requests |
| `pnpm models:update YYYY-MM-DD` | Refresh the local model catalog                                             |

For browser testing without a real key, `node tests/mock-server.mjs` serves a local fixture on `http://127.0.0.1:8091/v1`. Use OpenAI Chat Completions, key `test-only-placeholder`, model `mock-chat`. The fixture never calls an external provider. Automated tests use Node's experimental TypeScript transformation and fake IndexedDB.

## License

This repository is distributed under the [MIT License](LICENSE), as is the upstream project. When distributing source or builds, preserve the license and [third-party notices](THIRD_PARTY_NOTICES.md), and follow the terms for each dependency and data source. The source and unofficial-status statements in this README clarify the project's identity; they do not grant rights to third-party trademarks or brand marks.
