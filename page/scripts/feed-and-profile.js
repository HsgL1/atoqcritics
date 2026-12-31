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
        ? visibleFeed.map((r, i) => renderCard(r, i, false)).join('') + renderFeedMore(remFeed)
        : '<p class="empty">Ничего не нашли. Попробуй другое слово.</p>';
      paintIcons();
    }
    const renderFeedMore = left => left > 0 ? `<div class="more"><button type="button" data-load-more-feed="1" class="btn-2">Показать ещё, осталось ${left}</button></div>` : '';
    document.getElementById('feed-search').oninput = () => { feedVisibleCount = 20; clearTimeout(feedSearchTimer); feedSearchTimer = setTimeout(renderFeedListOnly, 120); };
    document.getElementById('feed-sort').onchange = () => { feedVisibleCount = 20; renderFeedListOnly(); };
    document.getElementById('feed-list').addEventListener('click', e => {
      if (e.target.closest('[data-load-more-feed]')) {
        feedVisibleCount += 20;
        renderFeedListOnly();
      }
    });
    // ===== ШАПКА ПРОФИЛЯ: человек, его характер и цифры =====
    const CRIT_LOVES = { gameplay: 'геймплей', visuals: 'визуал', narrative: 'нарратив', audio: 'аудио', emotions: 'эмоции' };
    const CRIT_JUDGES = { gameplay: 'геймплею', visuals: 'визуалу', narrative: 'нарративу', audio: 'аудио', emotions: 'эмоциям' };

    // Фраза о вкусе: какому критерию человек ставит выше всего и какому ниже
    function tastePhrase(uRevs) {
      if (!uRevs.length) return 'Пока без обзоров';
      const crit = criteriaAverages(uRevs);
      if (uRevs.length < 3 || crit.length < 2) return 'Характер раскроется после третьего обзора';
      const top = crit[0], low = crit[crit.length - 1];
      if (top.avg - low.avg < 0.3) return 'Всем критериям ставит поровну';
      return `Щедрее всего на ${CRIT_LOVES[top.key]}, строже всего к ${CRIT_JUDGES[low.key]}`;
    }

    function renderProfileHeader(u, uRevs) {
      const own = u.steam_id === currentUser.steam_id;
      const avg = uRevs.length ? Math.round(uRevs.reduce((a, b) => a + b.total, 0) / uRevs.length) : null;
      const hours = uRevs.reduce((a, r) => a + (Number(r.currentHours) || Number(r.hoursPlayed) || 0), 0);
      const facts = [
        `${uRevs.length} ${pluralRu(uRevs.length, 'обзор', 'обзора', 'обзоров')}`,
        hours ? `${formatHours(Math.round(hours))} в этих играх` : '',
        avg !== null ? `в среднем ставит ${avg}` : ''
      ].filter(Boolean);
      const acts = [
        `<a class="link" href="${esc(u.profile_url)}" target="_blank" rel="noopener" title="Steam ID ${esc(u.steam_id)}">Профиль в Steam</a>`,
        own && !isStandalonePwa() ? '<button type="button" data-install-pwa="1" class="link phone-only"><i data-lucide="download" class="icon"></i>Установить</button>' : '',
        own && currentUser.isAdmin ? '<button type="button" data-open-admin-modal="1" class="link"><i data-lucide="shield" class="icon"></i>Админка</button>' : '',
        own ? '<button type="button" data-open-logout-modal="1" class="link"><i data-lucide="log-out" class="icon"></i>Выйти</button>' : '',
        !own && currentUser.isAdmin ? `<button type="button" data-admin-ban-user="${esc(u.steam_id)}" data-admin-ban-name="${esc(u.name)}" class="link"><i data-lucide="ban" class="icon"></i>Заблокировать</button>` : ''
      ].join('');
      return `
        <div class="p-face"><span class="film" aria-hidden="true"></span>${avatarImg(u.avatar)}</div>
        <div class="p-id">
          <h1 class="display">${esc(u.name)}</h1>
          <p class="h-md quiet">${tastePhrase(uRevs)}</p>
          <p class="p-facts label soft num">${facts.map(t => `<span>${t}</span>`).join('')}</p>
          <div class="p-acts">${acts}</div>
        </div>`;
    }

    // ===== ПОЛКА: каждая обложка стоит в своём десятке баллов =====
    const SHELF_CAP = 4;
    function renderProfileShelf(u, uRevs) {
      const own = u.steam_id === currentUser.steam_id;
      document.getElementById('profile-scores').classList.toggle('hidden', !uRevs.length);
      document.getElementById('view-profile').classList.toggle('p-empty', !uRevs.length);
      if (!uRevs.length) return;
      const bin = r => Math.min(9, Math.floor(r.total / 10));
      const low = Math.min(...uRevs.map(bin));
      const bins = [];
      for (let b = low; b < 10; b++) bins.push({ b, rs: uRevs.filter(r => bin(r) === b).sort((x, y) => y.total - x.total) });
      document.getElementById('p-shelf-h').textContent = own ? 'Как ты ставишь оценки' : 'Какие оценки ставит';
      document.getElementById('profile-shelf').innerHTML = `<ol class="p-shelf" style="--cols:${bins.length}">${bins.map(({ b, rs }) => `
        <li class="p-bin${rs.length ? '' : ' p-bin-0'}">
          <div class="p-stack">
            ${rs.length > SHELF_CAP ? `<span class="label-sm muted num">ещё ${rs.length - SHELF_CAP}</span>` : ''}
            ${rs.slice(0, SHELF_CAP).map(r => `<button type="button" class="p-brick" data-home-jump-game="${esc(r.gameTitle)}" title="${esc(r.gameTitle)}" aria-label="${esc(r.gameTitle)}, ${r.total}">${headerImg(r.appId, r.gameTitle, r.gameImg)}${scoreTag(r.total)}</button>`).join('')}
          </div>
          <span class="p-bin-l label num">от ${b * 10}</span>
        </li>`).join('')}</ol>`;
      // До пяти лучших и худших. Пока игр мало, одна и та же не попадает в оба списка.
      const topN = Math.min(5, Math.floor(uRevs.length / 2));
      const names = list => list.map(r => `<li>${esc(r.gameTitle)} <b>${r.total}</b></li>`).join('');
      const best = [...uRevs].sort((a, b) => b.total - a.total).slice(0, topN);
      const worst = [...uRevs].sort((a, b) => a.total - b.total).slice(0, topN);
      document.getElementById('profile-ends').classList.toggle('hidden', !topN);
      document.getElementById('profile-top-best').innerHTML = names(best);
      document.getElementById('profile-top-worst').innerHTML = names(worst);
    }

    let profileSearchTimer = null;
    function renderProfileSubTabs(u, uRevs, animateCards = false) {
      const isOwnProf = u.steam_id === currentUser.steam_id;
      const playingItems = userGameLists.filter(x => x.userId === u.steam_id && x.listType === 'playing');
      const wantItems = userGameLists.filter(x => x.userId === u.steam_id && x.listType === 'want');

      document.getElementById('ptab-cnt-reviews').textContent = String(uRevs.length);
      document.getElementById('ptab-cnt-playing').textContent = String(playingItems.length);
      document.getElementById('ptab-cnt-want').textContent = String(wantItems.length);

      document.querySelectorAll('[data-profile-tab]').forEach(btn => {
        markOn(btn, btn.dataset.profileTab === profileSubTab);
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

      document.getElementById('plist-icon-box').innerHTML = isPlaying
        ? '<i data-lucide="gamepad-2" class="icon"></i>'
        : '<i data-lucide="clock" class="icon"></i>';

      document.getElementById('plist-title').textContent = isPlaying ? 'Играю сейчас' : 'Хочу поиграть';
      const reorderHint = (isOwnProf && items.length > 1)
        ? (isTouchDevice() ? '. Зажми обложку, чтобы поменять местами' : '. Порядок меняется перетаскиванием')
        : '';
      document.getElementById('plist-subtitle').textContent = `${items.length} ${pluralRu(items.length, 'игра', 'игры', 'игр')}${reorderHint}`;
      document.getElementById('plist-sort-label').textContent = profileListSort === 'alpha' ? 'А–Я' : 'По порядку';

      const addBtn = document.getElementById('btn-plist-add');
      addBtn.classList.toggle('hidden', !isOwnProf);

      const grid = document.getElementById('profile-list-grid');
      if (!items.length) {
        grid.innerHTML = `<p class="empty">${isOwnProf ? 'Здесь будут игры из этого списка. Нажми «Добавить игру», подойдёт любая: из Steam или своя.' : `${esc(u.name)} пока ничего сюда не добавил.`}</p>`;
        paintIcons();
        return;
      }

      grid.innerHTML = items.map(item => `
        <div data-list-card-id="${esc(item.id)}" class="p-card${isOwnProf ? ' p-card-own' : ''}">
          <div class="p-card-c">
            ${posterImg(item.appId, item.gameTitle, item.gameImg)}
            ${isOwnProf ? `<button type="button" class="p-del" data-del-list-item="${esc(item.id)}" title="Убрать из списка" aria-label="Убрать из списка: ${esc(item.gameTitle)}"><i data-lucide="x" class="icon"></i></button>` : ''}
          </div>
          <h3 class="title">${esc(item.gameTitle)}${item.appId === 0 ? '<span class="label-sm muted">Своя игра</span>' : ''}</h3>
          ${isOwnProf ? `
            <div class="p-card-a">
              ${isPlaying ? `
                <button type="button" class="btn-2" data-rate-from-list="${esc(item.id)}">Оценить</button>
                <button type="button" class="icon-btn" data-move-list-item="${esc(item.id)}" data-target-list="want" title="Вернуть в «Хочу поиграть»" aria-label="Вернуть в «Хочу поиграть»: ${esc(item.gameTitle)}"><i data-lucide="undo-2" class="icon"></i></button>
              ` : `
                <button type="button" class="btn-2" data-move-list-item="${esc(item.id)}" data-target-list="playing">Играю</button>
                <button type="button" class="icon-btn" data-rate-from-list="${esc(item.id)}" title="Сразу оценить" aria-label="Сразу оценить: ${esc(item.gameTitle)}"><i data-lucide="star" class="icon"></i></button>
              `}
            </div>` : ''}
        </div>
      `).join('');
      paintIcons();
    }

    // Обзор в профиле сначала строкой. Нажатие раскрывает его целиком: с критериями, реакциями и правкой.
    let openProfileReviewId = null;

    function renderProfileRow(r) {
      const text = (r.text || '').trim();
      const line = text.length < 90 ? text : (text.match(/^[\s\S]*?[.!?…](?=\s|$)/) || [text])[0];
      const hours = r.currentHours || r.hoursPlayed;
      return `
        <div class="p-row go${text ? '' : ' p-mute'}">
          ${headerImg(r.appId, r.gameTitle, r.gameImg)}
          <div><h3 class="title">${esc(r.gameTitle)}</h3>${line ? `<p class="p-line">${noOrphans(esc(line))}</p>` : ''}</div>
          <span class="p-when label-sm muted num"><span>${formatCommentTime(r.createdAt)}</span>${hours ? `<span>${formatHours(hours)} в игре</span>` : ''}</span>
          ${scoreTag(r.total)}
          <button type="button" class="hit" data-profile-review="${esc(r.id)}" aria-expanded="false" aria-label="Раскрыть обзор: ${esc(r.gameTitle)}"></button>
        </div>`;
    }

    const renderProfileOpen = r => `<div class="p-open">${renderCard(r)}<button type="button" class="link" data-profile-review="${esc(r.id)}" aria-expanded="true">Свернуть</button></div>`;

    document.getElementById('profile-reviews-list').addEventListener('click', e => {
      const btn = e.target.closest('[data-profile-review]');
      if (!btn) return;
      const id = btn.dataset.profileReview;
      openProfileReviewId = openProfileReviewId === id ? null : id;
      renderProfileListOnly(false);
      const next = document.querySelector(`#profile-reviews-list [data-profile-review="${CSS.escape(id)}"]`);
      if (next) next.focus({ preventScroll: true });
    });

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
        ? visible.map(r => r.id === openProfileReviewId ? renderProfileOpen(r) : renderProfileRow(r)).join('') + renderShowMore('profile', list.length - visible.length)
        : `<p class="empty">${q ? 'Таких обзоров тут нет. Попробуй другое слово.' : (u.steam_id === currentUser.steam_id ? 'Здесь будут твои обзоры. Нажми «Новый обзор» и поставь первую оценку.' : `${esc(u.name)} пока ничего не оценил.`)}</p>`;
      paintIcons();
    }
    document.getElementById('profile-search').oninput = () => { clearTimeout(profileSearchTimer); profileSearchTimer = setTimeout(() => renderProfileListOnly(false), 120); };
    document.getElementById('profile-sort').onchange = () => renderProfileListOnly(false);
