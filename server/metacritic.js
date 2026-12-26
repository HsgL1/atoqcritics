// Оценка Metacritic: через RAWG, со страницы Metacritic или из Steam.
const { RAWG_API_KEY } = require('./config');
const { fetchJsonWithTimeout } = require('./http');
const {
  cleanGameQueryTitle,
  pickBestTitleCandidate,
  slugifyGameTitle,
  isMcUrlMatchingTitle
} = require('./titles');

function isTargetMcPlatform(entry) {
  const p = entry && entry.platform;
  const text = `${p?.slug || ''} ${p?.name || ''} ${entry?.url || ''}`.toLowerCase();
  return text.includes('pc')
    || text.includes('playstation')
    || /ps[1-5]/.test(text)
    || text.includes('xbox');
}

function toMetacriticPlatformSlug(platformObj, rawUrl) {
  const txt = `${platformObj?.slug || ''} ${platformObj?.name || ''} ${rawUrl || ''}`.toLowerCase();
  if (txt.includes('playstation5') || txt.includes('playstation-5') || txt.includes('playstation 5') || /ps5/.test(txt)) return 'playstation-5';
  if (txt.includes('playstation4') || txt.includes('playstation-4') || txt.includes('playstation 4') || /ps4/.test(txt)) return 'playstation-4';
  if (txt.includes('playstation3') || txt.includes('playstation-3') || txt.includes('playstation 3') || /ps3/.test(txt)) return 'playstation-3';
  if (txt.includes('playstation2') || txt.includes('playstation-2') || txt.includes('playstation 2') || /ps2/.test(txt)) return 'playstation-2';
  if (txt.includes('xbox-series') || txt.includes('xbox series')) return 'xbox-series-x';
  if (txt.includes('xbox-one') || txt.includes('xbox one')) return 'xbox-one';
  if (txt.includes('xbox360') || txt.includes('xbox-360') || txt.includes('xbox 360')) return 'xbox-360';
  if (txt.includes('pc')) return 'pc';
  return null;
}

async function fetchMetacriticPlatformReviewCount(gameSlug, platformSlug, fallbackUrl) {
  const urls = [];
  if (gameSlug && platformSlug) {
    urls.push(`https://www.metacritic.com/game/${gameSlug}/critic-reviews/?platform=${platformSlug}`);
  }
  if (fallbackUrl && !urls.includes(fallbackUrl)) urls.push(fallbackUrl);

  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml'
        }
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const html = await res.text();

      // 1. Check explicit "Based on N Critic Reviews" or critic-reviews page count
      const basedMatch = html.match(/Based on\s+(\d{1,4})\s+Critic Reviews?/i)
        || html.match(/"reviewCount"\s*:\s*(\d{1,4})/i)
        || html.match(/"totalResults"\s*:\s*(\d{1,4})/i);
      if (basedMatch) {
        const cnt = Number(basedMatch[1]);
        if (Number.isFinite(cnt) && cnt > 0 && cnt < 5000) return cnt;
      }

      // 2. Fallback: JSON-LD aggregateRating.reviewCount
      const ldMatches = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
      for (const block of ldMatches) {
        const inner = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
        try {
          const obj = JSON.parse(inner);
          const ar = obj && obj.aggregateRating;
          const cnt = Number(ar && (ar.reviewCount || ar.ratingCount));
          if (Number.isFinite(cnt) && cnt > 0 && cnt < 5000) return Math.round(cnt);
        } catch {}
      }
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchMetacriticFromRawg(gameTitle) {
  if (!RAWG_API_KEY) return null;
  const cleanQuery = cleanGameQueryTitle(gameTitle);
  if (cleanQuery.length < 2) return null;

  const url = `https://api.rawg.io/api/games?key=${encodeURIComponent(RAWG_API_KEY)}&search=${encodeURIComponent(cleanQuery)}&search_precise=true&page_size=8`;
  const data = await fetchJsonWithTimeout(url, { 'User-Agent': 'AToQcritics/1.0' }, 5000);
  const results = data && Array.isArray(data.results) ? data.results : [];
  if (!results.length) return null;

  const best = pickBestTitleCandidate(gameTitle, results, x => x.name, x => Number(x.metacritic) > 0);
  if (!best || !best.id) return null;

  const detail = await fetchJsonWithTimeout(
    `https://api.rawg.io/api/games/${best.id}?key=${encodeURIComponent(RAWG_API_KEY)}`,
    { 'User-Agent': 'AToQcritics/1.0' },
    5000
  );

  const gameSlug = slugifyGameTitle((detail && detail.name) || best.name || cleanQuery);
  const mcPlatforms = Array.isArray(detail && detail.metacritic_platforms) ? detail.metacritic_platforms : [];
  const targetPlatforms = mcPlatforms
    .filter(isTargetMcPlatform)
    .map(x => ({
      score: Number(x.metascore),
      url: x.url || '',
      mcPlat: toMetacriticPlatformSlug(x.platform, x.url)
    }))
    .filter(x => Number.isFinite(x.score) && x.score > 0 && x.score <= 100);

  let finalScore = null;
  if (targetPlatforms.length === 1) {
    finalScore = Math.round(targetPlatforms[0].score);
  } else if (targetPlatforms.length > 1) {
    // Fetch real critic review count for each platform using modern Metacritic ?platform= URL
    const enriched = await Promise.all(targetPlatforms.slice(0, 5).map(async tp => {
      const cnt = await fetchMetacriticPlatformReviewCount(gameSlug, tp.mcPlat, tp.url);
      return { score: tp.score, count: cnt, mcPlat: tp.mcPlat };
    }));
    const withCounts = enriched.filter(x => Number.isFinite(x.count) && x.count > 0);
    // Verify we didn't accidentally get the exact same lead-page count for all platforms due to redirect
    const distinctCounts = new Set(withCounts.map(x => x.count));
    if (withCounts.length >= 2 && (distinctCounts.size > 1 || withCounts.length === targetPlatforms.length)) {
      const totalWeight = withCounts.reduce((acc, x) => acc + x.count, 0);
      const weightedSum = withCounts.reduce((acc, x) => acc + (x.score * x.count), 0);
      finalScore = Math.round(weightedSum / totalWeight);
    } else if (withCounts.length === 1) {
      const fallbackW = Math.max(4, Math.min(15, Math.round(withCounts[0].count * 0.15)));
      const totalWeight = enriched.reduce((acc, x) => acc + (x.count || fallbackW), 0);
      const weightedSum = enriched.reduce((acc, x) => acc + (x.score * (x.count || fallbackW)), 0);
      finalScore = Math.round(weightedSum / totalWeight);
    } else {
      // If Metacritic HTML blocked reviewCount, prefer RAWG/Metacritic overall lead score (weighted by Metacritic) over naive 50/50 split!
      const rawgOverall = Number((detail && detail.metacritic) || best.metacritic);
      if (Number.isFinite(rawgOverall) && rawgOverall > 0 && rawgOverall <= 100) {
        finalScore = Math.round(rawgOverall);
      } else {
        finalScore = Math.round(targetPlatforms.reduce((a, b) => a + b.score, 0) / targetPlatforms.length);
      }
    }
  } else {
    const fallbackAll = mcPlatforms
      .map(x => Number(x.metascore))
      .filter(n => Number.isFinite(n) && n > 0 && n <= 100);
    if (fallbackAll.length > 0) {
      finalScore = Math.round(fallbackAll.reduce((a, b) => a + b, 0) / fallbackAll.length);
    } else {
      const overall = Number((detail && detail.metacritic) || best.metacritic);
      if (Number.isFinite(overall) && overall > 0 && overall <= 100) {
        finalScore = Math.round(overall);
      }
    }
  }

  if (finalScore === null) return null;
  const rawMcUrl = (detail && detail.metacritic_url) || '';
  const mcUrl = (rawMcUrl && isMcUrlMatchingTitle(rawMcUrl, gameTitle))
    ? rawMcUrl
    : (gameSlug ? `https://www.metacritic.com/game/${gameSlug}/` : null);
  return {
    score: Math.min(100, Math.max(0, finalScore)),
    url: mcUrl
  };
}

async function fetchMetacriticFromWebJsonLd(gameTitle) {
  const fullSlug = slugifyGameTitle(gameTitle);
  const cleanSlug = slugifyGameTitle(cleanGameQueryTitle(gameTitle));
  const candidates = Array.from(new Set([
    fullSlug,
    cleanSlug
  ].filter(s => s && s.length >= 2)));

  for (const slug of candidates) {
    const url = `https://www.metacritic.com/game/${slug}/`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml'
        }
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const html = await res.text();
      const ldMatches = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
      for (const block of ldMatches) {
        const inner = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
        try {
          const obj = JSON.parse(inner);
          const ar = obj && obj.aggregateRating;
          const val = ar && Number(ar.ratingValue);
          if (Number.isFinite(val) && val > 0 && val <= 100) {
            return { score: Math.round(val), url };
          }
        } catch {}
      }
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchMetacriticBest(lookupTitle, steamMcFallback = null) {
  // Primary: RAWG multi-platform arithmetic mean (PC + PlayStation + Xbox)
  const fromRawg = await fetchMetacriticFromRawg(lookupTitle);
  if (fromRawg) return fromRawg;
  // Secondary: Metacritic web JSON-LD (catches Sony PC ports & newer releases missing in RAWG like TLOU Part I)
  const fromWeb = await fetchMetacriticFromWebJsonLd(lookupTitle);
  if (fromWeb) return fromWeb;
  // Tertiary: Steam PC Metacritic
  return steamMcFallback || null;
}

module.exports = { fetchMetacriticBest };
