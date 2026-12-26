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
      return `<div class="pt-2 flex justify-center ${extraClass}"><button type="button" data-load-more-list="${name}" class="liquid-pill px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-slate-200 hover:text-[#d9ff00] cursor-pointer">Показать ещё (осталось ${left})</button></div>`;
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
        { key: 'master', label: 'Шедевр', count: allGames.filter(g => g.cat === 'master').length, dot: '#d9ff00' },
        { key: 'great', label: 'Отлично', count: allGames.filter(g => g.cat === 'great').length, dot: '#38e8b0' },
        { key: 'ok', label: 'Неплохо', count: allGames.filter(g => g.cat === 'ok').length, dot: '#fbbf24' },
        { key: 'weak', label: 'Слабо', count: allGames.filter(g => g.cat === 'weak').length, dot: '#fb7185' }
      ];

      document.getElementById('games-cat-pills').innerHTML = catDefs.map(c => `
        <button
          type="button"
          data-games-cat="${c.key}"
          class="liquid-pill ${gamesCatFilter === c.key ? 'liquid-pill-active' : ''} px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          ${c.dot ? `<span class="w-2 h-2 rounded-full" style="background:${c.dot};"></span>` : ''}
          <span>${c.label}</span>
          <span class="text-[11px] text-slate-400 tabular-nums">${c.count}</span>
        </button>
      `).join('');

      // Active filters badge & removable chips
      const activeCount = gamesSelectedGenres.size + gamesSelectedTags.size + gamesSelectedCommunityTags.size;
      const filterBadge = document.getElementById('games-active-filter-badge');
      const filterBtn = document.getElementById('btn-toggle-games-filters');
      filterBadge.textContent = String(activeCount);
      filterBadge.classList.toggle('hidden', activeCount === 0);
      filterBtn.classList.toggle('liquid-pill-active', gamesFiltersOpen || activeCount > 0);
      document.getElementById('games-filters-drawer').classList.toggle('hidden', !gamesFiltersOpen);

      const chipsEl = document.getElementById('games-active-chips');
      if (activeCount > 0) {
        chipsEl.classList.remove('hidden');
        chipsEl.classList.add('flex');
        const genreChips = Array.from(gamesSelectedGenres).map(gn => `
          <button type="button" data-games-genre="${esc(gn)}" class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#66c0f4]/18 border border-[#66c0f4]/45 text-[#9bd6f9] hover:bg-[#66c0f4]/28 flex items-center gap-1 cursor-pointer">
            <span>${esc(gn)}</span><span class="text-[10px]">✕</span>
          </button>
        `);
        const tagChips = Array.from(gamesSelectedTags).map(tg => `
          <button type="button" data-games-tag="${esc(tg)}" class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#d9ff00]/16 border border-[#d9ff00]/45 text-[#eaff66] hover:bg-[#d9ff00]/26 flex items-center gap-1 cursor-pointer">
            <span>#${esc(tg)}</span><span class="text-[10px]">✕</span>
          </button>
        `);
        chipsEl.innerHTML = [
          ...genreChips,
          ...tagChips,
          '<button type="button" id="btn-reset-games-filters" class="px-2.5 py-1 rounded-full text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer">Сбросить</button>'
        ].join('');
        const resetBtn = document.getElementById('btn-reset-games-filters');
        if (resetBtn) {
          resetBtn.onclick = () => {
            gamesSelectedGenres.clear();
            gamesSelectedTags.clear();
      gamesSelectedCommunityTags.clear();
            renderGamesCatalog(false);
          };
        }
      } else {
        chipsEl.classList.add('hidden');
        chipsEl.classList.remove('flex');
        chipsEl.innerHTML = '';
      }

      // Collect Steam Genres sorted by frequency
      const genreCounts = new Map();
      allGames.forEach(g => g.genres.forEach(gn => genreCounts.set(gn, (genreCounts.get(gn) || 0) + 1)));
      const sortedGenres = Array.from(genreCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

      const genresStrip = document.getElementById('games-genres-strip');
      genresStrip.innerHTML = sortedGenres.length
        ? sortedGenres.map(([gn, cnt]) => {
            const active = gamesSelectedGenres.has(gn);
            return `<button type="button" data-games-genre="${esc(gn)}" class="liquid-pill ${active ? 'border-[#66c0f4]/70 bg-[#66c0f4]/22 text-white' : 'text-slate-300'} px-3 py-1 rounded-full text-xs font-medium cursor-pointer">${esc(gn)} <span class="text-[10px] text-slate-400 ml-0.5">${cnt}</span></button>`;
          }).join('')
        : '<span class="text-xs text-slate-400">Жанры Steam загружаются...</span>';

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
            return `<button type="button" data-games-tag="${esc(tg)}" class="liquid-pill ${active ? 'border-[#d9ff00]/70 bg-[#d9ff00]/18 text-[#eaff66]' : 'text-slate-300'} px-3 py-1 rounded-full text-xs font-medium cursor-pointer">${esc(tg)} <span class="text-[10px] text-slate-400 ml-0.5">${cnt}</span></button>`;
          }).join('')
        : `<span class="text-xs text-slate-400">${tagQ ? 'Метки не найдены' : 'Метки Steam загружаются в фоне (обновите страницу через ~20 сек)...'}</span>`;

      const toggleAllTagsBtn = document.getElementById('btn-toggle-all-tags');
      if (!tagQ && sortedTags.length > maxInitialTags) {
        toggleAllTagsBtn.classList.remove('hidden');
        toggleAllTagsBtn.textContent = gamesShowAllTags ? 'Свернуть метки ↑' : `Показать все метки (${sortedTags.length}) ↓`;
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
            return `<button type="button" data-games-ctag="${esc(tg)}" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${active ? 'bg-[#d9ff00]/22 border-[#d9ff00]/70 text-[#eaff66]' : 'bg-white/[0.04] hover:bg-white/[0.11] border-white/12 text-slate-300 hover:text-white'}">#${esc(tg)} <span class="opacity-65 tabular-nums">${cnt}</span></button>`;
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
        btn.classList.toggle('liquid-pill-active', btn.dataset.gamesTab === gamesSubTab);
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
      document.getElementById('games-count-badge').textContent = `Показано: ${visibleGames.length} из ${list.length}`;

      const grid = document.getElementById('games-grid');
      if (!list.length) {
        grid.innerHTML = '<div class="md:col-span-2 liquid-glass rounded-[26px] p-10 text-center text-sm text-slate-400">Игры по выбранным фильтрам не найдены.</div>';
        return;
      }

      grid.innerHTML = visibleGames.map((g, idx) => {
        const m = scoreMeta(g.avg);
        const cover = g.img || (g.appId > 0 ? `/api/steam/cover/${g.appId}` : makeFallbackCover(g.title));
        const alreadyMine = hasUserReviewedGame(g.appId, g.title);
        const firstRevId = g.reviews[0].id;
        const delay = Math.min(idx * 25, 220);
        const allNoNarrative = g.reviews.every(r => r.noNarrative);
        const displayMax = allNoNarrative ? 25 : 20;

        // Clean average score for each criterion (NO percentages — crisp X/20 or X/25!)
        const critSummary = CRITERIA.map(c => {
          const valid = g.reviews.filter(r => !(r.noNarrative && c.key === 'narrative'));
          if (!valid.length) return '';
          const avgRatio = valid.reduce((acc, r) => acc + (Number(r.scores[c.key] || 0) / (r.noNarrative ? 25 : 20)), 0) / valid.length;
          const avgScore = Math.round(avgRatio * displayMax);
          const fillPct = Math.min(100, Math.max(0, Math.round(avgRatio * 100)));
          const fill = criterionFill(avgScore, displayMax);
          return `
            <div class="relative overflow-hidden rounded-full bg-white/[0.05] border border-white/[0.10] px-2.5 py-1">
              <div class="absolute inset-y-0 left-0" style="width:${fillPct}%; background:${fill.bg};"></div>
              <div class="relative z-10 flex items-center justify-between gap-1 text-[11px] font-semibold text-white tabular-nums">
                <span class="truncate">${c.label}</span>
                <span class="shrink-0">${avgScore}/${displayMax}</span>
              </div>
            </div>
          `;
        }).filter(Boolean).join('');

        // Compact, uncluttered pills on card: Genres (blue) + Labels (emerald glass) + Community Tags (lime #tag)
        const cardPills = [
          ...g.genres.slice(0, 2).map(gn => `<button type="button" data-games-genre="${esc(gn)}" class="px-2.5 py-0.5 rounded-full text-[11px] bg-[#66c0f4]/12 hover:bg-[#66c0f4]/24 border border-[#66c0f4]/30 text-[#9bd6f9] transition cursor-pointer">${esc(gn)}</button>`),
          ...g.labels.slice(0, 3).map(lb => `<button type="button" data-games-tag="${esc(lb)}" class="px-2.5 py-0.5 rounded-full text-[11px] bg-[#38e8b0]/[0.08] hover:bg-[#38e8b0]/[0.18] border border-[#38e8b0]/25 text-[#9ef5d8] transition cursor-pointer">${esc(lb)}</button>`),
          ...g.tags.slice(0, 3).map(tg => `<button type="button" data-games-ctag="${esc(tg)}" class="px-2.5 py-0.5 rounded-full text-[11px] bg-[#d9ff00]/12 hover:bg-[#d9ff00]/22 border border-[#d9ff00]/35 text-[#eaff66] font-medium transition cursor-pointer">#${esc(tg)}</button>`)
        ].join('');

        return `
          <article class="liquid-card ${animateCards ? 'anim-card' : ''} rounded-[24px] p-4 flex flex-col justify-between gap-3.5" ${animateCards ? `style="animation-delay:${delay}ms;"` : ''}>
            <div class="space-y-3">
              <div class="flex items-start gap-3">
                <div class="w-28 sm:w-36 aspect-[460/215] rounded-2xl overflow-hidden border border-white/15 bg-[#121a27] shrink-0">
                  <img src="${esc(cover)}" data-appid="${g.appId}" onerror="handleCoverError(this)" alt="${esc(g.title)}" class="w-full h-full object-cover" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      ${g.appId > 0
                        ? `<a href="https://store.steampowered.com/app/${g.appId}/" target="_blank" rel="noopener" class="text-base sm:text-lg font-bold text-white hover:text-[#66c0f4] transition line-clamp-2 leading-tight">${esc(g.title)}</a>`
                        : `<div class="text-base sm:text-lg font-bold text-white line-clamp-2 leading-tight">${esc(g.title)}</div>`
                      }
                      <div class="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <div class="flex -space-x-1.5">
                          ${g.reviews.slice(0, 5).map(r => `<img src="${esc(r.authorAvatar || '/logo.jpg')}" title="${esc(r.authorName)}: ${r.total}" class="w-6 h-6 rounded-full object-cover border border-[#0e1420]" />`).join('')}
                        </div>
                        <span class="text-xs text-slate-400 font-medium">${g.count} ${g.count === 1 ? 'оценка' : (g.count < 5 ? 'оценки' : 'оценок')}</span>
                      </div>
                      ${renderExternalRatingPills(g.externalRatings, g.avg, true, animateCards) ? `<div class="flex items-center gap-1.5 mt-1.5 flex-wrap">${renderExternalRatingPills(g.externalRatings, g.avg, true, animateCards)}</div>` : ''}
                    </div>
                    <div class="rounded-2xl min-w-[58px] px-2.5 py-2 text-center shrink-0" style="background:${m.bg}; box-shadow:${m.shadow};">
                      <div class="text-2xl font-black leading-none text-[#090c12] tabular-nums">${g.avg}</div>
                      <div class="text-[9px] font-extrabold uppercase text-[#090c12]/80 mt-0.5">${m.l}</div>
                    </div>
                  </div>
                </div>
              </div>

              ${cardPills ? `<div class="flex flex-wrap gap-1.5">${cardPills}</div>` : ''}

              <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                ${critSummary}
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.08]">
              <div class="flex items-center gap-1.5">
                <button type="button" data-home-jump-game="${esc(g.title)}" class="liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold text-slate-200 hover:text-white cursor-pointer">
                  Обзоры (${g.count})
                </button>
                <button type="button" data-edit-game-meta="${esc(g.key)}" title="Добавить или изменить жанры и метки" class="liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold text-[#7ccaf8] hover:border-[#66c0f4]/60 cursor-pointer">
                  + Теги
                </button>
              </div>
              ${!alreadyMine ? `<button type="button" data-rate-same-game="${esc(firstRevId)}" class="liquid-pill px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#d9ff00] hover:border-[#d9ff00]/60 hover:bg-[#d9ff00]/10 cursor-pointer">+ Оценить</button>` : '<span class="text-[11px] font-semibold text-[#d9ff00]/80 px-1">✓ Оценено</span>'}
            </div>
          </article>
        `;
      }).join('') + renderShowMore('games', list.length - visibleGames.length, 'md:col-span-2');
    }
