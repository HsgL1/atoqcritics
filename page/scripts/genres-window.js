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
      if (window.lucide) lucide.createIcons();
    }

    function closeMetaModal() {
      document.getElementById('meta-modal').classList.add('hidden');
      metaModalGame = null;
    }

    function renderMetaModal() {
      if (!metaModalGame) return;
      const steamGenres = (metaModalGame.genres || []).filter(g => g !== 'Сторонняя игра' && !metaEditGenres.some(x => x.toLowerCase() === g.toLowerCase()));
      const steamLabels = (metaModalGame.labels || []).filter(l => !metaEditLabels.some(x => x.toLowerCase() === l.toLowerCase()));

      document.getElementById('meta-current-genres').innerHTML = [
        ...steamGenres.map(g => `<span class="px-2.5 py-1 rounded-full text-xs bg-[#66c0f4]/10 border border-[#66c0f4]/25 text-[#9bd6f9]/85">${esc(g)} <span class="text-[10px] opacity-60">Steam</span></span>`),
        ...metaEditGenres.map((g, i) => `<button type="button" data-rm-genre="${i}" class="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#66c0f4]/22 border border-[#66c0f4]/55 text-white flex items-center gap-1 cursor-pointer">${esc(g)} <span class="text-[10px]">✕</span></button>`)
      ].join('') || '<span class="text-xs text-slate-400">Жанры пока не указаны</span>';

      document.getElementById('meta-current-labels').innerHTML = [
        ...steamLabels.map(l => `<span class="px-2.5 py-1 rounded-full text-xs bg-[#38e8b0]/[0.08] border border-[#38e8b0]/25 text-[#a9f5dd]/90">${esc(l)} <span class="text-[10px] opacity-60">Steam</span></span>`),
        ...metaEditLabels.map((l, i) => `<button type="button" data-rm-label="${i}" class="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#38e8b0]/20 border border-[#38e8b0]/55 text-white flex items-center gap-1 cursor-pointer">${esc(l)} <span class="text-[10px]">✕</span></button>`)
      ].join('') || '<span class="text-xs text-slate-400">Метки пока не указаны</span>';

      document.getElementById('meta-current-tags').innerHTML = metaEditTags.length
        ? metaEditTags.map((t, i) => `<button type="button" data-rm-tag="${i}" class="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#d9ff00]/18 border border-[#d9ff00]/55 text-[#eaff66] flex items-center gap-1 cursor-pointer">#${esc(t)} <span class="text-[10px]">✕</span></button>`).join('')
        : '<span class="text-xs text-slate-400">Пользовательские теги пока не добавлены</span>';

      document.getElementById('meta-quick-genres').innerHTML = QUICK_GENRES.map(g => {
        const has = metaEditGenres.some(x => x.toLowerCase() === g.toLowerCase()) || steamGenres.some(x => x.toLowerCase() === g.toLowerCase());
        return `<button type="button" data-q-genre="${esc(g)}" class="px-2.5 py-1 rounded-full text-[11px] border transition cursor-pointer ${has ? 'opacity-40 border-white/10 text-slate-400' : 'bg-white/[0.04] hover:bg-[#66c0f4]/20 border-white/12 text-slate-300 hover:text-white'}">+ ${esc(g)}</button>`;
      }).join('');

      document.getElementById('meta-quick-labels').innerHTML = QUICK_LABELS.map(l => {
        const has = metaEditLabels.some(x => x.toLowerCase() === l.toLowerCase()) || steamLabels.some(x => x.toLowerCase() === l.toLowerCase());
        return `<button type="button" data-q-label="${esc(l)}" class="px-2.5 py-1 rounded-full text-[11px] border transition cursor-pointer ${has ? 'opacity-40 border-white/10 text-slate-400' : 'bg-white/[0.04] hover:bg-[#38e8b0]/18 border-white/12 text-slate-300 hover:text-[#9ef5d8]'}">+ ${esc(l)}</button>`;
      }).join('');

      document.getElementById('meta-quick-tags').innerHTML = QUICK_TAGS.map(t => {
        const has = metaEditTags.some(x => x.toLowerCase() === t.toLowerCase());
        return `<button type="button" data-q-tag="${esc(t)}" class="px-2.5 py-1 rounded-full text-[11px] border transition cursor-pointer ${has ? 'opacity-40 border-white/10 text-slate-400' : 'bg-white/[0.04] hover:bg-[#d9ff00]/18 border-white/12 text-slate-300 hover:text-[#eaff66]'}">+ ${esc(t)}</button>`;
      }).join('');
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
      b.textContent = 'Загрузка...';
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
          showToast((rt.mcScore != null || rt.ocScore != null) ? 'Рейтинги критиков обновлены' : 'Оценки на MC/OC не найдены — можно указать вручную');
        } else {
          showToast('Не удалось обновить рейтинги');
        }
      } catch {
        showToast('Ошибка сети');
      } finally {
        b.disabled = false;
        b.textContent = '🔄 Подтянуть авто';
      }
    };
    document.getElementById('btn-save-meta-modal').onclick = async () => {
      if (!metaModalGame) return;
      const btn = document.getElementById('btn-save-meta-modal');
      btn.disabled = true;
      btn.textContent = 'Сохранение...';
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
          showToast('Жанры и метки сохранены!');
        } else {
          showToast('Не удалось сохранить');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Сохранить';
      }
    };
