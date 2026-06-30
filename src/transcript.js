import { createReadStream } from 'fs';
import { createInterface } from 'readline';

export async function parseTranscript(transcriptPath) {
  if (!transcriptPath) return nullResult();

  try {
    let totalInput = 0;
    let totalOutput = 0;
    let totalCacheRead = 0;
    let totalCacheCreated = 0;

    const rl = createInterface({
      input: createReadStream(transcriptPath, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });

    for await (const line of rl) {
      if (!line.trim()) continue;
      try {
        const event = JSON.parse(line);
        // Claude Code saves usage in different shapes across providers.
        // Try event.message.usage first (Anthropic shape stored under message_stop / assistant),
        // fall back to event.usage (OpenAI/DeepSeek shape), and support both field naming conventions.
        const u = event.message?.usage || event.usage;
        if (u) {
          totalInput += u.input_tokens || u.prompt_tokens || 0;
          totalOutput += u.output_tokens || u.completion_tokens || 0;
          totalCacheRead += u.cache_read_input_tokens || u.prompt_cache_hit_tokens || 0;
          totalCacheCreated += u.cache_creation_input_tokens || u.prompt_cache_miss_tokens || 0;
        }
      } catch { /* skip malformed lines */ }
    }

    const hitRate = (totalCacheRead + totalCacheCreated) > 0
      ? Math.round((totalCacheRead / (totalCacheRead + totalCacheCreated)) * 100)
      : null;

    return {
      inputTokens: totalInput > 0 ? totalInput : null,
      outputTokens: totalOutput > 0 ? totalOutput : null,
      cacheRead: totalCacheRead > 0 ? totalCacheRead : null,
      cacheCreated: totalCacheCreated > 0 ? totalCacheCreated : null,
      hitRate,
    };
  } catch {
    return nullResult();
  }
}

function nullResult() {
  return {
    inputTokens: null,
    outputTokens: null,
    cacheRead: null,
    cacheCreated: null,
    hitRate: null,
  };
}
