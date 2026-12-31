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

    // Игра-герой года: первая крупно с плёнкой, остальные меньше
    function yearGame(title, r, score, note, main = false) {
      return `
        <figure class="y-game go${main ? ' y-main film-host' : ''}">
          <div class="y-art">${main ? '<span class="film" aria-hidden="true"></span>' : ''}${headerImg(r.appId, r.gameTitle, r.gameImg, '', true)}${scoreTag(score, main ? 'tag-lg' : '')}</div>
          <figcaption><p class="label muted">${title}</p><h2 class="${main ? 'h-lg' : 'h-md'}">${esc(r.gameTitle)}</h2>${note ? `<p class="soft">${note}</p>` : ''}</figcaption>
          <button type="button" class="hit" data-home-jump-game="${esc(r.gameTitle)}" aria-label="Открыть в ленте: ${esc(r.gameTitle)}"></button>
        </figure>`;
    }

    const yearFact = (title, value, note) => `<div><dt class="label muted">${title}</dt><dd><span class="title">${value}</span>${note ? `<span class="label soft num">${note}</span>` : ''}</dd></div>`;

    const yearNumbers = items => `<p class="y-nums">${items.map(([v, l]) => `<span><b class="h-lg num">${v}</b> <span class="soft">${l}</span></span>`).join('')}</p>`;

    const yearEmpty = text => `<p class="empty">${text}</p>`;

    const sameScoreNote = (list, score) => {
      const more = list.filter(x => x === score).length - 1;
      return more > 0 ? `Столько же у тебя ещё у ${more} ${pluralRu(more, 'игры', 'игр', 'игр')}.` : '';
    };

    function renderMyYear(year) {
      const all = yearReviews(year);
      const mine = all.filter(r => r.userId === currentUser.steam_id);
      if (!mine.length) return yearEmpty(`За ${year} год у тебя пока нет оценок. Поставь первую, и итоги появятся.`);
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
        genre && yearFact('Любимый жанр', esc(genre.name), `${genre.count} ${pluralRu(genre.count, 'игра', 'игры', 'игр')}, средний балл ${genre.avg}`),
        crit.length > 1 && yearFact('Самый щедрый критерий', crit[0].label, `В среднем ${crit[0].avg.toFixed(1).replace('.', ',')} из 20`),
        crit.length > 1 && yearFact('Самый строгий критерий', crit[crit.length - 1].label, `В среднем ${crit[crit.length - 1].avg.toFixed(1).replace('.', ',')} из 20`),
        twin && yearFact('Ближе всех по вкусу', esc(twin.u.name), `Совпадение ${twin.t.pct}%`),
        against && against.diff >= 10 && yearFact('Против всех', esc(against.my.gameTitle), `У тебя ${against.my.total}, у остальных ${against.others}`)
      ].filter(Boolean);
      return `
        ${yearNumbers([[mine.length, pluralRu(mine.length, 'игра оценена', 'игры оценены', 'игр оценено')], [Math.round(average(totals)), 'средний балл'], [hours.toLocaleString('ru-RU'), pluralRu(hours, 'час в этих играх', 'часа в этих играх', 'часов в этих играх')]])}
        <div class="y-games">
          ${yearGame('Твоя игра года', best, best.total, sameScoreNote(totals, best.total), true)}
          ${mine.length > 1 && worst.total < best.total ? yearGame('Разочарование года', worst, worst.total, sameScoreNote(totals, worst.total)) : ''}
        </div>
        ${facts.length ? `<dl class="y-facts">${facts.join('')}</dl>` : ''}`;
    }

    function renderCommonYear(year) {
      const all = yearReviews(year);
      if (!all.length) return yearEmpty(`За ${year} год оценок пока нет.`);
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
        genre && yearFact('Главный жанр', esc(genre.name), `${genre.count} ${pluralRu(genre.count, 'игра', 'игры', 'игр')}`),
        active && active.n && yearFact('Больше всех обзоров', esc(active.u.name), `${active.n} ${pluralRu(active.n, 'обзор', 'обзора', 'обзоров')}`),
        pair && yearFact('Самая близкая пара', `${esc(pair.a.name)} и ${esc(pair.b.name)}`, `Совпадение ${pair.t.pct}%`),
        buzz(talked) > 0 && yearFact('Самый обсуждаемый обзор', esc(talked.gameTitle), `Автор: ${esc(talked.authorName)}, откликов: ${buzz(talked)}`)
      ].filter(Boolean);
      const authors = new Set(all.map(r => r.userId)).size;
      return `
        ${yearNumbers([[all.length, pluralRu(all.length, 'обзор', 'обзора', 'обзоров')], [games.length, pluralRu(games.length, 'игра', 'игры', 'игр')], [authors, pluralRu(authors, 'автор', 'автора', 'авторов')]])}
        <div class="y-games">
          ${best ? yearGame('Игра года', best.r, best.avg, rated(best), true) : ''}
          ${argued && argued.max - argued.min >= 10 ? yearGame('Самая спорная', argued.r, argued.avg, `Оценки от ${argued.min} до ${argued.max}`) : ''}
          ${worst && best && worst !== best ? yearGame('Разочарование года', worst.r, worst.avg, rated(worst)) : ''}
        </div>
        ${facts.length ? `<dl class="y-facts">${facts.join('')}</dl>` : ''}`;
    }

    function renderYearView() {
      const year = resultsYear();
      document.getElementById('year-title').textContent = `Итоги ${year}`;
      document.querySelectorAll('[data-year-tab]').forEach(b => markOn(b, b.dataset.yearTab === yearTab));
      document.getElementById('year-body').innerHTML = yearTab === 'all' ? renderCommonYear(year) : renderMyYear(year);
      paintIcons();
    }

    // The banner on the main page lives in December and January.
    function renderYearBanner(now = new Date()) {
      const year = resultsYear(now);
      const show = [11, 0].includes(now.getMonth()) && yearReviews(year).length > 0;
      const btn = document.getElementById('home-year-banner');
      btn.classList.toggle('hidden', !show);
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
