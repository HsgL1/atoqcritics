    function renderExternalRatingPills(ext, siteScore = null, showDelta = false, animate = false) {
      if (!ext) return '';
      const hasMc = ext.mcScore !== null && ext.mcScore !== undefined;
      const hasOc = ext.ocScore !== null && ext.ocScore !== undefined;
      if (!hasMc && !hasOc) return '';

      const mcBadgeBg = s => s >= 75
        ? 'linear-gradient(135deg, #4ade80 0%, #22c55e 100%)'
        : (s >= 50 ? 'linear-gradient(135deg, #fde047 0%, #f59e0b 100%)' : 'linear-gradient(135deg, #fb7185 0%, #e11d48 100%)');
      const ocTierBg = (t, s) => {
        const k = String(t || '').toLowerCase();
        if (k === 'mighty') return 'linear-gradient(135deg, #d9ff00 0%, #84cc16 100%)';
        if (k === 'strong') return 'linear-gradient(135deg, #5ce1e6 0%, #34d399 100%)';
        if (k === 'fair') return 'linear-gradient(135deg, #fde047 0%, #f59e0b 100%)';
        if (k === 'weak') return 'linear-gradient(135deg, #fb7185 0%, #e11d48 100%)';
        return mcBadgeBg(s);
      };

      const parts = [];
      if (hasMc) {
        const s = Number(ext.mcScore);
        const inner = `
          <span class="w-4 h-4 sm:w-[18px] sm:h-[18px] rounded-full bg-[#ffcc34] text-[#090c12] text-[10px] sm:text-[11px] font-black flex items-center justify-center shrink-0 leading-none shadow-[0_0_8px_rgba(255,204,52,0.4)]">m</span>
          <span class="text-[11px] sm:text-xs font-bold text-[#ffe588] tracking-tight">Metacritic</span>
          <span class="px-1.5 sm:px-2 py-0.5 rounded-lg text-xs sm:text-[13px] font-black text-[#090c12] tabular-nums leading-none shadow-sm" style="background:${mcBadgeBg(s)};">${s}</span>
        `;
        const animMc = animate ? 'anim-critic-badge' : '';
        parts.push(ext.mcUrl
          ? `<a href="${esc(ext.mcUrl)}" target="_blank" rel="noopener" title="Открыть на Metacritic (${s}/100)" class="${animMc} inline-flex items-center gap-1.5 pl-1.5 pr-1.5 py-1 rounded-xl bg-[#ffcc34]/[0.09] hover:bg-[#ffcc34]/[0.17] border border-[#ffcc34]/35 transition">${inner}</a>`
          : `<span title="Metacritic: ${s}/100" class="${animMc} inline-flex items-center gap-1.5 pl-1.5 pr-1.5 py-1 rounded-xl bg-[#ffcc34]/[0.09] border border-[#ffcc34]/35">${inner}</span>`);
      }
      if (hasOc) {
        const s = Number(ext.ocScore);
        const tierLbl = ext.ocTier ? ` · ${ext.ocTier}` : '';
        const inner = `
          <span class="w-4 h-4 sm:w-[18px] sm:h-[18px] rounded-full bg-gradient-to-br from-[#ff6a33] to-[#e63917] text-white text-[9px] font-black flex items-center justify-center shrink-0 leading-none shadow-[0_0_8px_rgba(255,94,43,0.45)]">OC</span>
          <span class="text-[11px] sm:text-xs font-bold text-[#ffb59a] tracking-tight">OpenCritic</span>
          <span class="px-1.5 sm:px-2 py-0.5 rounded-lg text-xs sm:text-[13px] font-black text-[#090c12] tabular-nums leading-none shadow-sm" style="background:${ocTierBg(ext.ocTier, s)};">${s}</span>
        `;
        const animOc = animate ? 'anim-critic-badge' : '';
        const ocStyle = animate ? 'style="animation-delay:60ms;"' : '';
        parts.push(ext.ocUrl
          ? `<a href="${esc(ext.ocUrl)}" target="_blank" rel="noopener" ${ocStyle} title="Открыть на OpenCritic (${s}/100${tierLbl})" class="${animOc} inline-flex items-center gap-1.5 pl-1.5 pr-1.5 py-1 rounded-xl bg-[#ff5e2b]/[0.10] hover:bg-[#ff5e2b]/[0.18] border border-[#ff5e2b]/35 transition">${inner}</a>`
          : `<span ${ocStyle} title="OpenCritic: ${s}/100${tierLbl}" class="${animOc} inline-flex items-center gap-1.5 pl-1.5 pr-1.5 py-1 rounded-xl bg-[#ff5e2b]/[0.10] border border-[#ff5e2b]/35">${inner}</span>`);
      }

      if (showDelta && siteScore !== null && siteScore !== undefined) {
        const criticScores = [];
        if (hasMc) criticScores.push(Number(ext.mcScore));
        if (hasOc) criticScores.push(Number(ext.ocScore));
        if (criticScores.length) {
          const avgCritic = Math.round(criticScores.reduce((a, b) => a + b, 0) / criticScores.length);
          const diff = Math.round(Number(siteScore)) - avgCritic;
          if (Math.abs(diff) >= 3) {
            const sign = diff > 0 ? '+' : '';
            const cls = diff > 0
              ? 'text-[#9bd6f9] bg-[#66c0f4]/12 border-[#66c0f4]/30'
              : 'text-rose-300 bg-rose-500/12 border-rose-400/30';
            parts.push(`<span ${animate ? 'style="animation-delay:115ms;"' : ''} title="Среднее прессы: ${avgCritic}" class="${animate ? 'anim-critic-badge' : ''} inline-flex items-center px-2.5 py-1 rounded-xl text-[11px] font-semibold border ${cls} tabular-nums">${sign}${diff} к прессе</span>`);
          }
        }
      }
      return parts.join('');
    }

    function renderAchievementsBadge(rev) {
      if (!rev.achTotal || rev.achTotal <= 0 || rev.achUnlocked === null || rev.achUnlocked === undefined) return '';
      const isPerfect = rev.achUnlocked >= rev.achTotal;
      if (isPerfect) {
        return `
          <span
            title="Выбиты все достижения в Steam (100%)"
            class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-sm font-extrabold bg-gradient-to-r from-[#d9ff00]/22 via-[#5ce1e6]/16 to-[#d9ff00]/22 border border-[#d9ff00]/70 text-[#eaff66] shadow-[0_0_20px_rgba(217,255,0,0.25)]"
          >
            <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M8.5 14.5L7 22l5-2.6L17 22l-1.5-7.5" stroke="#5ce1e6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="12" cy="9.5" r="6.5" fill="rgba(217,255,0,0.24)" stroke="#d9ff00" stroke-width="2"/>
              <path d="M9.4 9.6l1.8 1.8 3.5-3.6" stroke="#d9ff00" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span>100% • ${rev.achUnlocked}/${rev.achTotal}</span>
          </span>
        `;
      }
      const pct = Math.round((rev.achUnlocked / rev.achTotal) * 100);
      return `
        <span
          title="Достижения в Steam: ${rev.achUnlocked} из ${rev.achTotal} (${pct}%)"
          class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-sm font-bold bg-[#66c0f4]/14 border border-[#66c0f4]/40 text-[#9bd6f9]"
        >
          <svg class="w-5 h-5 shrink-0 text-[#66c0f4]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>
          </svg>
          <span>${rev.achUnlocked}/${rev.achTotal}</span>
        </span>
      `;
    }

    function renderReactionTooltip(steamIds, iconLabel, allowEmptyTouchHint = false, modCtx = null) {
      const count = Array.isArray(steamIds) ? steamIds.length : 0;
      if (!count && !allowEmptyTouchHint) return '';
      const isAdm = Boolean(currentUser && currentUser.isAdmin && modCtx && count > 0);
      const items = count
        ? steamIds.map(sid => {
            const u = users.find(x => x.steam_id === sid) || (currentUser && currentUser.steam_id === sid ? currentUser : null);
            const name = u ? u.name : `Steam_${String(sid).slice(-4)}`;
            const avatar = (u && u.avatar) || '/logo.jpg';
            const delBtn = isAdm
              ? `<button type="button" data-admin-del-rx="1" data-rev-id="${esc(modCtx.revId)}" data-user-id="${esc(sid)}" data-rx-kind="${esc(modCtx.kind)}" data-rx-emoji="${esc(modCtx.emoji || '')}" title="Удалить реакцию" class="ml-auto pl-1.5 text-[11px] text-slate-400 hover:text-rose-400 transition cursor-pointer">✕</button>`
              : '';
            return `<div class="flex items-center gap-2 py-0.5"><img src="${esc(avatar)}" class="w-5 h-5 rounded-full object-cover border border-white/20 shrink-0" /><span class="text-xs font-semibold text-slate-100 truncate max-w-[130px]">${esc(name)}</span>${delBtn}</div>`;
          }).join('')
        : '<div class="text-[11px] text-slate-300 py-0.5">Нажмите дважды, чтобы поставить</div>';
      const hoverClasses = count
        ? (isAdm
            ? 'sm:group-hover/rx:opacity-100 sm:group-hover/rx:translate-y-0 sm:group-hover/rx:pointer-events-auto'
            : 'sm:group-hover/rx:opacity-100 sm:group-hover/rx:translate-y-0')
        : '';
      return `
        <div data-rx-tooltip="1" class="pointer-events-none opacity-0 translate-y-1.5 ${hoverClasses} transition-all duration-150 absolute left-0 sm:left-1/2 sm:-translate-x-1/2 bottom-full mb-2 z-40 liquid-glass-strong rounded-2xl px-3 py-2 shadow-2xl min-w-[155px] max-w-[260px] whitespace-nowrap after:content-[''] after:absolute after:inset-x-0 after:-bottom-3 after:h-3">
          ${count ? `<div class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1 flex items-center justify-between gap-2"><span class="flex items-center gap-1.5"><span>${iconLabel}</span><span>Поставили (${count})</span></span>${isAdm && count > 1 ? `<button type="button" data-admin-del-rx="1" data-rev-id="${esc(modCtx.revId)}" data-user-id="" data-rx-kind="${esc(modCtx.kind)}" data-rx-emoji="${esc(modCtx.emoji || '')}" class="text-[10px] text-rose-400 hover:underline normal-case cursor-pointer">Очистить</button>` : ''}</div>` : ''}
          <div class="space-y-0.5 max-h-40 overflow-y-auto">${items}</div>
        </div>
      `;
    }

    function renderCardActionsInner(rev) {
      const liked = rev.likes.includes(currentUser.steam_id);
      const disliked = rev.dislikes.includes(currentUser.steam_id);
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
          if (own) {
            return `
              <div data-rx-wrap="1" class="relative group/rx">
                <span class="liquid-pill-static px-3 py-1.5 rounded-full text-sm flex items-center gap-1.5 cursor-default opacity-80 text-slate-200">
                  <span class="text-lg leading-none">${emoji}</span>
                  <span class="font-semibold text-xs">${list.length}</span>
                </span>
                ${renderReactionTooltip(list, emoji, false, { revId: rev.id, kind: 'emoji', emoji })}
              </div>
            `;
          }
          return `
            <div data-rx-wrap="1" class="relative group/rx">
              <button
                type="button"
                data-react-review="${esc(rev.id)}"
                data-emoji="${esc(emoji)}"
                class="liquid-pill ${isFresh ? 'anim-pop' : ''} px-3 py-1.5 rounded-full text-sm flex items-center gap-1.5 cursor-pointer ${mine ? 'border-[#d9ff00]/60 bg-[#d9ff00]/15 text-[#d9ff00]' : 'text-slate-200'}"
              >
                <span class="text-lg leading-none">${emoji}</span>
                <span class="font-semibold text-xs">${list.length}</span>
              </button>
              ${renderReactionTooltip(list, emoji, false, { revId: rev.id, kind: 'emoji', emoji })}
            </div>
          `;
        }).join('');

      return `
        <div class="flex flex-wrap items-center gap-2">
          <div data-rx-wrap="1" class="relative group/rx">
            ${own
              ? `<span title="Нельзя ставить реакции на свой обзор" class="liquid-pill-static px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-default opacity-75 text-slate-200"><span class="text-lg leading-none">👍</span><span>${rev.likes.length}</span></span>`
              : `<button type="button" data-vote="${rev.id}" data-val="1" class="liquid-pill px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${liked ? 'text-[#d9ff00] border-[#d9ff00]/60 bg-[#d9ff00]/10' : 'text-slate-200'}"><span class="text-lg leading-none">👍</span><span>${rev.likes.length}</span></button>`
            }
            ${renderReactionTooltip(rev.likes, '👍', !own, { revId: rev.id, kind: 'like' })}
          </div>
          <div data-rx-wrap="1" class="relative group/rx">
            ${own
              ? `<span title="Нельзя ставить реакции на свой обзор" class="liquid-pill-static px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-default opacity-75 text-slate-200"><span class="text-lg leading-none">👎</span><span>${rev.dislikes.length}</span></span>`
              : `<button type="button" data-vote="${rev.id}" data-val="-1" class="liquid-pill px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${disliked ? 'text-rose-400 border-rose-400/60 bg-rose-500/10' : 'text-slate-200'}"><span class="text-lg leading-none">👎</span><span>${rev.dislikes.length}</span></button>`
            }
            ${renderReactionTooltip(rev.dislikes, '👎', !own, { revId: rev.id, kind: 'dislike' })}
          </div>

          ${activeReactionPills}

          ${!own ? `
            <div class="sm:relative">
              <button
                type="button"
                data-toggle-emoji-picker="${esc(rev.id)}"
                title="Добавить реакцию"
                class="liquid-pill px-3 py-1.5 rounded-full text-xs cursor-pointer flex items-center gap-1 ${pickerOpen ? 'border-[#66c0f4]/60 bg-[#66c0f4]/15 text-white' : 'text-slate-300'}"
              >
                <span class="text-lg leading-none">😀</span>
                <span class="text-sm font-bold leading-none">+</span>
              </button>
              ${pickerOpen ? `
                <div class="anim-popover absolute left-0 right-0 sm:right-auto bottom-full mb-2 z-30 liquid-glass-strong rounded-2xl p-2 sm:p-2.5 grid grid-cols-8 gap-1 sm:gap-1.5 sm:w-max justify-items-center shadow-2xl">
                  ${EMOJI_PALETTE.map(em => {
                    const chosen = Array.isArray(reactions[em]) && reactions[em].includes(currentUser.steam_id);
                    return `<button type="button" data-react-review="${esc(rev.id)}" data-emoji="${em}" data-from-picker="1" class="emoji-btn w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-xl cursor-pointer ${chosen ? 'bg-[#d9ff00]/20 ring-1 ring-[#d9ff00]/60' : ''}">${em}</button>`;
                  }).join('')}
                </div>
              ` : ''}
            </div>
          ` : ''}

          <button type="button" data-toggle-comments="${rev.id}" class="liquid-pill px-3 py-1.5 rounded-full text-xs cursor-pointer ${cOpen ? 'text-[#66c0f4] border-[#66c0f4]/50' : ''}">💬 Комментарии (${rev.comments.length})</button>
          ${(!own && !alreadyReviewedByMe) ? `<button type="button" data-rate-same-game="${esc(rev.id)}" title="Написать свой обзор на эту игру с этой же обложкой" class="liquid-pill px-3 py-1.5 rounded-full text-xs font-semibold text-[#d9ff00] hover:border-[#d9ff00]/60 hover:bg-[#d9ff00]/10 cursor-pointer">+ Оценить</button>` : ''}
        </div>
        ${own ? `<div class="flex items-center gap-1.5"><button type="button" data-edit-review="${rev.id}" class="liquid-pill px-3 py-1.5 rounded-full text-xs text-slate-200 hover:text-white cursor-pointer">✏️ Изменить</button><button type="button" data-del-review="${rev.id}" class="liquid-pill px-3 py-1.5 rounded-full text-xs text-rose-300 hover:border-rose-400/50 cursor-pointer">Удалить</button></div>` : ''}
      `;
    }

    function renderCommentsDrawer(rev, animateDrawer = false) {
      const replyTarget = replyingTo[rev.id] || null;
      return `
        <div class="${animateDrawer ? 'anim-drawer' : ''} rounded-2xl bg-gradient-to-b from-black/35 to-black/20 border border-white/[0.11] p-3 sm:p-3.5 space-y-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div class="space-y-2">
            ${rev.comments.map(c => {
              const myCm = c.userId === currentUser.steam_id;
              const isFresh = lastAddedCommentId === c.id;
              return `
                <div class="${isFresh ? 'anim-comment-in' : ''} rounded-2xl bg-gradient-to-br from-white/[0.065] via-[#66c0f4]/[0.03] to-white/[0.02] border border-white/[0.09] px-3 py-2.5 transition hover:border-white/[0.16]">
                  <div class="flex items-start gap-2.5">
                    <button type="button" data-open-profile="${esc(c.userId)}" class="shrink-0 cursor-pointer group">
                      <img src="${esc(c.authorAvatar || '/logo.jpg')}" class="w-7 h-7 rounded-full object-cover border border-white/20 group-hover:scale-105 transition" />
                    </button>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2 min-w-0 flex-wrap">
                          <button type="button" data-open-profile="${esc(c.userId)}" class="text-xs sm:text-sm font-bold text-white hover:text-[#d9ff00] transition truncate cursor-pointer">${esc(c.authorName)}</button>
                          <span class="text-[10px] text-slate-400 shrink-0">${formatCommentTime(c.createdAt)}</span>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-reply-comment="${esc(c.id)}"
                            data-rev-id="${esc(rev.id)}"
                            data-reply-author="${esc(c.authorName)}"
                            data-reply-text="${esc((c.text || '').slice(0, 100))}"
                            class="text-[11px] font-medium text-[#7ccaf8] hover:text-[#d9ff00] px-2 py-0.5 rounded-full hover:bg-white/[0.08] transition cursor-pointer"
                          >Ответить</button>
                          ${(myCm || (currentUser && currentUser.isAdmin)) ? `<button type="button" data-del-comment="${esc(c.id)}" data-rev-id="${esc(rev.id)}" title="Удалить комментарий" class="text-[11px] text-slate-400 hover:text-rose-400 px-1.5 py-0.5 rounded-full hover:bg-rose-500/15 transition cursor-pointer">✕</button>` : ''}
                        </div>
                      </div>
                      ${c.replyToAuthor ? `
                        <div class="mt-1.5 mb-1.5 rounded-xl bg-white/[0.045] border-l-2 border-[#d9ff00]/75 px-2.5 py-1 text-[11px] text-slate-300 break-words">
                          <span class="font-semibold text-[#d9ff00]">↩ ${esc(c.replyToAuthor)}</span>${c.replyToText ? `: <span class="text-slate-400">${esc(c.replyToText)}</span>` : ''}
                        </div>
                      ` : ''}
                      <p class="mt-1 text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-wrap break-words">${esc(c.text)}</p>
                    </div>
                  </div>
                </div>
              `;
            }).join('') || '<div class="text-xs text-slate-400 text-center py-2">Комментариев пока нет — напишите первый!</div>'}
          </div>

          ${replyTarget ? `
            <div class="anim-drawer flex items-center justify-between gap-2 rounded-xl bg-[#66c0f4]/12 border border-[#66c0f4]/35 px-3 py-1.5 text-xs">
              <div class="min-w-0 truncate text-slate-200">
                <span class="font-semibold text-[#d9ff00]">Ответ для ${esc(replyTarget.author)}:</span>
                <span class="text-slate-300 ml-1">${esc(replyTarget.text)}</span>
              </div>
              <button type="button" data-cancel-reply="${esc(rev.id)}" title="Отменить ответ" class="text-slate-300 hover:text-white px-1.5 py-0.5 rounded-full hover:bg-white/10 shrink-0 cursor-pointer">✕</button>
            </div>
          ` : ''}

          <form data-comment-form="${esc(rev.id)}" class="flex items-end gap-2 relative w-full">
            <div class="sm:relative shrink-0 pb-0.5">
              <button type="button" data-toggle-comment-emoji="${esc(rev.id)}" title="Вставить эмодзи" class="liquid-pill w-9 h-9 rounded-full flex items-center justify-center text-lg cursor-pointer">😀</button>
              <div data-comment-emoji-box="${esc(rev.id)}" class="hidden anim-popover absolute left-0 right-0 sm:right-auto bottom-full mb-2 z-30 liquid-glass-strong rounded-2xl p-2 grid grid-cols-8 gap-1 sm:w-max justify-items-center shadow-2xl">
                ${EMOJI_PALETTE.map(em => `<button type="button" data-insert-comment-emoji="${esc(rev.id)}" data-emoji="${em}" class="emoji-btn w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-lg cursor-pointer">${em}</button>`).join('')}
              </div>
            </div>
            <textarea
              name="text"
              rows="1"
              autocomplete="off"
              maxlength="800"
              required
              placeholder="${replyTarget ? 'Ваш ответ...' : 'Комментарий...'}"
              class="comment-autogrow flex-1 min-w-0 w-full min-h-[40px] px-3.5 py-2 rounded-2xl bg-white/[0.09] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-[#66c0f4] resize-none overflow-y-auto leading-normal max-h-36 transition"
            ></textarea>
            <button type="submit" aria-label="Отправить" class="btn-acid px-3.5 sm:px-4 h-9 rounded-full text-xs cursor-pointer shrink-0 mb-0.5 flex items-center justify-center"><span class="hidden sm:inline">Отправить</span><span class="sm:hidden text-sm leading-none">➤</span></button>
          </form>
        </div>
      `;
    }

    function updateCardActions(revId) {
      const rev = reviews.find(r => r.id === revId);
      if (!rev) return;
      const html = renderCardActionsInner(rev);
      document.querySelectorAll(`[data-card-actions="${CSS.escape(revId)}"]`).forEach(el => {
        el.innerHTML = html;
      });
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

    function renderCard(rev, idx = 0, animate = false) {
      const m = scoreMeta(rev.total);
      const cOpen = Boolean(openComments[rev.id]);
      const delay = Math.min(idx * 40, 240);

      return `
        <article data-review-card="${esc(rev.id)}" class="liquid-card ${animate ? 'anim-card' : ''} rounded-[24px] sm:rounded-[26px] p-4 sm:p-5 space-y-3.5 sm:space-y-4 relative" ${animate ? `style="animation-delay:${delay}ms;"` : ''}>
          <div class="flex flex-col sm:flex-row gap-4">
            ${rev.appId > 0 ? `
              <a href="https://store.steampowered.com/app/${rev.appId}/" target="_blank" rel="noopener" class="sm:w-56 aspect-[460/215] rounded-2xl overflow-hidden border border-white/15 shrink-0 block group bg-[#121a27]">
                <img src="${esc(rev.gameImg || `/api/steam/cover/${rev.appId}`)}" data-appid="${rev.appId}" loading="lazy" decoding="async" onerror="handleCoverError(this)" alt="${esc(rev.gameTitle)}" class="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
              </a>
            ` : `
              <div class="sm:w-56 aspect-[460/215] rounded-2xl overflow-hidden border border-white/15 shrink-0 bg-[#121a27]">
                <img src="${esc(rev.gameImg || makeFallbackCover(rev.gameTitle))}" data-appid="0" loading="lazy" decoding="async" onerror="handleCoverError(this)" alt="${esc(rev.gameTitle)}" class="w-full h-full object-cover" />
              </div>
            `}
            <div class="flex-1 min-w-0 space-y-3">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    ${rev.appId > 0
                      ? `<a href="https://store.steampowered.com/app/${rev.appId}/" target="_blank" rel="noopener" class="text-lg sm:text-xl font-bold text-white hover:text-[#66c0f4] transition">${esc(rev.gameTitle)}</a>`
                      : `<span class="text-lg sm:text-xl font-bold text-white">${esc(rev.gameTitle)}</span><span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 border border-white/15 text-slate-300">Своя игра</span>`
                    }
                  </div>
                  <div class="flex items-center gap-2.5 mt-2 flex-wrap">
                    <button type="button" data-open-profile="${esc(rev.userId)}" class="flex items-center gap-2.5 cursor-pointer group">
                      <img src="${esc(rev.authorAvatar || '/logo.jpg')}" class="w-9 h-9 rounded-full border border-white/20 object-cover group-hover:scale-105 transition shadow-md" />
                      <span class="text-sm sm:text-base font-bold text-white group-hover:text-[#d9ff00] transition">${esc(rev.authorName)}</span>
                    </button>
                    ${(() => {
                      const baseH = rev.hoursPlayed !== null && rev.hoursPlayed !== undefined && rev.hoursPlayed !== '' ? Number(rev.hoursPlayed) : null;
                      const curH = rev.currentHours !== null && rev.currentHours !== undefined ? Number(rev.currentHours) : null;
                      const fmtH = v => Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
                      if (curH && baseH && (curH - baseH) >= 0.1) {
                        return `<span class="text-xs sm:text-sm font-semibold text-[#7ccaf8] leading-snug">• ${fmtH(curH)} ч. <span class="text-[11px] sm:text-xs font-normal text-slate-400">(${fmtH(baseH)} ч. на момент обзора)</span></span>`;
                      }
                      const shown = curH || baseH;
                      return shown ? `<span class="text-xs sm:text-sm font-semibold text-[#7ccaf8]">• ${fmtH(shown)} ч.</span>` : '';
                    })()}
                    ${renderAchievementsBadge(rev)}
                  </div>
                  ${(() => { const animExt = animate || (rev.id === lastPublishedReviewId); const p = renderExternalRatingPills(rev.externalRatings, rev.total, true, animExt); if (p) return `<div class="flex items-center gap-1.5 mt-2 flex-wrap">${p}</div>`; if (rev._loadingRatings) return '<div class="flex items-center gap-1.5 mt-2"><span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] text-slate-400 bg-white/[0.04] border border-white/10 animate-pulse">Подтягиваем Metacritic / OpenCritic...</span></div>'; return ''; })()}
                </div>
                <!-- Metacritic-style colored background score badge with site-obsidian numbers -->
                <div class="rounded-2xl min-w-[66px] sm:min-w-[78px] px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-center shrink-0" style="background:${m.bg}; box-shadow:${m.shadow};">
                  <div class="text-2xl sm:text-3xl font-black leading-none tracking-tight text-[#090c12]">${rev.total}</div>
                  <div class="text-[10px] font-extrabold uppercase tracking-wider text-[#090c12]/80 mt-1">${m.l}</div>
                </div>
              </div>
              <!-- Highlighted Review Text Box (only shown if text is provided) -->
              ${(rev.text && rev.text.trim()) ? `
                <div class="rounded-2xl bg-gradient-to-br from-white/[0.075] via-[#66c0f4]/[0.045] to-white/[0.025] border border-white/[0.12] border-l-[3px] border-l-[#66c0f4]/70 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                  <p class="text-sm sm:text-[15px] text-slate-100 leading-relaxed whitespace-pre-line">${esc(rev.text)}</p>
                </div>
              ` : ''}
            </div>
          </div>
          <!-- Full-Pill Proportionally Filled Criteria Ovals (5x20 or 4x25) -->
          <div class="grid grid-cols-2 ${rev.noNarrative ? 'sm:grid-cols-4' : 'sm:grid-cols-5'} gap-2.5">
            ${CRITERIA.filter(c => !(rev.noNarrative && c.key === 'narrative')).map(c => {
              const maxVal = rev.noNarrative ? 25 : 20;
              const val = Number(rev.scores[c.key] || 0);
              const pct = Math.min(100, Math.max(0, (val / maxVal) * 100));
              const fill = criterionFill(val, maxVal);
              return `
                <div class="relative overflow-hidden rounded-full bg-white/[0.05] border border-white/[0.12] px-3.5 py-2">
                  <div class="absolute inset-y-0 left-0 transition-all duration-500" style="width:${pct}%; background:${fill.bg}; ${pct > 0 && pct < 100 ? `border-right: 1.5px solid ${fill.edge};` : ''}"></div>
                  <div class="relative z-10 flex items-center justify-between gap-1 text-xs sm:text-[13px] font-semibold text-white tabular-nums">
                    <span class="truncate">${c.label}</span>
                    <span class="shrink-0">${val}/${maxVal}</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div data-card-actions="${esc(rev.id)}" class="relative flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            ${renderCardActionsInner(rev)}
          </div>
          <div data-card-comments="${esc(rev.id)}">
            ${cOpen ? renderCommentsDrawer(rev) : ''}
          </div>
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
        if (window.lucide) lucide.createIcons();
      }
    }
