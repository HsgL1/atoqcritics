    function hasUserReviewedGame(appId, title) {
      if (!currentUser) return false;
      const numId = Number(appId) || 0;
      const normTitle = String(title || '').trim().toLowerCase();
      return reviews.some(r =>
        r.userId === currentUser.steam_id &&
        (numId > 0
          ? Number(r.appId) === numId
          : (Number(r.appId) === 0 && String(r.gameTitle || '').trim().toLowerCase() === normTitle))
      );
    }

    function renderGameButtons(gamesList, showHours, animate = false) {
      lastDisplayedGames = gamesList;
      return gamesList.map((g, idx) => {
        const delay = Math.min(idx * 24, 240);
        const reviewed = modalMode === 'review' && hasUserReviewedGame(g.appId, g.title);
        if (reviewed) {
          return `
            <div ${animate ? `style="animation-delay:${delay}ms;"` : ''} class="${animate ? 'anim-game-item' : ''} liquid-pill-static rounded-2xl p-2.5 flex items-center gap-3 text-left opacity-55 cursor-not-allowed">
              <img src="${esc(g.img)}" data-appid="${g.appId}" onerror="handleCoverError(this)" alt="${esc(g.title)}" class="w-20 h-10 rounded-xl object-cover shrink-0 bg-[#121a27] grayscale-[35%]" />
              <div class="min-w-0 flex-1">
                <div class="text-xs font-bold truncate text-slate-300">${esc(g.title)}</div>
                <div class="text-[11px] font-semibold text-[#d9ff00]/80">✓ Уже оценено</div>
              </div>
            </div>
          `;
        }
        return `
          <button type="button" data-pick-idx="${idx}" ${animate ? `style="animation-delay:${delay}ms;"` : ''} class="${animate ? 'anim-game-item' : ''} liquid-pill rounded-2xl bg-white/[0.05] hover:bg-white/[0.11] p-2.5 flex items-center gap-3 text-left cursor-pointer group">
            <img src="${esc(g.img)}" data-appid="${g.appId}" onerror="handleCoverError(this)" alt="${esc(g.title)}" class="w-20 h-10 rounded-xl object-cover shrink-0 bg-[#121a27] group-hover:scale-105 transition duration-200" />
            <div class="min-w-0">
              <div class="text-xs font-bold truncate group-hover:text-[#d9ff00] transition">${esc(g.title)}</div>
              <div class="text-[11px] ${showHours ? 'text-[#66c0f4]' : 'text-slate-400'}">${showHours ? `${g.hoursPlayed} ч. в Steam` : `Steam #${g.appId}`}</div>
            </div>
          </button>
        `;
      }).join('');
    }

    let steamSearchSeq = 0;
    let modalSearchPage = 1;
    let lastSteamSearchQuery = '';
    let lastSteamSearchItems = [];
    const MODAL_PAGE_SIZE = 16;

    function renderModalPagination(curPage, totalPages) {
      const el = document.getElementById('steam-search-pagination');
      if (!el) return;
      if (!totalPages || totalPages <= 1) {
        el.classList.add('hidden');
        el.innerHTML = '';
        return;
      }
      el.classList.remove('hidden');
      const pages = [];
      const addP = p => { if (p >= 1 && p <= totalPages && !pages.includes(p)) pages.push(p); };
      addP(1);
      for (let p = curPage - 1; p <= curPage + 1; p++) addP(p);
      addP(totalPages);
      pages.sort((a, b) => a - b);

      let htmlBtns = `<button type="button" data-mpage="${Math.max(1, curPage - 1)}" ${curPage <= 1 ? 'disabled' : ''} class="liquid-pill px-2.5 py-1 rounded-full text-xs font-bold ${curPage <= 1 ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer hover:text-[#d9ff00]'}">‹</button>`;
      let prev = 0;
      for (const p of pages) {
        if (prev && p - prev > 1) {
          htmlBtns += '<span class="px-1 text-xs text-slate-500 select-none">…</span>';
        }
        const active = p === curPage;
        htmlBtns += `<button type="button" data-mpage="${p}" class="liquid-pill ${active ? 'liquid-pill-active text-[#d9ff00]' : 'text-slate-300 hover:text-white'} min-w-[30px] px-2 py-1 rounded-full text-xs font-bold tabular-nums cursor-pointer">${p}</button>`;
        prev = p;
      }
      htmlBtns += `<button type="button" data-mpage="${Math.min(totalPages, curPage + 1)}" ${curPage >= totalPages ? 'disabled' : ''} class="liquid-pill px-2.5 py-1 rounded-full text-xs font-bold ${curPage >= totalPages ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer hover:text-[#d9ff00]'}">›</button>`;
      el.innerHTML = htmlBtns;
    }

    document.getElementById('steam-search-pagination').onclick = e => {
      const btn = e.target.closest('[data-mpage]');
      if (!btn || btn.disabled) return;
      const nextP = Number(btn.dataset.mpage) || 1;
      if (nextP === modalSearchPage) return;
      modalSearchPage = nextP;
      const box = document.getElementById('steam-search-results');
      if (box) box.scrollTop = 0;
      renderSearchResults(false);
    };

    async function renderSearchResults(animate = false, resetPage = false) {
      if (resetPage) modalSearchPage = 1;
      const mySeq = ++steamSearchSeq;
      const q = document.getElementById('steam-game-search').value.trim();
      const status = document.getElementById('steam-search-status');
      const box = document.getElementById('steam-search-results');
      if (searchTab === 'library') {
        if (libraryError && !myLibrary.length) {
          status.innerHTML = `<span class="text-rose-300">${esc(libraryError)}</span> <button type="button" id="btn-retry-lib" class="ml-2 underline text-[#d9ff00] cursor-pointer">Обновить</button>`;
          box.innerHTML = '';
          renderModalPagination(1, 0);
          const retry = document.getElementById('btn-retry-lib');
          if (retry) retry.onclick = async () => { status.textContent = 'Загрузка библиотеки Steam...'; await loadMyLibrary(); renderSearchResults(false, true); };
          return;
        }
        if (libraryPrivate && !myLibrary.length) {
          status.innerHTML = `Библиотека Steam скрыта настройками приватности. Откройте доступ к «Информации об играх» в настройках профиля Steam. <button type="button" id="btn-retry-lib" class="ml-2 underline text-[#d9ff00] cursor-pointer">Обновить</button>`;
          box.innerHTML = '';
          renderModalPagination(1, 0);
          const retry = document.getElementById('btn-retry-lib');
          if (retry) retry.onclick = async () => { status.textContent = 'Загрузка библиотеки Steam...'; await loadMyLibrary(); renderSearchResults(false, true); };
          return;
        }
        const baseLib = modalMode === 'review'
          ? myLibrary.filter(g => !hasUserReviewedGame(g.appId, g.title))
          : myLibrary;
        const allFiltered = baseLib.filter(g => !q || g.title.toLowerCase().includes(q.toLowerCase()));
        const totalPages = Math.max(1, Math.ceil(allFiltered.length / MODAL_PAGE_SIZE));
        if (modalSearchPage > totalPages) modalSearchPage = totalPages;
        const start = (modalSearchPage - 1) * MODAL_PAGE_SIZE;
        const pageItems = allFiltered.slice(start, start + MODAL_PAGE_SIZE);
        status.innerHTML = `${q ? `Доступно в библиотеке: ${allFiltered.length}` : (modalMode === 'review' ? `Без обзора в библиотеке: ${baseLib.length} из ${myLibrary.length}` : `В вашей библиотеке Steam: ${myLibrary.length} игр`)}${totalPages > 1 ? ` · стр. ${modalSearchPage} из ${totalPages}` : ''} <button type="button" id="btn-retry-lib" class="ml-2 underline text-[#66c0f4] cursor-pointer">Обновить</button>`;
        const retry = document.getElementById('btn-retry-lib');
        if (retry) retry.onclick = async () => { status.textContent = 'Обновление библиотеки Steam...'; await loadMyLibrary(); renderSearchResults(false, true); };
        box.innerHTML = renderGameButtons(pageItems, true, animate);
        renderModalPagination(modalSearchPage, totalPages);
        return;
      }

      // Весь каталог Steam — без ключевых слов листаем популярный каталог постранично!
      if (q.length < 2) {
        status.textContent = `Загрузка каталога Steam (стр. ${modalSearchPage})...`;
        if (animate) box.innerHTML = '';
        try {
          const r = await fetch(`/api/steam/browse?page=${modalSearchPage}&limit=${MODAL_PAGE_SIZE}`);
          if (mySeq !== steamSearchSeq) return;
          const d = await r.json();
          if (mySeq !== steamSearchSeq) return;
          const rawList = d.games || [];
          const list = modalMode === 'review' ? rawList.filter(g => !hasUserReviewedGame(g.appId, g.title)) : rawList;
          const totalPages = d.totalPages || 50;
          status.textContent = `Популярные игры Steam · стр. ${modalSearchPage} из ${totalPages}`;
          box.innerHTML = list.length
            ? renderGameButtons(list, false, animate)
            : '<div class="col-span-full py-6 text-center text-xs text-slate-400">Все игры на этой странице уже оценены — перейдите на следующую страницу.</div>';
          renderModalPagination(modalSearchPage, totalPages);
        } catch {
          if (mySeq !== steamSearchSeq) return;
          status.textContent = 'Не удалось загрузить каталог Steam — введите название игры для поиска.';
          renderModalPagination(1, 0);
        }
        return;
      }

      // Поиск по ключевому слову с постраничной навигацией
      let list = lastSteamSearchItems;
      if (q !== lastSteamSearchQuery) {
        status.textContent = 'Поиск в Steam...';
        if (animate) box.innerHTML = '';
        const r = await fetch('/api/steam/search?q=' + encodeURIComponent(q));
        if (mySeq !== steamSearchSeq) return;
        const d = await r.json();
        if (mySeq !== steamSearchSeq) return;
        list = d.games || [];
        lastSteamSearchQuery = q;
        lastSteamSearchItems = list;
      }
      const filteredSearch = modalMode === 'review' ? list.filter(g => !hasUserReviewedGame(g.appId, g.title)) : list;
      const totalPages = Math.max(1, Math.ceil(filteredSearch.length / MODAL_PAGE_SIZE));
      if (modalSearchPage > totalPages) modalSearchPage = totalPages;
      const start = (modalSearchPage - 1) * MODAL_PAGE_SIZE;
      const pageItems = filteredSearch.slice(start, start + MODAL_PAGE_SIZE);
      status.textContent = `Найдено в Steam: ${filteredSearch.length}${totalPages > 1 ? ` · стр. ${modalSearchPage} из ${totalPages}` : ''}`;
      box.innerHTML = pageItems.length
        ? renderGameButtons(pageItems, false, animate)
        : `<div class="col-span-full py-6 text-center text-xs text-slate-400">${list.length ? 'Все найденные игры уже оценены вами.' : 'Игры по этому запросу не найдены.'}</div>`;
      renderModalPagination(modalSearchPage, totalPages);
    }

    function openRateStep(game) {
      selectedGame = game;
      prefetchedRatings = null;
      if (game && (game.appId > 0 || game.title)) {
        const gSnapTitle = game.title;
        const gSnapAppId = Number(game.appId) || 0;
        fetch('/api/games/ratings/prefetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appId: gSnapAppId, gameTitle: gSnapTitle })
        }).then(r => r.ok ? r.json() : null).then(d => {
          if (d && d.ratings && selectedGame && selectedGame.title === gSnapTitle) {
            prefetchedRatings = d.ratings;
          }
        }).catch(() => {});
      }
      const searchStep = document.getElementById('modal-step-search');
      const form = document.getElementById('review-form');
      searchStep.classList.add('hidden');
      form.classList.remove('hidden', 'anim-step-right');
      void form.offsetWidth;
      form.classList.add('anim-step-right');

      document.getElementById('selected-game-banner').innerHTML = `<div class="flex items-center gap-3 min-w-0"><img src="${esc(game.img || makeFallbackCover(game.title))}" data-appid="${game.appId}" onerror="handleCoverError(this)" alt="${esc(game.title)}" class="w-20 h-10 rounded-xl object-cover shrink-0 bg-[#121a27]" /><div class="min-w-0"><div class="text-sm font-bold truncate">${esc(game.title)}</div><div class="text-xs text-slate-400">Steam #${game.appId}</div></div></div>${editingReviewId ? '' : '<button type="button" id="btn-back-search" class="liquid-pill px-3 py-1.5 rounded-full text-xs cursor-pointer shrink-0">Сменить</button>'}`;
      const backBtn = document.getElementById('btn-back-search');
      if (backBtn) {
        backBtn.onclick = () => {
          form.classList.add('hidden');
          searchStep.classList.remove('hidden', 'anim-step-left');
          void searchStep.offsetWidth;
          searchStep.classList.add('anim-step-left');
        };
      }
      if (!editingReviewId) {
        const owned = myLibrary.find(x => Number(x.appId) === Number(game.appId));
        document.getElementById('input-hours').value = owned ? owned.hoursPlayed : (game.hoursPlayed || '');
      }
      document.getElementById('toggle-no-narrative').checked = modalNoNarrative;
      renderModalSliders();
      updateScore();
    }

    function renderModalSliders() {
      const maxVal = modalNoNarrative ? 25 : 20;
      const activeCriteria = CRITERIA.filter(c => !(modalNoNarrative && c.key === 'narrative'));
      document.getElementById('criteria-sliders-container').innerHTML = activeCriteria.map(c => {
        const val = Math.min(maxVal, Math.max(0, Number(modalScores[c.key] || 0)));
        return `
          <div class="mr-9 sm:mr-0 rounded-2xl bg-white/[0.04] border border-white/[0.08] px-4 py-3 space-y-2 transition hover:border-white/15">
            <div class="flex justify-between text-sm tabular-nums">
              <span class="font-medium">${c.label}</span>
              <b id="cv-${c.key}" style="color:${c.color}">${Math.round(val)} / ${maxVal}</b>
            </div>
            <input
              type="range"
              min="0"
              max="${maxVal}"
              step="0.05"
              value="${val}"
              data-crit="${c.key}"
              data-color="${c.color}"
              data-max="${maxVal}"
              style="background:${sliderTrackBg(val, c.color, maxVal)};"
              class="criteria-slider"
            />
          </div>
        `;
      }).join('');
    }

    function updateScore() {
      const activeCriteria = CRITERIA.filter(c => !(modalNoNarrative && c.key === 'narrative'));
      const smoothTotal = activeCriteria.reduce((s, c) => s + Number(modalScores[c.key] || 0), 0);
      const displayTotal = activeCriteria.reduce((s, c) => s + Math.round(Number(modalScores[c.key] || 0)), 0);
      const m = scoreMeta(displayTotal);
      document.getElementById('live-score-number').textContent = displayTotal;
      document.getElementById('live-score-tier').textContent = m.l;
      document.getElementById('live-score-tier').style.color = m.c;
      const ring = document.getElementById('live-score-ring');
      ring.style.setProperty('--pct', smoothTotal);
      ring.style.setProperty('--ring-color', m.c);
    }
