# ds-chat-demo

**在线访问（Cloudflare Pages）：[ds-chat-demo-aqj.pages.dev](https://ds-chat-demo-aqj.pages.dev/)**

一个保留 DeepSeek chat-demo 基础交互体验的个人二次开发版，面向需要同时使用官方接口和 OpenAI 兼容中转站的用户。项目是纯前端静态网站，聊天请求从浏览器直接发送到你配置的模型服务。

[GitHub 仓库](https://github.com/Alex-758/ds-chat-demo) · [English](README.md)

> 在线演示不会预置任何 API Key。请只在自己信任的设备和域名中填写密钥。

## 项目说明

本项目基于 [DeepSeek 开源 chat-demo](https://github.com/deepseek-ai/chat-demo) 进行个人二次开发，保留部分上游代码和界面结构，并加入多服务商连接、模型参数、用量记录和价格估算等功能。

**本项目不是 DeepSeek 的官方产品、客户端、发行版或服务，也没有得到 DeepSeek 的创建、维护、赞助、授权、背书或支持。** ds-chat-demo 仅用于标识这个个人项目及其来源。DeepSeek、Chat Demo、各模型和服务商名称、商标及标识归各自权利人所有；文中提及服务商只用于说明接口兼容性。

上游项目使用 MIT License。本项目保留 [LICENSE](LICENSE)，并在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 中说明模型目录等额外来源。复制、修改或分发源码和构建产物时，请一并保留这些文件以及依赖要求的声明。

## 功能

- **多连接**：通过下拉预设快速添加 DeepSeek、OpenAI、Claude、Gemini、通义千问、Kimi、智谱、MiniMax、火山引擎、硅基流动、OpenRouter、Grok、Mistral、Groq、Cerebras 等服务，也可以手动添加自定义接口。
- **多协议**：支持 OpenAI Chat Completions、OpenAI Responses、Claude Messages、Gemini 原生流式接口和 DeepSeek 扩展协议。
- **聊天体验**：会话管理、编辑提问、回答分支、停止、续写、重试、重新生成、附件、Markdown、代码高亮、数学公式和 Mermaid 图表。
- **模型参数**：支持思考强度、思考预算、温度、Top P、最大输出 Token、上下文轮数和系统提示词；参数是否生效取决于接口及模型。
- **用量统计**：按请求记录模型、连接、输入/输出 Token、缓存读写、思考 Token、耗时、状态和人民币估算费用。
- **价格目录**：内置轻量模型价格表，支持人民币/USD 切换、连接级价格覆盖、模型别名绑定和价格目录导入/导出。
- **汇率换算**：通过 Frankfurter 获取公开 USD/CNY 汇率，缓存结果并记录请求时的汇率快照。
- **备份与恢复**：聊天记录、附件元数据、价格目录和用量账本可以分别导入/导出。
- **桌面与手机**：支持中英文、浅色/深色主题和移动端布局，使用 HTTPS 静态地址即可在手机浏览器打开。

## 快速开始

环境要求：Node.js 24+、pnpm。

    pnpm install --frozen-lockfile
    pnpm dev

打开 http://localhost:8090，进入 **设置 → 连接与模型**：

1. 选择服务商预设，或选择自定义连接。
2. 填写接口地址、API Key、接口类型和模型 ID。
3. 保存连接，在聊天输入框上方选择模型。
4. 根据模型能力调整思考强度、温度等参数。

模型列表可以从服务商获取，也可以手动填写。中转站可能只实现部分协议，请以服务商文档为准；如果接口不接受 stream_options，可以关闭“请求返回用量”。

## 构建与静态部署

生产构建只生成静态文件，不需要 Node.js 常驻进程、数据库或项目自带后端：

    pnpm build
    pnpm preview

构建产物位于 dist/，本地预览地址为 http://127.0.0.1:4173。把 dist/ 内的文件上传到任意静态托管服务即可。建议使用 HTTP(S) 地址，不要直接双击 index.html，否则浏览器存储和 file:// 跨域行为可能导致功能异常。

### Cloudflare Pages

    pnpm build
    npx wrangler pages deploy dist --project-name ds-chat-demo

也可以在 Cloudflare Pages 控制台选择 Direct Upload 上传 dist/。当前公开演示地址为 [ds-chat-demo-aqj.pages.dev](https://ds-chat-demo-aqj.pages.dev/)。

### 其他静态托管

Vercel、Netlify、GitHub Pages 或自己的 Nginx 都可以托管 dist/。无论使用哪家平台，模型接口都必须允许来自网站域名的浏览器请求（CORS）；静态托管平台无法替你修改第三方接口的 CORS 策略。

## 连接、协议与附件

每个连接独立保存接口地址、Key、模型列表、默认参数和价格覆盖。地址可以填写主机地址、带版本号的 Base URL，或服务商文档提供的完整端点。修改地址后，草稿中的 Key 和自定义价格会被清除，避免误把旧配置用于新服务。

| 协议 | 适用场景 |
| --- | --- |
| OpenAI Chat Completions | OpenAI 兼容中转站和兼容该协议的官方接口 |
| OpenAI Responses | OpenAI Responses 及实现该协议的服务 |
| Claude Messages | Anthropic 原生 Messages 接口 |
| Gemini | Google 原生 generateContent 流式接口 |
| DeepSeek Messages | 上游 demo 使用的 DeepSeek 扩展协议 |

图片和文本附件会按所选协议直接发送给当前服务。Claude、Gemini 和 Responses 的 PDF 能力取决于模型；智能搜索、链接阅读、语音和 Office 文件解析属于 DeepSeek 扩展能力，只会在对应连接支持时启用。

## 用量与价格

用量页支持按今日、本月、累计、连接和模型筛选，并可导出 JSON。每条记录可以展开查看输入、输出和思考 Token，缓存读取和写入，请求耗时、状态和生成参数，模型价格来源、原始币种、汇率，以及按请求时价格和汇率计算的人民币估算费用。

当前内置目录包含 **17 家服务商的 332 个文本模型**，快照日期为 **2026-11-29**。DeepSeek 及部分模型使用人工核对的官方价格，其余条目使用 models.dev 参考数据并保留来源链接。价格只是本地估算，不代表服务商最终账单；工具、图片、缓存存储、套餐折扣和账户级优惠可能另行计费。

价格目录可在设置中导入/导出；维护目录时执行：

    pnpm models:update YYYY-MM-DD

汇率请求只获取公开 USD/CNY 数据，不会携带 API Key、聊天内容或用量记录。

## 数据与隐私

- 连接、Key、偏好设置保存在当前浏览器的 localStorage。
- 聊天记录、附件原件和用量账本保存在当前站点的 IndexedDB。
- 项目没有自带聊天后端；提示词、上下文和附件会直接发送到你选定的 API 服务。
- API Key 不会写入聊天 ZIP、价格目录导出或用量导出，也不会同步到本项目的云端。
- 当前项目不会替用户管理、代理或托管任何模型 Key。清除浏览器站点数据会同时清除本机保存的连接、会话和用量数据。

请在自己信任的设备和站点中使用 API Key。公开部署只提供前端页面，不会让其他用户看到你浏览器中的本地数据。

## 开发与验证

| 命令 | 作用 |
| --- | --- |
| pnpm dev | 启动开发服务器，端口 8090 |
| pnpm build | 构建生产静态文件 |
| pnpm preview | 预览 dist/，端口 4173 |
| pnpm type | TypeScript 类型检查 |
| pnpm lint | 源码检查 |
| pnpm test | 使用本地模拟数据运行测试，不调用付费接口 |
| pnpm models:update YYYY-MM-DD | 更新模型目录快照 |

不提供真实 Key 也可以测试聊天流程：

    node tests/mock-server.mjs

然后添加 http://127.0.0.1:8091/v1，选择 OpenAI Chat Completions，使用 Key test-only-placeholder 和模型 mock-chat。该模拟服务不会访问真实模型。

## 许可与来源

本仓库按 [MIT License](LICENSE) 发布。分发源码或构建产物时，请保留 [LICENSE](LICENSE)、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 以及依赖和数据来源要求的声明。历史导入导出格式说明见 [src/services/chat/history/README.md](src/services/chat/history/README.md)。

模型价格会变化，使用前请以对应服务商官网和账户账单为准。
