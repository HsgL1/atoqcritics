    let feedSearchTimer = null;
    function renderFeedListOnly() {
      const q = document.getElementById('feed-search').value.trim().toLowerCase();
      const sort = document.getElementById('feed-sort').value;
      let list = reviews.filter(r => !q || `${r.gameTitle} ${r.authorName} ${r.text}`.toLowerCase().includes(q));
      if (sort === 'highest') list.sort((a,b) => b.total - a.total);
      else if (sort === 'lowest') list.sort((a,b) => a.total - b.total);
      else if (sort === 'popular') list.sort((a,b) => (b.likes.length - b.dislikes.length) - (a.likes.length - a.dislikes.length));
      const visibleFeed = list.slice(0, feedVisibleCount);
      const remFeed = list.length - visibleFeed.length;
      document.getElementById('feed-list').innerHTML = list.length
        ? visibleFeed.map((r, i) => renderCard(r, i, false)).join('') + (remFeed > 0 ? `<div class="pt-2 flex justify-center"><button type="button" data-load-more-feed="1" class="liquid-pill px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-slate-200 hover:text-[#d9ff00] cursor-pointer">Показать ещё (осталось ${remFeed})</button></div>` : '')
        : '<div class="liquid-glass rounded-[26px] p-10 text-center text-sm text-slate-300">Ничего не найдено.</div>';
    }
    document.getElementById('feed-search').oninput = () => { feedVisibleCount = 20; clearTimeout(feedSearchTimer); feedSearchTimer = setTimeout(renderFeedListOnly, 120); };
    document.getElementById('feed-sort').onchange = () => { feedVisibleCount = 20; renderFeedListOnly(); };
    document.getElementById('feed-list').addEventListener('click', e => {
      if (e.target.closest('[data-load-more-feed]')) {
        feedVisibleCount += 20;
        renderFeedListOnly();
      }
    });
    let profileSearchTimer = null;
    function renderProfileSubTabs(u, uRevs, animateCards = false) {
      const isOwnProf = u.steam_id === currentUser.steam_id;
      const playingItems = userGameLists.filter(x => x.userId === u.steam_id && x.listType === 'playing');
      const wantItems = userGameLists.filter(x => x.userId === u.steam_id && x.listType === 'want');

      document.getElementById('ptab-cnt-reviews').textContent = String(uRevs.length);
      document.getElementById('ptab-cnt-playing').textContent = String(playingItems.length);
      document.getElementById('ptab-cnt-want').textContent = String(wantItems.length);

      document.querySelectorAll('[data-profile-tab]').forEach(btn => {
        btn.classList.toggle('liquid-pill-active', btn.dataset.profileTab === profileSubTab);
      });

      const isRevTab = profileSubTab === 'reviews';
      document.getElementById('profile-tab-reviews').classList.toggle('hidden', !isRevTab);
      document.getElementById('profile-tab-list').classList.toggle('hidden', isRevTab);

      if (isRevTab) {
        renderProfileListOnly(animateCards);
        return;
      }

      selectedSwapListId = null;
      const isPlaying = profileSubTab === 'playing';
      const items = [...(isPlaying ? playingItems : wantItems)];
      if (profileListSort === 'alpha') items.sort((a, b) => a.gameTitle.localeCompare(b.gameTitle));
      else items.sort((a, b) => ((a.sortOrder ?? 0) - (b.sortOrder ?? 0)) || (b.createdAt - a.createdAt));

      const iconBox = document.getElementById('plist-icon-box');
      iconBox.className = isPlaying
        ? 'w-9 h-9 rounded-2xl bg-[#d9ff00]/15 border border-[#d9ff00]/40 text-[#d9ff00] flex items-center justify-center'
        : 'w-9 h-9 rounded-2xl bg-[#66c0f4]/15 border border-[#66c0f4]/40 text-[#66c0f4] flex items-center justify-center';
      iconBox.innerHTML = isPlaying
        ? '<i data-lucide="gamepad-2" class="w-4 h-4"></i>'
        : '<i data-lucide="clock" class="w-4 h-4"></i>';

      document.getElementById('plist-title').textContent = isPlaying ? 'Играю сейчас' : 'Хочу поиграть';
      const reorderHint = (isOwnProf && items.length > 1)
        ? (isTouchDevice() ? ' · зажмите карточку, чтобы поменять местами' : ' · кликните или перетащите для сортировки')
        : '';
      document.getElementById('plist-subtitle').textContent = (isPlaying
        ? `Игр в процессе прохождения: ${items.length}`
        : `Игр в списке желаемого: ${items.length}`) + reorderHint;
      document.getElementById('plist-sort-label').textContent = profileListSort === 'alpha' ? 'А–Я' : 'По порядку';

      const addBtn = document.getElementById('btn-plist-add');
      addBtn.classList.toggle('hidden', !isOwnProf);

      const grid = document.getElementById('profile-list-grid');
      if (!items.length) {
        grid.innerHTML = `<div class="col-span-full py-10 text-center text-sm text-slate-400">${isOwnProf ? 'Список пока пуст — нажмите «+ Добавить игру», чтобы добавить игру из Steam или стороннюю игру.' : 'Пользователь ещё не добавил игры в этот список.'}</div>`;
        if (window.lucide) lucide.createIcons();
        return;
      }

      grid.innerHTML = items.map((item, idx) => {
        const posterUrl = item.appId > 0
          ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.appId}/library_600x900.jpg`
          : (item.gameImg || makeVerticalFallbackPoster(item.gameTitle));
        const delay = Math.min(idx * 25, 220);
        return `
          <div data-list-card-id="${esc(item.id)}" class="group relative rounded-[20px] overflow-hidden border border-white/15 bg-[#101724] shadow-lg transition hover:-translate-y-1 hover:border-white/30 ${isOwnProf ? 'cursor-grab active:cursor-grabbing select-none' : ''} ${animateCards ? 'anim-game-item' : ''}" ${animateCards ? `style="animation-delay:${delay}ms;"` : ''}>
            <div class="aspect-[2/3] w-full relative overflow-hidden bg-[#0e1420]">
              <img
                src="${esc(posterUrl)}"
                draggable="false"
                data-appid="${item.appId}"
                data-header-img="${esc(item.gameImg || '')}"
                loading="lazy"
                decoding="async"
                onload="handlePosterLoad(this)"
                onerror="handlePosterError(this)"
                alt="${esc(item.gameTitle)}"
                class="w-full h-full object-cover group-hover:scale-105 transition duration-300 pointer-events-none select-none"
              />
              <div class="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#090c12] via-[#090c12]/80 to-transparent pointer-events-none"></div>

              ${isOwnProf ? `
                <button
                  type="button"
                  data-del-list-item="${esc(item.id)}"
                  title="Убрать из списка"
                  class="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/65 backdrop-blur-md border border-white/20 text-slate-200 hover:text-rose-400 hover:border-rose-400/50 text-xs flex items-center justify-center transition cursor-pointer"
                >✕</button>
              ` : ''}

              ${item.appId === 0 ? '<span class="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[9px] font-bold bg-black/65 backdrop-blur-md border border-white/15 text-slate-200">Своя</span>' : ''}

              <div class="absolute inset-x-0 bottom-0 p-2.5 space-y-2">
                <div class="text-xs sm:text-[13px] font-bold text-white leading-tight line-clamp-2 drop-shadow">${esc(item.gameTitle)}</div>
                ${isOwnProf ? `
                  <div class="flex items-center gap-1.5">
                    ${isPlaying ? `
                      <button type="button" data-rate-from-list="${esc(item.id)}" class="flex-1 py-1.5 px-2 rounded-xl text-[11px] font-extrabold bg-[#d9ff00] text-[#090c12] hover:brightness-110 transition cursor-pointer text-center">⭐ Оценить</button>
                      <button type="button" data-move-list-item="${esc(item.id)}" data-target-list="want" title="Вернуть в «Хочу поиграть»" class="py-1.5 px-2 rounded-xl text-[11px] font-semibold bg-white/15 backdrop-blur-md text-white hover:bg-white/25 transition cursor-pointer">↩</button>
                    ` : `
                      <button type="button" data-move-list-item="${esc(item.id)}" data-target-list="playing" class="flex-1 py-1.5 px-2 rounded-xl text-[11px] font-bold bg-[#66c0f4]/25 backdrop-blur-md border border-[#66c0f4]/50 text-white hover:bg-[#66c0f4]/40 transition cursor-pointer text-center">▶ Играю</button>
                      <button type="button" data-rate-from-list="${esc(item.id)}" title="Сразу оценить" class="py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white/15 backdrop-blur-md text-[#d9ff00] hover:bg-white/25 transition cursor-pointer">⭐</button>
                    `}
                  </div>
                ` : ''}
              </div>
            </div>
          </div>
        `;
      }).join('');
      if (window.lucide) lucide.createIcons();
    }

    function renderProfileListOnly(animateCards = false) {
      const u = users.find(x => x.steam_id === profileUserId) || currentUser;
      const q = (document.getElementById('profile-search')?.value || '').trim().toLowerCase();
      const sort = document.getElementById('profile-sort')?.value || 'newest';
      let list = reviews.filter(r => r.userId === u.steam_id && (!q || `${r.gameTitle} ${r.text}`.toLowerCase().includes(q)));
      if (sort === 'highest') list.sort((a,b) => b.total - a.total);
      else if (sort === 'lowest') list.sort((a,b) => a.total - b.total);
      else if (sort === 'popular') list.sort((a,b) => (b.likes.length - b.dislikes.length) - (a.likes.length - a.dislikes.length));
      const visible = list.slice(0, visibleListCount('profile', JSON.stringify([u.steam_id, sort, q])));
      document.getElementById('profile-reviews-list').innerHTML = list.length
        ? visible.map((r, i) => renderCard(r, i, animateCards)).join('') + renderShowMore('profile', list.length - visible.length)
        : '<div class="liquid-glass rounded-[26px] p-8 text-center text-sm text-slate-400">Обзоры не найдены.</div>';
    }
    document.getElementById('profile-search').oninput = () => { clearTimeout(profileSearchTimer); profileSearchTimer = setTimeout(() => renderProfileListOnly(false), 120); };
    document.getElementById('profile-sort').onchange = () => renderProfileListOnly(false);
