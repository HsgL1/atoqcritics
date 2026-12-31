    // ===== ADMIN PANEL & MODERATION HANDLERS =====
    async function loadAdminOverview() {
      const statusEl = document.getElementById('admin-pin-status');
      const pinInp = document.getElementById('admin-pin-input');
      const listEl = document.getElementById('admin-users-list');
      const sumEl = document.getElementById('admin-users-summary');
      if (listEl) listEl.innerHTML = '<li class="soft">Загружаю…</li>';
      try {
        const r = await fetch('/api/admin/overview');
        const d = await r.json();
        if (!r.ok) { showToast(d.error || 'Нет доступа'); return; }
        if (pinInp) pinInp.value = d.accessCode || '';
        if (statusEl) {
          if (d.accessCodeEnabled) {
            statusEl.textContent = `Код включён: ${d.accessCode}`;
          } else {
            statusEl.textContent = 'Код выключен, вход свободный';
          }
        }
        const allU = d.users || [];
        const bannedCount = allU.filter(x => x.isBanned).length;
        const trustedCount = allU.filter(x => x.isTrusted && !x.isAdmin && !x.isBanned).length;
        if (sumEl) sumEl.textContent = `всего ${allU.length}${trustedCount ? `, доверенных ${trustedCount}` : ''}${bannedCount ? `, в бане ${bannedCount}` : ''}`;
        if (listEl) {
          listEl.innerHTML = allU.map(u => {
            const role = u.isAdmin ? 'админ' : u.isBanned ? 'в бане' : u.isTrusted ? 'доверенный' : '';
            return `
            <li class="${u.isBanned ? 'is-banned' : ''}">
              ${avatarImg(u.avatar)}
              <p><b>${esc(u.name)}</b><span class="label soft num">${role ? `${role}, ` : ''}${u.reviewCount} ${pluralRu(u.reviewCount, 'обзор', 'обзора', 'обзоров')}</span></p>
              ${u.isAdmin ? '' : `
                <div class="folk-a">
                  ${u.isBanned ? '' : `<button type="button" class="link" data-admin-toggle-trusted="${esc(u.steam_id)}" data-next-trusted="${u.isTrusted ? '0' : '1'}">${u.isTrusted ? 'Убрать доверие' : 'Доверять'}</button>`}
                  <button type="button" class="link" data-admin-toggle-ban="${esc(u.steam_id)}" data-next-banned="${u.isBanned ? '0' : '1'}">${u.isBanned ? 'Разблокировать' : 'Заблокировать'}</button>
                </div>
              `}
            </li>
          `;
          }).join('');
        }
      } catch {
        showToast('Админка не загрузилась. Попробуй ещё раз.');
      }
    }

    function openAdminModal() {
      if (!currentUser || !currentUser.isAdmin) return;
      document.getElementById('admin-modal').classList.remove('hidden');
      loadAdminOverview();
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
          showToast('Нет связи с сайтом. Попробуй ещё раз.');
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
          showToast('Нет связи с сайтом. Попробуй ещё раз.');
          banBtn.disabled = false;
        }
      }
    };

    document.getElementById('btn-admin-save-pin').onclick = async () => {
      const inp = document.getElementById('admin-pin-input');
      const code = (inp.value || '').replace(/\D/g, '');
      if (code.length !== 4) { showToast('Нужно ровно 4 цифры'); return; }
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
