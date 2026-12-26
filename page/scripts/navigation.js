    let isHandlingPopState = false;
    let routeHistoryPrimed = false;

    function buildCurrentHash() {
      if (activeView === 'feed') return '#feed';
      if (activeView === 'year') return '#year';
      if (activeView === 'games') return gamesCatFilter !== 'all' ? `#games/${gamesCatFilter}` : '#games';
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

    function restoreSavedRoute(explicitHash) {
      let hash = typeof explicitHash === 'string' ? explicitHash : (window.location.hash || '');
      if (!hash) {
        try { hash = localStorage.getItem('atoq_last_route') || ''; } catch {}
      }
      if (hash === '#feed') {
        activeView = 'feed';
      } else if (hash === '#year') {
        activeView = 'year';
      } else if (hash === '#games' || hash.startsWith('#games/')) {
        activeView = 'games';
        const cat = hash.startsWith('#games/') ? hash.slice('#games/'.length) : 'all';
        gamesCatFilter = ['weak', 'ok', 'great', 'master'].includes(cat) ? cat : 'all';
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
      if (isScrollLocked || metaOpen || notifOpen) {
        if (isScrollLocked) closeModal();
        if (metaOpen) closeMetaModal();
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

      document.getElementById('view-home').classList.toggle('hidden', !isHome);
      document.getElementById('view-feed').classList.toggle('hidden', !isFeed);
      document.getElementById('view-games').classList.toggle('hidden', !isGames);
      document.getElementById('view-profile').classList.toggle('hidden', !isProfile);
      document.getElementById('view-year').classList.toggle('hidden', !isYear);

      document.getElementById('nav-home').classList.toggle('liquid-pill-active', isHome);
      document.getElementById('nav-feed').classList.toggle('liquid-pill-active', isFeed);
      document.getElementById('nav-games').classList.toggle('liquid-pill-active', isGames);
      document.getElementById('nav-profile').classList.toggle('liquid-pill-active', isProfile && profileUserId === currentUser.steam_id);
      document.getElementById('mnav-home').classList.toggle('liquid-pill-active', isHome);
      document.getElementById('mnav-feed').classList.toggle('liquid-pill-active', isFeed);
      document.getElementById('mnav-games').classList.toggle('liquid-pill-active', isGames);
      document.getElementById('mnav-profile').classList.toggle('liquid-pill-active', isProfile && profileUserId === currentUser.steam_id);

      if (isHome) {
        renderHomeStats();
        renderYearBanner();
      } else if (isYear) {
        renderYearView();
      } else if (isGames) {
        renderGamesCatalog(animateCards);
      } else if (isFeed) {
        document.getElementById('community-strip').innerHTML = users.map(u => `
          <button type="button" data-open-profile="${esc(u.steam_id)}" class="liquid-pill pl-1.5 pr-3 py-1 rounded-full flex items-center gap-2 shrink-0 cursor-pointer">
            <img src="${esc(u.avatar || '/logo.jpg')}" class="w-6 h-6 rounded-full" />
            <span class="text-xs font-semibold">${esc(u.name)}</span>
          </button>`).join('');
        const q = document.getElementById('feed-search').value.trim().toLowerCase();
        const sort = document.getElementById('feed-sort').value;
        let list = reviews.filter(r => !q || `${r.gameTitle} ${r.authorName} ${r.text}`.toLowerCase().includes(q));
        if (sort === 'highest') list.sort((a,b) => b.total - a.total);
        else if (sort === 'lowest') list.sort((a,b) => a.total - b.total);
        else if (sort === 'popular') list.sort((a,b) => (b.likes.length - b.dislikes.length) - (a.likes.length - a.dislikes.length));
        const visibleFeed = list.slice(0, feedVisibleCount);
        const remFeed = list.length - visibleFeed.length;
        document.getElementById('feed-list').innerHTML = list.length
          ? visibleFeed.map((r, i) => renderCard(r, i, animateCards)).join('') + (remFeed > 0 ? `<div class="pt-2 flex justify-center"><button type="button" data-load-more-feed="1" class="liquid-pill px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-slate-200 hover:text-[#d9ff00] cursor-pointer">Показать ещё (осталось ${remFeed})</button></div>` : '')
          : '<div class="liquid-glass anim-card rounded-[26px] p-10 text-center text-sm text-slate-300">Лента пока пуста. Нажмите «+ Новый обзор», чтобы оценить первую игру!</div>';
      } else {
        const u = users.find(x => x.steam_id === profileUserId) || currentUser;
        const uRevs = reviews.filter(r => r.userId === u.steam_id);
        document.getElementById('profile-back-bar').classList.toggle('hidden', u.steam_id === currentUser.steam_id);
        const avg = uRevs.length ? Math.round(uRevs.reduce((a,b) => a + b.total, 0) / uRevs.length) : '—';
        document.getElementById('profile-header-card').innerHTML = `
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="flex items-center gap-4">
              <img src="${esc(u.avatar || '/logo.jpg')}" class="w-16 h-16 rounded-2xl border border-white/20" />
              <div>
                <h2 class="text-2xl font-black">${esc(u.name)}</h2>
                <a href="${esc(u.profile_url)}" target="_blank" rel="noopener" class="text-xs text-[#66c0f4] hover:underline">Профиль в Steam (${esc(u.steam_id)})</a>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2.5">
              <div class="liquid-pill rounded-2xl px-4 py-2 text-center"><div class="text-lg font-bold">${uRevs.length}</div><div class="text-[11px] text-slate-400">Обзоров</div></div>
              <div class="liquid-pill rounded-2xl px-4 py-2 text-center"><div class="text-lg font-bold text-[#d9ff00]">${avg}</div><div class="text-[11px] text-slate-400">Средний балл</div></div>
              ${u.steam_id === currentUser.steam_id && !isStandalonePwa() ? '<button type="button" data-install-pwa="1" class="liquid-pill px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-[#7ccaf8] hover:border-[#66c0f4]/60 flex sm:hidden items-center gap-1.5 cursor-pointer"><span>📲</span><span>Установить</span></button>' : ''}
              ${u.steam_id === currentUser.steam_id && currentUser.isAdmin ? '<button type="button" data-open-admin-modal="1" class="liquid-pill px-3.5 py-2.5 rounded-2xl text-xs font-bold text-[#d9ff00] hover:border-[#d9ff00]/60 flex items-center gap-1.5 cursor-pointer"><i data-lucide="shield" class="w-3.5 h-3.5"></i><span>Админ</span></button>' : ''}
              ${u.steam_id === currentUser.steam_id ? '<button type="button" data-open-logout-modal="1" class="liquid-pill px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-rose-300 hover:text-rose-200 hover:border-rose-400/50 hover:bg-rose-500/10 flex items-center gap-1.5 cursor-pointer"><i data-lucide="log-out" class="w-3.5 h-3.5"></i><span>Выйти</span></button>' : ''}
              ${u.steam_id !== currentUser.steam_id && currentUser.isAdmin ? `<button type="button" data-admin-ban-user="${esc(u.steam_id)}" data-admin-ban-name="${esc(u.name)}" class="liquid-pill px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-rose-300 hover:text-rose-200 hover:border-rose-400/60 hover:bg-rose-500/15 flex items-center gap-1.5 cursor-pointer"><span>🚫</span><span>Заблокировать</span></button>` : ''}
            </div>
          </div>`;
        const row = (r, i) => {
          const m = scoreMeta(r.total);
          return `<div class="rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] transition p-2.5 flex items-center gap-3"><span class="text-xs font-bold text-slate-400 w-5">#${i+1}</span><img src="${esc(r.gameImg || (r.appId > 0 ? `/api/steam/cover/${r.appId}` : makeFallbackCover(r.gameTitle)))}" data-appid="${r.appId}" onerror="handleCoverError(this)" alt="${esc(r.gameTitle)}" class="w-16 h-9 rounded-lg object-cover bg-[#121a27] shrink-0" /><span class="flex-1 text-sm font-semibold truncate">${esc(r.gameTitle)}</span><span class="px-2.5 py-1 rounded-xl font-black text-xs text-[#090c12] shrink-0" style="background:${m.bg};">${r.total}</span></div>`;
        };
        const best = [...uRevs].sort((a,b) => b.total - a.total).slice(0,5);
        const worst = [...uRevs].sort((a,b) => a.total - b.total).slice(0,5);
        document.getElementById('profile-top-best').innerHTML = best.length ? best.map(row).join('') : '<div class="text-xs text-slate-400">Пока нет оценённых игр</div>';
        document.getElementById('profile-top-worst').innerHTML = worst.length ? worst.map(row).join('') : '<div class="text-xs text-slate-400">Пока нет оценённых игр</div>';
        renderTasteBlock(u);
        renderProfileSubTabs(u, uRevs, animateCards);
      }
      if (window.lucide) lucide.createIcons();
    }
