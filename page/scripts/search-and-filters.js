    function bindClearSearch(inputId, btnId, onClear) {
      const inp = document.getElementById(inputId);
      const btn = document.getElementById(btnId);
      if (!inp || !btn) return;
      const sync = () => btn.classList.toggle('hidden', !inp.value);
      inp.addEventListener('input', sync);
      btn.addEventListener('click', () => {
        inp.value = '';
        sync();
        onClear();
        inp.focus();
      });
      sync();
    }

    bindClearSearch('feed-search', 'clear-feed-search', () => renderFeedListOnly());
    bindClearSearch('profile-search', 'clear-profile-search', () => renderProfileListOnly(false));
    bindClearSearch('steam-game-search', 'clear-steam-search', () => renderSearchResults(false, true));
    bindClearSearch('games-search', 'clear-games-search', () => renderGamesCatalog(false));
    let gamesSearchTimer = null;
    document.getElementById('games-search').oninput = () => { clearTimeout(gamesSearchTimer); gamesSearchTimer = setTimeout(() => renderGamesCatalog(false), 120); };
    document.getElementById('games-sort').onchange = () => renderGamesCatalog(false);
    document.querySelectorAll('#games-subtabs [data-games-tab]').forEach(btn => {
      btn.onclick = () => {
        const nextTab = btn.dataset.gamesTab;
        if (gamesSubTab === nextTab) return;
        gamesSubTab = nextTab;
        const sortSel = document.getElementById('games-sort');
        if (sortSel) sortSel.value = 'rating';
        renderGamesCatalog(true);
      };
    });
    document.addEventListener('click', e => {
      const topBtn = e.target.closest('[data-open-games-top]');
      if (!topBtn) return;
      gamesSubTab = topBtn.dataset.openGamesTop === 'worst' ? 'worst' : 'best';
      gamesCatFilter = 'all';
      gamesSelectedGenres.clear();
      gamesSelectedTags.clear();
      gamesSelectedCommunityTags.clear();
      const gs = document.getElementById('games-search');
      if (gs) gs.value = '';
      const sortSel = document.getElementById('games-sort');
      if (sortSel) sortSel.value = 'rating';
      activeView = 'games';
      openEmojiPickerId = null;
      renderApp(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.getElementById('btn-toggle-games-filters').onclick = () => {
      gamesFiltersOpen = !gamesFiltersOpen;
      renderGamesCatalog(false);
    };
    document.getElementById('btn-toggle-all-tags').onclick = () => {
      gamesShowAllTags = !gamesShowAllTags;
      renderGamesCatalog(false);
    };
    bindClearSearch('games-tag-search', 'clear-games-tag-search', () => renderGamesCatalog(false));
    document.getElementById('games-tag-search').oninput = () => renderGamesCatalog(false);
