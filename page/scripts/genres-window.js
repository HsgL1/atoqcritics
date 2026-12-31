    const QUICK_GENRES = ['Экшены', 'Ролевые игры', 'Приключенческие игры', 'Инди', 'Стратегии', 'Симуляторы', 'Шутер', 'Хоррор', 'Головоломка', 'Гонки', 'Файтинг', 'Выживание'];
    const QUICK_LABELS = ['Открытый мир', 'Глубокий сюжет', 'Для одного игрока', 'Кооператив', 'От первого лица', 'От третьего лица', 'Постапокалипсис', 'Зомби', 'Выживание', 'Песочница'];
    const QUICK_TAGS = ['Похожа на Dark Souls', 'Рогалик', 'Отличный саундтрек', 'Атмосферная', 'Хардкор', 'Метроидвания', 'Эксклюзив', 'Реиграбельная', 'Короткая', 'На вечерок'];

    let metaModalGame = null;
    let metaEditGenres = [];
    let metaEditLabels = [];
    let metaEditTags = [];

    function openMetaModal(game) {
      metaModalGame = game;
      metaEditGenres = [...(game.customGenres || [])];
      metaEditLabels = [...(game.customLabels || [])];
      metaEditTags = [...(game.customTags || [])];
      document.getElementById('meta-modal-subtitle').textContent = game.title;
      document.getElementById('meta-add-genre-input').value = '';
      document.getElementById('meta-add-label-input').value = '';
      document.getElementById('meta-add-tag-input').value = '';
      const isAdmin = Boolean(currentUser && currentUser.isAdmin);
      const adminWrap = document.getElementById('meta-admin-ratings-wrap');
      if (adminWrap) adminWrap.classList.toggle('hidden', !isAdmin);
      const ext = game.externalRatings || {};
      const mcInp = document.getElementById('meta-mc-score');
      const ocInp = document.getElementById('meta-oc-score');
      if (mcInp) { mcInp.value = ext.mcScore ?? ''; mcInp.dataset.orig = String(ext.mcScore ?? ''); }
      if (ocInp) { ocInp.value = ext.ocScore ?? ''; ocInp.dataset.orig = String(ext.ocScore ?? ''); }
      renderMetaModal();
      document.getElementById('meta-modal').classList.remove('hidden');
      paintIcons();
    }

    function closeMetaModal() {
      document.getElementById('meta-modal').classList.add('hidden');
      metaModalGame = null;
    }

    function renderMetaModal() {
      if (!metaModalGame) return;
      const steamGenres = (metaModalGame.genres || []).filter(g => g !== 'Сторонняя игра' && !metaEditGenres.some(x => x.toLowerCase() === g.toLowerCase()));
      const steamLabels = (metaModalGame.labels || []).filter(l => !metaEditLabels.some(x => x.toLowerCase() === l.toLowerCase()));

      const fromSteam = x => `<span class="chip chip-steam" title="Пришло из Steam">${esc(x)}</span>`;
      const own = (attr, x, i, prefix = '') => `<button type="button" ${attr}="${i}" class="chip" title="Убрать">${prefix}${esc(x)}<i data-lucide="x" class="icon"></i></button>`;
      const quick = (attr, x, has) => `<button type="button" ${attr}="${esc(x)}" class="flt"${has ? ' disabled' : ''}>${esc(x)}</button>`;
      const same = (list, x) => list.some(y => y.toLowerCase() === x.toLowerCase());

      document.getElementById('meta-current-genres').innerHTML = [...steamGenres.map(fromSteam), ...metaEditGenres.map((g, i) => own('data-rm-genre', g, i))].join('') || '<span class="soft">Жанров пока нет</span>';
      document.getElementById('meta-current-labels').innerHTML = [...steamLabels.map(fromSteam), ...metaEditLabels.map((l, i) => own('data-rm-label', l, i))].join('') || '<span class="soft">Меток пока нет</span>';
      document.getElementById('meta-current-tags').innerHTML = metaEditTags.map((t, i) => own('data-rm-tag', t, i, '#')).join('') || '<span class="soft">Своих тегов пока нет</span>';

      document.getElementById('meta-quick-genres').innerHTML = QUICK_GENRES.map(g => quick('data-q-genre', g, same(metaEditGenres, g) || same(steamGenres, g))).join('');
      document.getElementById('meta-quick-labels').innerHTML = QUICK_LABELS.map(l => quick('data-q-label', l, same(metaEditLabels, l) || same(steamLabels, l))).join('');
      document.getElementById('meta-quick-tags').innerHTML = QUICK_TAGS.map(t => quick('data-q-tag', t, same(metaEditTags, t))).join('');
      paintIcons();
    }

    function addMetaGenre(val) {
      const clean = String(val || '').trim().slice(0, 40);
      if (!clean) return;
      if (metaEditGenres.length >= 8) { showToast('Максимум 8 своих жанров'); return; }
      if (!metaEditGenres.some(x => x.toLowerCase() === clean.toLowerCase())) {
        metaEditGenres.push(clean);
        renderMetaModal();
      }
    }

    function addMetaLabel(val) {
      const clean = String(val || '').trim().slice(0, 40);
      if (!clean) return;
      if (metaEditLabels.length >= 15) { showToast('Максимум 15 своих меток'); return; }
      if (!metaEditLabels.some(x => x.toLowerCase() === clean.toLowerCase())) {
        metaEditLabels.push(clean);
        renderMetaModal();
      }
    }

    function addMetaTag(val) {
      const clean = String(val || '').trim().replace(/^#+/, '').slice(0, 40);
      if (!clean) return;
      if (metaEditTags.length >= 15) { showToast('Максимум 15 тегов'); return; }
      if (!metaEditTags.some(x => x.toLowerCase() === clean.toLowerCase())) {
        metaEditTags.push(clean);
        renderMetaModal();
      }
    }

    document.getElementById('btn-close-meta-modal').onclick = document.getElementById('btn-cancel-meta-modal').onclick = closeMetaModal;
    document.getElementById('meta-modal').onclick = e => {
      if (e.target.id === 'meta-modal') { closeMetaModal(); return; }
      const rmG = e.target.closest('[data-rm-genre]');
      if (rmG) { metaEditGenres.splice(Number(rmG.dataset.rmGenre), 1); renderMetaModal(); return; }
      const rmL = e.target.closest('[data-rm-label]');
      if (rmL) { metaEditLabels.splice(Number(rmL.dataset.rmLabel), 1); renderMetaModal(); return; }
      const rmT = e.target.closest('[data-rm-tag]');
      if (rmT) { metaEditTags.splice(Number(rmT.dataset.rmTag), 1); renderMetaModal(); return; }
      const qG = e.target.closest('[data-q-genre]');
      if (qG) { addMetaGenre(qG.dataset.qGenre); return; }
      const qL = e.target.closest('[data-q-label]');
      if (qL) { addMetaLabel(qL.dataset.qLabel); return; }
      const qT = e.target.closest('[data-q-tag]');
      if (qT) { addMetaTag(qT.dataset.qTag); return; }
    };
    document.getElementById('btn-meta-add-genre').onclick = () => {
      const inp = document.getElementById('meta-add-genre-input');
      addMetaGenre(inp.value);
      inp.value = '';
    };
    document.getElementById('btn-meta-add-label').onclick = () => {
      const inp = document.getElementById('meta-add-label-input');
      addMetaLabel(inp.value);
      inp.value = '';
    };
    document.getElementById('btn-meta-add-tag').onclick = () => {
      const inp = document.getElementById('meta-add-tag-input');
      addMetaTag(inp.value);
      inp.value = '';
    };
    document.getElementById('meta-add-genre-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); document.getElementById('btn-meta-add-genre').click(); }
    });
    document.getElementById('meta-add-label-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); document.getElementById('btn-meta-add-label').click(); }
    });
    document.getElementById('meta-add-tag-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); document.getElementById('btn-meta-add-tag').click(); }
    });
    document.getElementById('btn-meta-refresh-ratings').onclick = async () => {
      if (!metaModalGame) return;
      const b = document.getElementById('btn-meta-refresh-ratings');
      b.disabled = true;
      b.textContent = 'Загружаю…';
      try {
        const r = await fetch('/api/games/ratings/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appId: metaModalGame.appId, gameTitle: metaModalGame.title })
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d) {
          if (d.reviews) reviews = d.reviews;
          const rt = d.ratings || {};
          const mcInp = document.getElementById('meta-mc-score');
          const ocInp = document.getElementById('meta-oc-score');
          if (mcInp) { mcInp.value = rt.mcScore ?? ''; mcInp.dataset.orig = String(rt.mcScore ?? ''); }
          if (ocInp) { ocInp.value = rt.ocScore ?? ''; ocInp.dataset.orig = String(rt.ocScore ?? ''); }
          renderApp(false);
          showToast((rt.mcScore != null || rt.ocScore != null) ? 'Оценки критиков обновлены' : 'Критики эту игру не оценили. Можно вписать вручную.');
        } else {
          showToast('Оценки критиков не обновились. Попробуй позже.');
        }
      } catch {
        showToast('Нет связи с сайтом. Попробуй ещё раз.');
      } finally {
        b.disabled = false;
        b.textContent = 'Подтянуть заново';
      }
    };
    document.getElementById('btn-save-meta-modal').onclick = async () => {
      if (!metaModalGame) return;
      const btn = document.getElementById('btn-save-meta-modal');
      btn.disabled = true;
      btn.textContent = 'Сохраняю…';
      try {
        const r = await fetch('/api/games/meta', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appId: metaModalGame.appId,
            gameTitle: metaModalGame.title,
            genres: metaEditGenres,
            labels: metaEditLabels,
            tags: metaEditTags,
            mcScore: document.getElementById('meta-mc-score')?.value ?? '',
            ocScore: document.getElementById('meta-oc-score')?.value ?? '',
            updateRatings: Boolean(currentUser && currentUser.isAdmin) && (
              (document.getElementById('meta-mc-score')?.value !== document.getElementById('meta-mc-score')?.dataset.orig)
              || (document.getElementById('meta-oc-score')?.value !== document.getElementById('meta-oc-score')?.dataset.orig)
            )
          })
        });
        if (r.ok) {
          const d = await r.json();
          if (d && d.reviews) reviews = d.reviews;
          closeMetaModal();
          renderGamesCatalog(false);
          showToast('Жанры и метки сохранены');
        } else {
          showToast('Не сохранилось. Попробуй ещё раз.');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Сохранить';
      }
    };
