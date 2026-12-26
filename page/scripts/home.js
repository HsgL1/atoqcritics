    function renderHomeStats() {
      // Group reviews by unique game (Steam appId or custom lowercase title)
      const gameMap = new Map();
      reviews.forEach(r => {
        const key = r.appId > 0 ? `steam_${r.appId}` : `custom_${(r.gameTitle || '').trim().toLowerCase()}`;
        if (!gameMap.has(key)) {
          gameMap.set(key, {
            key,
            appId: r.appId,
            title: r.gameTitle,
            img: r.gameImg,
            scores: [],
            authors: []
          });
        }
        const entry = gameMap.get(key);
        entry.scores.push(Number(r.total) || 0);
        entry.authors.push(r.authorName);
        if (!entry.img && r.gameImg) entry.img = r.gameImg;
      });

      const uniqueGames = Array.from(gameMap.values()).map(g => ({
        ...g,
        avg: Math.round(g.scores.reduce((a, b) => a + b, 0) / g.scores.length),
        count: g.scores.length
      }));

      const totalReviews = reviews.length;
      const totalUniqueGames = uniqueGames.length;
      const globalAvg = totalUniqueGames
        ? Math.round(uniqueGames.reduce((a, g) => a + g.avg, 0) / totalUniqueGames)
        : 0;
      const avgMeta = totalReviews ? scoreMeta(globalAvg) : { l: 'Нет оценок', bg: 'rgba(255,255,255,0.1)', c: '#94a3b8' };

      // 1) KPI Row
      document.getElementById('home-kpi-row').innerHTML = `
        <div class="liquid-glass rounded-[24px] p-3.5 sm:p-5 flex flex-col justify-between gap-2 overflow-hidden min-w-0">
          <div class="text-xs font-medium text-slate-400 truncate">Оценённых игр</div>
          <div class="flex flex-wrap items-end justify-between gap-1.5 min-w-0">
            <div class="text-2xl sm:text-4xl font-black text-white tabular-nums leading-none">${totalUniqueGames}</div>
            <span class="text-[10px] sm:text-[11px] font-semibold px-2 sm:px-2.5 py-0.5 rounded-full bg-[#66c0f4]/15 text-[#66c0f4] border border-[#66c0f4]/30 shrink-0">уникальных</span>
          </div>
        </div>
        <div class="liquid-glass rounded-[24px] p-3.5 sm:p-5 flex flex-col justify-between gap-2 overflow-hidden min-w-0">
          <div class="text-xs font-medium text-slate-400 truncate">Всего обзоров</div>
          <div class="flex flex-wrap items-end justify-between gap-1.5 min-w-0">
            <div class="text-2xl sm:text-4xl font-black text-[#d9ff00] tabular-nums leading-none">${totalReviews}</div>
            <span class="text-[10px] sm:text-[11px] font-semibold px-2 sm:px-2.5 py-0.5 rounded-full bg-[#d9ff00]/15 text-[#d9ff00] border border-[#d9ff00]/30 shrink-0">в ленте</span>
          </div>
        </div>
        <div class="liquid-glass rounded-[24px] p-4 sm:p-5 flex flex-col justify-between gap-2">
          <div class="text-xs font-medium text-slate-400">Средняя оценка игры</div>
          <div class="flex items-end justify-between gap-2">
            <div class="text-3xl sm:text-4xl font-black tabular-nums leading-none" style="color:${totalReviews ? avgMeta.c : '#94a3b8'}">${totalReviews ? globalAvg : '—'}</div>
            <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${totalReviews ? 'text-[#090c12]' : 'text-slate-400 bg-white/10'}" ${totalReviews ? `style="background:${avgMeta.bg};"` : ''}>${avgMeta.l}</span>
          </div>
        </div>
        <div class="liquid-glass rounded-[24px] p-3.5 sm:p-5 flex flex-col justify-between gap-2 overflow-hidden min-w-0">
          <div class="text-xs font-medium text-slate-400 truncate">Гиен на сайте</div>
          <div class="flex flex-wrap items-end justify-between gap-1.5 min-w-0">
            <div class="text-2xl sm:text-4xl font-black text-[#eaf4ff] tabular-nums leading-none">${users.length}</div>
            <span class="text-[10px] sm:text-[11px] font-semibold px-2 sm:px-2.5 py-0.5 rounded-full bg-white/10 text-slate-300 border border-white/15 shrink-0">Steam</span>
          </div>
        </div>
      `;

      // 2) Categories from Слабо (0-54) to Шедевр (90-100) by unique rated games
      const cats = [
        { key: 'weak', label: 'Слабо', range: '0–54', count: uniqueGames.filter(g => g.avg < 55).length, color: '#fb7185', bg: 'linear-gradient(135deg, #fb7185 0%, #f43f5e 100%)', fill: 'rgba(244,63,94,0.28)' },
        { key: 'ok', label: 'Неплохо', range: '55–74', count: uniqueGames.filter(g => g.avg >= 55 && g.avg < 75).length, color: '#fbbf24', bg: 'linear-gradient(135deg, #fde047 0%, #f59e0b 100%)', fill: 'rgba(251,191,36,0.26)' },
        { key: 'great', label: 'Отлично', range: '75–89', count: uniqueGames.filter(g => g.avg >= 75 && g.avg < 90).length, color: '#38e8b0', bg: 'linear-gradient(135deg, #5ce1e6 0%, #34d399 100%)', fill: 'rgba(56,232,176,0.28)' },
        { key: 'master', label: 'Шедевр', range: '90–100', count: uniqueGames.filter(g => g.avg >= 90).length, color: '#d9ff00', bg: 'linear-gradient(135deg, #d9ff00 0%, #9ef01a 100%)', fill: 'rgba(217,255,0,0.28)' }
      ];

      document.getElementById('home-dist-subtitle').textContent = totalUniqueGames
        ? `Всего игр в статистике: ${totalUniqueGames}`
        : 'Появится после первых оценок';

      const stackedEl = document.getElementById('home-stacked-bar');
      if (!totalUniqueGames) {
        stackedEl.innerHTML = '<div class="w-full h-full rounded-full bg-white/[0.04]"></div>';
      } else {
        stackedEl.innerHTML = cats
          .filter(c => c.count > 0)
          .map(c => {
            const pct = (c.count / totalUniqueGames) * 100;
            return `<button type="button" data-jump-games-cat="${c.key}" title="${c.label}: ${c.count} (${Math.round(pct)}%) — открыть в каталоге" class="h-full rounded-full transition-all duration-500 hover:brightness-110 cursor-pointer" style="width:${pct}%; background:${c.bg};"></button>`;
          }).join('');
      }

      document.getElementById('home-category-grid').innerHTML = cats.map(c => {
        const pct = totalUniqueGames ? Math.round((c.count / totalUniqueGames) * 100) : 0;
        return `
          <button
            type="button"
            data-jump-games-cat="${c.key}"
            class="w-full text-left relative overflow-hidden rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-white/25 p-3.5 space-y-2 transition hover:-translate-y-0.5 cursor-pointer group"
          >
            <div class="absolute inset-y-0 left-0 transition-all duration-500 pointer-events-none" style="width:${pct}%; background:${c.fill};"></div>
            <div class="relative z-10 flex items-center justify-between gap-2">
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold text-[#090c12] shadow-sm group-hover:scale-105 transition" style="background:${c.bg};">${c.label}</span>
              <span class="text-[11px] text-slate-300 font-medium">${c.range}</span>
            </div>
            <div class="relative z-10 flex items-baseline justify-between pt-1">
              <span class="text-2xl font-black text-white tabular-nums">${c.count}</span>
              <span class="text-xs font-semibold text-slate-300 group-hover:text-white transition tabular-nums">${pct}% →</span>
            </div>
          </button>
        `;
      }).join('');

      // 3) & 4) Top Highest & Top Lowest Rated Games across the whole site
      function renderSiteGameRow(g, idx) {
        const m = scoreMeta(g.avg);
        const cover = g.img || (g.appId > 0 ? `/api/steam/cover/${g.appId}` : makeFallbackCover(g.title));
        return `
          <button
            type="button"
            data-home-jump-game="${esc(g.title)}"
            class="w-full rounded-2xl bg-white/[0.045] hover:bg-white/[0.1] border border-white/[0.09] hover:border-white/20 p-2.5 flex items-center gap-3 text-left transition cursor-pointer group"
          >
            <span class="w-6 text-center text-xs font-black text-slate-400 shrink-0">#${idx + 1}</span>
            <img
              src="${esc(cover)}"
              data-appid="${g.appId}"
              onerror="handleCoverError(this)"
              alt="${esc(g.title)}"
              class="w-20 h-10 rounded-xl object-cover bg-[#121a27] shrink-0 group-hover:scale-105 transition"
            />
            <div class="min-w-0 flex-1">
              <div class="text-sm font-bold text-white truncate group-hover:text-[#d9ff00] transition">${esc(g.title)}</div>
              <div class="text-[11px] text-slate-400 truncate">
                ${g.count === 1 ? `Оценил: ${esc(g.authors[0])}` : `Оценок: ${g.count}`}
              </div>
            </div>
            <div class="rounded-xl min-w-[48px] px-2.5 py-1.5 text-center shrink-0" style="background:${m.bg}; box-shadow:${m.shadow};">
              <div class="text-base font-black leading-none text-[#090c12] tabular-nums">${g.avg}</div>
            </div>
          </button>
        `;
      }

      const bestGames = [...uniqueGames].sort((a, b) => b.avg - a.avg || b.count - a.count).slice(0, 5);
      const worstGames = [...uniqueGames].sort((a, b) => a.avg - b.avg || b.count - a.count).slice(0, 5);

      document.getElementById('home-top-best').innerHTML = bestGames.length
        ? bestGames.map(renderSiteGameRow).join('')
        : '<div class="text-xs text-slate-400 py-6 text-center">Пока нет оценённых игр</div>';

      document.getElementById('home-top-worst').innerHTML = worstGames.length
        ? worstGames.map(renderSiteGameRow).join('')
        : '<div class="text-xs text-slate-400 py-6 text-center">Пока нет оценённых игр</div>';

      // 5) Top Most Active Users by review count
      const userStats = users.map(u => {
        const uRevs = reviews.filter(r => r.userId === u.steam_id);
        const avg = uRevs.length ? Math.round(uRevs.reduce((a, b) => a + (Number(b.total) || 0), 0) / uRevs.length) : null;
        return { ...u, reviewCount: uRevs.length, avg };
      }).sort((a, b) => b.reviewCount - a.reviewCount);

      const maxReviews = Math.max(1, ...userStats.map(u => u.reviewCount));
      const medalColors = ['#d9ff00', '#5ce1e6', '#fbbf24'];

      document.getElementById('home-active-users').innerHTML = userStats.length
        ? userStats.map((u, idx) => {
            const pct = u.reviewCount ? Math.max(6, Math.round((u.reviewCount / maxReviews) * 100)) : 0;
            const rankColor = medalColors[idx] || '#94a3b8';
            const avgM = u.avg !== null ? scoreMeta(u.avg) : null;
            return `
              <button
                type="button"
                data-open-profile="${esc(u.steam_id)}"
                class="w-full relative overflow-hidden rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-white/20 p-3 flex items-center gap-3.5 text-left transition cursor-pointer group"
              >
                <div class="absolute inset-y-0 left-0 transition-all duration-500 pointer-events-none" style="width:${pct}%; background:linear-gradient(90deg, rgba(102,192,244,0.16) 0%, rgba(217,255,0,0.12) 100%);"></div>
                <span class="relative z-10 w-7 text-center text-sm font-black shrink-0 tabular-nums" style="color:${rankColor}">#${idx + 1}</span>
                <img src="${esc(u.avatar || '/logo.jpg')}" class="relative z-10 w-10 h-10 rounded-full object-cover border border-white/20 shrink-0 group-hover:scale-105 transition" />
                <div class="relative z-10 min-w-0 flex-1">
                  <div class="text-sm sm:text-base font-bold text-white truncate group-hover:text-[#d9ff00] transition">${esc(u.name)}</div>
                  <div class="text-[11px] text-slate-400">
                    ${u.avg !== null ? `Средний балл: <span class="font-bold" style="color:${avgM.c}">${u.avg}</span>` : 'Пока без оценок'}
                  </div>
                </div>
                <div class="relative z-10 shrink-0 px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/15 text-xs sm:text-sm font-extrabold text-white tabular-nums">
                  ${u.reviewCount} <span class="font-normal text-slate-300 text-[11px]">оц.</span>
                </div>
              </button>
            `;
          }).join('')
        : '<div class="text-xs text-slate-400 py-6 text-center">Пока нет пользователей</div>';
    }
