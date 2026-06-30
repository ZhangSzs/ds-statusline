let cachedBalance = null;
let cachedCurrency = '';
let cachedAvailable = false;
let lastFetchTime = 0;
let pendingFetch = null;  // dedup concurrent fetches
const CACHE_TTL = 60_000; // 60 seconds
const REQUEST_TIMEOUT = 10_000; // 10 seconds
const STALE_GRACE = 120_000; // return stale data for up to 2 min after failures

export async function getBalance(apiKey) {
  const now = Date.now();

  // Return cached balance if still fresh
  if (cachedBalance !== null && now - lastFetchTime < CACHE_TTL) {
    return { balance: cachedBalance, currency: cachedCurrency, available: cachedAvailable, stale: false };
  }

  // If cache exists but expired, fetch in background, return stale for this call
  if (cachedBalance !== null) {
    // Dedup: only one background fetch at a time
    if (!pendingFetch) {
      pendingFetch = fetchBalance(apiKey)
        .then(r => {
          cachedBalance = r.balance;
          cachedCurrency = r.currency;
          cachedAvailable = r.available;
          lastFetchTime = Date.now();
        })
        .catch(() => {
          // Update lastFetchTime even on failure to prevent request flooding.
          // Stale data will be returned for up to STALE_GRACE ms.
          lastFetchTime = Date.now();
        })
        .finally(() => { pendingFetch = null; });
    }
    // If stale for too long (STALE_GRACE exceeded), return error indicator
    if (now - lastFetchTime > STALE_GRACE) {
      return { balance: '⋯', currency: '', available: false, stale: false };
    }
    return { balance: cachedBalance, currency: cachedCurrency, available: cachedAvailable, stale: true };
  }

  // No cache — fetch synchronously (with timeout)
  try {
    const result = await fetchBalance(apiKey);
    cachedBalance = result.balance;
    cachedCurrency = result.currency;
    cachedAvailable = result.available;
    lastFetchTime = now;
    return { ...result, stale: false };
  } catch {
    return { balance: '⋯', currency: '', available: false, stale: false };
  }
}

async function fetchBalance(apiKey) {
  const url = new URL('https://api.deepseek.com/user/balance');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const resp = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Accept': 'application/json',
      },
      signal: controller.signal,
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const info = data.balance_infos?.[0];
    return {
      balance: info?.total_balance ?? '0.00',
      currency: info?.currency ?? '',
      available: data.is_available ?? false,
    };
  } finally {
    clearTimeout(timeout);
  }
}
