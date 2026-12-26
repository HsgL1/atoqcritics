    // ==================== YEAR RESULTS ====================
    let yearTab = 'mine';

    // December shows the current year, later months the one that has ended.
    function resultsYear(now = new Date()) {
      return now.getMonth() === 11 ? now.getFullYear() : now.getFullYear() - 1;
    }
    const yearReviews = year => reviews.filter(r => new Date(r.createdAt).getFullYear() === year);

    function topGenre(list) {
      const byGenre = new Map();
      list.forEach(r => (r.gameGenres || []).filter(g => g !== 'Сторонняя игра').forEach(g => {
        if (!byGenre.has(g)) byGenre.set(g, []);
        byGenre.get(g).push(r.total);
      }));
      const best = [...byGenre.entries()].sort((a, b) => b[1].length - a[1].length || average(b[1]) - average(a[1]))[0];
      return best ? { name: best[0], count: best[1].length, avg: Math.round(average(best[1])) } : null;
    }

    function criteriaAverages(list) {
      return CRITERIA.map(c => {
        const rated = list.filter(r => !(r.noNarrative && c.key === 'narrative'));
        return { ...c, count: rated.length, avg: average(rated.map(r => Number(r.scores[c.key] || 0) * (r.noNarrative ? 20 / 25 : 1))) };
      }).filter(c => c.count).sort((a, b) => b.avg - a.avg);
    }

    function gamesOfYear(list) {
      const map = new Map();
      list.forEach(r => {
        const k = reviewGameKey(r);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(r);
      });
      return [...map.values()].map(rs => {
        const totals = rs.map(r => r.total);
        return { r: rs[0], reviews: rs, count: rs.length, avg: Math.round(average(totals)), min: Math.min(...totals), max: Math.max(...totals) };
      });
    }

    function yearGameCard(title, r, score, note, accent) {
      return `
        <div class="liquid-glass rounded-[26px] overflow-hidden">
          <div class="relative aspect-[460/215] bg-[#121a27]">
            <img src="${esc(reviewCover(r))}" data-appid="${r.appId}" loading="lazy" onerror="handleCoverError(this)" alt="${esc(r.gameTitle)}" class="absolute inset-0 w-full h-full object-cover" />
            <div class="absolute inset-0" style="background:linear-gradient(180deg, rgba(9,12,18,0.05) 30%, rgba(9,12,18,0.92) 100%);"></div>
            <div class="absolute top-3 right-3 rounded-2xl px-3 py-1.5 text-lg font-black text-[#090c12] tabular-nums" style="background:${scoreMeta(score).bg};">${score}</div>
            <div class="absolute inset-x-4 bottom-3">
              <div class="text-xs font-bold" style="color:${accent}">${title}</div>
              <div class="text-lg font-black leading-tight line-clamp-2">${esc(r.gameTitle)}</div>
            </div>
          </div>
          ${note ? `<div class="px-4 py-3 text-xs text-slate-300">${note}</div>` : ''}
        </div>`;
    }

    function yearFactCard(title, value, note) {
      return `<div class="liquid-glass rounded-[24px] p-4"><div class="text-xs text-slate-400">${title}</div><div class="text-lg font-black leading-tight mt-1">${value}</div>${note ? `<div class="text-xs text-slate-300 mt-1.5">${note}</div>` : ''}</div>`;
    }

    function yearNumbers(items) {
      return `<div class="grid grid-cols-3 gap-2.5">${items.map(([v, l]) => `<div class="liquid-glass rounded-[22px] px-2 py-4 text-center"><div class="text-2xl sm:text-3xl font-black text-[#d9ff00] tabular-nums leading-none">${v}</div><div class="text-[11px] text-slate-400 mt-1.5">${l}</div></div>`).join('')}</div>`;
    }

    const sameScoreNote = (list, score) => {
      const more = list.filter(x => x === score).length - 1;
      return more > 0 ? `Столько же у вас ещё у ${more} ${pluralRu(more, 'игры', 'игр', 'игр')}.` : '';
    };

    function renderMyYear(year) {
      const all = yearReviews(year);
      const mine = all.filter(r => r.userId === currentUser.steam_id);
      if (!mine.length) return `<div class="liquid-glass rounded-[26px] p-8 text-center text-sm text-slate-300">За ${year} год у вас пока нет оценок.</div>`;
      const totals = mine.map(r => r.total);
      const sorted = [...mine].sort((a, b) => b.total - a.total || b.createdAt - a.createdAt);
      const best = sorted[0], worst = sorted[sorted.length - 1];
      const hours = Math.round(mine.reduce((a, r) => a + (r.hoursPlayed || 0), 0));
      const genre = topGenre(mine);
      const crit = criteriaAverages(mine);
      const twin = tasteRanking(all)[0];
      const against = gamesOfYear(all)
        .filter(g => g.count >= 2 && g.reviews.some(r => r.userId === currentUser.steam_id))
        .map(g => {
          const my = g.reviews.find(r => r.userId === currentUser.steam_id);
          const others = Math.round(average(g.reviews.filter(r => r !== my).map(r => r.total)));
          return { my, others, diff: Math.abs(my.total - others) };
        }).sort((a, b) => b.diff - a.diff)[0];
      const facts = [
        genre && yearFactCard('Любимый жанр', esc(genre.name), `${genre.count} ${pluralRu(genre.count, 'игра', 'игры', 'игр')}, средний балл ${genre.avg}`),
        crit.length > 1 && yearFactCard('Самый щедрый критерий', crit[0].label, `В среднем ${crit[0].avg.toFixed(1).replace('.', ',')} из 20`),
        crit.length > 1 && yearFactCard('Самый строгий критерий', crit[crit.length - 1].label, `В среднем ${crit[crit.length - 1].avg.toFixed(1).replace('.', ',')} из 20`),
        twin && yearFactCard('Ближе всех по вкусу', esc(twin.u.name), `Совпадение ${twin.t.pct}%`),
        against && against.diff >= 10 && yearFactCard('Против всех', esc(against.my.gameTitle), `У вас ${against.my.total}, у остальных ${against.others}`)
      ].filter(Boolean);
      return `
        ${yearNumbers([[mine.length, pluralRu(mine.length, 'игра оценена', 'игры оценены', 'игр оценено')], [Math.round(average(totals)), 'средний балл'], [hours.toLocaleString('ru-RU'), pluralRu(hours, 'час в этих играх', 'часа в этих играх', 'часов в этих играх')]])}
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          ${yearGameCard('Ваша игра года', best, best.total, sameScoreNote(totals, best.total), '#d9ff00')}
          ${mine.length > 1 && worst.total < best.total ? yearGameCard('Разочарование года', worst, worst.total, sameScoreNote(totals, worst.total), '#fb7185') : ''}
        </div>
        <div class="grid grid-cols-2 lg:grid-cols-3 gap-2.5">${facts.join('')}</div>`;
    }

    function renderCommonYear(year) {
      const all = yearReviews(year);
      if (!all.length) return `<div class="liquid-glass rounded-[26px] p-8 text-center text-sm text-slate-300">За ${year} год оценок пока нет.</div>`;
      const games = gamesOfYear(all);
      const shared = games.filter(g => g.count >= 2);
      const best = [...shared].sort((a, b) => b.avg - a.avg || b.count - a.count)[0];
      const worst = [...shared].sort((a, b) => a.avg - b.avg || b.count - a.count)[0];
      const argued = [...shared].sort((a, b) => (b.max - b.min) - (a.max - a.min))[0];
      const genre = topGenre(games.map(g => g.r));
      const active = users.map(u => ({ u, n: all.filter(r => r.userId === u.steam_id).length })).sort((a, b) => b.n - a.n)[0];
      let pair = null;
      users.forEach((a, i) => users.slice(i + 1).forEach(b => {
        const t = compareTaste(a.steam_id, b.steam_id, all);
        if (t.enough && (!pair || t.pct > pair.t.pct)) pair = { a, b, t };
      }));
      const buzz = r => r.likes.length + r.dislikes.length + r.comments.length + Object.values(r.reactions).reduce((n, x) => n + x.length, 0);
      const talked = [...all].sort((a, b) => buzz(b) - buzz(a))[0];
      const rated = g => `Оценили ${g.count} ${pluralRu(g.count, 'человек', 'человека', 'человек')}`;
      const facts = [
        genre && yearFactCard('Главный жанр', esc(genre.name), `${genre.count} ${pluralRu(genre.count, 'игра', 'игры', 'игр')}`),
        active && active.n && yearFactCard('Больше всех обзоров', esc(active.u.name), `${active.n} ${pluralRu(active.n, 'обзор', 'обзора', 'обзоров')}`),
        pair && yearFactCard('Самая близкая пара', `${esc(pair.a.name)} и ${esc(pair.b.name)}`, `Совпадение ${pair.t.pct}%`),
        buzz(talked) > 0 && yearFactCard('Самый обсуждаемый обзор', esc(talked.gameTitle), `Автор: ${esc(talked.authorName)}, откликов: ${buzz(talked)}`)
      ].filter(Boolean);
      const authors = new Set(all.map(r => r.userId)).size;
      return `
        ${yearNumbers([[all.length, pluralRu(all.length, 'обзор', 'обзора', 'обзоров')], [games.length, pluralRu(games.length, 'игра', 'игры', 'игр')], [authors, pluralRu(authors, 'автор', 'автора', 'авторов')]])}
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          ${best ? yearGameCard('Игра года', best.r, best.avg, rated(best), '#d9ff00') : ''}
          ${argued && argued.max - argued.min >= 10 ? yearGameCard('Самая спорная', argued.r, argued.avg, `Оценки от ${argued.min} до ${argued.max}`, '#fbbf24') : ''}
          ${worst && best && worst !== best ? yearGameCard('Разочарование года', worst.r, worst.avg, rated(worst), '#fb7185') : ''}
        </div>
        <div class="grid grid-cols-2 gap-2.5">${facts.join('')}</div>`;
    }

    function renderYearView() {
      const year = resultsYear();
      document.getElementById('year-title').textContent = `Итоги ${year}`;
      document.querySelectorAll('[data-year-tab]').forEach(b => b.classList.toggle('liquid-pill-active', b.dataset.yearTab === yearTab));
      document.getElementById('year-body').innerHTML = yearTab === 'all' ? renderCommonYear(year) : renderMyYear(year);
    }

    // The banner on the main page lives in December and January.
    function renderYearBanner(now = new Date()) {
      const year = resultsYear(now);
      const show = [11, 0].includes(now.getMonth()) && yearReviews(year).length > 0;
      const btn = document.getElementById('home-year-banner');
      btn.classList.toggle('hidden', !show);
      btn.classList.toggle('flex', show);
      document.getElementById('home-year-banner-title').textContent = `Итоги ${year}`;
    }

    document.addEventListener('click', e => {
      if (e.target.closest('[data-taste-toggle]')) {
        tasteOpen = !tasteOpen;
        renderApp(false);
        return;
      }
      const want = e.target.closest('[data-taste-want]');
      if (want) {
        const r = reviews.find(x => x.id === want.dataset.tasteWant);
        if (r) addGameToUserList({ appId: r.appId, title: r.gameTitle, img: r.gameImg }, 'want');
        return;
      }
      if (e.target.closest('[data-open-year]')) {
        activeView = 'year';
        openEmojiPickerId = null;
        renderApp(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const tab = e.target.closest('[data-year-tab]');
      if (tab) {
        yearTab = tab.dataset.yearTab;
        renderYearView();
      }
    });
