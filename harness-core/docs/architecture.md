# 架构说明

## 模块职责

### AgentLoop

负责一轮用户请求的控制流：

1. 保存用户消息。
2. 从 Session 事件重建模型消息。
3. 请求 ModelProvider 生成回答或工具调用。
4. 保存模型回答或工具调用请求。
5. 通过 ToolRegistry 执行工具并保存结果。
6. 继续请求模型，直到得到最终回答或达到工具轮数上限。

AgentLoop 通过构造参数接收 ModelProvider、ToolRegistry 和 SessionStore，调度逻辑不绑定具体模型服务和存储实现。

### ModelProvider

把对话消息和工具定义转换为文本回答或工具调用。ScriptedProvider 用规则模拟模型，便于离线观察 Harness 控制流；OpenAICompatibleProvider 请求 Chat Completions API。

### ToolRegistry

维护显式工具白名单。每个工具提供 JSON Schema 描述和本地输入校验；未知工具名在执行前被拒绝。

### SessionStore

维护追加式事件流。事件日志是持久化记录；模型消息由日志重建。替换为 SQL 存储时，只要实现相同的 SessionStore 接口，AgentLoop 可以保持不变。

## API 调用与工具调用

OpenAICompatibleProvider 将事件重建后的消息映射到 Chat Completions 请求，将已注册工具映射为 function tools。模型返回的 arguments 先解析为 JSON，再交给本地工具校验；模型输出不能绕过 ToolRegistry。

API Key 从 LLM_API_KEY 读取，不写入代码。错误信息只报告 HTTP 状态，不打印服务端响应正文或请求头。请求有 60 秒超时，响应使用非流式 JSON。

## Session 事件顺序

一次计算请求会记录：

1. user_message
2. assistant_tool_calls
3. tool_result
4. assistant_message

每个事件都有 sessionId、sequence 和 createdAt。服务重启后读取事件可重建对话上下文。

## 失败处理

- 参数无效或工具执行失败时，写入 isError=true 的 tool_result，模型可以读取错误并决定下一步。
- AbortSignal 传入模型请求和工具；每次操作前检查取消状态。
- 最大工具轮数限制避免模型与工具无限循环。
- JSONL 格式损坏时读取失败，不静默跳过记录。

## 当前限制

JSONL 适配器只协调单进程内的写入，不支持多进程锁。ScriptedProvider 只是教学模拟，不是 LLM。HTTP/SSE、用户认证、多用户会话隔离和数据库迁移不在当前版本范围内。