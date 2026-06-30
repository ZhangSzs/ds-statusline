# ds-statusline

Claude Code 状态栏插件 — 在 Claude Code 状态栏中实时显示 DeepSeek Token 用量、缓存命中率、上下文窗口进度、Git 仓库信息和 DeepSeek 账户余额。

可在 **单行精简模式** 和 **多行详细模式** 间切换。

## 特性

| 指标 | 图标 | 说明 |
|------|------|------|
| **Git 信息** | 📂 | 仓库名称、当前分支、未暂存改动数（+N/-M） |
| **模型名称** | 📋 | 当前会话使用的模型名（如 `deepseek-chat`） |
| **上下文比例** | 📊 | 已用上下文百分比 + 进度条 + Token 数值（如 `45% ████░  3.6K/8K`） |
| **Token 用量** | 📝 | 当前会话的总输入/输出 token 数 |
| **缓存命中率** | 📦 | 缓存读取占比 + 缓存读取量（区分 Anthropic / DeepSeek 语义） |
| **DeepSeek 余额** | 💰 | API 账户可用余额（可选，需配置 API 密钥） |

## 安装

```bash
git clone https://github.com/ZhangSzs/ds-statusline.git
cd ds-statusline
npm install
npm link
```

安装后验证：

```bash
ds-statusline
# 非 Claude Code 环境会显示无会话的状态（各项指标为 -）
```

如果不想全局链接，也可以直接运行：

```bash
node bin/ds-statusline
```

### 全局安装（备选）

```bash
npm install -g .
```

## 配置

编辑 Claude Code 配置文件 `~/.claude/settings.json`：

```json
{
  "statusLine": {
    "type": "command",
    "command": "ds-statusline multi",
    "padding": 0,
    "refreshInterval": 10
  }
}
```

| 字段 | 值 | 说明 |
|------|-----|------|
| `type` | `"command"` | 固定为命令模式 |
| `command` | 见下方 | 要执行的状态栏命令 |
| `padding` | `0` | 左右留白像素 |
| `refreshInterval` | `10` | 刷新间隔（秒），建议 5–30 |

重启 Claude Code 即可看到状态栏。

### 模式选择

| 命令 | 效果 |
|------|------|
| `ds-statusline multi` | 多行详细模式（默认） |
| `ds-statusline single` | 单行精简模式 |

模式优先级：**命令行参数 > 环境变量 `DS_STATUSLINE_MODE` > 默认 `multi`**

### 环境变量配置（备选）

也可以在 `settings.json` 的 `env` 字段中设置环境变量：

```json
{
  "env": {
    "DS_STATUSLINE_MODE": "single",
    "ANTHROPIC_API_KEY": "sk-xxxxxxxxxxxxxxxx"
  }
}
```

## 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `DS_STATUSLINE_MODE` | `multi` | 显示模式：`single` 或 `multi` |
| `ANTHROPIC_API_KEY` | — | DeepSeek API 密钥（复用 Claude Code 的变量名） |

> 💡 `ANTHROPIC_API_KEY` 无需额外配置 — 如果已在 shell 或 `settings.json` 的 `env` 中设置，插件自动复用。

## 显示效果

### Multi-line 模式（默认）

```
📂 my-project  →  main (+3/-1)
📋 model  deepseek-chat
📊 ctx  45% ████████░░░░░░░  3.6K/8K
📝 tok  1.2K in  /  3.6K out
📦 cache hit  67%  (2.1K read)
💰 ¥89.50 CNY
```

各图标含义：
- **📂** — Git 仓库信息（非 Git 目录显示目录名 + `-`）
- **📋** — 会话使用的模型名称（从会话记录自动识别）
- **📊** — 上下文窗口使用率（进度条 + Token 明细）
- **📝** — Token 用量统计
- **📦** — 缓存命中率（括号内为缓存读取量）
- **💰** — DeepSeek API 余额（未配置密钥时不显示）

### Single-line 模式

```
my-project main +3/-1 | ctx:45% 3.6K/8K model:deepseek-chat tok:1.2K/3.6K cache:67% ¥89.50
```

单行模式自动适配终端宽度，超出时会进行截断。

## 数据来源

| 数据 | 来源 | 说明 |
|------|------|------|
| Git 分支 / 改动 | 本地 `git` 命令 | `git rev-parse` + `git diff --shortstat` |
| 上下文比例 / Token 上限 | Claude Code stdin JSON | `context_window.used_percentage` / `max_tokens` |
| Token 用量 / 缓存 / 模型名 | 会话记录文件 | `transcript.jsonl`，逐行解析 `usage` 字段 |
| DeepSeek 余额 | API 接口 | `api.deepseek.com/user/balance`，带 60s 缓存 |

### Token 统计细节

Transcript 解析器同时支持 **Anthropic** 和 **DeepSeek** 两种格式的用量数据，自动检测：

| 字段 | Anthropic | DeepSeek |
|------|-----------|----------|
| 输入 Token | `input_tokens` | `prompt_tokens` |
| 输出 Token | `output_tokens` | `completion_tokens` |
| 缓存读取 | `cache_read_input_tokens` | `prompt_cache_hit_tokens` |
| 缓存命中率 | `cacheRead ÷ totalInput` | `cacheRead ÷ (newInput + cacheRead)` |

DeepSeek 格式下 `prompt_tokens` 统计的是 **新建 token**（不含缓存命中），而 `prompt_cache_hit_tokens` 是独立的计数器（数值通常远大于新建 token），因此命中率计算公式与 Anthropic 不同。

## 架构

```
bin/ds-statusline        — 入口（shebang，catch 顶层错误）
src/
├── index.js             — 编排器：stdin 读取 → 并行采集 → 格式化输出
├── git.js               — Git 信息采集（execSync）
├── transcript.js        — Transcript JSONL 解析（Token + 缓存 + 模型名）
└── balance.js           — DeepSeek 余额查询（带 60s 内存缓存）
```

## 容错设计

- **非 Git 目录** → 分支显示为 `-`，改动显示为 `-`
- **无 transcript 文件** → Token 显示 `- / -`，缓存显示 `-%`
- **余额 API 超时 / 失败** → 返回上次缓存值 + `⏳` 过期标记
- **缓存过期超过 2 分钟** → 显示 `⋯` 表示数据不可用
- **stdin 超时（500ms）** → 无会话数据时指标优雅降级
- **所有数据源独立 try/catch** → 部分失败不影响整体输出

### 状态指示标记

| 标记 | 含义 |
|------|------|
| `-` | 数据不可用（非 Git 目录、无会话记录等） |
| `⋯` | 余额 API 长时间无响应（缓存过期 > 2 分钟） |
| `⏳` | 余额数据为上次缓存值（API 最近一次请求失败） |

## 开发

```bash
# 安装依赖
npm install

# 运行测试
npm test                # 等价于 node --test

# 带模拟数据测试（无需 Claude Code）
echo '{"workspace":{"current_dir":"."},"context_window":{"used_percentage":45}}' | node bin/ds-statusline

# 更完整的模拟数据
echo '{
  "workspace": {"current_dir": "/path/to/repo"},
  "context_window": {"used_percentage": 45, "used_tokens": 3600, "max_tokens": 8192},
  "session": {"transcript_path": "/path/to/transcript.jsonl"}
}' | node bin/ds-statusline multi
```

### 技术栈

- **纯 ESM** — `"type": "module"`，无 CommonJS
- **零构建** — 无需 TypeScript / Bundler，源码即运行代码
- **Node ≥ 18** — 使用原生 `fetch` API
- **picocolors** — 最小体积终端着色
- **cli-truncate** — 单行模式终宽适配截断
- **内置测试运行器** — `node --test`，无测试框架依赖

## 许可

Apache-2.0
