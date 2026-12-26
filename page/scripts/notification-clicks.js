    document.getElementById('btn-notifications').onclick = e => {
      e.stopPropagation();
      toggleNotifPanel();
    };
    const mnavNotifBtn = document.getElementById('mnav-notif');
    if (mnavNotifBtn) {
      mnavNotifBtn.onclick = e => {
        e.stopPropagation();
        toggleNotifPanel();
      };
    }



    document.getElementById('btn-notif-clear').onclick = () => {
      notifications = [];
      updateNotifBadge();
      renderNotifPanel();
      fetch('/api/notifications', { method: 'DELETE' }).catch(() => {});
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
              card.style.borderColor = 'rgba(217, 255, 0, 0.8)';
              setTimeout(() => { card.style.borderColor = ''; }, 1400);
            }
          }, 80);
        }
      }
    };

    document.addEventListener('click', e => {
      if (notifOpen && !e.target.closest('#notif-panel') && !e.target.closest('#btn-notifications') && !e.target.closest('#mnav-notif')) {
        toggleNotifPanel(false);
      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (isScrollLocked) closeModal();
        if (notifOpen) toggleNotifPanel(false);
      }
    });
