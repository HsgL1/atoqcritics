    document.getElementById('btn-notifications').onclick = e => {
      e.stopPropagation();
      toggleNotifPanel();
    };

    document.getElementById('btn-notif-clear').onclick = () => {
      notifications = [];
      updateNotifBadge();
      renderNotifPanel();
      fetch('/api/notifications', { method: 'DELETE' }).catch(() => {});
    };

    // Ключ виден один раз: его копируют и вставляют в AToQgram
    document.getElementById('btn-client-key').onclick = async () => {
      const button = document.getElementById('btn-client-key');
      const note = document.getElementById('client-key-note');
      if (!button.dataset.sure) {
        button.dataset.sure = '1';
        button.textContent = 'Сделать новый ключ';
        note.textContent = 'Прежний ключ перестанет работать.';
        return;
      }
      button.disabled = true;
      try {
        const r = await fetch('/api/client-key', { method: 'POST' });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        let copied = false;
        try {
          await navigator.clipboard.writeText(data.key);
          copied = true;
        } catch {}
        note.innerHTML = `${copied ? 'Ключ скопирован' : 'Скопируй ключ'}, вставь его в AToQgram: <code>${esc(data.key)}</code>`;
      } catch (err) {
        note.textContent = err.message || 'Не получилось, попробуй ещё раз.';
      }
      delete button.dataset.sure;
      button.textContent = 'Ключ для AToQgram';
      button.disabled = false;
    };

    document.getElementById('notif-panel').onclick = async e => {
      e.stopPropagation();
      const ft = e.target.closest('[data-notif-filter]');
      if (ft) {
        notifFilter = ft.dataset.notifFilter;
        renderNotifPanel();
        return;
      }
      const item = e.target.closest('[data-open-notif]');
      if (item) {
        const nid = item.dataset.openNotif;
        const revId = item.dataset.notifReview;
        const nType = item.dataset.notifType;
        const nObj = notifications.find(x => x.id === nid);
        if (nObj && !nObj.isRead) {
          nObj.isRead = true;
          updateNotifBadge();
          fetch('/api/notifications/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: nid }) }).catch(() => {});
        }
        toggleNotifPanel(false);
        if (revId) {
          await loadReviews();
          activeView = 'feed';
          document.getElementById('feed-search').value = '';
          const clearBtn = document.getElementById('clear-feed-search');
          if (clearBtn) clearBtn.classList.add('hidden');
          if (nType === 'comment' || nType === 'reply') openComments[revId] = true;
          renderApp(false);
          setTimeout(() => {
            const card = document.querySelector(`#view-feed [data-review-card="${CSS.escape(revId)}"]`);
            if (card) {
              card.scrollIntoView({ behavior: 'smooth', block: 'center' });
              card.classList.add('is-found');
              setTimeout(() => { card.classList.remove('is-found'); }, 1400);
            }
          }, 80);
        }
      }
    };

    document.addEventListener('click', e => {
      if (notifOpen && !e.target.closest('#notif-panel') && !e.target.closest('#btn-notifications')) {
        toggleNotifPanel(false);
      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (isScrollLocked) closeModal();
        if (notifOpen) toggleNotifPanel(false);
      }
    });
