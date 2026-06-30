# ds-statusline

Claude Code 状态栏插件 — 显示 DeepSeek Token 用量、缓存命中率、上下文比例、Git 分支/改动和账户余额。

## 安装

```bash
git clone <this-repo>
cd ds-statusline
npm install
chmod +x bin/ds-statusline
npm link
```

## 配置

编辑 `~/.claude/settings.json`：

```json
{
  "statusLine": {
    "type": "command",
    "command": "ds-statusline",
    "padding": 0,
    "refreshInterval": 10
  }
}
```

### 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `DS_STATUSLINE_MODE` | `multi` | 显示模式: `single` 或 `multi` |
| `ANTHROPIC_API_KEY` | — | DeepSeek API 密钥（用于查询余额） |

直接复用你已有的 `ANTHROPIC_API_KEY` 配置，无需额外设置。

## 显示效果

**Multi-line 模式（默认）：**
```
📂 deepseek-balance-for-cc  →  main (+3/-1)
ctx  45% ████████░░░░░░░
tok  1.2K in  /  3.6K out
cache hit  67%  (2.1K read)
💰 ¥89.50 CNY
```

**Single-line 模式：**
```
deepseek-balance-for-cc main +3/-1 | ctx:45% tok:1.2K/3.6K cache:67% ¥89.50
```

### 切换模式

```json
// ~/.claude/settings.json 中添加：
"env": {
  "DS_STATUSLINE_MODE": "single"
}
```

## 数据来源

| 数据 | 来源 |
|------|------|
| Git 分支/改动 | 本地 `git` 命令 |
| 上下文比例 | Claude Code 会话数据 (stdin JSON) |
| Token 用量/缓存 | 会话记录 (transcript JSONL) |
| DeepSeek 余额 | `api.deepseek.com/user/balance` |

## 错误处理

- 非 Git 目录 → 分支显示 `-`
- 无会话记录 → Token 显示 `-/-`
- API 超时 → 返回上次缓存值 + `⏳` 标记
- 所有模块独立 try/catch，不会整体崩溃

## 开发

```bash
node --test     # 运行测试
npm link        # 链接到全局
```
