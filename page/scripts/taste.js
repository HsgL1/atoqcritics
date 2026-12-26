    // ==================== TASTE MATCH ====================
    const TASTE_MIN_COMMON = 3;
    let tasteOpen = false;

    const reviewGameKey = r => r.appId > 0 ? `steam_${r.appId}` : `custom_${String(r.gameTitle || '').trim().toLowerCase()}`;
    const average = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
    const pluralRu = (n, one, few, many) => {
      const d = Math.abs(n) % 100, u = d % 10;
      if (d > 10 && d < 20) return many;
      return u === 1 ? one : (u >= 2 && u <= 4 ? few : many);
    };
    const reviewCover = r => r.gameImg || (r.appId > 0 ? `/api/steam/cover/${r.appId}` : makeFallbackCover(r.gameTitle));

    // Two people match by 100% when they give their common games equal scores;
    // every point of the average difference takes 2% away.
    function compareTaste(meId, otherId, source = reviews) {
      const mine = new Map(source.filter(r => r.userId === meId).map(r => [reviewGameKey(r), r]));
      const pairs = source
        .filter(r => r.userId === otherId && mine.has(reviewGameKey(r)))
        .map(r => {
          const m = mine.get(reviewGameKey(r));
          return { mine: m, other: r, diff: Math.abs(m.total - r.total) };
        });
      const pct = pairs.length ? Math.max(0, Math.round(100 - 2 * average(pairs.map(p => p.diff)))) : 0;
      const criteria = CRITERIA.map(c => {
        const both = pairs.filter(p => !(c.key === 'narrative' && (p.mine.noNarrative || p.other.noNarrative)));
        const on20 = r => Number(r.scores[c.key] || 0) * (r.noNarrative ? 20 / 25 : 1);
        return { ...c, count: both.length, mine: average(both.map(p => on20(p.mine))), other: average(both.map(p => on20(p.other))) };
      }).filter(c => c.count);
      return { pairs, pct, enough: pairs.length >= TASTE_MIN_COMMON, criteria };
    }

    function tasteColor(pct) {
      return pct >= 80 ? '#d9ff00' : pct >= 65 ? '#38e8b0' : pct >= 45 ? '#fbbf24' : '#fb7185';
    }

    function tasteLabel(pct) {
      return pct >= 90 ? 'Почти один вкус' : pct >= 80 ? 'Очень похожие вкусы' : pct >= 65 ? 'Во многом сходитесь' : pct >= 45 ? 'Есть о чём поспорить' : 'Совсем разные вкусы';
    }

    function renderTasteRing(pct) {
      const c = tasteColor(pct);
      return `<div class="w-[84px] h-[84px] rounded-full grid place-items-center shrink-0" style="background:conic-gradient(${c} ${pct * 3.6}deg, rgba(255,255,255,0.10) 0deg);"><div class="w-[68px] h-[68px] rounded-full bg-[#0e1420] grid place-items-center text-xl font-black tabular-nums" style="color:${c}">${pct}%</div></div>`;
    }

    function renderScoreChip(total) {
      return `<span class="min-w-[38px] text-center px-2 py-1 rounded-xl font-black text-xs text-[#090c12] tabular-nums shrink-0" style="background:${scoreMeta(total).bg};">${total}</span>`;
    }

    function renderTastePair(p) {
      return `
        <div class="rounded-2xl bg-white/[0.04] p-2.5 flex items-center gap-3">
          <img src="${esc(reviewCover(p.other))}" data-appid="${p.other.appId}" loading="lazy" onerror="handleCoverError(this)" alt="${esc(p.other.gameTitle)}" class="w-16 h-9 rounded-lg object-cover bg-[#121a27] shrink-0" />
          <span class="flex-1 min-w-0 text-sm font-semibold truncate">${esc(p.other.gameTitle)}</span>
          ${renderScoreChip(p.mine.total)}${renderScoreChip(p.other.total)}
        </div>`;
    }

    function renderTasteWithOther(u) {
      const t = compareTaste(currentUser.steam_id, u.steam_id);
      const name = esc(u.name);
      if (!t.enough) {
        const need = TASTE_MIN_COMMON - t.pairs.length;
        return `<div class="text-sm text-slate-300"><span class="font-bold text-white">Совпадение вкусов</span> появится, когда вы оба оцените ещё ${need} ${pluralRu(need, 'общую игру', 'общие игры', 'общих игр')}.</div>`;
      }
      const byDiff = [...t.pairs].sort((a, b) => a.diff - b.diff || b.other.total - a.other.total);
      const agreed = byDiff.slice(0, 3);
      const argued = byDiff.slice(3).filter(p => p.diff > 0).reverse().slice(0, 3);
      const inMyLists = new Set(userGameLists.filter(x => x.userId === currentUser.steam_id)
        .map(x => reviewGameKey(x)));
      const advice = reviews
        .filter(r => r.userId === u.steam_id && r.total >= 85 && !hasUserReviewedGame(r.appId, r.gameTitle) && !inMyLists.has(reviewGameKey(r)))
        .sort((a, b) => b.total - a.total).slice(0, 3);
      const legend = `<div class="flex items-center gap-3 text-[11px] text-slate-400 pr-2.5"><span class="flex-1"></span><span class="min-w-[38px] text-center">Вы</span><span class="min-w-[38px] max-w-[60px] truncate text-center">${name}</span></div>`;
      const details = !tasteOpen ? '' : `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="space-y-2">
            <div class="text-sm font-bold text-[#d9ff00]">Здесь вы сошлись</div>${legend}
            ${agreed.map(renderTastePair).join('')}
          </div>
          ${argued.length ? `<div class="space-y-2">
            <div class="text-sm font-bold text-rose-400">Здесь разошлись</div>${legend}
            ${argued.map(renderTastePair).join('')}
          </div>` : ''}
          <div class="space-y-2.5">
            <div class="text-sm font-bold text-[#7ccaf8]">Средние оценки по критериям, из 20</div>
            ${t.criteria.map(c => `
              <div class="space-y-1">
                <div class="flex justify-between text-xs"><span class="text-slate-300">${c.label}</span><span class="tabular-nums"><span class="font-bold text-white">${c.mine.toFixed(1).replace('.', ',')}</span> <span class="text-slate-500">и</span> <span class="font-bold text-[#7ccaf8]">${c.other.toFixed(1).replace('.', ',')}</span></span></div>
                <div class="h-1.5 rounded-full bg-white/[0.07] overflow-hidden"><div class="h-full rounded-full bg-white/80" style="width:${Math.min(100, c.mine * 5)}%"></div></div>
                <div class="h-1.5 rounded-full bg-white/[0.07] overflow-hidden"><div class="h-full rounded-full bg-[#66c0f4]" style="width:${Math.min(100, c.other * 5)}%"></div></div>
              </div>`).join('')}
            <div class="flex gap-4 text-[11px] text-slate-400"><span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-white/80"></span>Вы</span><span class="flex items-center gap-1.5 min-w-0"><span class="w-2 h-2 rounded-full bg-[#66c0f4] shrink-0"></span><span class="truncate">${name}</span></span></div>
          </div>
          ${advice.length ? `<div class="space-y-2">
            <div class="text-sm font-bold text-white">${name} ставит высоко, а вы ещё не оценили</div>
            ${advice.map(r => `
              <div class="rounded-2xl bg-white/[0.04] p-2.5 flex items-center gap-3">
                <img src="${esc(reviewCover(r))}" data-appid="${r.appId}" loading="lazy" onerror="handleCoverError(this)" alt="${esc(r.gameTitle)}" class="w-16 h-9 rounded-lg object-cover bg-[#121a27] shrink-0" />
                <span class="flex-1 min-w-0 text-sm font-semibold truncate">${esc(r.gameTitle)}</span>
                ${renderScoreChip(r.total)}
                <button type="button" data-taste-want="${esc(r.id)}" title="Добавить в «Хочу поиграть»" class="liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold text-[#d9ff00] cursor-pointer shrink-0">+ Хочу</button>
              </div>`).join('')}
          </div>` : ''}
        </div>`;
      return `
        <div class="flex items-center gap-4">
          ${renderTasteRing(t.pct)}
          <div class="min-w-0 flex-1">
            <div class="text-xs text-slate-400">Совпадение вкусов</div>
            <div class="text-lg font-bold leading-tight">${tasteLabel(t.pct)}</div>
            <div class="text-xs text-slate-400 mt-1">${t.pairs.length} ${pluralRu(t.pairs.length, 'общая игра', 'общие игры', 'общих игр')}, средняя разница ${average(t.pairs.map(p => p.diff)).toFixed(1).replace('.', ',')} балла</div>
          </div>
        </div>
        ${details}
        <button type="button" data-taste-toggle="1" class="liquid-pill w-full sm:w-auto px-5 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer">${tasteOpen ? 'Свернуть' : 'Сравнить подробно'}</button>`;
    }

    function tasteRanking(source = reviews) {
      return users
        .filter(u => u.steam_id !== currentUser.steam_id)
        .map(u => ({ u, t: compareTaste(currentUser.steam_id, u.steam_id, source) }))
        .filter(x => x.t.enough)
        .sort((a, b) => b.t.pct - a.t.pct || b.t.pairs.length - a.t.pairs.length);
    }

    function renderOwnTaste() {
      const rows = tasteRanking();
      if (!rows.length) return '';
      return `
        <h3 class="text-base font-bold">С кем совпадают ваши вкусы</h3>
        <div class="space-y-2">
          ${rows.map(({ u, t }) => `
            <button type="button" data-open-profile="${esc(u.steam_id)}" class="w-full rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 p-2.5 flex items-center gap-3 text-left transition cursor-pointer">
              <img src="${esc(u.avatar || '/logo.jpg')}" class="w-10 h-10 rounded-full object-cover border border-white/20 shrink-0" />
              <span class="flex-1 min-w-0"><span class="block text-sm font-bold truncate">${esc(u.name)}</span><span class="block text-[11px] text-slate-400">${t.pairs.length} ${pluralRu(t.pairs.length, 'общая игра', 'общие игры', 'общих игр')}</span></span>
              <span class="text-lg font-black tabular-nums shrink-0" style="color:${tasteColor(t.pct)}">${t.pct}%</span>
            </button>`).join('')}
        </div>`;
    }

    function renderTasteBlock(u) {
      const box = document.getElementById('profile-taste');
      const html = u.steam_id === currentUser.steam_id ? renderOwnTaste() : renderTasteWithOther(u);
      box.innerHTML = html;
      box.classList.toggle('hidden', !html);
    }
