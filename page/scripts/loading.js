    // ===== SAVED COPY: what was on the screen last time is shown at once, fresh data replaces it =====
    const SNAPSHOT_KEY = 'atoq_snapshot_v1';
    const SNAPSHOT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
    let snapshotAllowed = false; // only after the server has confirmed who is signed in

    function readSnapshot() {
      try {
        const s = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || 'null');
        if (!s || !s.user || !s.user.steam_id || !Array.isArray(s.reviews) || !Array.isArray(s.users) || !Array.isArray(s.lists)) return null;
        if (Date.now() - Number(s.savedAt || 0) > SNAPSHOT_MAX_AGE_MS) return null;
        return s;
      } catch { return null; }
    }
    function writeSnapshot(data) {
      try {
        localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(data));
        return true;
      } catch { return false; }
    }
    function saveSnapshot() {
      if (!snapshotAllowed || !currentUser) return;
      const main = {
        savedAt: Date.now(),
        user: currentUser,
        users,
        reviews: reviews.map(({ _loadingRatings, ...r }) => r),
        lists: userGameLists
      };
      // No room for everything: the calendar goes first, it is the quickest to load again
      if (!writeSnapshot({ ...main, calendar: calData }) && !writeSnapshot(main)) clearSnapshot();
    }
    function clearSnapshot() {
      try { localStorage.removeItem(SNAPSHOT_KEY); } catch {}
    }
    function forgetSnapshot() {
      snapshotAllowed = false;
      clearSnapshot();
    }
    window.addEventListener('pagehide', saveSnapshot);
    // A phone can close a hidden app without any other warning
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveSnapshot(); });

    // GET that waits while the free server is waking up: retries until our own server answers.
    async function fetchWhenAwake(url, tries = 40) {
      for (let i = 0; i < tries; i++) {
        try {
          const r = await fetch(url);
          if (r.headers.get('X-Atoq-App') === '1') return r;
        } catch {}
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
      throw new Error('server is not answering');
    }

    function showWakeNote(on) {
      document.getElementById('wake-note').classList.toggle('hidden', !on);
      if (on) document.getElementById('boot-loader-text').textContent = 'Сайт просыпается, это около минуты…';
    }

    function revealApp() {
      renderApp(true);
      hideBootLoader();
      document.getElementById('auth-screen').classList.add('hidden');
      document.getElementById('app-shell').classList.remove('hidden');
    }

    function isTyping() {
      const el = document.activeElement;
      return Boolean(el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && el.value);
    }

    async function boot() {
      const params = new URLSearchParams(window.location.search);
      const authErr = params.get('auth_err');
      if (authErr) {
        const box = document.getElementById('auth-error-box');
        if (box) { box.textContent = authErr; box.classList.remove('hidden'); }
      }
      const loginLink = document.getElementById('steam-login-link');
      if (loginLink) {
        loginLink.addEventListener('click', () => {
          loginLink.querySelector('span').textContent = 'Переходим в Steam…';
        });
      }

      const bannedParam = params.get('banned') === '1';
      let snapshot = (authErr || bannedParam) ? null : readSnapshot();
      if (snapshot) {
        try {
          currentUser = snapshot.user;
          users = snapshot.users;
          reviews = snapshot.reviews;
          userGameLists = snapshot.lists;
          calData = readCalendarCopy(snapshot.calendar);
          profileUserId = currentUser.steam_id;
          restoreSavedRoute();
          revealApp();
        } catch {
          // A damaged copy must not stop the site: it opens as if there was none
          clearSnapshot();
          snapshot = calData = null;
          users = [];
          reviews = [];
          userGameLists = [];
        }
      }

      const wakeTimer = setTimeout(() => showWakeNote(true), 2500);
      let meData = { user: null, banned: false, pinRequired: false };
      try {
        const meRes = await fetchWhenAwake('/api/me');
        meData = await meRes.json();
      } catch {
        // The server never answered: keep showing the saved copy instead of the login screen
        if (snapshot) return;
      }
      clearTimeout(wakeTimer);
      showWakeNote(false);
      if (!meData.user || meData.banned || meData.pinRequired) forgetSnapshot();
      const sameUser = Boolean(snapshot && meData.user && meData.user.steam_id === snapshot.user.steam_id);
      currentUser = meData.user;

      if (meData.banned || bannedParam) {
        hideBootLoader();
        document.getElementById('banned-screen').classList.remove('hidden');
        document.getElementById('pin-screen').classList.add('hidden');
        document.getElementById('auth-screen').classList.add('hidden');
        document.getElementById('app-shell').classList.add('hidden');
        return;
      }

      if (meData.pinRequired) {
        hideBootLoader();
        document.getElementById('pin-screen').classList.remove('hidden');
        document.getElementById('auth-screen').classList.add('hidden');
        document.getElementById('app-shell').classList.add('hidden');
        setTimeout(() => {
          const firstPin = document.querySelector('#pin-inputs-row input[data-pin-idx="0"]');
          if (firstPin) firstPin.focus();
        }, 120);
        return;
      }

      if (!currentUser) {
        hideBootLoader();
        document.getElementById('pin-screen').classList.add('hidden');
        document.getElementById('auth-screen').classList.remove('hidden');
        document.getElementById('app-shell').classList.add('hidden');
        return;
      }

      if (!sameUser) {
        if (snapshot) calData = null; // the calendar of the person who was here before
        profileUserId = currentUser.steam_id;
        restoreSavedRoute();
      }
      const before = sameUser ? JSON.stringify([users, reviews, userGameLists]) : null;
      // Load users & reviews BEFORE revealing the page so current tab appears populated immediately
      await Promise.all([loadUsers(), loadReviews(), loadUserLists()]);
      if (!sameUser) {
        revealApp();
      } else if (before !== JSON.stringify([users, reviews, userGameLists]) && !isTyping()) {
        renderApp(false);
      }
      openLinkedGame();
      snapshotAllowed = true;
      saveSnapshot();
      // Fetch Steam library in the background so it doesn't slow down opening the site
      loadMyLibrary();
      loadNotifications();
      connectNotificationStream();
      warmUp();
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && currentUser) loadNotifications();
      });
    }

    // Loads ahead what a tap would otherwise have to wait for: the calendar and the first page
    // of both game lists.
    async function warmUp() {
      browseFirst.refresh().catch(() => {});
      calAddFirst.refresh().catch(() => {});
      if (!calFresh) await loadCalendar();
      warmCalendarArt();
    }

    async function loadUsers() {
      const r = await fetch('/api/users');
      const d = await r.json();
      if (Array.isArray(d.users)) users = d.users;
    }
    async function loadUserLists() {
      try {
        const r = await fetch('/api/lists');
        if (r.ok) userGameLists = (await r.json()).lists || [];
      } catch {}
    }

    // Takes the answer to a like, a reaction or a comment: one changed review, or the whole feed.
    function applyReviews(d) {
      if (!d) return;
      if (d.review) reviews = reviews.map(r => r.id === d.review.id ? d.review : r);
      else if (Array.isArray(d.reviews)) reviews = d.reviews;
    }

    async function loadReviews() {
      const r = await fetch('/api/reviews');
      const d = await r.json();
      if (Array.isArray(d.reviews)) reviews = d.reviews;
    }
    async function loadNotifications() {
      try {
        const r = await fetch('/api/notifications');
        if (!r.ok) return;
        const d = await r.json();
        notifications = d.notifications || [];
        updateNotifBadge();
        if (notifOpen) renderNotifPanel();
      } catch {}
    }
