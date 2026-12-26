    // ===== ADMIN PANEL & MODERATION HANDLERS =====
    async function loadAdminOverview() {
      const statusEl = document.getElementById('admin-pin-status');
      const pinInp = document.getElementById('admin-pin-input');
      const listEl = document.getElementById('admin-users-list');
      const sumEl = document.getElementById('admin-users-summary');
      if (listEl) listEl.innerHTML = '<div class="text-xs text-slate-400 py-4 text-center">Загрузка...</div>';
      try {
        const r = await fetch('/api/admin/overview');
        const d = await r.json();
        if (!r.ok) { showToast(d.error || 'Нет доступа'); return; }
        if (pinInp) pinInp.value = d.accessCode || '';
        if (statusEl) {
          if (d.accessCodeEnabled) {
            statusEl.textContent = `Активен: ${d.accessCode}`;
            statusEl.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#d9ff00]/18 text-[#d9ff00] border border-[#d9ff00]/45 tabular-nums';
          } else {
            statusEl.textContent = 'Отключён (свободный вход)';
            statusEl.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-slate-300 border border-white/15';
          }
        }
        const allU = d.users || [];
        const bannedCount = allU.filter(x => x.isBanned).length;
        const trustedCount = allU.filter(x => x.isTrusted && !x.isAdmin && !x.isBanned).length;
        if (sumEl) sumEl.textContent = `Всего: ${allU.length}${trustedCount ? ` · Доверенных: ${trustedCount}` : ''}${bannedCount ? ` · Бан: ${bannedCount}` : ''}`;
        if (listEl) {
          listEl.innerHTML = allU.map(u => `
            <div class="rounded-2xl bg-white/[0.04] border ${u.isBanned ? 'border-rose-500/35 bg-rose-500/[0.05]' : (u.isTrusted && !u.isAdmin ? 'border-[#66c0f4]/30 bg-[#66c0f4]/[0.04]' : 'border-white/10')} px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div class="flex items-center gap-2.5 min-w-0">
                <img src="${esc(u.avatar || '/logo.jpg')}" class="w-9 h-9 rounded-xl object-cover border border-white/15 shrink-0 ${u.isBanned ? 'grayscale opacity-60' : ''}" />
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs sm:text-sm font-bold text-white truncate">${esc(u.name)}</span>
                    ${u.isAdmin ? '<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-[#d9ff00]/15 text-[#d9ff00] border border-[#d9ff00]/35">ADMIN</span>' : ''}
                    ${u.isTrusted && !u.isAdmin && !u.isBanned ? '<span class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#66c0f4]/15 text-[#8fd4ff] border border-[#66c0f4]/35">⭐ Доверенный</span>' : ''}
                    ${u.isBanned ? '<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-500/20 text-rose-300 border border-rose-400/40">БАН</span>' : ''}
                  </div>
                  <div class="text-[11px] text-slate-400">Обзоров: ${u.reviewCount}</div>
                </div>
              </div>
              ${u.isAdmin ? '' : `
                <div class="flex items-center gap-1.5 shrink-0 flex-wrap sm:flex-nowrap">
                  ${u.isBanned ? '' : `
                    <button type="button" data-admin-toggle-trusted="${esc(u.steam_id)}" data-next-trusted="${u.isTrusted ? '0' : '1'}" class="liquid-pill px-2.5 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer ${u.isTrusted ? 'border-[#66c0f4]/60 bg-[#66c0f4]/18 text-[#9bd6f9]' : 'text-slate-300 hover:text-white hover:border-[#66c0f4]/50'}">
                      ${u.isTrusted ? '⭐ Убрать доверие' : '☆ Доверенный'}
                    </button>
                  `}
                  <button type="button" data-admin-toggle-ban="${esc(u.steam_id)}" data-next-banned="${u.isBanned ? '0' : '1'}" class="liquid-pill px-2.5 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer ${u.isBanned ? 'text-[#38e8b0] hover:border-[#38e8b0]/60' : 'text-rose-300 hover:border-rose-400/60'}">
                    ${u.isBanned ? 'Разблокировать' : 'Заблокировать'}
                  </button>
                </div>
              `}
            </div>
          `).join('');
        }
      } catch {
        showToast('Ошибка загрузки админ-панели');
      }
    }

    function openAdminModal() {
      if (!currentUser || !currentUser.isAdmin) return;
      document.getElementById('admin-modal').classList.remove('hidden');
      loadAdminOverview();
      if (window.lucide) lucide.createIcons();
    }
    function closeAdminModal() {
      document.getElementById('admin-modal').classList.add('hidden');
    }

    document.getElementById('btn-close-admin-modal').onclick = closeAdminModal;
    document.getElementById('admin-modal').onclick = async e => {
      if (e.target.id === 'admin-modal') { closeAdminModal(); return; }
      const trustBtn = e.target.closest('[data-admin-toggle-trusted]');
      if (trustBtn) {
        const sid = trustBtn.dataset.adminToggleTrusted;
        const nextTrusted = trustBtn.dataset.nextTrusted === '1';
        trustBtn.disabled = true;
        try {
          const r = await fetch(`/api/admin/users/${encodeURIComponent(sid)}/trusted`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ trusted: nextTrusted })
          });
          const d = await r.json().catch(() => ({}));
          if (r.ok) {
            loadAdminOverview();
            showToast(nextTrusted ? 'Пользователь добавлен в доверенные (вход без кода)' : 'Пользователь убран из доверенных');
          } else {
            showToast(d.error || 'Ошибка');
            trustBtn.disabled = false;
          }
        } catch {
          showToast('Ошибка сети');
          trustBtn.disabled = false;
        }
        return;
      }
      const banBtn = e.target.closest('[data-admin-toggle-ban]');
      if (banBtn) {
        const sid = banBtn.dataset.adminToggleBan;
        const nextBanned = banBtn.dataset.nextBanned === '1';
        banBtn.disabled = true;
        try {
          const r = await fetch(`/api/admin/users/${encodeURIComponent(sid)}/ban`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ banned: nextBanned })
          });
          const d = await r.json();
          if (r.ok) {
            if (d.users) users = d.users;
            renderApp(false);
            loadAdminOverview();
            showToast(nextBanned ? 'Пользователь заблокирован' : 'Пользователь разблокирован');
          } else {
            showToast(d.error || 'Ошибка');
            banBtn.disabled = false;
          }
        } catch {
          showToast('Ошибка сети');
          banBtn.disabled = false;
        }
      }
    };

    document.getElementById('btn-admin-save-pin').onclick = async () => {
      const inp = document.getElementById('admin-pin-input');
      const code = (inp.value || '').replace(/\D/g, '');
      if (code.length !== 4) { showToast('Введите ровно 4 цифры'); return; }
      const r = await fetch('/api/admin/access-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code })
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        showToast(`Код доступа установлен: ${code}`);
        loadAdminOverview();
      } else {
        showToast(d.error || 'Не удалось сохранить код');
      }
    };

    document.getElementById('btn-admin-disable-pin').onclick = async () => {
      const r = await fetch('/api/admin/access-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: '' })
      });
      if (r.ok) {
        showToast('Вход по коду отключён');
        loadAdminOverview();
      }
    };

    // Global clicks for Admin buttons: Open Admin Panel, Ban from Profile, Delete any reaction
    document.addEventListener('click', async e => {
      if (e.target.closest('[data-open-admin-modal]')) {
        openAdminModal();
        return;
      }
      const profBan = e.target.closest('[data-admin-ban-user]');
      if (profBan) {
        const sid = profBan.dataset.adminBanUser;
        const uname = profBan.dataset.adminBanName || 'пользователя';
        if (!confirm(`Заблокировать ${uname}? Он не сможет зайти на сайт и исчезнет из списка и топа пользователей.`)) return;
        const r = await fetch(`/api/admin/users/${encodeURIComponent(sid)}/ban`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ banned: true })
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok) {
          if (d.users) users = d.users;
          activeView = 'home';
          renderApp(true);
          showToast(`${uname} заблокирован`);
        } else {
          showToast(d.error || 'Не удалось заблокировать');
        }
        return;
      }
      const delRx = e.target.closest('[data-admin-del-rx]');
      if (delRx) {
        e.stopPropagation();
        const reviewId = delRx.dataset.revId;
        const userId = delRx.dataset.userId || '';
        const kind = delRx.dataset.rxKind;
        const emoji = delRx.dataset.rxEmoji || '';
        const rev = reviews.find(r => r.id === reviewId);
        if (rev) {
          if (kind === 'like') rev.likes = userId ? rev.likes.filter(x => x !== userId) : [];
          else if (kind === 'dislike') rev.dislikes = userId ? rev.dislikes.filter(x => x !== userId) : [];
          else if (kind === 'emoji' && emoji && rev.reactions && rev.reactions[emoji]) {
            rev.reactions[emoji] = userId ? rev.reactions[emoji].filter(x => x !== userId) : [];
            if (!rev.reactions[emoji].length) delete rev.reactions[emoji];
          }
          updateCardActions(reviewId);
        }
        closeAllTouchTooltips();
        showToast('Реакция удалена');
        fetch('/api/admin/reactions', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reviewId, userId: userId || null, kind, emoji })
        }).then(r => r.ok ? r.json() : null).then(d => {
          if (d && d.reviews) reviews = d.reviews;
        }).catch(() => {});
      }
    });
