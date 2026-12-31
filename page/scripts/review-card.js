    // Оценки критиков тихой строкой: название и число. Рядом разница с оценкой сайта, если она заметная.
    function renderExternalRatingPills(ext, siteScore = null, showDelta = false, animate = false) {
      if (!ext) return '';
      const hasMc = ext.mcScore !== null && ext.mcScore !== undefined;
      const hasOc = ext.ocScore !== null && ext.ocScore !== undefined;
      if (!hasMc && !hasOc) return '';
      const cls = animate ? 'anim-critic-badge' : '';
      const line = (name, score, url) => url
        ? `<a href="${esc(url)}" target="_blank" rel="noopener" class="${cls}" title="Открыть на ${name}">${name} ${Number(score)}</a>`
        : `<span class="${cls}">${name} ${Number(score)}</span>`;

      const parts = [];
      if (hasMc) parts.push(line('Metacritic', ext.mcScore, ext.mcUrl));
      if (hasOc) parts.push(line('OpenCritic', ext.ocScore, ext.ocUrl));

      if (showDelta && siteScore !== null && siteScore !== undefined) {
        const criticScores = [];
        if (hasMc) criticScores.push(Number(ext.mcScore));
        if (hasOc) criticScores.push(Number(ext.ocScore));
        const avgCritic = Math.round(criticScores.reduce((a, b) => a + b, 0) / criticScores.length);
        const diff = Math.round(Number(siteScore)) - avgCritic;
        if (Math.abs(diff) >= 3) {
          parts.push(`<span class="${cls}" title="Среднее прессы: ${avgCritic}">${diff > 0 ? 'выше' : 'ниже'} прессы на ${Math.abs(diff)}</span>`);
        }
      }
      return parts.join('');
    }

    function renderAchievementsBadge(rev) {
      if (!rev.achTotal || rev.achTotal <= 0 || rev.achUnlocked === null || rev.achUnlocked === undefined) return '';
      if (rev.achUnlocked >= rev.achTotal) {
        return `<span class="ach-all" title="Выбиты все ${rev.achTotal} ${pluralRu(rev.achTotal, 'достижение', 'достижения', 'достижений')} в Steam"><i data-lucide="trophy" class="icon"></i>все достижения</span>`;
      }
      const pct = Math.round((rev.achUnlocked / rev.achTotal) * 100);
      return `<span title="Достижения в Steam, ${pct}%">${rev.achUnlocked} из ${rev.achTotal} ${pluralRu(rev.achTotal, 'достижения', 'достижений', 'достижений')}</span>`;
    }

    // Подсказка «кто поставил». На телефоне открывается первым касанием, на компьютере наведением.
    function renderReactionTooltip(steamIds, label, allowEmptyTouchHint = false, modCtx = null) {
      const count = Array.isArray(steamIds) ? steamIds.length : 0;
      if (!count && !allowEmptyTouchHint) return '';
      const isAdm = Boolean(currentUser && currentUser.isAdmin && modCtx && count > 0);
      const items = count
        ? steamIds.map(sid => {
            const u = users.find(x => x.steam_id === sid) || (currentUser && currentUser.steam_id === sid ? currentUser : null);
            const name = u ? u.name : `Steam_${String(sid).slice(-4)}`;
            const delBtn = isAdm
              ? `<button type="button" data-admin-del-rx="1" data-rev-id="${esc(modCtx.revId)}" data-user-id="${esc(sid)}" data-rx-kind="${esc(modCtx.kind)}" data-rx-emoji="${esc(modCtx.emoji || '')}" title="Удалить реакцию" aria-label="Удалить реакцию: ${esc(name)}"><i data-lucide="x" class="icon"></i></button>`
              : '';
            return `<div class="rx-who">${avatarImg(u && u.avatar)}<span>${esc(name)}</span>${delBtn}</div>`;
          }).join('')
        : '<div class="soft">Нажми дважды, чтобы поставить</div>';
      return `
        <div data-rx-tooltip="1" class="rx-tip glass ${count ? 'rx-tip-hover' : ''} ${isAdm ? 'rx-tip-live' : ''}">
          ${count ? `<div class="rx-tip-h label-sm soft"><span>${label}, ${count}</span>${isAdm && count > 1 ? `<button type="button" class="link" data-admin-del-rx="1" data-rev-id="${esc(modCtx.revId)}" data-user-id="" data-rx-kind="${esc(modCtx.kind)}" data-rx-emoji="${esc(modCtx.emoji || '')}">Очистить</button>` : ''}</div>` : ''}
          <div class="rx-list">${items}</div>
        </div>
      `;
    }

    // Голос «нравится» или «не нравится». За свой обзор голосовать нельзя, там просто число.
    function renderVote(rev, val, own) {
      const list = val === 1 ? rev.likes : rev.dislikes;
      const name = val === 1 ? 'Нравится' : 'Не нравится';
      const mine = list.includes(currentUser.steam_id);
      const inner = `${val === 1 ? '<i data-lucide="thumbs-up" class="icon"></i>' : '<i data-lucide="thumbs-down" class="icon"></i>'}<span>${list.length}</span>`;
      return `
        <div data-rx-wrap="1" class="rx-wrap">
          ${own
            ? `<span class="rx-static" title="Свой обзор оценить нельзя"><span class="sr">${name}:</span>${inner}</span>`
            : `<button type="button" data-vote="${esc(rev.id)}" data-val="${val}" class="${mine ? 'is-on' : ''}" aria-pressed="${mine}" aria-label="${name}, ${list.length}">${inner}</button>`}
          ${renderReactionTooltip(list, name, !own, { revId: rev.id, kind: val === 1 ? 'like' : 'dislike' })}
        </div>`;
    }

    // Короткая строка для главной: голоса и число комментариев
    function renderCompactActions(rev) {
      const own = rev.userId === currentUser.steam_id;
      const n = rev.comments.length;
      return `${renderVote(rev, 1, own)}${renderVote(rev, -1, own)}<span class="acts-com"><i data-lucide="message-circle" class="icon"></i>${n} ${pluralRu(n, 'комментарий', 'комментария', 'комментариев')}</span>`;
    }

    function renderCardActionsInner(rev) {
      const own = rev.userId === currentUser.steam_id;
      const alreadyReviewedByMe = reviews.some(r =>
        r.userId === currentUser.steam_id &&
        (rev.appId > 0
          ? Number(r.appId) === Number(rev.appId)
          : (r.gameTitle || '').trim().toLowerCase() === (rev.gameTitle || '').trim().toLowerCase())
      );
      const cOpen = Boolean(openComments[rev.id]);
      const pickerOpen = openEmojiPickerId === rev.id;
      const reactions = rev.reactions || {};
      const activeReactionPills = Object.entries(reactions)
        .filter(([, list]) => Array.isArray(list) && list.length > 0)
        .map(([emoji, list]) => {
          const mine = list.includes(currentUser.steam_id);
          const isFresh = lastAnimatedReaction === `${rev.id}:${emoji}`;
          const inner = `<span class="emo">${emoji}</span><span>${list.length}</span>`;
          return `
            <div data-rx-wrap="1" class="rx-wrap">
              ${own
                ? `<span class="rx-static">${inner}</span>`
                : `<button type="button" data-react-review="${esc(rev.id)}" data-emoji="${esc(emoji)}" class="${isFresh ? 'anim-pop' : ''} ${mine ? 'is-on' : ''}" aria-pressed="${mine}" aria-label="Реакция ${esc(emoji)}, ${list.length}">${inner}</button>`}
              ${renderReactionTooltip(list, emoji, false, { revId: rev.id, kind: 'emoji', emoji })}
            </div>
          `;
        }).join('');
      const n = rev.comments.length;

      return `
        <div class="acts">
          ${renderVote(rev, 1, own)}
          ${renderVote(rev, -1, own)}
          ${activeReactionPills}
          ${!own ? `
            <div class="emo-wrap">
              <button type="button" data-toggle-emoji-picker="${esc(rev.id)}" title="Добавить реакцию" aria-label="Добавить реакцию" aria-expanded="${pickerOpen}" class="${pickerOpen ? 'is-on' : ''}"><i data-lucide="smile-plus" class="icon"></i></button>
              ${pickerOpen ? `
                <div class="emo-pick glass anim-popover">
                  ${EMOJI_PALETTE.map(em => {
                    const chosen = Array.isArray(reactions[em]) && reactions[em].includes(currentUser.steam_id);
                    return `<button type="button" data-react-review="${esc(rev.id)}" data-emoji="${em}" data-from-picker="1" class="emoji-btn ${chosen ? 'is-on' : ''}" aria-pressed="${chosen}" aria-label="Реакция ${em}">${em}</button>`;
                  }).join('')}
                </div>
              ` : ''}
            </div>
          ` : ''}
          <button type="button" data-toggle-comments="${esc(rev.id)}" class="${cOpen ? 'is-on' : ''}" aria-expanded="${cOpen}"><i data-lucide="message-circle" class="icon"></i><span>${n} ${pluralRu(n, 'комментарий', 'комментария', 'комментариев')}</span></button>
          ${(!own && !alreadyReviewedByMe) ? `<button type="button" data-rate-same-game="${esc(rev.id)}" title="Написать свой обзор на эту игру"><i data-lucide="star" class="icon"></i><span>Оценить</span></button>` : ''}
          ${own ? `<button type="button" data-edit-review="${esc(rev.id)}"><i data-lucide="pencil" class="icon"></i><span>Изменить</span></button><button type="button" data-del-review="${esc(rev.id)}"><i data-lucide="trash-2" class="icon"></i><span>Удалить</span></button>` : ''}
        </div>
      `;
    }

    function renderCommentsDrawer(rev, animateDrawer = false) {
      const replyTarget = replyingTo[rev.id] || null;
      return `
        <div class="talk ${animateDrawer ? 'anim-drawer' : ''}">
          ${rev.comments.length ? `<ul>${rev.comments.map(c => {
            const myCm = c.userId === currentUser.steam_id;
            const isFresh = lastAddedCommentId === c.id;
            return `
              <li class="${isFresh ? 'anim-comment-in' : ''}">
                <button type="button" data-open-profile="${esc(c.userId)}" class="talk-ava" aria-label="Профиль: ${esc(c.authorName)}">${avatarImg(c.authorAvatar)}</button>
                <div class="talk-b">
                  <p class="talk-h"><button type="button" data-open-profile="${esc(c.userId)}">${esc(c.authorName)}</button><time class="label-sm muted">${formatCommentTime(c.createdAt)}</time></p>
                  ${c.replyToAuthor ? `<p class="talk-re label muted"><i data-lucide="corner-up-left" class="icon"></i><span>${esc(c.replyToAuthor)}${c.replyToText ? `: ${esc(c.replyToText)}` : ''}</span></p>` : ''}
                  <p class="talk-t">${esc(c.text)}</p>
                </div>
                <div class="talk-a">
                  <button type="button" class="icon-btn" data-reply-comment="${esc(c.id)}" data-rev-id="${esc(rev.id)}" data-reply-author="${esc(c.authorName)}" data-reply-text="${esc((c.text || '').slice(0, 100))}" title="Ответить" aria-label="Ответить: ${esc(c.authorName)}"><i data-lucide="corner-up-left" class="icon"></i></button>
                  ${(myCm || (currentUser && currentUser.isAdmin)) ? `<button type="button" class="icon-btn" data-del-comment="${esc(c.id)}" data-rev-id="${esc(rev.id)}" title="Удалить комментарий" aria-label="Удалить комментарий"><i data-lucide="x" class="icon"></i></button>` : ''}
                </div>
              </li>
            `;
          }).join('')}</ul>` : '<p class="muted">Пока никто не ответил. Напиши первым.</p>'}

          ${replyTarget ? `
            <div class="talk-to anim-drawer">
              <p class="label soft"><b>Ответ: ${esc(replyTarget.author)}</b> ${esc(replyTarget.text)}</p>
              <button type="button" class="icon-btn" data-cancel-reply="${esc(rev.id)}" title="Отменить ответ" aria-label="Отменить ответ"><i data-lucide="x" class="icon"></i></button>
            </div>
          ` : ''}

          <form data-comment-form="${esc(rev.id)}" class="talk-form">
            <div class="emo-wrap">
              <button type="button" class="icon-btn" data-toggle-comment-emoji="${esc(rev.id)}" title="Вставить эмодзи" aria-label="Вставить эмодзи"><i data-lucide="smile" class="icon"></i></button>
              <div data-comment-emoji-box="${esc(rev.id)}" class="emo-pick glass anim-popover hidden">
                ${EMOJI_PALETTE.map(em => `<button type="button" data-insert-comment-emoji="${esc(rev.id)}" data-emoji="${em}" class="emoji-btn" aria-label="Вставить ${em}">${em}</button>`).join('')}
              </div>
            </div>
            <textarea name="text" rows="1" autocomplete="off" maxlength="800" required aria-label="${replyTarget ? 'Твой ответ' : 'Комментарий'}" placeholder="${replyTarget ? 'Твой ответ' : 'Комментарий'}" class="comment-autogrow"></textarea>
            <button type="submit" class="btn-2 talk-send" aria-label="Отправить"><i data-lucide="send" class="icon"></i><span>Отправить</span></button>
          </form>
        </div>
      `;
    }

    function updateCardActions(revId) {
      const rev = reviews.find(r => r.id === revId);
      if (!rev) return;
      document.querySelectorAll(`[data-card-actions="${CSS.escape(revId)}"]`).forEach(el => {
        el.innerHTML = el.dataset.compact ? renderCompactActions(rev) : renderCardActionsInner(rev);
      });
      paintIcons();
    }

    function updateCardComments(revId, animateDrawer = false) {
      const rev = reviews.find(r => r.id === revId);
      if (!rev) return;
      const html = openComments[revId] ? renderCommentsDrawer(rev, animateDrawer) : '';
      document.querySelectorAll(`[data-card-comments="${CSS.escape(revId)}"]`).forEach(el => {
        el.innerHTML = html;
      });
      updateCardActions(revId);
    }

    // Сколько наиграно: сейчас и, если выросло, на момент обзора
    function renderReviewHours(rev) {
      const num = v => (v !== null && v !== undefined && v !== '' ? Number(v) : null);
      const baseH = num(rev.hoursPlayed);
      const curH = num(rev.currentHours);
      if (curH && baseH && (curH - baseH) >= 0.1) {
        return `<span>${formatHours(curH)} в игре</span><span>${formatHours(baseH)} на момент обзора</span>`;
      }
      const shown = curH || baseH;
      return shown ? `<span>${formatHours(shown)} в игре</span>` : '';
    }

    function renderCard(rev, idx = 0, animate = false) {
      const cOpen = Boolean(openComments[rev.id]);
      const justPublished = String(rev.id).startsWith('rev_tmp_');
      const maxVal = rev.noNarrative ? 25 : 20;
      const critics = renderExternalRatingPills(rev.externalRatings, rev.total, true, rev.id === lastPublishedReviewId);
      const title = rev.appId > 0
        ? `<a href="https://store.steampowered.com/app/${rev.appId}/" target="_blank" rel="noopener" title="Открыть в магазине Steam">${esc(rev.gameTitle)}</a>`
        : esc(rev.gameTitle);

      return `
        <article data-review-card="${esc(rev.id)}" class="rv film-host">
          <div class="rv-side">
            <div class="rv-by go">
              ${avatarImg(rev.authorAvatar)}
              <p><b>${esc(rev.authorName)}</b>${renderReviewHours(rev)}${renderAchievementsBadge(rev)}<time>${formatCommentTime(rev.createdAt)}</time></p>
              <button type="button" class="hit" data-open-profile="${esc(rev.userId)}" aria-label="Профиль: ${esc(rev.authorName)}"></button>
            </div>
            <div class="rv-crit">${renderCriteria(CRITERIA.filter(c => !(rev.noNarrative && c.key === 'narrative')).map(c => ({ label: c.label, val: Number(rev.scores[c.key] || 0), max: maxVal })))}</div>
          </div>
          <header class="rv-head">
            <h2 class="h-lg">${title}</h2>
            ${scoreTag(rev.total, justPublished ? 'slap' : '')}
            ${critics || rev._loadingRatings || !(rev.appId > 0) ? `<p class="critics">${rev.appId > 0 ? '' : '<span>Своя игра</span>'}${critics || (rev._loadingRatings ? '<span>Ищем оценки критиков…</span>' : '')}</p>` : ''}
          </header>
          ${(rev.text && rev.text.trim()) ? `<div class="rv-body prose">${proseHtml(rev.text)}</div>` : ''}
          <div class="rv-acts">
            <div data-card-actions="${esc(rev.id)}" class="rv-acts-in">${renderCardActionsInner(rev)}</div>
            <div data-card-comments="${esc(rev.id)}">${cOpen ? renderCommentsDrawer(rev) : ''}</div>
          </div>
          <div class="rv-art"><span class="film" aria-hidden="true"></span>${posterImg(rev.appId, rev.gameTitle, rev.gameImg, '', '240px')}</div>
        </article>`;
    }

    function updateSingleCard(revId) {
      const rev = reviews.find(r => r.id === revId);
      if (!rev) return renderApp(false);
      const oldEl = document.querySelector(`[data-review-card="${CSS.escape(revId)}"]`);
      if (!oldEl) return renderApp(false);
      const wrap = document.createElement('div');
      wrap.innerHTML = renderCard(rev, 0, false).trim();
      const nextEl = wrap.firstElementChild;
      if (nextEl) {
        oldEl.replaceWith(nextEl);
        paintIcons();
      }
    }
