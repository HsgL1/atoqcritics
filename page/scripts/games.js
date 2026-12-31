    function buildAggregatedGames() {
      const map = new Map();
      reviews.forEach(r => {
        const key = r.appId > 0 ? `steam_${r.appId}` : `custom_${(r.gameTitle || '').trim().toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            appId: r.appId,
            title: r.gameTitle,
            img: r.gameImg,
            genres: new Set(),
            labels: new Set(),
            tags: new Set(),
            customGenres: new Set(),
            customLabels: new Set(),
            customTags: new Set(),
            externalRatings: r.externalRatings || null,
            reviews: [],
            latestAt: 0
          });
        }
        const g = map.get(key);
        g.reviews.push(r);
        if (!g.img && r.gameImg) g.img = r.gameImg;
        if (!g.externalRatings && r.externalRatings) g.externalRatings = r.externalRatings;
        if (r.createdAt > g.latestAt) g.latestAt = r.createdAt;
        (r.gameGenres || []).forEach(x => g.genres.add(x));
        (r.gameLabels || []).forEach(x => g.labels.add(x));
        (r.gameTags || []).forEach(x => g.tags.add(x));
        (r.customGenres || []).forEach(x => g.customGenres.add(x));
        (r.customLabels || []).forEach(x => g.customLabels.add(x));
        (r.customTags || []).forEach(x => g.customTags.add(x));
      });
      return Array.from(map.values()).map(g => {
        const count = g.reviews.length;
        const avg = Math.round(g.reviews.reduce((a, r) => a + (Number(r.total) || 0), 0) / count);
        const cat = avg >= 90 ? 'master' : avg >= 75 ? 'great' : avg >= 55 ? 'ok' : 'weak';
        return {
          ...g,
          genres: Array.from(g.genres),
          labels: Array.from(g.labels),
          tags: Array.from(g.tags),
          customGenres: Array.from(g.customGenres),
          customLabels: Array.from(g.customLabels),
          customTags: Array.from(g.customTags),
          externalRatings: g.externalRatings,
          count,
          avg,
          cat
        };
      });
    }

    // Long lists show PAGE_SIZE cards and grow by the "Показать ещё" button.
    // The list goes back to its first cards when its filters, search or owner change.
    const PAGE_SIZE = 20;
    const listPages = { games: { key: '', count: PAGE_SIZE }, profile: { key: '', count: PAGE_SIZE } };

    function visibleListCount(name, key) {
      const page = listPages[name];
      if (page.key !== key) {
        page.key = key;
        page.count = PAGE_SIZE;
      }
      return page.count;
    }

    function renderShowMore(name, left, extraClass = '') {
      if (left <= 0) return '';
      return `<div class="more ${extraClass}"><button type="button" data-load-more-list="${name}" class="btn-2">Показать ещё, осталось ${left}</button></div>`;
    }

    document.addEventListener('click', e => {
      const btn = e.target.closest('[data-load-more-list]');
      if (!btn) return;
      const name = btn.dataset.loadMoreList;
      listPages[name].count += PAGE_SIZE;
      if (name === 'games') renderGamesCatalog(false);
      else renderProfileListOnly(false);
    });

    function renderGamesCatalog(animateCards = false) {
      const allGames = buildAggregatedGames();
      const catDefs = [
        { key: 'all', label: 'Все', count: allGames.length },
        { key: 'master', label: 'Шедевр', count: allGames.filter(g => g.cat === 'master').length },
        { key: 'great', label: 'Отлично', count: allGames.filter(g => g.cat === 'great').length },
        { key: 'ok', label: 'Неплохо', count: allGames.filter(g => g.cat === 'ok').length },
        { key: 'weak', label: 'Слабо', count: allGames.filter(g => g.cat === 'weak').length }
      ];

      document.getElementById('games-cat-pills').innerHTML = catDefs.map(c => `<button type="button" data-games-cat="${c.key}" class="flt ${gamesCatFilter === c.key ? 'is-on' : ''}" aria-pressed="${gamesCatFilter === c.key}">${c.label}<span class="flt-n num"> ${c.count}</span></button>`).join('');

      // Active filters badge & removable chips
      const activeCount = gamesSelectedGenres.size + gamesSelectedTags.size + gamesSelectedCommunityTags.size;
      const filterBadge = document.getElementById('games-active-filter-badge');
      const filterBtn = document.getElementById('btn-toggle-games-filters');
      filterBadge.textContent = String(activeCount);
      filterBadge.classList.toggle('hidden', activeCount === 0);
      filterBtn.setAttribute('aria-expanded', String(gamesFiltersOpen));
      document.getElementById('games-filters-drawer').classList.toggle('hidden', !gamesFiltersOpen);

      const chipsEl = document.getElementById('games-active-chips');
      const nameQuery = (document.getElementById('games-search')?.value || '').trim();
      const chip = (attrs, text) => `<button type="button" ${attrs} class="chip" title="Убрать фильтр">${text}<i data-lucide="x" class="icon"></i></button>`;
      chipsEl.classList.toggle('hidden', activeCount === 0 && !nameQuery);
      chipsEl.innerHTML = (activeCount || nameQuery) ? [
        ...(nameQuery ? [chip('id="btn-reset-games-search"', `«${esc(nameQuery)}»`)] : []),
        ...Array.from(gamesSelectedGenres).map(gn => chip(`data-games-genre="${esc(gn)}"`, esc(gn))),
        ...Array.from(gamesSelectedTags).map(tg => chip(`data-games-tag="${esc(tg)}"`, esc(tg))),
        ...Array.from(gamesSelectedCommunityTags).map(tg => chip(`data-games-ctag="${esc(tg)}"`, `#${esc(tg)}`)),
        '<button type="button" id="btn-reset-games-filters" class="link">Сбросить</button>'
      ].join('') : '';
      const clearName = () => {
        document.getElementById('games-search').value = '';
        document.getElementById('clear-games-search').classList.add('hidden');
      };
      const resetBtn = document.getElementById('btn-reset-games-filters');
      if (resetBtn) {
        resetBtn.onclick = () => {
          gamesSelectedGenres.clear();
          gamesSelectedTags.clear();
          gamesSelectedCommunityTags.clear();
          clearName();
          renderGamesCatalog(false);
        };
      }
      const resetName = document.getElementById('btn-reset-games-search');
      if (resetName) resetName.onclick = () => { clearName(); renderGamesCatalog(false); };

      // Collect Steam Genres sorted by frequency
      const genreCounts = new Map();
      allGames.forEach(g => g.genres.forEach(gn => genreCounts.set(gn, (genreCounts.get(gn) || 0) + 1)));
      const sortedGenres = Array.from(genreCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

      const genresStrip = document.getElementById('games-genres-strip');
      genresStrip.innerHTML = sortedGenres.length
        ? sortedGenres.map(([gn, cnt]) => {
            const active = gamesSelectedGenres.has(gn);
            return filterButton('data-games-genre', gn, cnt, active);
          }).join('')
        : '<span class="soft">Жанры Steam загружаются…</span>';

      // Collect Steam User Tags ("Метки") sorted by frequency + filter by mini tag search
      const tagCounts = new Map();
      allGames.forEach(g => g.labels.forEach(t => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
      const cTagCounts = new Map();
      allGames.forEach(g => g.tags.forEach(t => cTagCounts.set(t, (cTagCounts.get(t) || 0) + 1)));
      const tagQ = (document.getElementById('games-tag-search')?.value || '').trim().toLowerCase();
      let sortedTags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      if (tagQ) sortedTags = sortedTags.filter(([t]) => t.toLowerCase().includes(tagQ));

      const maxInitialTags = 16;
      const visibleTags = (gamesShowAllTags || tagQ) ? sortedTags : sortedTags.slice(0, maxInitialTags);
      const tagsStrip = document.getElementById('games-tags-strip');
      tagsStrip.innerHTML = visibleTags.length
        ? visibleTags.map(([tg, cnt]) => {
            const active = gamesSelectedTags.has(tg);
            return filterButton('data-games-tag', tg, cnt, active);
          }).join('')
        : `<span class="soft">${tagQ ? 'Такой метки нет' : 'Метки Steam загружаются, обнови страницу через полминуты'}</span>`;

      const toggleAllTagsBtn = document.getElementById('btn-toggle-all-tags');
      if (!tagQ && sortedTags.length > maxInitialTags) {
        toggleAllTagsBtn.classList.remove('hidden');
        toggleAllTagsBtn.textContent = gamesShowAllTags ? 'Свернуть метки' : `Показать все метки, ${sortedTags.length}`;
      } else {
        toggleAllTagsBtn.classList.add('hidden');
      }

      const cTagSec = document.getElementById('games-community-tags-section');
      const cTagStrip = document.getElementById('games-community-tags-strip');
      const sortedCTags = Array.from(cTagCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      if (cTagSec && cTagStrip) {
        if (sortedCTags.length) {
          cTagSec.classList.remove('hidden');
          cTagStrip.innerHTML = sortedCTags.map(([tg, cnt]) => {
            const active = gamesSelectedCommunityTags.has(tg);
            return filterButton('data-games-ctag', tg, cnt, active, '#');
          }).join('');
        } else {
          cTagSec.classList.add('hidden');
          cTagStrip.innerHTML = '';
        }
      }

      // Filter & Sort Games (Multi-select AND across genres & tags)
      const q = (document.getElementById('games-search')?.value || '').trim().toLowerCase();
      const titleEl = document.getElementById('games-view-title');
      if (titleEl) titleEl.textContent = gamesSubTab === 'worst' ? 'Топ худших игр' : 'Топ лучших игр';
      document.querySelectorAll('#games-subtabs [data-games-tab]').forEach(btn => {
        markOn(btn, btn.dataset.gamesTab === gamesSubTab);
      });

      const sort = document.getElementById('games-sort')?.value || 'rating';
      let list = allGames.filter(g => {
        if (gamesCatFilter !== 'all' && g.cat !== gamesCatFilter) return false;
        for (const gn of gamesSelectedGenres) {
          if (!g.genres.includes(gn)) return false;
        }
        for (const lb of gamesSelectedTags) {
          if (!g.labels.includes(lb)) return false;
        }
        for (const tg of gamesSelectedCommunityTags) {
          if (!g.tags.includes(tg)) return false;
        }
        if (q && !g.title.toLowerCase().includes(q) && !g.genres.some(x => x.toLowerCase().includes(q)) && !g.labels.some(x => x.toLowerCase().includes(q)) && !g.tags.some(x => x.toLowerCase().includes(q))) return false;
        return true;
      });

      if (sort === 'rating') {
        if (gamesSubTab === 'worst') list.sort((a, b) => a.avg - b.avg || b.count - a.count);
        else list.sort((a, b) => b.avg - a.avg || b.count - a.count);
      }
      else if (sort === 'most') list.sort((a, b) => b.count - a.count || b.avg - a.avg);
      else if (sort === 'newest') list.sort((a, b) => b.latestAt - a.latestAt);
      else if (sort === 'alpha') list.sort((a, b) => a.title.localeCompare(b.title));

      const listKey = JSON.stringify([gamesSubTab, sort, q, gamesCatFilter, [...gamesSelectedGenres], [...gamesSelectedTags], [...gamesSelectedCommunityTags]]);
      const visibleGames = list.slice(0, visibleListCount('games', listKey));
      document.getElementById('games-count-badge').textContent = `Показано ${visibleGames.length} из ${list.length}`;

      const grid = document.getElementById('games-grid');
      if (!list.length) {
        grid.innerHTML = `<p class="empty">${allGames.length ? 'По таким фильтрам игр нет. Сними один из них.' : 'Здесь будет стена обложек. Нажми «Новый обзор» и оцени первую игру.'}</p>`;
        paintIcons();
        return;
      }

      // Стена обложек. Всё остальное об игре лежит в её окне.
      grid.innerHTML = visibleGames.map((g, idx) => `
        <article class="c-game${idx === 0 ? ' film-host' : ''}">
          <div class="c-game-c">${posterImg(g.appId, g.title, g.img)}${idx === 0 ? '<span class="film" aria-hidden="true"></span>' : ''}${scoreTag(g.avg)}</div>
          <h2 class="title"><button type="button" data-open-game="${esc(g.key)}" aria-haspopup="dialog">${esc(g.title)}</button></h2>
          <p class="label-sm num">${g.count} ${pluralRu(g.count, 'оценка', 'оценки', 'оценок')}</p>
        </article>`).join('') + renderShowMore('games', list.length - visibleGames.length);
      paintIcons();
      if (openGameKey) renderGameWindow();
    }

    const filterButton = (attr, name, cnt, active, prefix = '') => `<button type="button" ${attr}="${esc(name)}" class="flt ${active ? 'is-on' : ''}" aria-pressed="${active}">${prefix}${esc(name)}<span class="flt-n num"> ${cnt}</span></button>`;

    // Панель фильтров закрывается нажатием мимо неё и по Escape
    function closeGamesFilters() {
      gamesFiltersOpen = false;
      document.getElementById('games-filters-drawer').classList.add('hidden');
      document.getElementById('btn-toggle-games-filters').setAttribute('aria-expanded', 'false');
    }
    document.addEventListener('pointerdown', e => {
      if (gamesFiltersOpen && !e.target.closest('.pop-wrap') && !e.target.closest('#games-active-chips')) closeGamesFilters();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && gamesFiltersOpen && activeView === 'games') {
        closeGamesFilters();
        document.getElementById('btn-toggle-games-filters').focus();
      }
    });

    // ===== ОКНО ИГРЫ: кто сколько поставил, критерии, критики, жанры и действия =====
    let openGameKey = null;

    function renderGameWindow() {
      const g = buildAggregatedGames().find(x => x.key === openGameKey);
      if (!g) { closeGameWindow(); return; }
      const allNoNarrative = g.reviews.every(r => r.noNarrative);
      const displayMax = allNoNarrative ? 25 : 20;
      const rows = CRITERIA.map(c => {
        const valid = g.reviews.filter(r => !(r.noNarrative && c.key === 'narrative'));
        if (!valid.length) return null;
        const ratio = valid.reduce((acc, r) => acc + (Number(r.scores[c.key] || 0) / (r.noNarrative ? 25 : 20)), 0) / valid.length;
        return { label: c.label, val: Math.round(ratio * displayMax), max: displayMax };
      }).filter(Boolean);
      const critics = renderExternalRatingPills(g.externalRatings, g.avg, true, false);
      const chips = [
        ...g.genres.map(x => `<button type="button" data-games-genre="${esc(x)}" data-from-game="1" class="flt">${esc(x)}</button>`),
        ...g.labels.map(x => `<button type="button" data-games-tag="${esc(x)}" data-from-game="1" class="flt">${esc(x)}</button>`),
        ...g.tags.map(x => `<button type="button" data-games-ctag="${esc(x)}" data-from-game="1" class="flt">#${esc(x)}</button>`)
      ].join('');
      const byScore = [...g.reviews].sort((a, b) => b.total - a.total);
      const mine = hasUserReviewedGame(g.appId, g.title);

      document.getElementById('game-modal-title').textContent = g.title;
      document.getElementById('game-modal-body').innerHTML = `
        <div class="gw">
          ${posterImg(g.appId, g.title, g.img, 'gw-art', '240px')}
          <div class="gw-main">
            <div class="gw-score">${scoreTag(g.avg, 'tag-lg')}<div><p class="h-md">${scoreMeta(g.avg).l}</p><p class="label soft num">${g.count} ${pluralRu(g.count, 'оценка', 'оценки', 'оценок')}</p></div></div>
            ${critics ? `<p class="critics">${critics}</p>` : ''}
            ${renderCriteria(rows)}
          </div>
        </div>
        <ul class="gw-who">${byScore.map(r => `<li class="go">${avatarImg(r.authorAvatar)}<b>${esc(r.authorName)}</b>${scoreTag(r.total)}<button type="button" class="hit" data-open-profile="${esc(r.userId)}" data-from-game="1" aria-label="Профиль: ${esc(r.authorName)}"></button></li>`).join('')}</ul>
        ${chips ? `<div><h3 class="label">Жанры, метки и теги</h3><div class="flts flts-wrap">${chips}</div></div>` : ''}
        <div class="modal-foot">
          ${g.appId > 0 ? `<a class="link" href="https://store.steampowered.com/app/${g.appId}/" target="_blank" rel="noopener">Открыть в Steam</a>` : ''}
          <button type="button" data-edit-game-meta="${esc(g.key)}" title="Добавить или изменить жанры и метки" class="btn-2">Теги</button>
          <button type="button" data-home-jump-game="${esc(g.title)}" data-from-game="1" class="btn-2">Обзоры, ${g.count}</button>
          ${mine ? '' : `<button type="button" data-rate-same-game="${esc(g.reviews[0].id)}" data-from-game="1" class="btn-1">Оценить</button>`}
        </div>`;
      paintIcons();
    }

    function openGameWindow(key) {
      openGameKey = key;
      closeGamesFilters();
      renderGameWindow();
      document.getElementById('game-modal').classList.remove('hidden');
      document.getElementById('game-modal-body').scrollTop = 0;
    }

    function closeGameWindow() {
      openGameKey = null;
      document.getElementById('game-modal').classList.add('hidden');
    }

    document.addEventListener('click', e => {
      const card = e.target.closest('[data-open-game]');
      if (card) { openGameWindow(card.dataset.openGame); return; }
      // Из окна ушли к обзорам, профилю, фильтру или оценке: само окно больше не нужно
      if (openGameKey && (e.target.id === 'game-modal' || e.target.closest('#btn-close-game-modal') || e.target.closest('[data-from-game]'))) closeGameWindow();
    });
