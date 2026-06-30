import { collectGitInfo } from './git.js';
import { getBalance } from './balance.js';
import { parseTranscript } from './transcript.js';
import truncate from 'cli-truncate';

export async function main() {
  // 1. Read stdin — timeout after 500ms if Claude Code didn't pipe data
  const sessionData = await readStdin();
  const cwd = sessionData?.workspace?.current_dir || process.cwd();
  const ctxPct = sessionData?.context_window?.used_percentage;
  const ctxUsedTokens = sessionData?.context_window?.used_tokens;
  const ctxMaxTokens = sessionData?.context_window?.max_tokens;
  // Support both snake_case (Claude Code CLI) and camelCase keys
  const transcriptPath = sessionData?.session?.transcript_path
    || sessionData?.session?.transcriptPath
    || sessionData?.transcript_path;

  // 2. Collect all data in parallel
  const mode = process.argv[2] || process.env.DS_STATUSLINE_MODE || 'multi';
  const apiKey = process.env.ANTHROPIC_API_KEY;

  const [gitInfo, transcriptStats, balanceResult] = await Promise.all([
    Promise.resolve(collectGitInfo(cwd)),
    parseTranscript(transcriptPath),
    apiKey ? getBalance(apiKey) : Promise.resolve({ balance: '', currency: '', stale: false }),
  ]);

  // 3. Format token numbers
  const fmtIn = transcriptStats.inputTokens !== null ? fmtToken(transcriptStats.inputTokens) : '-';
  const fmtOut = transcriptStats.outputTokens !== null ? fmtToken(transcriptStats.outputTokens) : '-';
  const fmtCache = transcriptStats.hitRate !== null ? `${transcriptStats.hitRate}%` : '-%';
  const fmtCacheRead = transcriptStats.cacheRead !== null ? fmtToken(transcriptStats.cacheRead) : '-';
  const modelName = transcriptStats.model || '';

  // 4. Format balance
  const balanceStr = balanceResult.balance
    ? (balanceResult.stale ? `${balanceResult.balance}⏳` : balanceResult.balance)
    : '';

  // 5. Build context detail (token count alongside percentage)
  const transcriptTotal = (transcriptStats.inputTokens !== null && transcriptStats.outputTokens !== null)
    ? transcriptStats.inputTokens + transcriptStats.outputTokens
    : null;
  const effectiveCtxTokens = ctxUsedTokens ?? transcriptTotal;
  let ctxDetail = '';
  if (effectiveCtxTokens !== null) {
    ctxDetail = fmtToken(effectiveCtxTokens);
    if (ctxMaxTokens) ctxDetail += `/${fmtToken(ctxMaxTokens)}`;
  }

  // 6. Format context
  const ctxStr = ctxPct !== undefined && ctxPct !== null ? `${ctxPct}%` : '-%';

  // 7. Build output
  let output;
  if (mode === 'single') {
    output = formatSingleLine(gitInfo, ctxStr, ctxDetail, fmtIn, fmtOut, fmtCache, balanceStr, modelName);
  } else {
    output = formatMultiLine(
      gitInfo, ctxStr, ctxDetail, fmtIn, fmtOut, fmtCache, fmtCacheRead,
      balanceStr, balanceResult.currency, ctxPct, modelName
    );
  }

  if (output) process.stdout.write(output + '\n');
}

// ─── Formatters ────────────────────────────────

function formatSingleLine(git, ctx, ctxDetail, tokIn, tokOut, cache, balance, model) {
  const parts = [
    git.repo,
    git.branch,
    git.changes,
    `| ctx:${ctx}${ctxDetail ? ` ${ctxDetail}` : ''}`,
    model && `model:${model}`,
    `tok:${tokIn}/${tokOut}`,
    `cache:${cache}`,
  ];
  if (balance) parts.push(balance);
  const line = parts.filter(Boolean).join(' ');
  const cols = process.stdout.columns || 80;
  return truncate(line, cols);
}

function formatMultiLine(git, ctx, ctxDetail, tokIn, tokOut, cache, cacheRead, balance, currency, ctxPct, model) {
  const lines = [];

  // Line 1: repo, branch, changes
  lines.push(`📂 ${git.repo}  →  ${git.branch}${git.changes ? ` (${git.changes})` : ''}`);

  // Line 2: model
  if (model) lines.push(`📋 model  ${model}`);

  // Line 3: context bar + percentage + tok detail
  const bar = ctxPct !== undefined && ctxPct !== null ? renderBar(ctxPct, 15) : '─'.repeat(15);
  const detailStr = ctxDetail ? `  ${ctxDetail}` : '';
  lines.push(`📊 ctx  ${ctx} ${bar}${detailStr}`);

  // Line 3: tokens
  lines.push(`📝 tok  ${tokIn} in  /  ${tokOut} out`);

  // Line 4: cache
  lines.push(`📦 cache hit  ${cache}  (${cacheRead} read)`);

  // Line 5: balance
  if (balance) {
    const curr = currency ? ` ${currency}` : '';
    lines.push(`💰 ${balance}${curr}`);
  }

  return lines.join('\n');
}

function renderBar(pct, length) {
  const filled = Math.round((pct / 100) * length);
  const empty = length - filled;
  return '█'.repeat(filled) + '░'.repeat(Math.max(0, empty));
}

function fmtToken(n) {
  if (n === null || n === undefined) return '-';
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`;
  return String(n);
}

// ─── Stdin Reader ──────────────────────────────

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');

    const onReadable = () => {
      let chunk;
      while ((chunk = process.stdin.read()) !== null) {
        data += chunk;
      }
    };

    const tryParse = () => {
      if (!data.trim()) return null;
      try { return JSON.parse(data); }
      catch { return null; }
    };

    const onEnd = () => {
      cleanup();
      resolve(tryParse());
    };

    const cleanup = () => {
      clearTimeout(timeout);
      process.stdin.removeListener('readable', onReadable);
      process.stdin.removeListener('end', onEnd);
    };

    const timeout = setTimeout(() => {
      cleanup();
      // If data was already buffered before end arrived, try to parse it.
      // Some runtimes (Windows) may not fire 'end' reliably within the window.
      resolve(tryParse());
    }, 500);

    process.stdin.on('readable', onReadable);
    process.stdin.on('end', onEnd);

    // If stdin is not piped (TTY), it won't 'end' — timeout resolves with null
    if (process.stdin.isTTY) {
      clearTimeout(timeout);
      resolve(null);
    }
  });
}
