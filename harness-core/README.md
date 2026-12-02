# Harness Core

一个从零编写的 TypeScript Agent Harness 教学项目，展示模型调用循环、工具注册与参数校验、取消信号，以及可回放的 Session 事件日志。

默认使用本地 ScriptedProvider，不需要 API Key 或外部服务。输入“计算 12 * 3”可以看到 Agent 请求 calculator 工具、保存工具结果，再返回最终回答。配置 LLM_API_KEY 后会切换到 OpenAI-compatible Chat Completions Provider。

## 运行

需要 Node.js 24 或更高版本，以及 pnpm。

    pnpm install
    pnpm build
    pnpm start -- demo "计算 12 * 3"

不传问题时会进入交互输入。Session 事件写入 data/sessions/demo.jsonl；该目录已加入 Git 忽略规则。

## 接入模型 API

本地配置文件为 .env，仓库提供的 .env.example 不含真实凭据。首次使用且本地尚无 .env 时，复制示例文件，然后填写服务商提供的 Key、Base URL 和 Model ID：

    Copy-Item .env.example .env

配置变量：

- LLM_API_KEY：API Key，只保存在本地 .env。
- LLM_BASE_URL：OpenAI-compatible API Base URL；可以填服务根地址或带版本的地址。
- LLM_MODEL：服务端支持的模型 ID。

启动时程序会读取 .env。Base URL 是服务根地址时自动补 /v1，再请求 /chat/completions；如果地址已经包含版本路径，会直接在其后追加 /chat/completions。没有填写 LLM_API_KEY 时使用 ScriptedProvider。

当前 Provider 使用非流式 Chat Completions，并将已注册工具的 JSON Schema 发给模型。工具参数在本地仍会再次校验。HTTP Base URL 会让 Key 以明文经过网络，只应在可信网络使用；有 HTTPS 地址时优先使用 HTTPS。

## 一轮运行

用户输入 → AgentLoop 追加 user_message → Provider 返回工具调用 → AgentLoop 追加 assistant_tool_calls → ToolRegistry 执行工具 → 追加 tool_result → Provider 生成最终回答 → 追加 assistant_message。

## 目录

- src/core：Agent Loop、消息契约和 Session 接口。
- src/providers：ScriptedProvider 与 OpenAI-compatible Provider。
- src/tools：工具注册表和 calculator 示例。
- src/session：追加式 JSONL 事件存储。
- src/cli.ts：命令行入口。

## 设计边界

- Agent Loop 不直接依赖某一家模型 SDK。
- 工具只能通过 ToolRegistry 注册后调用；工具自身校验输入。
- 每个持久化事件包含 sessionId、递增 sequence 和 createdAt。
- 工具调用和结果分别记录，读取事件后可重建发给模型的对话历史。
- 单进程原型；JSONL 文件写入不提供多进程锁。
- 当前没有 HTTP/SSE、账号系统或数据库适配器。

## 下一步

1. 增加请求重试策略和未完成轮次恢复。
2. 添加只读取示例目录的 read_file 工具。
3. 增加 HTTP/SSE 适配器和一个简单聊天页面。
4. 为关键边界补单元测试和集成测试。

## 许可

本项目的许可证尚未选择。公开到 GitHub 前，请决定是否授权他人复制、修改和分发。