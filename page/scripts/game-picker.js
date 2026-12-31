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
        const reviewed = modalMode === 'review' && hasUserReviewedGame(g.appId, g.title);
        const note = showHours ? `${formatHours(g.hoursPlayed)} в Steam` : '';
        if (reviewed) {
          return `<div class="pick-g is-done">${headerImg(g.appId, g.title, g.img)}<span><b>${esc(g.title)}</b><span class="label-sm soft">Уже оценена</span></span></div>`;
        }
        return `<button type="button" data-pick-idx="${idx}" class="pick-g">${headerImg(g.appId, g.title, g.img)}<span><b>${esc(g.title)}</b>${note ? `<span class="label-sm soft num">${note}</span>` : ''}</span></button>`;
      }).join('');
    }

    let steamSearchSeq = 0;
    let modalSearchPage = 1;
    let lastSteamSearchQuery = '';
    let lastSteamSearchItems = [];
    const MODAL_PAGE_SIZE = 16;
    // Ровные плашки на месте будущих игр
    const pickSkeleton = '<div class="pick-g skel"><span></span><span></span></div>'.repeat(8);

    async function loadBrowse(page) {
      const r = await fetch(`/api/steam/browse?page=${page}&limit=${MODAL_PAGE_SIZE}`);
      if (!r.ok) throw new Error('Каталог Steam не загрузился');
      return r.json();
    }
    const browseFirst = readyList(() => loadBrowse(1));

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

      const step = (to, name, off) => `<button type="button" data-mpage="${to}" ${off ? 'disabled' : ''} class="icon-btn" aria-label="${name}">${name === 'Назад' ? '<i data-lucide="chevron-left" class="icon"></i>' : '<i data-lucide="chevron-right" class="icon"></i>'}</button>`;
      let htmlBtns = step(Math.max(1, curPage - 1), 'Назад', curPage <= 1);
      let prev = 0;
      for (const p of pages) {
        if (prev && p - prev > 1) htmlBtns += '<span class="soft">…</span>';
        const active = p === curPage;
        htmlBtns += `<button type="button" data-mpage="${p}" class="flt num ${active ? 'is-on' : ''}" ${active ? 'aria-current="page"' : ''} aria-label="Страница ${p}">${p}</button>`;
        prev = p;
      }
      htmlBtns += step(Math.min(totalPages, curPage + 1), 'Дальше', curPage >= totalPages);
      el.innerHTML = htmlBtns;
      paintIcons();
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
          status.innerHTML = `<p class="plate err">${esc(libraryError)}</p><button type="button" id="btn-retry-lib" class="link">Обновить</button>`;
          box.innerHTML = '';
          renderModalPagination(1, 0);
          const retry = document.getElementById('btn-retry-lib');
          if (retry) retry.onclick = async () => { status.textContent = 'Загружаю библиотеку Steam…'; await loadMyLibrary(); renderSearchResults(false, true); };
          return;
        }
        if (libraryPrivate && !myLibrary.length) {
          status.innerHTML = `<p class="plate">Библиотека Steam скрыта настройками приватности. Открой доступ к «Информации об играх» в профиле Steam и обнови.</p><button type="button" id="btn-retry-lib" class="link">Обновить</button>`;
          box.innerHTML = '';
          renderModalPagination(1, 0);
          const retry = document.getElementById('btn-retry-lib');
          if (retry) retry.onclick = async () => { status.textContent = 'Загружаю библиотеку Steam…'; await loadMyLibrary(); renderSearchResults(false, true); };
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
        const libCount = q ? `Нашлось в библиотеке: ${allFiltered.length}` : (modalMode === 'review' ? `Без обзора: ${baseLib.length} из ${myLibrary.length}` : `Игр в библиотеке: ${myLibrary.length}`);
        status.innerHTML = `<span>${libCount}</span> <button type="button" id="btn-retry-lib" class="link">Обновить</button>`;
        const retry = document.getElementById('btn-retry-lib');
        if (retry) retry.onclick = async () => { status.textContent = 'Обновляю библиотеку Steam…'; await loadMyLibrary(); renderSearchResults(false, true); };
        box.innerHTML = renderGameButtons(pageItems, true, animate);
        renderModalPagination(modalSearchPage, totalPages);
        return;
      }

      // Весь каталог Steam — без ключевых слов листаем популярный каталог постранично!
      if (q.length < 2) {
        const ready = modalSearchPage === 1 ? browseFirst.peek() : null;
        if (!ready) {
          status.textContent = 'Загружаю каталог Steam…';
          if (animate) box.innerHTML = pickSkeleton;
        }
        try {
          const d = ready || await (modalSearchPage === 1 ? browseFirst.refresh() : loadBrowse(modalSearchPage));
          if (mySeq !== steamSearchSeq) return;
          const rawList = d.games || [];
          const list = modalMode === 'review' ? rawList.filter(g => !hasUserReviewedGame(g.appId, g.title)) : rawList;
          const totalPages = d.totalPages || 50;
          status.textContent = 'Популярное в Steam';
          box.innerHTML = list.length
            ? renderGameButtons(list, false, animate)
            : '<p class="soft">Всё на этой странице у тебя уже оценено. Листай дальше.</p>';
          renderModalPagination(modalSearchPage, totalPages);
        } catch {
          if (mySeq !== steamSearchSeq) return;
          status.textContent = 'Каталог Steam не загрузился. Впиши название игры, поиск работает отдельно.';
          box.innerHTML = '';
          renderModalPagination(1, 0);
        }
        return;
      }

      // Поиск по ключевому слову с постраничной навигацией
      let list = lastSteamSearchItems;
      if (q !== lastSteamSearchQuery) {
        status.textContent = 'Ищу в Steam…';
        if (animate) box.innerHTML = pickSkeleton;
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
      status.textContent = `Нашлось в Steam: ${filteredSearch.length}`;
      box.innerHTML = pageItems.length
        ? renderGameButtons(pageItems, false, animate)
        : `<p class="soft">${list.length ? 'Всё, что нашлось, у тебя уже оценено.' : 'Ничего не нашли. Проверь название или добавь свою игру.'}</p>`;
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
      const subtitle = document.getElementById('modal-subtitle');
      if (!editingReviewId) subtitle.textContent = 'Двигай ползунки, балл посчитается сам';
      searchStep.classList.add('hidden');
      form.classList.remove('hidden', 'anim-step-right');
      void form.offsetWidth;
      form.classList.add('anim-step-right');

      document.getElementById('selected-game-banner').innerHTML = `${headerImg(Number(game.appId) || 0, game.title, game.img)}<span class="title">${esc(game.title)}</span>${editingReviewId ? '' : '<button type="button" id="btn-back-search" class="btn-2">Другая игра</button>'}`;
      const backBtn = document.getElementById('btn-back-search');
      if (backBtn) {
        backBtn.onclick = () => {
          form.classList.add('hidden');
          subtitle.textContent = 'Поиск по всему каталогу Steam или твоей библиотеке';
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
      const ring = document.getElementById('live-score-ring');
      ring.classList.remove('slap');
      void ring.offsetWidth;
      ring.classList.add('slap');
    }

    function renderModalSliders() {
      const maxVal = modalNoNarrative ? 25 : 20;
      const activeCriteria = CRITERIA.filter(c => !(modalNoNarrative && c.key === 'narrative'));
      document.getElementById('criteria-sliders-container').innerHTML = activeCriteria.map(c => {
        const val = Math.min(maxVal, Math.max(0, Number(modalScores[c.key] || 0)));
        return `
          <div class="slide">
            <label for="crit-${c.key}">${c.label}</label>
            <b id="cv-${c.key}" class="num">${Math.round(val)} / ${maxVal}</b>
            <input id="crit-${c.key}" type="range" min="0" max="${maxVal}" step="0.05" value="${val}" data-crit="${c.key}" data-max="${maxVal}" aria-valuetext="${Math.round(val)} из ${maxVal}" style="background-image:${sliderTrackBg(val, maxVal)};" class="criteria-slider" />
          </div>
        `;
      }).join('');
    }

    function updateScore() {
      const activeCriteria = CRITERIA.filter(c => !(modalNoNarrative && c.key === 'narrative'));
      const displayTotal = activeCriteria.reduce((s, c) => s + Math.round(Number(modalScores[c.key] || 0)), 0);
      const m = scoreMeta(displayTotal);
      document.getElementById('live-score-number').textContent = displayTotal;
      document.getElementById('live-score-tier').textContent = m.l;
      const ring = document.getElementById('live-score-ring');
      ['master', 'great', 'ok', 'weak'].forEach(k => ring.classList.toggle('tag-' + k, k === m.key));
    }
