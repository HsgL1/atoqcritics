// Ещё не вышедшие игры Steam: самые ожидаемые, поиск и точные или примерные даты выхода.
const STEAM_API = 'https://api.steampowered.com';
const CONTEXT = { language: 'russian', country_code: 'KZ', steam_realm: 1 };
const DATA = { include_release: true, include_assets: true };
const GAME = 0;
const DLC = 4;
// Поиск Steam разбивает выдачу по 25 игр на страницу и игнорирует меньший count.
const PAGE_SIZE = 25;
const POPULAR_TTL_MS = 60 * 60 * 1000;
const SEARCH_TTL_MS = 10 * 60 * 1000;
const RETRY_AFTER_MS = 5 * 60 * 1000;
const MAX_CACHED = 200;

async function askSteam(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'AToQcritics/2.3 (+https://store.steampowered.com)' }
  });
  if (!res.ok) throw new Error('Steam ответил ' + res.status);
  return res.json();
}

const steamApi = (method, input) => askSteam(`${STEAM_API}/${method}/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`);

// Для примерной даты Steam отдаёт последний день срока по своему, тихоокеанскому времени.
const pacificDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' });

// Из ответа Steam: { kind, at, period }. Примерная дата никогда не превращается в день.
function readRelease(release) {
  const at = Number(release && release.steam_release_date) * 1000 || 0;
  const [year, month] = at ? pacificDate.format(at).split('-') : [];
  switch (release && release.coming_soon_display) {
    case 'date_full': if (at) return { kind: 'day', at, period: null }; break;
    case 'date_month': if (at) return { kind: 'month', at: null, period: `${year}-${month}` }; break;
    case 'date_quarter': if (at) return { kind: 'quarter', at: null, period: `${year}-Q${Math.ceil(Number(month) / 3)}` }; break;
    case 'date_year': if (at) return { kind: 'year', at: null, period: year }; break;
    case 'text_comingsoon': return { kind: 'soon', at: null, period: null };
  }
  if (at && release && !release.is_coming_soon) return { kind: 'day', at, period: null };
  return { kind: 'tba', at: null, period: null };
}

function readItem(item) {
  if (!item || item.success !== 1 || !item.visible || !item.appid || !item.name) return null;
  const assets = item.assets || {};
  const file = assets.header || assets.main_capsule;
  const release = item.release || {};
  return {
    appId: Number(item.appid),
    type: Number(item.type) || 0,
    isDlc: Number(item.type) === DLC,
    title: String(item.name).trim().slice(0, 150),
    img: file && assets.asset_url_format
      ? 'https://shared.fastly.steamstatic.com/store_item_assets/' + assets.asset_url_format.replace('${FILENAME}', file)
      : '',
    release: readRelease(release),
    released: Boolean(item.release) && !release.is_coming_soon
  };
}

// Сведения об играх по их номерам. Чего Steam не показывает, того в ответе нет.
async function fetchSteamGames(appIds) {
  const data = await steamApi('IStoreBrowseService/GetItems', {
    ids: appIds.map(appid => ({ appid })), context: CONTEXT, data_request: DATA
  });
  const items = data && data.response && data.response.store_items;
  if (!Array.isArray(items)) throw new Error('Steam прислал непонятный ответ');
  return items.map(readItem).filter(Boolean);
}

const isWaitable = g => g && !g.released && (g.type === GAME || g.type === DLC);
const forPicker = ({ appId, title, img, isDlc, release }) => ({ appId, title, img, isDlc, release });

const cache = new Map();
async function remember(key, ttl, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < ttl) return hit.data;
  try {
    const data = await load();
    cache.delete(key);
    cache.set(key, { ts: Date.now(), data });
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value);
    return data;
  } catch (err) {
    // Steam молчит: прежний список послужит ещё немного, чтобы не ждать ответа при каждом заходе
    if (hit) {
      hit.ts = Date.now() - ttl + RETRY_AFTER_MS;
      return hit.data;
    }
    throw err;
  }
}

// Список «самое ожидаемое» самого магазина: он упорядочен по спискам желаемого, но без дат,
// поэтому даты и картинки берутся вторым запросом.
function popularUpcoming(page) {
  return remember(`popular:${page}`, POPULAR_TTL_MS, async () => {
    const start = (page - 1) * PAGE_SIZE;
    const list = await askSteam(`https://store.steampowered.com/search/results/?query&start=${start}&count=${PAGE_SIZE}&dynamic_data=&filter=popularwishlist&category1=998&l=russian&cc=KZ&json=1`);
    if (!list || !Array.isArray(list.items)) throw new Error('Steam прислал непонятный список');
    const ids = [...new Set(list.items.map(i => Number((String(i.logo || '').match(/\/apps\/(\d+)\//) || [])[1])).filter(Boolean))];
    const games = ids.length ? await fetchSteamGames(ids) : [];
    const byId = new Map(games.map(g => [g.appId, g]));
    return {
      games: ids.map(id => byId.get(id)).filter(isWaitable).map(forPicker),
      page,
      hasMore: list.items.length >= PAGE_SIZE
    };
  });
}

function searchUpcoming(term) {
  return remember(`search:${term.toLowerCase()}`, SEARCH_TTL_MS, async () => {
    const data = await steamApi('IStoreQueryService/SearchSuggestions', {
      search_term: term, max_results: 30, filters: { coming_soon_only: true }, context: CONTEXT, data_request: DATA
    });
    if (!data || !data.response) throw new Error('Steam прислал непонятный ответ');
    return {
      games: (data.response.store_items || []).map(readItem).filter(isWaitable).slice(0, PAGE_SIZE).map(forPicker),
      page: 1,
      hasMore: false
    };
  });
}

module.exports = { fetchSteamGames, popularUpcoming, searchUpcoming };
