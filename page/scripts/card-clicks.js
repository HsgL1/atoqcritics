    // Close emoji picker on outside click
    const isTouchDevice = () => window.matchMedia('(hover: none), (pointer: coarse)').matches;
    let lastTouchTap = { key: '', time: 0 };

    function closeAllTouchTooltips() {
      document.querySelectorAll('[data-rx-tooltip].rx-tooltip-open').forEach(el => el.classList.remove('rx-tooltip-open'));
    }

    function handleTouchSingleOrDouble(tapKey, triggerEl) {
      if (!isTouchDevice()) return true; // Desktop: always trigger immediately on single click
      const now = Date.now();
      const isDouble = lastTouchTap.key === tapKey && (now - lastTouchTap.time) < 480;
      if (isDouble) {
        lastTouchTap = { key: '', time: 0 };
        closeAllTouchTooltips();
        return true; // 2nd tap -> toggle reaction!
      }
      lastTouchTap = { key: tapKey, time: now };
      closeAllTouchTooltips();
      const wrap = triggerEl.closest('[data-rx-wrap]');
      const tip = wrap && wrap.querySelector('[data-rx-tooltip]');
      if (tip) tip.classList.add('rx-tooltip-open');
      return false; // 1st tap -> only show tooltip!
    }

    document.addEventListener('click', e => {
      if (openEmojiPickerId && !e.target.closest('[data-toggle-emoji-picker]') && !e.target.closest('.anim-popover')) {
        const prevId = openEmojiPickerId;
        openEmojiPickerId = null;
        updateCardActions(prevId);
      }
      if (!e.target.closest('[data-toggle-comment-emoji]') && !e.target.closest('[data-comment-emoji-box]')) {
        document.querySelectorAll('[data-comment-emoji-box]').forEach(box => box.classList.add('hidden'));
      }
      if (!e.target.closest('[data-rx-wrap]')) {
        closeAllTouchTooltips();
      }
    });

    document.getElementById('app-shell').onclick = async e => {
      const ipwa = e.target.closest('[data-install-pwa]');
      if (ipwa) {
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          deferredInstallPrompt.userChoice.finally(() => { deferredInstallPrompt = null; });
        } else {
          const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
          showToast(isIOS
            ? 'На iPhone: нажмите «Поделиться» внизу Safari → «На экран «Домой»»'
            : 'На Android: откройте меню браузера (⋮) → «Установить приложение»');
        }
        return;
      }
      const ptab = e.target.closest('[data-profile-tab]');
      if (ptab) {
        profileSubTab = ptab.dataset.profileTab || 'reviews';
        renderApp(false);
        return;
      }
      const dli = e.target.closest('[data-del-list-item]');
      if (dli) {
        const lid = dli.dataset.delListItem;
        userGameLists = userGameLists.filter(x => x.id !== lid);
        renderApp(false);
        showToast('Игра убрана из списка');
        fetch(`/api/lists/${lid}`, { method: 'DELETE' })
          .then(r => r.ok ? r.json() : null)
          .then(d => { if (d && d.lists) userGameLists = d.lists; })
          .catch(() => {});
        return;
      }
      const mli = e.target.closest('[data-move-list-item]');
      if (mli) {
        const lid = mli.dataset.moveListItem;
        const targetList = mli.dataset.targetList;
        const item = userGameLists.find(x => x.id === lid);
        if (item) {
          item.listType = targetList;
          item.createdAt = Date.now();
          renderApp(false);
          showToast(targetList === 'playing' ? `«${item.gameTitle}» перенесена в «Играю»` : `«${item.gameTitle}» перенесена в «Хочу поиграть»`);
        }
        fetch(`/api/lists/${lid}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ listType: targetList })
        }).then(r => r.ok ? r.json() : null).then(d => { if (d && d.lists) userGameLists = d.lists; }).catch(() => {});
        return;
      }
      const rfl = e.target.closest('[data-rate-from-list]');
      if (rfl) {
        const item = userGameLists.find(x => x.id === rfl.dataset.rateFromList);
        if (!item) return;
        if (hasUserReviewedGame(item.appId, item.gameTitle)) {
          showToast('Вы уже оценили эту игру');
          return;
        }
        openEmojiPickerId = null;
        editingReviewId = null;
        modalMode = 'review';
        modalNoNarrative = false;
        modalScores = { gameplay: 16, visuals: 16, narrative: 16, audio: 16, emotions: 16 };
        document.getElementById('modal-title').textContent = 'Новый обзор';
        document.getElementById('modal-subtitle').textContent = `Оценка игры ${item.gameTitle}`;
        document.getElementById('btn-publish-review').textContent = 'Опубликовать';
        document.getElementById('input-review-text').value = '';
        document.getElementById('input-hours').value = '';
        openModal();
        openRateStep({ appId: item.appId, title: item.gameTitle, img: item.gameImg });
        return;
      }
      const lom = e.target.closest('[data-open-logout-modal]');
      if (lom) {
        document.getElementById('logout-modal').classList.remove('hidden');
        if (window.lucide) lucide.createIcons();
        return;
      }
      const emeta = e.target.closest('[data-edit-game-meta]');
      if (emeta) {
        const game = buildAggregatedGames().find(x => x.key === emeta.dataset.editGameMeta);
        if (game) openMetaModal(game);
        return;
      }
      const jcat = e.target.closest('[data-jump-games-cat]');
      if (jcat) {
        activeView = 'games';
        gamesCatFilter = jcat.dataset.jumpGamesCat || 'all';
        gamesSelectedGenres.clear();
        gamesSelectedTags.clear();
      gamesSelectedCommunityTags.clear();
        renderApp(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const gcat = e.target.closest('[data-games-cat]');
      if (gcat) {
        gamesCatFilter = gcat.dataset.gamesCat || 'all';
        saveCurrentRoute(true);
        renderGamesCatalog(false);
        return;
      }
      const ggen = e.target.closest('[data-games-genre]');
      if (ggen) {
        const gn = ggen.dataset.gamesGenre;
        if (gn) {
          if (gamesSelectedGenres.has(gn)) gamesSelectedGenres.delete(gn);
          else gamesSelectedGenres.add(gn);
          renderGamesCatalog(false);
        }
        return;
      }
      const gtag = e.target.closest('[data-games-tag]');
      if (gtag) {
        const tg = gtag.dataset.gamesTag;
        if (tg) {
          if (gamesSelectedTags.has(tg)) gamesSelectedTags.delete(tg);
          else gamesSelectedTags.add(tg);
          renderGamesCatalog(false);
        }
        return;
      }
      const gctag = e.target.closest('[data-games-ctag]');
      if (gctag) {
        const tg = gctag.dataset.gamesCtag;
        if (tg) {
          if (gamesSelectedCommunityTags.has(tg)) gamesSelectedCommunityTags.delete(tg);
          else gamesSelectedCommunityTags.add(tg);
          renderGamesCatalog(false);
        }
        return;
      }
      const jg = e.target.closest('[data-home-jump-game]');
      if (jg) {
        activeView = 'feed';
        document.getElementById('feed-search').value = jg.dataset.homeJumpGame;
        document.getElementById('clear-feed-search').classList.remove('hidden');
        renderApp(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const p = e.target.closest('[data-open-profile]');
      if (p) { activeView = 'profile'; profileUserId = p.dataset.openProfile; openEmojiPickerId = null; renderApp(true); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }

      const ep = e.target.closest('[data-toggle-emoji-picker]');
      if (ep) {
        e.stopPropagation();
        const id = ep.dataset.toggleEmojiPicker;
        const prevId = openEmojiPickerId;
        openEmojiPickerId = openEmojiPickerId === id ? null : id;
        if (prevId && prevId !== id) updateCardActions(prevId);
        updateCardActions(id);
        return;
      }

      const cep = e.target.closest('[data-toggle-comment-emoji]');
      if (cep) {
        e.stopPropagation();
        const form = cep.closest('[data-comment-form]');
        const box = form && form.querySelector('[data-comment-emoji-box]');
        if (box) {
          const willOpen = box.classList.contains('hidden');
          document.querySelectorAll('[data-comment-emoji-box]').forEach(b => b.classList.add('hidden'));
          if (willOpen) box.classList.remove('hidden');
        }
        return;
      }

      const cie = e.target.closest('[data-insert-comment-emoji]');
      if (cie) {
        e.stopPropagation();
        const emoji = cie.dataset.emoji;
        const form = cie.closest('[data-comment-form]');
        if (form) {
          const input = form.querySelector('[name="text"]');
          if (input) {
            const start = input.selectionStart ?? input.value.length;
            const end = input.selectionEnd ?? input.value.length;
            input.value = input.value.slice(0, start) + emoji + input.value.slice(end);
            input.focus();
            input.setSelectionRange(start + emoji.length, start + emoji.length);
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 144) + 'px';
          }
          const box = form.querySelector('[data-comment-emoji-box]');
          if (box) box.classList.add('hidden');
        }
        return;
      }

      // Touch single-tap on own-review read-only likes/dislikes/reactions shows who reacted
      const staticPill = e.target.closest('.liquid-pill-static');
      if (staticPill && isTouchDevice()) {
        const wrap = staticPill.closest('[data-rx-wrap]');
        const tip = wrap && wrap.querySelector('[data-rx-tooltip]');
        if (tip) {
          e.stopPropagation();
          const wasOpen = tip.classList.contains('rx-tooltip-open');
          closeAllTouchTooltips();
          if (!wasOpen) tip.classList.add('rx-tooltip-open');
          return;
        }
      }

      const rx = e.target.closest('[data-react-review]');
      if (rx) {
        e.stopPropagation();
        const revId = rx.dataset.reactReview;
        const emoji = rx.dataset.emoji;
        if (!rx.dataset.fromPicker && !handleTouchSingleOrDouble(`rx:${revId}:${emoji}`, rx)) {
          return;
        }
        openEmojiPickerId = null;
        lastAnimatedReaction = `${revId}:${emoji}`;
        const rev = reviews.find(x => x.id === revId);
        if (rev) {
          rev.reactions ||= {};
          const list = (rev.reactions[emoji] ||= []);
          const uid = currentUser.steam_id;
          const idx = list.indexOf(uid);
          if (idx >= 0) list.splice(idx, 1);
          else list.push(uid);
          updateCardActions(revId);
          setTimeout(() => { lastAnimatedReaction = null; }, 350);
        }
        fetch(`/api/reviews/${revId}/react?one=1`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emoji })
        }).then(r => r.ok ? r.json() : null).then(d => {
          applyReviews(d);
        }).catch(() => {});
        return;
      }

      const v = e.target.closest('[data-vote]');
      if (v) {
        e.stopPropagation();
        const revId = v.dataset.vote;
        const val = Number(v.dataset.val);
        if (!handleTouchSingleOrDouble(`vote:${revId}:${val}`, v)) {
          return;
        }
        const uid = currentUser.steam_id;
        const rev = reviews.find(x => x.id === revId);
        if (rev) {
          if (val === 1) {
            if (rev.likes.includes(uid)) rev.likes = rev.likes.filter(x => x !== uid);
            else { rev.likes.push(uid); rev.dislikes = rev.dislikes.filter(x => x !== uid); }
          } else {
            if (rev.dislikes.includes(uid)) rev.dislikes = rev.dislikes.filter(x => x !== uid);
            else { rev.dislikes.push(uid); rev.likes = rev.likes.filter(x => x !== uid); }
          }
          updateCardActions(revId);
          document.querySelectorAll(`[data-card-actions="${CSS.escape(revId)}"] [data-vote="${CSS.escape(revId)}"][data-val="${val}"]`).forEach(btn => btn.classList.add('anim-pop'));
        }
        fetch(`/api/reviews/${revId}/vote?one=1`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ vote: val })
        }).then(r => r.ok ? r.json() : null).then(d => {
          applyReviews(d);
        }).catch(() => {});
        return;
      }

      const rcm = e.target.closest('[data-reply-comment]');
      if (rcm) {
        const revId = rcm.dataset.revId;
        replyingTo[revId] = {
          id: rcm.dataset.replyComment,
          author: rcm.dataset.replyAuthor,
          text: rcm.dataset.replyText
        };
        updateCardComments(revId);
        const visibleForm = Array.from(document.querySelectorAll(`[data-comment-form="${CSS.escape(revId)}"]`)).find(f => f.offsetParent !== null);
        const ta = visibleForm && visibleForm.querySelector('[name="text"]');
        if (ta) ta.focus();
        return;
      }

      const crcm = e.target.closest('[data-cancel-reply]');
      if (crcm) {
        const revId = crcm.dataset.cancelReply;
        delete replyingTo[revId];
        updateCardComments(revId);
        return;
      }

      const dcm = e.target.closest('[data-del-comment]');
      if (dcm) {
        const cmId = dcm.dataset.delComment;
        const revId = dcm.dataset.revId;
        const rev = reviews.find(x => x.id === revId);
        if (rev) {
          rev.comments = rev.comments.filter(c => c.id !== cmId);
          updateCardComments(revId);
          showToast('Комментарий удалён');
        }
        fetch(`/api/comments/${cmId}?one=1`, { method: 'DELETE' })
          .then(r => r.ok ? r.json() : null)
          .then(applyReviews)
          .catch(() => {});
        return;
      }

      const tc = e.target.closest('[data-toggle-comments]');
      if (tc) {
        const revId = tc.dataset.toggleComments;
        openComments[revId] = !openComments[revId];
        updateCardComments(revId, openComments[revId]);
        return;
      }
      const rsg = e.target.closest('[data-rate-same-game]');
      if (rsg) {
        const rev = reviews.find(x => x.id === rsg.dataset.rateSameGame);
        if (!rev) return;
        openEmojiPickerId = null;
        editingReviewId = null;
        modalMode = 'review';
        modalScores = { gameplay: 16, visuals: 16, narrative: 16, audio: 16, emotions: 16 };
        modalNoNarrative = Boolean(rev.noNarrative);
        if (modalNoNarrative) {
          modalScores = { gameplay: 20, visuals: 20, narrative: 0, audio: 20, emotions: 20 };
        }
        document.getElementById('modal-title').textContent = 'Новый обзор';
        document.getElementById('modal-subtitle').textContent = `Оценка игры ${rev.gameTitle}`;
        document.getElementById('btn-publish-review').textContent = 'Опубликовать';
        document.getElementById('input-review-text').value = '';
        document.getElementById('input-hours').value = '';
        openModal();
        openRateStep({ appId: rev.appId, title: rev.gameTitle, img: rev.gameImg });
        return;
      }

      const ed = e.target.closest('[data-edit-review]');
      if (ed) {
        const rev = reviews.find(x => x.id === ed.dataset.editReview);
        if (!rev) return;
        openEmojiPickerId = null;
        editingReviewId = rev.id;
        modalMode = 'review';
        modalScores = { ...rev.scores };
        modalNoNarrative = Boolean(rev.noNarrative);
        document.getElementById('modal-title').textContent = 'Редактировать обзор';
        document.getElementById('modal-subtitle').textContent = 'Измените текст рецензии, часы или оценки по критериям';
        document.getElementById('btn-publish-review').textContent = 'Сохранить изменения';
        document.getElementById('input-hours').value = rev.hoursPlayed !== null && rev.hoursPlayed !== undefined ? rev.hoursPlayed : '';
        document.getElementById('input-review-text').value = rev.text || '';
        openModal();
        openRateStep({ appId: rev.appId, title: rev.gameTitle, img: rev.gameImg });
        return;
      }
      const del = e.target.closest('[data-del-review]');
      if (del) {
        const r = await fetch(`/api/reviews/${del.dataset.delReview}`, { method: 'DELETE' });
        reviews = (await r.json()).reviews;
        renderApp();
        showToast('Обзор удалён');
        return;
      }
    };
    // Auto-grow comment textarea so long comments are ALWAYS visible in full
    document.getElementById('app-shell').addEventListener('input', e => {
      if (e.target.matches('textarea.comment-autogrow')) {
        e.target.style.height = 'auto';
        e.target.style.height = Math.min(e.target.scrollHeight, 144) + 'px';
      }
    });

    // Enter submits on desktop, Shift+Enter inserts newline
    document.getElementById('app-shell').addEventListener('keydown', e => {
      if (e.target.matches('textarea.comment-autogrow') && e.key === 'Enter' && !e.shiftKey && !isTouchDevice()) {
        e.preventDefault();
        const f = e.target.closest('form');
        if (f) f.requestSubmit();
      }
    });

    document.getElementById('app-shell').onsubmit = e => {
      const f = e.target.closest('[data-comment-form]');
      if (!f) return;
      e.preventDefault();
      const field = f.querySelector('[name="text"]');
      const text = (field && field.value || '').trim();
      if (!text) return;
      const revId = f.dataset.commentForm;
      const reply = replyingTo[revId] || null;
      const tempId = 'c_tmp_' + Date.now();

      // Optimistic instant comment render (0 ms latency!)
      const rev = reviews.find(x => x.id === revId);
      if (rev) {
        rev.comments.push({
          id: tempId,
          userId: currentUser.steam_id,
          authorName: currentUser.name,
          authorAvatar: currentUser.avatar || '/logo.jpg',
          text,
          replyToId: reply ? reply.id : null,
          replyToAuthor: reply ? reply.author : null,
          replyToText: reply ? reply.text : null,
          createdAt: Date.now()
        });
        lastAddedCommentId = tempId;
        delete replyingTo[revId];
        openComments[revId] = true;
        updateCardComments(revId);
        setTimeout(() => { lastAddedCommentId = null; }, 350);
      }

      fetch(`/api/reviews/${revId}/comments?one=1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          replyToId: reply ? reply.id : null,
          replyToAuthor: reply ? reply.author : null,
          replyToText: reply ? reply.text : null
        })
      }).then(r => r.ok ? r.json() : null).then(d => {
        if (d) {
          applyReviews(d);
          if (d.id) {
            // Silently swap temporary comment ID to real DB ID in-place (zero DOM rebuild / zero flicker!)
            document.querySelectorAll(`[data-del-comment="${CSS.escape(tempId)}"]`).forEach(el => { el.dataset.delComment = d.id; });
            document.querySelectorAll(`[data-reply-comment="${CSS.escape(tempId)}"]`).forEach(el => { el.dataset.replyComment = d.id; });
          }
        }
      }).catch(() => {
        showToast('Не удалось отправить комментарий');
      });
    };
