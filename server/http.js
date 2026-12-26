// Адрес сайта из запроса и запросы к другим сайтам с повтором и таймаутом.

function getBaseUrl(req) {
  const host = (req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const proto = isLocal ? 'http' : 'https';
  return `${proto}://${host}`;
}

async function fetchWithRetry(url, attempts = 2) {
  let lastStatus = 0;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': 'AToQcritics/2.3 (+https://store.steampowered.com)' }
      });
      lastStatus = r.status;
      if (r.ok) return { ok: true, status: r.status, response: r };
      if (r.status === 403 || r.status === 401) return { ok: false, status: r.status, response: r };
    } catch (err) {
      lastStatus = 0;
    }
    if (i < attempts - 1) await new Promise(res => setTimeout(res, 700));
  }
  return { ok: false, status: lastStatus, response: null };
}

async function fetchJsonWithTimeout(url, headers = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    clearTimeout(timer);
    return null;
  }
}

module.exports = { getBaseUrl, fetchWithRetry, fetchJsonWithTimeout };
