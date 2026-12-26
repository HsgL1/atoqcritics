// Запросы к Steam: профиль, достижения, жанры, метки, английское название.
const { STEAM_API_KEY } = require('./config');
const { fetchWithRetry } = require('./http');

async function fetchSteamProfile(steamId) {
  // 1. Try official Steam Web API GetPlayerSummaries
  if (STEAM_API_KEY) {
    const apiUrl = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(STEAM_API_KEY)}&steamids=${encodeURIComponent(steamId)}`;
    const res = await fetchWithRetry(apiUrl, 2);
    if (res.ok) {
      try {
        const data = await res.response.json();
        const p = data && data.response && data.response.players && data.response.players[0];
        if (p && p.personaname) {
          return {
            found: true,
            name: p.personaname,
            avatar: p.avatarfull || p.avatarmedium || p.avatar || '',
            profileUrl: p.profileurl || `https://steamcommunity.com/profiles/${steamId}`
          };
        }
      } catch (e) {
        console.warn('Steam summary JSON parse error:', e.message);
      }
    } else {
      console.warn('Steam GetPlayerSummaries failed with status:', res.status);
    }
  }

  // 2. Fallback to public Steam Community XML profile (works even if api.steampowered.com rate-limits)
  const xmlRes = await fetchWithRetry(`https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}/?xml=1`, 1);
  if (xmlRes.ok) {
    try {
      const xml = await xmlRes.response.text();
      const nameMatch = xml.match(/<steamID><!\[CDATA\[([\s\S]*?)\]\]><\/steamID>/i) || xml.match(/<steamID>([^<]+)<\/steamID>/i);
      const avatarMatch = xml.match(/<avatarFull><!\[CDATA\[([\s\S]*?)\]\]><\/avatarFull>/i) || xml.match(/<avatarFull>([^<]+)<\/avatarFull>/i);
      if (nameMatch && nameMatch[1].trim()) {
        return {
          found: true,
          name: nameMatch[1].trim(),
          avatar: avatarMatch ? avatarMatch[1].trim() : '',
          profileUrl: `https://steamcommunity.com/profiles/${steamId}`
        };
      }
    } catch (e) {
      console.warn('Steam XML fallback parse error:', e.message);
    }
  }

  return { found: false };
}

async function fetchSteamAchievements(steamId, appId) {
  if (!STEAM_API_KEY || !steamId || !appId) return null;
  try {
    const url = `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${encodeURIComponent(STEAM_API_KEY)}&steamid=${encodeURIComponent(steamId)}&appid=${encodeURIComponent(appId)}`;
    const res = await fetchWithRetry(url, 2);
    if (!res.ok) return null;
    const data = await res.response.json();
    const stats = data && data.playerstats;
    if (!stats || !stats.success || !Array.isArray(stats.achievements) || stats.achievements.length === 0) {
      return null;
    }
    const total = stats.achievements.length;
    const unlocked = stats.achievements.filter(a => Number(a.achieved) === 1).length;
    return { unlocked, total };
  } catch {
    return null;
  }
}

async function fetchSteamGameMetadata(appId) {
  if (!appId || appId <= 0) return { genres: [], userTags: [] };
  const genres = [];
  const userTags = [];
  const seenG = new Set();
  const seenT = new Set();

  // 1. Official Steam Russian Genres from appdetails
  try {
    const url = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(appId)}&l=russian`;
    const res = await fetchWithRetry(url, 2);
    if (res.ok) {
      const data = await res.response.json();
      const entry = data && data[String(appId)];
      if (entry && entry.success && entry.data && Array.isArray(entry.data.genres)) {
        entry.data.genres.forEach(g => {
          const clean = String(g.description || '').trim();
          if (clean && !seenG.has(clean.toLowerCase())) {
            seenG.add(clean.toLowerCase());
            genres.push(clean);
          }
        });
      }
    }
  } catch {}

  // 2. Real Steam Community User Tags ("Метки": Похожа на Dark Souls, Открытый мир, Глубокий сюжет, etc.)
  try {
    const storeRes = await fetch(`https://store.steampowered.com/app/${encodeURIComponent(appId)}/?l=russian`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        'Accept-Language': 'ru-RU,ru;q=0.9',
        'Cookie': 'birthtime=568022401; lastagecheckage=1-January-1988; wants_mature_content=1'
      }
    });
    if (storeRes.ok) {
      const html = await storeRes.text();
      const modalMatch = html.match(/InitAppTagModal\(\s*\d+\s*,\s*(\[[\s\S]*?\])\s*,/);
      if (modalMatch && modalMatch[1]) {
        try {
          const parsed = JSON.parse(modalMatch[1]);
          parsed.forEach(item => {
            const clean = String(item && item.name || '').trim();
            if (clean && !seenT.has(clean.toLowerCase()) && !seenG.has(clean.toLowerCase())) {
              seenT.add(clean.toLowerCase());
              userTags.push(clean);
            }
          });
        } catch {}
      }
      if (!userTags.length) {
        const tagRegex = /class="app_tag"[^>]*>([^<]+)<\/a>/gi;
        let m;
        while ((m = tagRegex.exec(html)) !== null) {
          const clean = String(m[1] || '').trim();
          if (clean && clean !== '+' && !seenT.has(clean.toLowerCase()) && !seenG.has(clean.toLowerCase())) {
            seenT.add(clean.toLowerCase());
            userTags.push(clean);
          }
        }
      }
    }
  } catch {}

  return { genres: genres.slice(0, 6), userTags: userTags.slice(0, 10) };
}

const steamEnInfoCache = new Map();

async function fetchSteamEnglishInfo(appId) {
  if (!appId || appId <= 0) return null;
  if (steamEnInfoCache.has(appId)) return steamEnInfoCache.get(appId);
  try {
    const r = await fetchWithRetry(`https://store.steampowered.com/api/appdetails?appids=${appId}&l=english&cc=US&filters=basic,metacritic`, 2);
    if (!r.ok) return null;
    const data = await r.response.json();
    const entry = data && data[String(appId)];
    if (!entry || !entry.success || !entry.data) return null;
    const enTitle = entry.data.name ? String(entry.data.name).trim() : null;
    const mc = entry.data.metacritic;
    const steamMc = (mc && Number.isFinite(Number(mc.score)) && Number(mc.score) > 0)
      ? { score: Math.min(100, Math.max(0, Math.round(Number(mc.score)))), url: mc.url || null }
      : null;
    const info = { enTitle, steamMc };
    steamEnInfoCache.set(appId, info);
    return info;
  } catch {
    return null;
  }
}

module.exports = { fetchSteamProfile, fetchSteamAchievements, fetchSteamGameMetadata, fetchSteamEnglishInfo };
