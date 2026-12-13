# 更新日志

## 未发布

- Codex 压缩完成后会立即报告完成状态，即使当前任务还在继续。（[3bccf0b7](https://github.com/anywhere-labs/anywhere-agent-protocol/commit/3bccf0b7bc854bfc1db3a339ad6c70cff23cf1d2)）
- Codex 支持非阻塞提问，任务完成或重新打开对话后仍可补答。已处理的提问可以通过宿主保存的记录去重。（[476d0b4d](https://github.com/anywhere-labs/anywhere-agent-protocol/commit/476d0b4d139999b854d48ff8d0b0e180a731a381)）
- ACP、Antigravity、Claude Code 和 Codex 可以显示表单与外部授权请求，并在授权完成后关闭提示。（[#2](https://github.com/anywhere-labs/anywhere-agent-protocol/pull/2)）
- Antigravity 历史对话打开更快，宿主可以为新对话选择 CLI 或桌面端的数据目录。（[#3](https://github.com/anywhere-labs/anywhere-agent-protocol/pull/3)、[#4](https://github.com/anywhere-labs/anywhere-agent-protocol/pull/4)）
- 客户端可以按需加载命令、单独订阅槽位摘要，并在清单里区分失败和跳过的步骤。（[#5](https://github.com/anywhere-labs/anywhere-agent-protocol/pull/5)、[#6](https://github.com/anywhere-labs/anywhere-agent-protocol/pull/6)）
- 只读查看 Codex 历史对话时，侧边栏会保留原有的活跃时间排序。（[#7](https://github.com/anywhere-labs/anywhere-agent-protocol/pull/7)）
