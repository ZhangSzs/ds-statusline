let cachedBalance = null;
let cachedCurrency = '';
let cachedAvailable = false;
let lastFetchTime = 0;
const CACHE_TTL = 60_000; // 60 seconds

export async function getBalance(apiKey) {
  const now = Date.now();

  // Return cached balance if still fresh
  if (cachedBalance !== null && now - lastFetchTime < CACHE_TTL) {
    return { balance: cachedBalance, currency: cachedCurrency, available: cachedAvailable, stale: false };
  }

  // If cache exists but expired, fetch in background, return stale for this call
  if (cachedBalance !== null) {
    fetchBalance(apiKey).then(r => {
      cachedBalance = r.balance;
      cachedCurrency = r.currency;
      cachedAvailable = r.available;
      lastFetchTime = Date.now();
    }).catch(() => { /* keep old cache */ });
    return { balance: cachedBalance, currency: cachedCurrency, available: cachedAvailable, stale: true };
  }

  // No cache — fetch synchronously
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
  const resp = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Accept': 'application/json',
    },
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  const info = data.balance_infos?.[0];
  return {
    balance: info?.total_balance ?? '0.00',
    currency: info?.currency ?? '',
    available: data.is_available ?? false,
  };
}
