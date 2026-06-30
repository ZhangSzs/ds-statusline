# ds-statusline

Claude Code 状态栏插件 — 在状态栏中实时显示 DeepSeek 相关指标：

- 🪙 **Token 用量** — 当前会话的输入/输出 token 数
- 🎯 **缓存命中率** — cache read / cache created 比例
- 📊 **上下文比例** — 进度条展示已用上下文百分比
- 🌿 **Git 信息** — 仓库名、当前分支、文件改动数
- 💰 **DeepSeek 余额** — API 账户余额（可选）

## 安装

### 源码安装

```bash
git clone https://github.com/ZhangSzs/ds-statusline.git
cd ds-statusline
npm install
npm link
```

安装后验证：

```bash
ds-statusline
```

## 配置

编辑 Claude Code 配置文件 `~/.claude/settings.json`：

```json
{
  "statusLine": {
    "type": "command",
    "command": "ds-statusline single",
    "padding": 0,
    "refreshInterval": 10
  }
}
```

显示模式通过命令参数指定：`ds-statusline single` 或 `ds-statusline multi`。

重启 Claude Code 即可看到状态栏。

## 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `DS_STATUSLINE_MODE` | `multi` | 显示模式: `single` 或 `multi`（命令行参数优先级更高） |
| `ANTHROPIC_API_KEY` | — | DeepSeek API 密钥（用于查询余额） |

无需额外配置 — `ANTHROPIC_API_KEY` 直接复用 Claude Code 已有的环境变量。

> 提示：也可以在 `~/.claude/settings.json` 的 `env` 字段中设置环境变量：
> ```json
> {
>   "env": {
>     "DS_STATUSLINE_MODE": "single"
>   }
> }
> ```
> 但推荐使用命令参数方式，更加直观。

## 显示效果

### Multi-line 模式（默认）

```
📂 my-project  →  main (+3/-1)
ctx  45% ████████░░░░░░░
tok  1.2K in  /  3.6K out
cache hit  67%  (2.1K read)
💰 ¥89.50 CNY
```

### Single-line 模式

```
my-project main +3/-1 | ctx:45% tok:1.2K/3.6K cache:67% ¥89.50
```

## 数据来源

| 数据 | 来源 |
|------|------|
| Git 分支/改动 | 本地 `git` 命令 |
| 上下文比例 | Claude Code 会话数据 (stdin JSON) |
| Token 用量/缓存 | 会话记录 (transcript JSONL) |
| DeepSeek 余额 | `api.deepseek.com/user/balance` |

## 容错设计

- **非 Git 目录** → 分支显示为 `-`
- **无会话记录** → Token 显示 `- / -`
- **余额 API 超时** → 返回上次缓存值 + `⏳` 标记
- **所有模块独立 try/catch** → 部分数据源失败不影响整体输出

## 开发

```bash
npm test              # 运行测试（node --test）
node bin/ds-statusline  # 直接运行测试

# 使用模拟数据测试
echo '{"workspace":{"current_dir":"."},"context_window":{"used_percentage":45}}' | node bin/ds-statusline
```

## 许可

Apache-2.0
