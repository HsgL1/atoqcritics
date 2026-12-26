    document.getElementById('nav-brand').onclick = document.getElementById('nav-home').onclick = document.getElementById('mnav-home').onclick = () => { activeView = 'home'; openEmojiPickerId = null; renderApp(true); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    document.getElementById('nav-feed').onclick = document.getElementById('mnav-feed').onclick = document.getElementById('btn-back-to-feed').onclick = () => { activeView = 'feed'; openEmojiPickerId = null; renderApp(true); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    document.getElementById('nav-games').onclick = document.getElementById('mnav-games').onclick = () => { activeView = 'games'; openEmojiPickerId = null; renderApp(true); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    document.getElementById('nav-profile').onclick = document.getElementById('mnav-profile').onclick = () => { activeView = 'profile'; profileUserId = currentUser.steam_id; openEmojiPickerId = null; renderApp(true); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    document.getElementById('btn-cancel-logout').onclick = () => document.getElementById('logout-modal').classList.add('hidden');
    document.getElementById('logout-modal').onclick = e => { if (e.target.id === 'logout-modal') document.getElementById('logout-modal').classList.add('hidden'); };
    document.getElementById('btn-confirm-logout').onclick = async () => { await fetch('/api/logout', { method: 'POST' }); forgetSnapshot(); location.reload(); };
    document.getElementById('btn-new-review').onclick = () => {
      openEmojiPickerId = null;
      editingReviewId = null;
      modalMode = 'review';
      document.getElementById('btn-start-custom-review').textContent = 'Перейти к оценке →';
      modalScores = { gameplay: 16, visuals: 16, narrative: 16, audio: 16, emotions: 16 };
      modalNoNarrative = false;
      document.getElementById('modal-title').textContent = 'Новый обзор';
      document.getElementById('modal-subtitle').textContent = 'Поиск по всему каталогу Steam или вашей библиотеке';
      document.getElementById('btn-publish-review').textContent = 'Опубликовать';
      document.getElementById('input-review-text').value = '';
      document.getElementById('input-hours').value = '';
      document.getElementById('custom-game-title').value = '';
      if (document.getElementById('custom-game-genres')) document.getElementById('custom-game-genres').value = '';
      if (document.getElementById('custom-game-tags')) document.getElementById('custom-game-tags').value = '';
      document.getElementById('custom-game-url').value = '';
      document.getElementById('custom-game-file').value = '';
      customCoverDataUrl = '';
      document.getElementById('custom-game-preview-wrap').classList.add('hidden');
      document.getElementById('steam-search-results').innerHTML = '';
      openModal();
      const searchStep = document.getElementById('modal-step-search');
      searchStep.classList.remove('hidden', 'anim-step-left');
      void searchStep.offsetWidth;
      searchStep.classList.add('anim-step-left');
      document.getElementById('review-form').classList.add('hidden');
      setSearchTab('all');
    };
    document.getElementById('btn-close-modal').onclick = document.getElementById('btn-cancel-review').onclick = () => closeModal();
    document.getElementById('review-modal').onclick = e => { if (e.target.id === 'review-modal') closeModal(); };
    let customCoverDataUrl = '';

    let existingCustomGamesList = [];

    function renderExistingCustomGames() {
      const seen = new Map();
      reviews.forEach(r => {
        if (Number(r.appId) === 0 && r.gameTitle) {
          if (hasUserReviewedGame(0, r.gameTitle)) return;
          const key = r.gameTitle.trim().toLowerCase();
          if (!seen.has(key)) {
            seen.set(key, { appId: 0, title: r.gameTitle, img: r.gameImg || makeFallbackCover(r.gameTitle) });
          }
        }
      });
      existingCustomGamesList = Array.from(seen.values());
      const wrap = document.getElementById('existing-custom-games-wrap');
      const box = document.getElementById('existing-custom-games-list');
      if (!existingCustomGamesList.length) {
        wrap.classList.add('hidden');
        box.innerHTML = '';
        return;
      }
      wrap.classList.remove('hidden');
      box.innerHTML = existingCustomGamesList.map((g, idx) => `
        <button type="button" data-pick-custom-idx="${idx}" class="liquid-pill rounded-2xl bg-white/[0.05] hover:bg-white/[0.11] p-2 flex items-center gap-2.5 text-left cursor-pointer group">
          <img src="${esc(g.img)}" alt="${esc(g.title)}" class="w-16 h-9 rounded-lg object-cover shrink-0 bg-[#121a27]" />
          <div class="min-w-0">
            <div class="text-xs font-bold truncate group-hover:text-[#d9ff00] transition">${esc(g.title)}</div>
            <div class="text-[10px] text-slate-400">Своя игра</div>
          </div>
        </button>
      `).join('');
    }

    function processCoverBlob(blob, toastText = '') {
      if (!blob) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const W = 460, H = 215;
          canvas.width = W; canvas.height = H;
          const ctx = canvas.getContext('2d');
          const scale = Math.max(W / img.width, H / img.height);
          const sw = img.width * scale, sh = img.height * scale;
          ctx.drawImage(img, (W - sw) / 2, (H - sh) / 2, sw, sh);
          customCoverDataUrl = canvas.toDataURL('image/jpeg', 0.84);
          document.getElementById('custom-game-url').value = '';
          document.getElementById('custom-game-preview').src = customCoverDataUrl;
          document.getElementById('custom-game-preview-wrap').classList.remove('hidden');
          if (toastText) showToast(toastText);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(blob);
    }

    function setSearchTab(tab) {
      searchTab = tab;
      document.getElementById('tab-all-steam').classList.toggle('liquid-pill-active', tab === 'all');
      document.getElementById('tab-my-library').classList.toggle('liquid-pill-active', tab === 'library');
      document.getElementById('tab-custom-game').classList.toggle('liquid-pill-active', tab === 'custom');
      document.getElementById('steam-search-panel').classList.toggle('hidden', tab === 'custom');
      document.getElementById('custom-game-panel').classList.toggle('hidden', tab !== 'custom');
      if (tab === 'custom') renderExistingCustomGames();
      else renderSearchResults(true, true);
    }

    document.getElementById('tab-all-steam').onclick = () => setSearchTab('all');
    document.getElementById('tab-my-library').onclick = () => setSearchTab('library');
    document.getElementById('tab-custom-game').onclick = () => setSearchTab('custom');

    document.getElementById('existing-custom-games-list').onclick = e => {
      const b = e.target.closest('[data-pick-custom-idx]');
      if (!b) return;
      const g = existingCustomGamesList[Number(b.dataset.pickCustomIdx)];
      if (!g) return;
      if (modalMode === 'list_want') addGameToUserList(g, 'want');
      else if (modalMode === 'list_playing') addGameToUserList(g, 'playing');
      else openRateStep(g);
    };

    document.getElementById('custom-game-file').onchange = e => {
      const file = e.target.files && e.target.files[0];
      if (file) processCoverBlob(file);
    };

    document.getElementById('btn-paste-cover').onclick = async () => {
      if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const imgType = item.types.find(t => t.startsWith('image/'));
            if (imgType) {
              const blob = await item.getType(imgType);
              processCoverBlob(blob, 'Обложка вставлена из буфера!');
              return;
            }
          }
          showToast('В буфере нет картинки — скопируйте изображение и нажмите Ctrl+V');
        } catch {
          showToast('Нажмите Ctrl+V прямо на этой странице, чтобы вставить картинку');
        }
      } else {
        showToast('Нажмите Ctrl+V прямо на этой странице, чтобы вставить картинку');
      }
    };

    document.addEventListener('paste', e => {
      const modalOpen = !document.getElementById('review-modal').classList.contains('hidden');
      const customOpen = !document.getElementById('custom-game-panel').classList.contains('hidden');
      if (!modalOpen || !customOpen) return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          e.preventDefault();
          const blob = item.getAsFile();
          if (blob) processCoverBlob(blob, 'Обложка вставлена из буфера!');
          return;
        }
      }
    });

    document.getElementById('custom-game-url').oninput = e => {
      const url = e.target.value.trim();
      customCoverDataUrl = '';
      if (url) {
        document.getElementById('custom-game-preview').src = url;
        document.getElementById('custom-game-preview-wrap').classList.remove('hidden');
      } else {
        document.getElementById('custom-game-preview-wrap').classList.add('hidden');
      }
    };

    document.getElementById('btn-start-custom-review').onclick = () => {
      const title = document.getElementById('custom-game-title').value.trim();
      if (!title) {
        showToast('Введите название игры');
        document.getElementById('custom-game-title').focus();
        return;
      }
      const cover = customCoverDataUrl || document.getElementById('custom-game-url').value.trim() || makeVerticalFallbackPoster(title);
      if (modalMode === 'list_want') {
        addGameToUserList({ appId: 0, title, img: cover }, 'want');
        return;
      }
      if (modalMode === 'list_playing') {
        addGameToUserList({ appId: 0, title, img: cover }, 'playing');
        return;
      }
      if (hasUserReviewedGame(0, title)) {
        showToast('Вы уже оценили эту игру — отредактируйте существующий обзор');
        return;
      }
      const initGenres = (document.getElementById('custom-game-genres')?.value || '').split(',').map(x => x.trim()).filter(Boolean);
      const initTags = (document.getElementById('custom-game-tags')?.value || '').split(',').map(x => x.trim()).filter(Boolean);
      openRateStep({ appId: 0, title, img: cover, initGenres, initTags });
    };
    document.getElementById('steam-game-search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => renderSearchResults(false, true), 200); };
    async function addGameToUserList(game, listType) {
      const tempId = 'lst_tmp_' + Date.now();
      // Optimistic add / move
      userGameLists = userGameLists.filter(x => !(x.userId === currentUser.steam_id && (game.appId > 0 ? x.appId === Number(game.appId) : (x.appId === 0 && x.gameTitle.toLowerCase() === game.title.trim().toLowerCase()))));
      const minOrd = userGameLists
        .filter(x => x.userId === currentUser.steam_id && x.listType === listType)
        .reduce((m, x) => Math.min(m, Number(x.sortOrder) || 0), 1);
      userGameLists.unshift({
        id: tempId,
        userId: currentUser.steam_id,
        listType,
        appId: Number(game.appId) || 0,
        gameTitle: game.title,
        gameImg: game.img || '',
        sortOrder: minOrd - 1,
        createdAt: Date.now()
      });
      closeModal();
      renderApp(false);
      showToast(listType === 'playing' ? `«${game.title}» добавлена в «Играю»` : `«${game.title}» добавлена в «Хочу поиграть»`);
      fetch('/api/lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listType, appId: game.appId, gameTitle: game.title, gameImg: game.img })
      }).then(r => r.ok ? r.json() : null).then(d => {
        if (d && d.lists) {
          userGameLists = d.lists;
          const realId = d.id || (d.item && d.item.id);
          if (realId) {
            document.querySelectorAll(`[data-list-card-id="${tempId}"]`).forEach(el => { el.dataset.listCardId = realId; });
            document.querySelectorAll(`[data-del-list-item="${tempId}"]`).forEach(el => { el.dataset.delListItem = realId; });
            document.querySelectorAll(`[data-move-list-item="${tempId}"]`).forEach(el => { el.dataset.moveListItem = realId; });
            document.querySelectorAll(`[data-rate-from-list="${tempId}"]`).forEach(el => { el.dataset.rateFromList = realId; });
          }
        }
      }).catch(() => {});
    }

    document.getElementById('steam-search-results').onclick = e => {
      const b = e.target.closest('[data-pick-idx]');
      if (!b) return;
      const g = lastDisplayedGames[Number(b.dataset.pickIdx)];
      if (!g) return;
      if (modalMode === 'list_want') addGameToUserList(g, 'want');
      else if (modalMode === 'list_playing') addGameToUserList(g, 'playing');
      else openRateStep(g);
    };
    document.getElementById('toggle-no-narrative').onchange = e => {
      const next = e.target.checked;
      if (next === modalNoNarrative) return;
      const oldMax = modalNoNarrative ? 25 : 20;
      const newMax = next ? 25 : 20;
      modalNoNarrative = next;
      ['gameplay', 'visuals', 'audio', 'emotions'].forEach(k => {
        modalScores[k] = Math.min(newMax, Math.max(0, Math.round((Number(modalScores[k] || 0) / oldMax) * newMax)));
      });
      if (!modalNoNarrative && (!modalScores.narrative || modalScores.narrative <= 0)) {
        modalScores.narrative = 16;
      }
      renderModalSliders();
      updateScore();
    };

    document.getElementById('criteria-sliders-container').oninput = e => {
      const key = e.target.dataset.crit;
      if (!key) return;
      const maxVal = Number(e.target.dataset.max || (modalNoNarrative ? 25 : 20));
      const rawVal = Number(e.target.value);
      modalScores[key] = rawVal;
      e.target.style.background = sliderTrackBg(rawVal, e.target.dataset.color || '#d9ff00', maxVal);
      document.getElementById('cv-' + key).textContent = `${Math.round(rawVal)} / ${maxVal}`;
      updateScore();
    };
    document.getElementById('review-form').onsubmit = e => {
      e.preventDefault();
      if (!selectedGame) return;
      const isEdit = Boolean(editingReviewId);
      const editId = editingReviewId;
      const gameSnapshot = { ...selectedGame };
      const noNarSnapshot = modalNoNarrative;
      const hoursVal = document.getElementById('input-hours').value;
      const textVal = document.getElementById('input-review-text').value.trim();

      const roundedScores = {};
      CRITERIA.forEach(c => {
        roundedScores[c.key] = (noNarSnapshot && c.key === 'narrative') ? 0 : Math.round(Number(modalScores[c.key]));
      });
      const totalScore = CRITERIA.reduce((acc, c) => acc + (noNarSnapshot && c.key === 'narrative' ? 0 : roundedScores[c.key]), 0);
      const numHours = hoursVal !== '' && !Number.isNaN(Number(hoursVal)) ? Number(hoursVal) : null;

      // Optimistic instant update + immediate smooth exit animation (0 ms delay!)
      const prevReviewsBackup = [...reviews];
      if (isEdit) {
        const existing = reviews.find(x => x.id === editId);
        if (existing) {
          existing.scores = { ...roundedScores };
          existing.total = totalScore;
          existing.noNarrative = noNarSnapshot;
          existing.hoursPlayed = numHours;
          existing.text = textVal;
        }
      } else {
        const tmpRevId = 'rev_tmp_' + Date.now();
        const hadPrefetchedRatings = Boolean(prefetchedRatings && (prefetchedRatings.mcScore != null || prefetchedRatings.ocScore != null));
        lastPublishedReviewId = hadPrefetchedRatings ? tmpRevId : null;
        window._hadPrefetchedOnPublish = hadPrefetchedRatings;
        reviews.unshift({
          id: tmpRevId,
          externalRatings: prefetchedRatings || null,
          _loadingRatings: !hadPrefetchedRatings,
          userId: currentUser.steam_id,
          authorName: currentUser.name,
          authorAvatar: currentUser.avatar || '/logo.jpg',
          appId: gameSnapshot.appId,
          gameTitle: gameSnapshot.title,
          gameImg: gameSnapshot.img,
          gameGenres: gameSnapshot.appId === 0 ? ['Сторонняя игра', ...(gameSnapshot.initGenres || [])] : [],
          gameTags: gameSnapshot.initTags || [],
          customGenres: gameSnapshot.initGenres || [],
          customTags: gameSnapshot.initTags || [],
          scores: { ...roundedScores },
          total: totalScore,
          noNarrative: noNarSnapshot,
          hoursPlayed: numHours,
          achUnlocked: null,
          achTotal: null,
          text: textVal,
          createdAt: Date.now(),
          likes: [],
          dislikes: [],
          comments: [],
          reactions: {}
        });
      }

      if (!isEdit) {
        userGameLists = userGameLists.filter(x => !(x.userId === currentUser.steam_id && (gameSnapshot.appId > 0 ? x.appId === Number(gameSnapshot.appId) : (x.appId === 0 && x.gameTitle.toLowerCase() === gameSnapshot.title.trim().toLowerCase()))));
      }
      editingReviewId = null;
      document.getElementById('input-review-text').value = '';
      closeModal();
      renderApp(false);
      showToast(isEdit ? 'Обзор обновлён!' : 'Обзор опубликован!');

      const url = isEdit ? `/api/reviews/${editId}` : '/api/reviews';
      const method = isEdit ? 'PUT' : 'POST';
      const payload = isEdit
        ? { scores: roundedScores, noNarrative: noNarSnapshot, hoursPlayed: hoursVal, text: textVal }
        : { appId: gameSnapshot.appId, gameTitle: gameSnapshot.title, gameImg: gameSnapshot.img, scores: roundedScores, noNarrative: noNarSnapshot, hoursPlayed: hoursVal, text: textVal };

      fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(async r => {
        const respData = await r.json().catch(() => ({}));
        if (!r.ok) {
          reviews = prevReviewsBackup;
          renderApp(false);
          showToast(respData.error || 'Не удалось сохранить обзор');
          return;
        }
        if (!isEdit && ((gameSnapshot.initGenres && gameSnapshot.initGenres.length) || (gameSnapshot.initTags && gameSnapshot.initTags.length))) {
          const mr = await fetch('/api/games/meta', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              appId: gameSnapshot.appId,
              gameTitle: gameSnapshot.title,
              genres: gameSnapshot.initGenres || [],
              tags: gameSnapshot.initTags || []
            })
          }).catch(() => null);
          if (mr && mr.ok) {
            const md = await mr.json();
            if (md && md.reviews) respData.reviews = md.reviews;
          }
        }
        if (respData.reviews) {
          // Only animate badges on server response if they were NOT already animated from prefetch!
          lastPublishedReviewId = (!window._hadPrefetchedOnPublish && respData.id) ? respData.id : null;
          window._hadPrefetchedOnPublish = false;
          reviews = respData.reviews;
          renderApp(false);
          if (lastPublishedReviewId) setTimeout(() => { lastPublishedReviewId = null; }, 600);
        }
      }).catch(() => {
        reviews = prevReviewsBackup;
        renderApp(false);
        showToast('Ошибка сети при сохранении обзора');
      });
    };
