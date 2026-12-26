// Сравнение названий игр: та ли это игра на другом сайте.

function normalizeTitleForMatch(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .trim();
}

function slugifyGameTitle(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/[™®©']/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function cleanGameQueryTitle(t) {
  return String(t || '')
    .replace(/[™®©]/g, '')
    .replace(/ver\.?\s*\d[\d.]*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleTokens(t) {
  return cleanGameQueryTitle(t)
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w && w !== 'the' && w !== 'a' && w !== 'an' && w !== 'of');
}

function scoreTitleMatch(queryTitle, candidateTitle) {
  const nq = normalizeTitleForMatch(queryTitle);
  const nc = normalizeTitleForMatch(candidateTitle);
  if (!nq || !nc) return 0;
  if (nq === nc) return 1.0;

  const cq = normalizeTitleForMatch(cleanGameQueryTitle(queryTitle));
  const cc = normalizeTitleForMatch(cleanGameQueryTitle(candidateTitle));
  if (cq && cq === cc) return 0.98;

  // Hard guard against sequel/part/subtitle mismatches (e.g. Part I vs Part II, NieR vs NieR Replicant)
  const qToks = titleTokens(queryTitle);
  const cToks = titleTokens(candidateTitle);
  if (!qToks.length || !cToks.length) return 0;

  // Reject when candidate is a bare 1-word franchise root while query has a specific subtitle (e.g. "NieR" vs "NieR Replicant")
  if (cToks.length === 1 && qToks.length >= 2) return 0.25;
  if (qToks.length === 1 && cToks.length >= 2) return 0.35;

  // Guard Roman/numeric part identifiers (part i vs part ii, 1 vs 2 vs 3)
  const partNum = toks => {
    for (let i = 0; i < toks.length; i++) {
      if (['i', 'ii', 'iii', 'iv', 'v', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].includes(toks[i])) {
        const map = { i: '1', ii: '2', iii: '3', iv: '4', v: '5' };
        return map[toks[i]] || toks[i];
      }
    }
    return null;
  };
  const qp = partNum(qToks);
  const cp = partNum(cToks);
  if (qp && cp && qp !== cp) return 0.1;

  // Guard key distinguishing words (remake/remastered/replicant/automata)
  const distinctKeys = ['replicant', 'automata', 'remastered', 'remake', 'royal', 'golden', 'reload', 'requiem'];
  for (const dk of distinctKeys) {
    if (qToks.includes(dk) !== cToks.includes(dk)) {
      // Allow "remastered" mismatch with slight penalty only if rest matches strongly, but strictly separate replicant/automata/requiem
      if (['replicant', 'automata', 'requiem'].includes(dk)) return 0.1;
    }
  }

  const qSet = new Set(qToks);
  const cSet = new Set(cToks);
  let inter = 0;
  for (const w of qSet) if (cSet.has(w)) inter++;
  const dice = (2 * inter) / (qSet.size + cSet.size);
  return dice;
}

function pickBestTitleCandidate(queryTitle, list, getName, hasScoreFn) {
  if (!Array.isArray(list) || !list.length) return null;
  let best = null;
  let bestScore = 0;
  for (const item of list) {
    const name = getName(item);
    let sc = scoreTitleMatch(queryTitle, name);
    // Slight preference for entries that actually have a score when tie-breaking very close matches
    if (sc >= 0.78 && hasScoreFn && hasScoreFn(item)) sc += 0.03;
    if (sc > bestScore) {
      bestScore = sc;
      best = item;
    }
  }
  return bestScore >= 0.72 ? best : null;
}

function extractSlugFromMcUrl(url) {
  const m = String(url || '').match(/metacritic\.com\/game\/(?:(?:pc|playstation-[1-5]|xbox(?:-[a-z0-9]+)?|switch|wii-u|3ds|ios)\/)?([^/?#]+)/i);
  return m ? m[1].replace(/-/g, ' ') : '';
}

function isMcUrlMatchingTitle(url, title) {
  if (!url) return false;
  const slugWords = extractSlugFromMcUrl(url);
  if (!slugWords) return true;
  return scoreTitleMatch(title, slugWords) >= 0.72;
}

module.exports = { slugifyGameTitle, cleanGameQueryTitle, pickBestTitleCandidate, isMcUrlMatchingTitle };
