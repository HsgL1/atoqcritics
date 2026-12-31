    // ===== КАЛЕНДАРЬ: окно «Добавить игру» =====
    let calAddSeq = 0, calAddTimer = null, calAddPage = 1, calAddItems = [];
    const calAddKey = g => `steam_${g.appId}`;
    const calAddSkeleton = '<li class="cal-f skel" aria-hidden="true"><span></span><span></span></li>'.repeat(6);

    const calAddFirst = readyList(() => calApi('GET', '/upcoming?page=1'));

    function calAddRow(g) {
      const text = [g.isDlc ? 'Дополнение' : '', calReleaseText(g.release)].filter(Boolean).join(', ');
      return `
        <li class="cal-f">
          ${headerImg(g.appId, g.title, g.img)}
          <div><b>${esc(g.title)}</b><span class="label soft num">${text}</span></div>
          <button type="button" class="btn-2 cal-want" data-cal-pick="${g.appId}" aria-pressed="false" aria-label="Жду: ${esc(g.title)}"></button>
        </li>`;
    }

    // Отметки в списке идут от календаря, поэтому совпадают с ним после любой перемены
    function syncCalAdd() {
      if (openCalWindow() !== 'cal-add-modal' || !currentUser) return;
      const mine = new Set(calGames().filter(g => g.waiters.includes(currentUser.steam_id)).map(g => g.key));
      document.querySelectorAll('#cal-add-list [data-cal-pick]').forEach(btn => {
        const on = mine.has(`steam_${btn.dataset.calPick}`);
        if (btn.classList.contains('is-on') === on && btn.childNodes.length) return;
        markOn(btn, on);
        btn.innerHTML = `${on ? '<i data-lucide="check" class="icon"></i>' : '<i data-lucide="plus" class="icon"></i>'}Жду`;
      });
      paintIcons();
    }

    async function loadCalAdd(more = false) {
      const mySeq = ++calAddSeq;
      const q = document.getElementById('cal-add-input').value.trim();
      const status = document.getElementById('cal-add-status'), list = document.getElementById('cal-add-list'), end = document.getElementById('cal-add-end');
      const search = q.length >= 2;
      const ready = more || search ? null : calAddFirst.peek();
      if (more) {
        const btn = end.querySelector('button');
        if (btn) btn.disabled = true;
      } else {
        calAddPage = 1;
        calAddItems = [];
        document.getElementById('cal-add-scroll').scrollTop = 0;
        if (!ready) {
          list.innerHTML = calAddSkeleton;
          end.innerHTML = '';
          status.textContent = search ? 'Ищу в Steam…' : 'Загружаю список Steam…';
        }
      }
      const page = more ? calAddPage + 1 : 1;
      try {
        const d = ready || await (search ? calApi('GET', `/upcoming?q=${encodeURIComponent(q)}`) : more ? calApi('GET', `/upcoming?page=${page}`) : calAddFirst.refresh());
        if (mySeq !== calAddSeq) return;
        calAddPage = page;
        const known = new Set(calAddItems.map(g => g.appId));
        const fresh = (d.games || []).filter(g => !known.has(g.appId));
        calAddItems.push(...fresh);
        if (more) list.insertAdjacentHTML('beforeend', fresh.map(calAddRow).join(''));
        else list.innerHTML = fresh.map(calAddRow).join('');
        status.textContent = !search ? 'Самое ожидаемое в Steam' : calAddItems.length ? `Ещё не вышли, нашлось: ${calAddItems.length}` : 'Среди будущих игр Steam такой нет. Проверь название или добавь игру вручную.';
        end.innerHTML = d.hasMore ? '<button type="button" class="btn-2" data-cal-add-more>Показать ещё</button>'
          : search && !calAddItems.length ? `<button type="button" class="btn-2" data-cal-add-own><span class="cal-cut">Добавить «${esc(q)}»</span></button>` : '';
        syncCalAdd();
        if (more && fresh.length) { const btn = list.querySelector(`[data-cal-pick="${fresh[0].appId}"]`); if (btn) btn.focus({ preventScroll: true }); }
      } catch (err) {
        if (mySeq !== calAddSeq) return;
        if (!more) { list.innerHTML = ''; status.textContent = ''; }
        end.innerHTML = `<div class="stack" role="alert"><p class="plate err">${esc(err.message)}</p><button type="button" class="btn-2" data-cal-add-retry="${more ? 'more' : ''}">Попробовать ещё раз</button></div>`;
      }
    }

    function showCalAddStep(own, title = '') {
      document.getElementById('cal-add-search').classList.toggle('hidden', own);
      document.getElementById('cal-own-form').classList.toggle('hidden', !own);
      document.getElementById('cal-add-title').textContent = own ? 'Игра не из Steam' : 'Какую игру ждёшь?';
      calWindowError(document.getElementById('cal-add-modal'), '');
      if (own) {
        document.getElementById('cal-own-title').value = title;
        renderCalDate('cal-own-date');
        document.getElementById(title ? 'cal-own-date-kind' : 'cal-own-title').focus();
      } else if (!isTouchDevice()) document.getElementById('cal-add-input').focus();
    }

    function openCalAdd() {
      if (!calData) return;
      document.getElementById('cal-add-input').value = '';
      document.getElementById('cal-add-clear').classList.add('hidden');
      showCalWindow('cal-add-modal');
      showCalAddStep(false);
      loadCalAdd();
    }

    document.getElementById('cal-add-input').oninput = e => {
      document.getElementById('cal-add-clear').classList.toggle('hidden', !e.target.value);
      calAddSeq++; // ответ на прошлый запрос уже не нужен
      clearTimeout(calAddTimer);
      calAddTimer = setTimeout(() => loadCalAdd(), 350);
    };
    document.getElementById('cal-add-clear').onclick = () => {
      const input = document.getElementById('cal-add-input');
      input.value = '';
      document.getElementById('cal-add-clear').classList.add('hidden');
      clearTimeout(calAddTimer);
      loadCalAdd();
      input.focus();
    };
    document.getElementById('cal-add-scroll').addEventListener('click', e => {
      const pick = e.target.closest('[data-cal-pick]');
      if (pick) {
        const g = calAddItems.find(x => x.appId === Number(pick.dataset.calPick));
        if (g) calToggle({ ...g, key: calAddKey(g), released: false, waiters: [] });
        return;
      }
      if (e.target.closest('[data-cal-add-more]')) loadCalAdd(true);
      const retry = e.target.closest('[data-cal-add-retry]');
      if (retry) loadCalAdd(Boolean(retry.dataset.calAddRetry));
      if (e.target.closest('[data-cal-add-own]')) showCalAddStep(true, document.getElementById('cal-add-input').value.trim());
    });
    document.getElementById('btn-cal-own').onclick = () => showCalAddStep(true, document.getElementById('cal-add-input').value.trim());
    document.getElementById('btn-cal-own-back').onclick = () => showCalAddStep(false);

    document.getElementById('cal-own-form').onsubmit = async e => {
      e.preventDefault();
      let want;
      const d = await calSave(document.getElementById('cal-add-modal'), async () => {
        const title = document.getElementById('cal-own-title').value.trim();
        if (!title) throw new Error('Впиши название игры.');
        want = { title, release: readCalDate('cal-own-date') };
        return calApi('POST', '/waits', want);
      });
      if (!d) return;
      closeCalWindow();
      const g = d.games.find(x => x.key === d.key);
      const kept = g && (g.release.kind !== want.release.kind || (g.release.period || null) !== want.release.period);
      showToast(kept ? 'Такая игра уже есть в календаре, дата осталась прежней' : 'Игра в календаре');
    };
