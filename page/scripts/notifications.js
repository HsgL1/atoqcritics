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
      if (btn) btn.classList.toggle('border-[#d9ff00]/50', unread > 0);
      const mbtn = document.getElementById('mnav-notif');
      if (mbtn) mbtn.classList.toggle('border-[#d9ff00]/50', unread > 0);
    }

    function renderNotifPanel() {
      const listEl = document.getElementById('notif-list');
      const countEl = document.getElementById('notif-panel-count');
      const unread = notifications.filter(n => !n.isRead).length;
      if (countEl) countEl.textContent = unread ? `(${unread} новых)` : '';

      document.querySelectorAll('[data-notif-filter]').forEach(btn => {
        btn.classList.toggle('liquid-pill-active', btn.dataset.notifFilter === notifFilter);
      });

      const filtered = notifications.filter(n => {
        if (notifFilter === 'reactions') return n.type === 'reaction' || n.type === 'vote';
        if (notifFilter === 'comments') return n.type === 'comment';
        if (notifFilter === 'replies') return n.type === 'reply';
        return true;
      });

      if (!filtered.length) {
        listEl.innerHTML = '<div class="py-10 text-center text-xs text-slate-400">Пока нет уведомлений</div>';
        return;
      }

      listEl.innerHTML = filtered.map(n => {
        let accentBorder = 'border-l-[#d9ff00]';
        let typeTag = 'Реакция';
        let typeTagClass = 'bg-[#d9ff00]/15 text-[#d9ff00] border-[#d9ff00]/35';
        let miniBadge = n.payload || '🔥';
        let actionLine = `отреагировал ${esc(n.payload || '')} на ваш обзор`;
        let snippetHtml = '';

        if (n.type === 'vote') {
          const isDislike = n.payload === '👎';
          accentBorder = isDislike ? 'border-l-rose-400' : 'border-l-[#d9ff00]';
          typeTag = isDislike ? 'Дизлайк' : 'Лайк';
          typeTagClass = isDislike ? 'bg-rose-500/15 text-rose-300 border-rose-400/35' : 'bg-[#d9ff00]/15 text-[#d9ff00] border-[#d9ff00]/35';
          miniBadge = n.payload || '👍';
          actionLine = isDislike ? 'поставил дизлайк вашему обзору' : 'лайкнул ваш обзор';
        } else if (n.type === 'comment') {
          accentBorder = 'border-l-[#66c0f4]';
          typeTag = 'Комментарий';
          typeTagClass = 'bg-[#66c0f4]/15 text-[#7ccaf8] border-[#66c0f4]/35';
          miniBadge = '💬';
          actionLine = 'прокомментировал ваш обзор';
          if (n.payload) {
            snippetHtml = `<div class="mt-1.5 rounded-xl bg-black/25 border border-white/[0.07] px-2.5 py-1.5 text-xs text-slate-200 line-clamp-2 break-words">«${esc(n.payload)}»</div>`;
          }
        } else if (n.type === 'reply') {
          accentBorder = 'border-l-[#c084fc]';
          typeTag = 'Ответ';
          typeTagClass = 'bg-purple-500/20 text-purple-300 border-purple-400/40';
          miniBadge = '↩️';
          actionLine = 'ответил на ваш комментарий';
          if (n.payload) {
            snippetHtml = `<div class="mt-1.5 rounded-xl bg-purple-500/[0.08] border border-purple-400/20 px-2.5 py-1.5 text-xs text-slate-200 line-clamp-2 break-words">«${esc(n.payload)}»</div>`;
          }
        }

        return `
          <button
            type="button"
            data-open-notif="${esc(n.id)}"
            data-notif-review="${esc(n.reviewId || '')}"
            data-notif-type="${esc(n.type)}"
            class="w-full text-left rounded-2xl p-3 border border-white/[0.09] border-l-[3px] ${accentBorder} ${n.isRead ? 'bg-white/[0.03] opacity-75 hover:opacity-100' : 'bg-white/[0.08]'} hover:bg-white/[0.11] transition cursor-pointer flex items-start gap-3"
          >
            <div class="relative shrink-0 mt-0.5">
              <img src="${esc(n.actorAvatar || '/logo.jpg')}" class="w-9 h-9 rounded-full object-cover border border-white/20" />
              <span class="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#0e1420] border border-white/20 flex items-center justify-center text-[11px] shadow">${miniBadge}</span>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${typeTagClass}">${typeTag}</span>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="text-[10px] text-slate-400">${formatCommentTime(n.createdAt)}</span>
                  ${!n.isRead ? '<span class="w-2 h-2 rounded-full bg-[#d9ff00]"></span>' : ''}
                </div>
              </div>
              <div class="text-xs text-slate-200 mt-1 leading-snug break-words">
                <span class="font-bold text-white">${esc(n.actorName)}</span> ${actionLine} ${n.gameTitle ? `<span class="font-semibold text-[#eaf4ff]">«${esc(n.gameTitle)}»</span>` : ''}
              </div>
              ${snippetHtml}
            </div>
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
                  showToast(`🏆 100% достижений в «${n.gameTitle}»!`);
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
                  ? `${n.actorName} ответил на ваш комментарий`
                  : `${n.actorName} поставил ${n.payload || 'реакцию'} на «${n.gameTitle}»`;
              showToast('🔔 ' + label);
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
      if (mbtn) mbtn.classList.toggle('liquid-pill-active', notifOpen);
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
