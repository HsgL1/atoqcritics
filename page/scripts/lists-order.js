    document.getElementById('btn-plist-sort').onclick = () => {
      profileListSort = profileListSort === 'alpha' ? 'custom' : 'alpha';
      renderApp(false);
    };

    // ===== REORDER GAMES IN WANT / PLAYING (Desktop: Click-to-Swap OR Drag; Mobile: Long-Press Drag) =====
    (function setupProfileListReorder() {
      const grid = document.getElementById('profile-list-grid');
      if (!grid) return;

      let pressTimer = null;
      let activeCard = null;
      let ghostEl = null;
      let pointerId = null;
      let pointerType = '';
      let startX = 0, startY = 0;
      let offsetX = 0, offsetY = 0;
      let isDragging = false;
      let didDrag = false;
      let orderChanged = false;
      let autoScrollRaf = null;
      let lastClientY = 0;

      function isOwnListActive() {
        return activeView === 'profile'
          && (profileSubTab === 'want' || profileSubTab === 'playing')
          && currentUser
          && (!profileUserId || profileUserId === currentUser.steam_id);
      }

      function clearSwapSelection() {
        if (!selectedSwapListId) return;
        grid.querySelectorAll('.plist-card-selected').forEach(el => el.classList.remove('plist-card-selected'));
        selectedSwapListId = null;
      }

      function persistGridOrder() {
        const listType = profileSubTab === 'playing' ? 'playing' : 'want';
        const orderedIds = Array.from(grid.querySelectorAll('[data-list-card-id]'))
          .map(el => el.dataset.listCardId)
          .filter(Boolean);
        if (!orderedIds.length) return;
        const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
        userGameLists.forEach(item => {
          if (item.userId === currentUser.steam_id && item.listType === listType && orderMap.has(item.id)) {
            item.sortOrder = orderMap.get(item.id);
          }
        });
        profileListSort = 'custom';
        const lbl = document.getElementById('plist-sort-label');
        if (lbl) lbl.textContent = 'По порядку';
        fetch('/api/lists/reorder', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ listType, orderedIds })
        }).catch(() => {});
      }

      function swapDomCards(cardA, cardB) {
        if (!cardA || !cardB || cardA === cardB || cardA.parentNode !== grid || cardB.parentNode !== grid) return;
        const nextA = cardA.nextSibling;
        const nextB = cardB.nextSibling;
        if (nextA === cardB) {
          grid.insertBefore(cardB, cardA);
        } else if (nextB === cardA) {
          grid.insertBefore(cardA, cardB);
        } else {
          grid.insertBefore(cardA, nextB);
          grid.insertBefore(cardB, nextA);
        }
        [cardA, cardB].forEach(c => {
          c.classList.remove('plist-swap-pop');
          void c.offsetWidth;
          c.classList.add('plist-swap-pop');
        });
        persistGridOrder();
      }

      function startDrag(card, clientX, clientY) {
        if (!card || isDragging) return;
        clearSwapSelection();
        isDragging = true;
        didDrag = true;
        orderChanged = false;
        const rect = card.getBoundingClientRect();
        offsetX = clientX - rect.left;
        offsetY = clientY - rect.top;
        lastClientY = clientY;

        ghostEl = card.cloneNode(true);
        ghostEl.removeAttribute('data-list-card-id');
        ghostEl.classList.remove('anim-game-item', 'plist-card-selected', 'hover:-translate-y-1');
        ghostEl.classList.add('plist-drag-ghost');
        ghostEl.style.width = rect.width + 'px';
        ghostEl.style.height = rect.height + 'px';
        ghostEl.style.left = rect.left + 'px';
        ghostEl.style.top = rect.top + 'px';
        document.body.appendChild(ghostEl);

        card.classList.add('plist-card-dragging');
        if (pointerType === 'touch' && navigator.vibrate) {
          try { navigator.vibrate(18); } catch {}
        }
        runAutoScroll();
      }

      function runAutoScroll() {
        if (!isDragging) return;
        const edge = 75;
        const vh = window.innerHeight;
        if (lastClientY < edge) window.scrollBy(0, -Math.ceil((edge - lastClientY) / 5));
        else if (lastClientY > vh - edge) window.scrollBy(0, Math.ceil((lastClientY - (vh - edge)) / 5));
        autoScrollRaf = requestAnimationFrame(runAutoScroll);
      }

      function moveDrag(clientX, clientY) {
        if (!isDragging || !ghostEl || !activeCard) return;
        lastClientY = clientY;
        ghostEl.style.left = (clientX - offsetX) + 'px';
        ghostEl.style.top = (clientY - offsetY) + 'px';

        const elUnder = document.elementFromPoint(clientX, clientY);
        const targetCard = elUnder && elUnder.closest ? elUnder.closest('[data-list-card-id]') : null;
        if (targetCard && targetCard !== activeCard && targetCard.parentNode === grid) {
          const children = Array.from(grid.children);
          const dragIdx = children.indexOf(activeCard);
          const targetIdx = children.indexOf(targetCard);
          if (dragIdx !== -1 && targetIdx !== -1) {
            if (dragIdx < targetIdx) grid.insertBefore(activeCard, targetCard.nextSibling);
            else grid.insertBefore(activeCard, targetCard);
            orderChanged = true;
          }
        }
      }

      function endDrag() {
        clearTimeout(pressTimer);
        pressTimer = null;
        if (autoScrollRaf) { cancelAnimationFrame(autoScrollRaf); autoScrollRaf = null; }
        if (ghostEl) { ghostEl.remove(); ghostEl = null; }
        if (activeCard) {
          activeCard.classList.remove('plist-card-dragging');
          if (isDragging && orderChanged) {
            activeCard.classList.remove('plist-swap-pop');
            void activeCard.offsetWidth;
            activeCard.classList.add('plist-swap-pop');
            persistGridOrder();
          }
        }
        isDragging = false;
        activeCard = null;
        pointerId = null;
        orderChanged = false;
      }

      grid.addEventListener('pointerdown', e => {
        if (!isOwnListActive()) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target.closest('button')) return;
        const card = e.target.closest('[data-list-card-id]');
        if (!card) return;
        if (grid.querySelectorAll('[data-list-card-id]').length < 2) return;

        activeCard = card;
        pointerId = e.pointerId;
        pointerType = e.pointerType;
        startX = e.clientX;
        startY = e.clientY;
        didDrag = false;
        orderChanged = false;

        if (pointerType === 'touch') {
          clearTimeout(pressTimer);
          pressTimer = setTimeout(() => {
            if (activeCard) startDrag(activeCard, startX, startY);
          }, 260);
        }
      });

      window.addEventListener('pointermove', e => {
        if (!activeCard || e.pointerId !== pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!isDragging) {
          if (pointerType === 'touch') {
            if (Math.hypot(dx, dy) > 8) {
              clearTimeout(pressTimer);
              pressTimer = null;
              activeCard = null;
              pointerId = null;
            }
            return;
          }
          if (Math.hypot(dx, dy) > 6) {
            startDrag(activeCard, e.clientX, e.clientY);
          } else {
            return;
          }
        }
        moveDrag(e.clientX, e.clientY);
      }, { passive: true });

      // Prevent native page scroll on mobile ONLY while actively dragging a card
      window.addEventListener('touchmove', e => {
        if (isDragging) e.preventDefault();
      }, { passive: false });

      window.addEventListener('pointerup', e => {
        if (pointerId !== null && e.pointerId !== pointerId) return;
        const wasDragging = isDragging;
        const releasedCard = activeCard;
        const pType = pointerType;
        endDrag();
        // Desktop click-to-swap: quick click on card A, then click on card B swaps them!
        if (!wasDragging && !didDrag && pType !== 'touch' && releasedCard && isOwnListActive()) {
          const cid = releasedCard.dataset.listCardId;
          if (!cid) return;
          if (!selectedSwapListId) {
            selectedSwapListId = cid;
            releasedCard.classList.add('plist-card-selected');
          } else if (selectedSwapListId === cid) {
            clearSwapSelection();
          } else {
            const firstCard = grid.querySelector(`[data-list-card-id="${CSS.escape(selectedSwapListId)}"]`);
            clearSwapSelection();
            if (firstCard) swapDomCards(firstCard, releasedCard);
          }
        }
      });

      window.addEventListener('pointercancel', () => endDrag());
      grid.addEventListener('contextmenu', e => {
        if (isDragging || pressTimer) e.preventDefault();
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape') clearSwapSelection();
      });
      document.addEventListener('click', e => {
        if (selectedSwapListId && !e.target.closest('#profile-list-grid')) clearSwapSelection();
      });
    })();
    document.getElementById('btn-plist-add').onclick = () => {
      openEmojiPickerId = null;
      editingReviewId = null;
      modalMode = profileSubTab === 'playing' ? 'list_playing' : 'list_want';
      document.getElementById('modal-title').textContent = profileSubTab === 'playing' ? 'Добавить в «Играю»' : 'Добавить в «Хочу поиграть»';
      document.getElementById('modal-subtitle').textContent = 'Выберите игру из Steam, вашей библиотеки или добавьте стороннюю игру';
      document.getElementById('btn-start-custom-review').textContent = profileSubTab === 'playing' ? '+ Добавить в «Играю»' : '+ Добавить в «Хочу поиграть»';
      document.getElementById('custom-game-title').value = '';
      document.getElementById('custom-game-url').value = '';
      document.getElementById('custom-game-file').value = '';
      customCoverDataUrl = '';
      document.getElementById('custom-game-preview-wrap').classList.add('hidden');
      document.getElementById('steam-search-results').innerHTML = '';
      openModal();
      const searchStep = document.getElementById('modal-step-search');
      searchStep.classList.remove('hidden', 'anim-step-left');
      void searchStep.offsetWidth;
      searchStep.classList.add('anim-step-left');
      document.getElementById('review-form').classList.add('hidden');
      setSearchTab('all');
    };
