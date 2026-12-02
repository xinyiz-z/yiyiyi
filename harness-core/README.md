# Harness Core · Retail Analytics Agent

一个从零编写的 TypeScript Agent Harness 教学项目，展示 Agent Loop、工具白名单、参数校验、模型 Provider、Session 事件日志，以及带数据概览和执行轨迹的浏览器界面。

项目附带 UCI Online Retail 公开零售交易数据的聚合结果。离线模式可以运行真实数据分析示例；配置 OpenAI-compatible API 后，模型能理解更自由的业务问题并选择分析工具。

## 浏览器演示

需要 Node.js 24 或更高版本，以及 pnpm。

    pnpm install
    pnpm build
    pnpm start

启动后打开 http://127.0.0.1:4311。页面展示销售额、订单数、客户数、退款比例和月度趋势图。可尝试询问销售总览、销售额最高的国家、畅销商品、月度趋势或退货情况。点击“新建会话”开始独立 Session；刷新页面会从本地事件日志恢复对话。

离线模式使用 ScriptedProvider 路由上述分析问题，结果由公开数据集的本地聚合值计算。可使用下面的命令行入口观察同一套 Agent 工具调用：

    pnpm cli -- demo "哪些国家销售额最高？"

## 数据来源

- 数据集：UCI Online Retail，541,909 条原始交易记录，来自英国一家非门店线上零售商，时间范围为 2010-12-01 至 2011-12-09。
- 来源页面：[UCI Machine Learning Repository](https://archive.ics.uci.edu/dataset/352/online+retail)
- DOI：[10.24432/C5BW33](https://doi.org/10.24432/C5BW33)
- 数据许可：Creative Commons Attribution 4.0 International（CC BY 4.0）。
- 项目内 data/retail-analytics.json 是从原始工作簿生成的聚合数据，按月、国家和商品汇总；不包含逐笔交易或客户 ID。计算口径和归属信息见 [数据说明](data/README.md)。

聚合结果已随仓库提供，普通运行不需要下载 Excel 文件或安装 Python。如需重新生成：

    python -m pip install -r requirements-data.txt
    pnpm data:import

导入脚本会从 UCI 下载原始压缩包到 data/source/，并重新生成聚合 JSON。原始压缩包和本地日志均由 Git 忽略。

## 接入模型 API

本地配置文件为 .env，仓库提供的 .env.example 不含真实凭据。首次使用且本地尚无 .env 时复制示例文件，然后填写服务商提供的 Key、Base URL 和 Model ID：

    Copy-Item .env.example .env

配置变量：

- LLM_API_KEY：API Key，只保存在本地 .env。
- LLM_BASE_URL：OpenAI-compatible API Base URL。
- LLM_MODEL：服务端支持的模型 ID。

启动时程序会读取 .env。服务根地址会补 /v1，然后请求 /chat/completions。没有填写 LLM_API_KEY 时使用离线 ScriptedProvider。真实 Provider 使用非流式 Chat Completions；模型完成后页面显示回答和执行轨迹。

HTTP Base URL 会让 Key 以明文经过网络，只应在可信网络使用；有 HTTPS 地址时优先使用 HTTPS。网页服务默认绑定 127.0.0.1，不开放公网访问。

## 架构

- src/core：Agent Loop、类型契约、事件到模型消息的投影和 Session 接口。
- src/providers：离线 ScriptedProvider 与 OpenAI-compatible Chat Completions Provider。
- src/tools：calculator 和 retail_analytics 两个工具；分析工具只返回确定性计算结果。
- src/session：追加式 JSONL 事件存储。
- src/server.ts：本地 HTTP API 和静态网页服务。
- web：聊天页面、数据概览和执行轨迹。

一次分析请求会被记录为 user_message、assistant_tool_calls、tool_result、assistant_message。每条事件包括递增序号和 Session ID；刷新页面会重建对话和轨迹。

## 设计边界

这是本地演示和架构学习项目。数据范围固定为 UCI Online Retail；JSONL 适配器只协调单进程写入；HTTP 接口无账号认证，默认只绑定本机；页面目前不使用 SSE 流式输出。它尚未提供多租户权限、企业数据连接、审批、监控告警或生产部署方案。

## 许可

项目软件许可证尚未选择。数据文件依据其 CC BY 4.0 来源许可并附带署名。公开分享软件代码前，请决定项目代码的许可证。