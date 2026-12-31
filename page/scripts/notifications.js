    function updateNotifBadge() {
      const unread = notifications.filter(n => !n.isRead).length;
      const text = unread > 99 ? '99+' : String(unread);
      ['notif-badge', 'mnav-notif-badge'].forEach(id => {
        const b = document.getElementById(id);
        if (b) {
          b.textContent = text;
          b.classList.toggle('hidden', unread === 0);
        }
      });
      const btn = document.getElementById('btn-notifications');
      if (btn) btn.setAttribute('aria-label', unread ? `Уведомления, новых: ${text}` : 'Уведомления');
      const mbtn = document.getElementById('mnav-notif');
      if (mbtn) mbtn.setAttribute('aria-label', unread ? `Уведомления, новых: ${text}` : 'Уведомления');
    }

    function renderNotifPanel() {
      const listEl = document.getElementById('notif-list');
      const countEl = document.getElementById('notif-panel-count');
      const unread = notifications.filter(n => !n.isRead).length;
      if (countEl) countEl.textContent = unread ? `${unread} ${pluralRu(unread, 'новое', 'новых', 'новых')}` : '';

      document.querySelectorAll('[data-notif-filter]').forEach(btn => {
        markOn(btn, btn.dataset.notifFilter === notifFilter);
      });

      const filtered = notifications.filter(n => {
        if (notifFilter === 'reactions') return n.type === 'reaction' || n.type === 'vote';
        if (notifFilter === 'comments') return n.type === 'comment';
        if (notifFilter === 'replies') return n.type === 'reply';
        return true;
      });

      if (!filtered.length) {
        listEl.innerHTML = '<p class="empty">Здесь будут лайки, реакции и ответы друзей.</p>';
        return;
      }

      listEl.innerHTML = filtered.map(n => {
        const game = n.gameTitle ? ` «${esc(n.gameTitle)}»` : '';
        const emoji = n.payload ? `${esc(n.payload)} ` : '';
        const isVote = n.type === 'vote';
        const quote = n.payload && (n.type === 'comment' || n.type === 'reply') ? n.payload : '';
        const line = isVote
          ? (n.payload === '👎' ? 'не нравится твой обзор' : 'нравится твой обзор')
          : n.type === 'comment'
            ? 'новый комментарий к обзору'
            : n.type === 'reply' ? 'ответ на твой комментарий,' : `реакция ${emoji}на обзор`;
        return `
          <button type="button" data-open-notif="${esc(n.id)}" data-notif-review="${esc(n.reviewId || '')}" data-notif-type="${esc(n.type)}" class="note${n.isRead ? ' is-read' : ''}">
            ${avatarImg(n.actorAvatar)}
            <span class="note-b">
              <span><b>${esc(n.actorName)}</b>: ${line}${game}</span>
              ${quote ? `<span class="note-q">${esc(quote)}</span>` : ''}
              <time class="label-sm soft">${formatCommentTime(n.createdAt)}</time>
            </span>
            ${n.isRead ? '' : '<span class="note-new"><span class="sr">Новое</span></span>'}
          </button>
        `;
      }).join('');
    }

    let notifEventSource = null;

    function connectNotificationStream() {
      if (notifEventSource || !window.EventSource) return;
      try {
        notifEventSource = new EventSource('/api/notifications/stream');
        notifEventSource.onmessage = e => {
          try {
            const n = JSON.parse(e.data);
            if (!n) return;
            if (n.eventType === 'achievements_updated' && n.reviewId) {
              const target = reviews.find(r => r.id === n.reviewId);
              if (target) {
                const wasPlat = target.achTotal > 0 && target.achUnlocked >= target.achTotal;
                target.achUnlocked = n.achUnlocked;
                target.achTotal = n.achTotal;
                renderApp(false);
                const nowPlat = n.achTotal > 0 && n.achUnlocked >= n.achTotal;
                if (nowPlat && !wasPlat && currentUser && n.userId === currentUser.steam_id) {
                  showToast(`Все достижения в «${n.gameTitle}» выбиты!`);
                }
              }
              return;
            }
            if (n.eventType === 'hours_updated' && n.reviewId) {
              const target = reviews.find(r => r.id === n.reviewId);
              if (target) {
                target.currentHours = n.currentHours;
                renderApp(false);
              }
              return;
            }
            if (n.eventType === 'user_banned') {
              forgetSnapshot();
              document.getElementById('app-shell').classList.add('hidden');
              document.getElementById('banned-screen').classList.remove('hidden');
              return;
            }
            if (!n.id) return;
            if (!notifications.some(x => x.id === n.id)) {
              notifications.unshift(n);
              updateNotifBadge();
              if (notifOpen) renderNotifPanel();
              const label = n.type === 'comment'
                ? `${n.actorName} прокомментировал «${n.gameTitle}»`
                : n.type === 'reply'
                  ? `${n.actorName} ответил на твой комментарий`
                  : `${n.actorName} поставил ${n.payload || 'реакцию'} на «${n.gameTitle}»`;
              showToast(label);
            }
          } catch {}
        };
        notifEventSource.onerror = () => {
          try { notifEventSource.close(); } catch {}
          notifEventSource = null;
          setTimeout(() => { if (currentUser) connectNotificationStream(); }, 5000);
        };
      } catch {}
    }

    function toggleNotifPanel(forceState) {
      notifOpen = typeof forceState === 'boolean' ? forceState : !notifOpen;
      const panel = document.getElementById('notif-panel');
      if (panel) panel.classList.toggle('hidden', !notifOpen);
      const mbtn = document.getElementById('mnav-notif');
      markOn(mbtn, notifOpen, 'aria-expanded');
      markOn(document.getElementById('btn-notifications'), notifOpen, 'aria-expanded');
      if (notifOpen) {
        renderNotifPanel();
        const hadUnread = notifications.some(n => !n.isRead);
        if (hadUnread) {
          notifications.forEach(n => { n.isRead = true; });
          updateNotifBadge();
          fetch('/api/notifications/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
        } else {
          loadNotifications();
        }
      }
    }
