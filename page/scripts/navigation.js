    let isHandlingPopState = false;
    let linkedGameKey = null;
    let routeHistoryPrimed = false;

    function buildCurrentHash() {
      if (activeView === 'feed') return '#feed';
      if (activeView === 'year') return '#year';
      if (activeView === 'games') return gamesCatFilter !== 'all' ? `#games/${gamesCatFilter}` : '#games';
      if (activeView === 'calendar') return calPerson ? `#calendar/${encodeURIComponent(calPerson)}` : '#calendar';
      if (activeView === 'profile') {
        return (profileUserId && currentUser && profileUserId !== currentUser.steam_id)
          ? `#profile/${encodeURIComponent(profileUserId)}`
          : '#profile';
      }
      return '#home';
    }

    let guardUserGestureArmed = false;

    function armBackGuardOnGesture() {
      if (guardUserGestureArmed || !currentUser) return;
      guardUserGestureArmed = true;
      const hash = buildCurrentHash();
      try {
        // Executed strictly inside a real user gesture so Chrome/Android NEVER marks it as skippable
        history.replaceState({ atoq: true, guard: true, hash }, '', hash);
        history.pushState({ atoq: true, hash }, '', hash);
      } catch {}
    }

    ['click', 'pointerup', 'keydown'].forEach(evt => {
      window.addEventListener(evt, armBackGuardOnGesture, { passive: true });
    });

    function saveCurrentRoute(replaceOnly = false) {
      const hash = buildCurrentHash();
      try {
        if (!routeHistoryPrimed) {
          routeHistoryPrimed = true;
          // Only replaceState on initial boot (no unactivated pushState that Chrome would skip!)
          history.replaceState({ atoq: true, guard: true, hash }, '', hash);
        } else if (!isHandlingPopState && window.location.hash !== hash) {
          if (replaceOnly) {
            history.replaceState({ atoq: true, hash }, '', hash);
          } else {
            history.pushState({ atoq: true, hash }, '', hash);
          }
        }
        localStorage.setItem('atoq_last_route', hash);
      } catch {}
    }

    function openLinkedGame() {
      const key = linkedGameKey;
      linkedGameKey = null;
      if (key && buildAggregatedGames().some(g => g.key === key)) openGameWindow(key);
    }

    function restoreSavedRoute(explicitHash) {
      let hash = typeof explicitHash === 'string' ? explicitHash : (window.location.hash || '');
      if (!hash) {
        try { hash = localStorage.getItem('atoq_last_route') || ''; } catch {}
      }
      linkedGameKey = null;
      if (hash.startsWith('#game/')) {
        // Ссылка на одну игру: окно откроется, когда загрузятся обзоры
        activeView = 'games';
        try { linkedGameKey = decodeURIComponent(hash.slice('#game/'.length)); } catch {}
      } else if (hash === '#feed') {
        activeView = 'feed';
      } else if (hash === '#year') {
        activeView = 'year';
      } else if (hash === '#games' || hash.startsWith('#games/')) {
        activeView = 'games';
        const cat = hash.startsWith('#games/') ? hash.slice('#games/'.length) : 'all';
        gamesCatFilter = ['weak', 'ok', 'great', 'master'].includes(cat) ? cat : 'all';
      } else if (hash === '#calendar' || hash.startsWith('#calendar/')) {
        activeView = 'calendar';
        const who = hash.slice('#calendar/'.length);
        calPerson = /^\d+$/.test(who) ? who : null;
      } else if (hash === '#profile') {
        activeView = 'profile';
        profileUserId = currentUser.steam_id;
      } else if (hash.startsWith('#profile/')) {
        activeView = 'profile';
        profileUserId = decodeURIComponent(hash.slice('#profile/'.length)) || currentUser.steam_id;
      } else {
        activeView = 'home';
      }
    }

    window.addEventListener('popstate', e => {
      if (!currentUser) return;
      // 1. If a modal or notifications panel is open, close it first
      const metaOpen = !document.getElementById('meta-modal').classList.contains('hidden');
      const calOpen = openCalWindow();
      if (isScrollLocked || metaOpen || notifOpen || openGameKey || calOpen) {
        if (calOpen) closeCalWindow();
        if (isScrollLocked) closeModal();
        if (metaOpen) closeMetaModal();
        else if (openGameKey && !isScrollLocked) closeGameWindow();
        if (notifOpen) toggleNotifPanel(false);
        const stayHash = buildCurrentHash();
        try { history.pushState({ atoq: true, hash: stayHash }, '', stayHash); } catch {}
        return;
      }
      // 2. If we hit the bottom guard entry (or pre-init null state), stay on the current page without closing the site
      if (!e.state || e.state.guard) {
        const stayHash = buildCurrentHash();
        try { history.pushState({ atoq: true, hash: stayHash }, '', stayHash); } catch {}
        return;
      }
      // 3. Navigate cleanly to the actual previous page/tab/profile in history!
      isHandlingPopState = true;
      openEmojiPickerId = null;
      restoreSavedRoute(window.location.hash || '#home');
      try { localStorage.setItem('atoq_last_route', buildCurrentHash()); } catch {}
      renderApp(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      isHandlingPopState = false;
    });

    function renderApp(animateCards = false) {
      saveCurrentRoute();
      const isHome = activeView === 'home';
      const isFeed = activeView === 'feed';
      const isGames = activeView === 'games';
      const isProfile = activeView === 'profile';
      const isYear = activeView === 'year';
      const isCalendar = activeView === 'calendar';

      document.getElementById('view-home').classList.toggle('hidden', !isHome);
      document.getElementById('view-feed').classList.toggle('hidden', !isFeed);
      document.getElementById('view-games').classList.toggle('hidden', !isGames);
      document.getElementById('view-profile').classList.toggle('hidden', !isProfile);
      document.getElementById('view-year').classList.toggle('hidden', !isYear);
      document.getElementById('view-calendar').classList.toggle('hidden', !isCalendar);
      if (!isCalendar) leaveCalendar();

      const ownProfile = isProfile && profileUserId === currentUser.steam_id;
      [['home', isHome], ['feed', isFeed], ['games', isGames], ['calendar', isCalendar], ['profile', ownProfile]].forEach(([name, on]) => {
        markOn(document.getElementById('nav-' + name), on, 'aria-current');
        markOn(document.getElementById('mnav-' + name), on, 'aria-current');
      });

      if (isHome) {
        renderHomeStats();
        renderYearBanner();
      } else if (isYear) {
        renderYearView();
      } else if (isCalendar) {
        renderCalendar();
      } else if (isGames) {
        renderGamesCatalog(animateCards);
      } else if (isFeed) {
        document.getElementById('community-strip').innerHTML = users.map(u => `<button type="button" data-open-profile="${esc(u.steam_id)}">${avatarImg(u.avatar)}<span>${esc(u.name)}</span></button>`).join('');
        const q = document.getElementById('feed-search').value.trim().toLowerCase();
        const sort = document.getElementById('feed-sort').value;
        let list = reviews.filter(r => !q || `${r.gameTitle} ${r.authorName} ${r.text}`.toLowerCase().includes(q));
        if (sort === 'highest') list.sort((a,b) => b.total - a.total);
        else if (sort === 'lowest') list.sort((a,b) => a.total - b.total);
        else if (sort === 'popular') list.sort((a,b) => (b.likes.length - b.dislikes.length) - (a.likes.length - a.dislikes.length));
        const visibleFeed = list.slice(0, feedVisibleCount);
        const remFeed = list.length - visibleFeed.length;
        document.getElementById('feed-list').innerHTML = list.length
          ? visibleFeed.map((r, i) => renderCard(r, i, animateCards)).join('') + renderFeedMore(remFeed)
          : `<p class="empty">${reviews.length ? 'Ничего не нашли. Попробуй другое слово.' : 'Лента пока пуста. Нажми «Новый обзор» и оцени первую игру.'}</p>`;
      } else {
        const u = users.find(x => x.steam_id === profileUserId) || currentUser;
        const uRevs = reviews.filter(r => r.userId === u.steam_id);
        document.getElementById('profile-back-bar').classList.toggle('hidden', u.steam_id === currentUser.steam_id);
        document.getElementById('profile-header-card').innerHTML = renderProfileHeader(u, uRevs);
        renderProfileShelf(u, uRevs);
        renderTasteBlock(u);
        renderProfileSubTabs(u, uRevs, animateCards);
      }
      paintIcons();
    }
