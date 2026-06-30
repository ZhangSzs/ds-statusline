import { createReadStream, existsSync } from 'fs';
import { createInterface } from 'readline';
import { isAbsolute, resolve } from 'path';
import { platform } from 'os';

export async function parseTranscript(transcriptPath) {
  if (!transcriptPath) return nullResult();

  // Normalize path: MSYS2/Cygwin paths like /c/Users/... on Windows need
  // to be converted to C:/Users/... — otherwise Node.js resolves them
  // relative to the current drive, producing a non-existent path.
  const normalizedPath = normalizeTranscriptPath(transcriptPath);

  // Early check: if the file doesn't exist, skip without noisy stream error
  if (!existsSync(normalizedPath)) {
    process.stderr.write(`[ds-statusline] transcript not found: ${normalizedPath}\n`);
    return nullResult();
  }

  try {
    let totalInput = 0;
    let totalOutput = 0;
    let totalCacheRead = 0;
    let totalCacheCreated = 0;
    let model = null;
    // Provider cache format detection:
    //   Anthropic token shape (input_tokens / cache_read_input_tokens):
    //     - input_tokens includes cache_read_input_tokens as a subset
    //     - cache_creation_input_tokens is also part of input_tokens
    //     - hitRate = cacheRead / totalInput
    //   DeepSeek native shape (prompt_tokens / prompt_cache_hit_tokens):
    //     - prompt_tokens is NEW input only (excludes cache hits)
    //     - prompt_cache_hit_tokens is a separate counter
    //     - hitRate = cacheRead / (totalInput + cacheRead)
    // Detection is based on the actual usage field names found in the data,
    // NOT the model name — many models are served through a different API
    // layer than their native format (e.g. deepseek-v4-flash via Anthropic API).
    let isDeepSeekFormat = false;
    let formatDetected = false;

    const rl = createInterface({
      input: createReadStream(normalizedPath, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });

    for await (const line of rl) {
      if (!line.trim()) continue;
      try {
        const event = JSON.parse(line);
        // Capture model name (first occurrence — consistent across session)
        if (!model) {
          model = event.message?.model || event.model || null;
        }
        // Claude Code saves usage in different shapes across providers.
        // Try event.message.usage first (Anthropic shape stored under message_stop / assistant),
        // fall back to event.usage (OpenAI/DeepSeek shape), and support both field naming conventions.
        const u = event.message?.usage || event.usage;
        if (u) {
          totalInput += u.input_tokens || u.prompt_tokens || 0;
          totalOutput += u.output_tokens || u.completion_tokens || 0;

          // Detect cache format from actual usage fields (only once per session)
          if (!formatDetected) {
            if (u.prompt_cache_hit_tokens !== undefined) {
              isDeepSeekFormat = true;
            }
            // If prompt_cache_hit_tokens is absent, default to Anthropic format
            formatDetected = true;
          }

          if (isDeepSeekFormat) {
            // DeepSeek native: cache_hit is a separate counter
            totalCacheRead += u.prompt_cache_hit_tokens || 0;
          } else {
            // Anthropic: cache_read is a subset of input_tokens
            totalCacheRead += u.cache_read_input_tokens || 0;
            totalCacheCreated += u.cache_creation_input_tokens || 0;
          }
        }
      } catch { /* skip malformed lines */ }
    }

    // Cache hit rate — formula depends on cache semantics:
    //   Subset model (Anthropic): cacheRead ⊆ input → rate = cacheRead / totalInput
    //     - cache_read_input_tokens is counted within input_tokens
    //   Separate model (DeepSeek): cacheRead is outside input → rate = cacheRead / (input + cacheRead)
    //     - prompt_cache_hit_tokens is NOT included in prompt_tokens
    //     - OR cache_read_input_tokens exceeds input_tokens (hybrid: DeepSeek via Anthropic API)
    //   We detect the separate model by either:
    //     1. DeepSeek native field names (prompt_cache_hit_tokens present)
    //     2. totalCacheRead > totalInput (cache exceeds total input → separate counter)
    const isCacheSeparate = isDeepSeekFormat || totalCacheRead > totalInput;
    const hitRate = isCacheSeparate
      ? (totalInput + totalCacheRead) > 0
        ? Math.round((totalCacheRead / (totalInput + totalCacheRead)) * 100)
        : null
      : totalInput > 0
        ? Math.round((totalCacheRead / totalInput) * 100)
        : null;

    return {
      inputTokens: totalInput > 0 ? totalInput : null,
      outputTokens: totalOutput > 0 ? totalOutput : null,
      cacheRead: totalCacheRead > 0 ? totalCacheRead : null,
      cacheCreated: totalCacheCreated > 0 ? totalCacheCreated : null,
      hitRate,
      model,
    };
  } catch (err) {
    process.stderr.write(`[ds-statusline] transcript parse error: ${err.message}\n`);
    return nullResult();
  }
}

/**
 * Normalize a transcript path so it works on the current platform.
 *
 * On Windows, MSYS2 / Cygwin / Git Bash paths like /c/Users/... are
 * resolved by Node.js relative to the current drive (e.g. D:\c\Users\...),
 * which doesn't exist. We detect and convert these to Windows-native paths.
 */
function normalizeTranscriptPath(transcriptPath) {
  if (!transcriptPath) return transcriptPath;

  // Convert backslashes to forward slashes on Windows so regex below matches
  let p = transcriptPath;
  if (platform() === 'win32') {
    p = p.replace(/\\/g, '/');

    // Detect MSYS2/Cygwin/Git-Bash /c/Users/... style → C:/Users/...
    if (/^\/[a-zA-Z]\//.test(p)) {
      const drive = p[1].toUpperCase();
      const rest = p.slice(2);
      return `${drive}:${rest}`;
    }

    // Detect /./C:/... or /C:/... style (some tools prefix with /)
    if (/^\/[a-zA-Z]:\//.test(p)) {
      return p.slice(1);
    }
  }

  // Already absolute for the current platform — return as-is
  if (isAbsolute(p)) return p;

  // Relative path — resolve against CWD
  return resolve(p);
}

function nullResult() {
  return {
    inputTokens: null,
    outputTokens: null,
    cacheRead: null,
    cacheCreated: null,
    hitRate: null,
    model: null,
  };
}
