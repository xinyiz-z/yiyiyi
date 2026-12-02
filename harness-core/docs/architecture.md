# 架构说明

## 浏览器页面与 HTTP 服务

web/ 提供单页聊天界面、真实数据 KPI、月度趋势图和执行轨迹。src/server.ts 提供本地 HTTP 接口：

- GET /api/health：返回服务状态和 Provider 模式。
- GET /api/retail/overview：读取 UCI 数据聚合结果，供概览卡片和图表使用。
- GET /api/sessions/:id：读取 Session 事件，用于刷新后恢复页面。
- POST /api/chat：运行一轮 Agent，并返回回答和新增事件。

服务默认绑定 127.0.0.1，不提供登录认证，定位为本机演示。

## AgentLoop

负责保存用户消息、从 Session 事件重建模型消息、请求 Provider、通过 ToolRegistry 执行工具并保存每步结果，直到模型给出最终回答或达到工具轮数上限。

## ModelProvider

ScriptedProvider 用有限规则识别演示问题，让离线模式也能调用真实数据工具。OpenAICompatibleProvider 将历史事件转换为 Chat Completions 消息，提供已注册工具的 JSON Schema，并把模型返回的工具调用转交本地执行。

## ToolRegistry 与 retail_analytics

ToolRegistry 是显式工具白名单，模型不能选择未注册工具。calculator 用于基本计算；retail_analytics 只读取聚合数据文件，支持概况、国家/商品排名、月趋势、国家查询、产品搜索和退款分析。

分析结果完全由代码计算。工具会校验 operation、metric、limit、country 和 query 参数，不接收 SQL、脚本或文件路径。结果包含数据来源、时间范围、货币和计算口径，供模型组织回答。

## 数据来源与计算

数据取自 UCI Online Retail，DOI 10.24432/C5BW33，CC BY 4.0。scripts/import_online_retail.py 读取官方工作簿，生成 data/retail-analytics.json：按商品、国家和月份汇总金额、订单、数量和退款，不保留客户标识或逐笔交易。

销售额口径为非取消订单中的正数量行金额；净收入对取消订单记负；退款金额包含取消单和负数量行的绝对金额。原始行数、跳过记录和具体定义存放在数据文件 metadata 中。

## SessionStore

追加式 JSONL 是持久化记录。每个事件有 sessionId、sequence、createdAt。模型消息从事件重建，执行轨迹按相同事件展示。将文件存储替换为 SQL 实现时，AgentLoop 可以继续使用 SessionStore 接口。

## 当前限制

数据是离线快照，不连接实时企业数据源。网页接口没有鉴权；本地文件存储不支持多进程锁；API 使用非流式返回，暂不支持停止按钮。多租户隔离、权限审核、审计策略、数据库迁移和生产部署仍需单独设计。