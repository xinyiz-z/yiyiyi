# UCI Online Retail 数据说明

## 来源和许可

Chen, D. (2015). Online Retail [Dataset]. UCI Machine Learning Repository. DOI: 10.24432/C5BW33. 数据集许可为 Creative Commons Attribution 4.0 International（CC BY 4.0）。

- 项目页：https://archive.ics.uci.edu/dataset/352/online+retail
- DOI：https://doi.org/10.24432/C5BW33
- 许可：https://creativecommons.org/licenses/by/4.0/

## 内容

UCI 页面列出 541,909 条原始交易记录，来自英国一家非门店线上零售商。原表涵盖 InvoiceNo、StockCode、Description、Quantity、InvoiceDate、UnitPrice、CustomerID 和 Country；记录时间从 2010-12-01 到 2011-12-09。

仓库中的 data/retail-analytics.json 是衍生聚合文件，不含 CustomerID，也不含逐笔交易。生成时保留按月、国家、商品的汇总，并记录跳过的无效行数。重跑脚本需要 Python 和 openpyxl；原始 zip 只放在本机 data/source/，由 .gitignore 排除。

## 计算口径

- 销售额：非取消发票中 Quantity 大于 0 的 Quantity × UnitPrice。
- 净收入：所有有效行的带符号金额；取消发票的金额记为负值。
- 退款金额：取消发票行或负数量行的金额绝对值。
- 有效订单：非取消发票中至少有一行正数量商品的唯一发票号。
- 客户数：非取消交易中的非空 CustomerID 去重计数；只保留汇总数量，不保留 ID。

数据是历史快照，退款口径是用于演示的确定性定义，不应被理解为 UCI 对会计或财务指标的官方解释。