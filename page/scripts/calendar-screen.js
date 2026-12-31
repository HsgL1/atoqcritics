    // ===== КАЛЕНДАРЬ: сборка экрана и нажатия =====
    function renderCalPeople(games) {
      const count = id => games.filter(g => !calIsOut(g) && g.waiters.includes(id)).length;
      const list = users.map(u => ({ ...u, n: count(u.steam_id) }))
        .sort((a, b) => Number(calIsMe(b.steam_id)) - Number(calIsMe(a.steam_id)) || b.n - a.n || a.name.localeCompare(b.name));
      const extra = list.slice(CAL_PEOPLE_SHOWN).filter(u => u.steam_id !== calPerson);
      const btn = (id, on, inner, cls = '') => ({ id: 'p:' + id, html: `<button type="button" class="flt${on ? ' is-on' : ''}${cls}" data-cal-person="${esc(id)}" aria-pressed="${on}">${inner}</button>` });
      const hide = extra.length > 1 && !calShowAllPeople;
      calPatch(document.getElementById('cal-people'), [
        btn('', !calPerson, 'Все'),
        ...list.map(u => btn(u.steam_id, calPerson === u.steam_id, `${avatarImg(u.avatar)}<span class="cal-p-n">${esc(u.name)}</span>${calData ? `<span class="flt-n num">${u.n}<span class="sr"> ${pluralRu(u.n, 'игра', 'игры', 'игр')}</span></span>` : ''}`, hide && extra.includes(u) ? ' cal-p-more' : '')),
        ...(extra.length > 1 ? [{ id: 'more', html: `<button type="button" class="link cal-p-all" data-cal-people-all aria-expanded="${calShowAllPeople}">${calShowAllPeople ? 'Свернуть' : `Ещё ${extra.length}`}</button>` }] : [])
      ]);
      // На телефоне лента людей листается вбок: выбранный человек должен быть виден
      const box = document.getElementById('cal-people'), on = box.querySelector('.is-on');
      if (on && box.offsetParent && box._at !== calPerson) {
        box._at = calPerson;
        box.scrollLeft += on.getBoundingClientRect().left - (box.clientWidth - on.offsetWidth) / 2;
      }
    }

    function renderCalActions() {
      const mine = calData && calData.birthdays.find(b => calIsMe(b.userId));
      const btn = document.getElementById('btn-cal-bday');
      const text = mine ? `${mine.day} ${CAL_MONTHS_OF[mine.month - 1]}` : '';
      const html = mine ? `<i data-lucide="cake" class="icon"></i>${text}` : '<span class="cal-long">Мой день рождения</span><span class="phone-only">День рождения</span>';
      if (btn._html !== html) { btn.innerHTML = html; btn._html = html; }
      btn.setAttribute('aria-label', mine ? `Мой день рождения: ${text}, изменить` : 'Мой день рождения');
      ['btn-cal-add', 'btn-cal-meet', 'btn-cal-bday', 'btn-cal-month'].forEach(id => { document.getElementById(id).disabled = !calData; });
    }

    const calHead = (id, text, cls = 'h-lg') => ({ id: 'h:' + id, html: `<h2 class="${cls} cal-mh">${text}</h2>` });
    const calTiles = (id, games, note) => ({ id: 't:' + id, html: `<ul class="cal-tiles">${games.map(g => calGameTile(g, note ? note(g) : '')).join('')}</ul>` });

    function calListBlocks({ line, late }) {
      const year = calToday().slice(0, 4);
      const blocks = [];
      if (late.length) {
        blocks.push({ id: 'late', html: `<section id="cal-late" class="cal-vague" tabindex="-1"><h2 class="h-md">Задерживаются</h2><p class="label muted">Дата прошла, Steam ещё не выпустил</p><ul class="cal-tiles">${late.map(g => calGameTile(g, `Была дата ${calDayText(g.day)}`)).join('')}</ul></section>` });
      }
      line.forEach(p => {
        if (p.type === 'month') {
          const [y, m] = calParts(p.key);
          blocks.push(calHead(p.key, `${calUpper(CAL_MONTHS[m - 1])}${String(y) === year ? '' : ` <span class="quiet">${y}</span>`}`));
          p.days.forEach(([day, d]) => blocks.push({ id: 'd:' + day, html: calDayBlock(day, d) }));
          if (p.vague.length) blocks.push({ id: 'v:' + p.key, html: `<section class="cal-vague cal-vague-in"><h3 class="label muted">В ${CAL_MONTHS_IN[m - 1]}, день неизвестен</h3><ul class="cal-tiles">${p.vague.map(g => calGameTile(g)).join('')}</ul></section>` });
        } else {
          blocks.push(calHead(p.key, p.type === 'quarter' ? calReleaseText({ kind: 'quarter', period: p.key }) : `${p.key}, без точной даты`, 'h-md'), calTiles(p.key, p.games));
        }
      });
      return blocks;
    }

    function calLaterBlocks({ undated, out }) {
      const blocks = [];
      if (undated.length) {
        const all = calShowAllUndated || undated.length <= CAL_UNDATED_SHOWN + 3;
        const shown = all ? undated : undated.slice(0, CAL_UNDATED_SHOWN);
        blocks.push(calHead('undated', 'Без даты'), calTiles('undated', shown, g => (g.missed ? `${calReleaseText(g.release)}, срок прошёл` : g.release.kind === 'soon' ? 'Скоро' : '')));
        if (!all) blocks.push({ id: 'more', html: `<div class="more"><button type="button" class="btn-2" data-cal-undated-all>Показать ещё, осталось ${undated.length - shown.length}</button></div>` });
      }
      if (out.length) {
        blocks.push({ id: 'out', html: `<section id="cal-out" class="cal-out" tabindex="-1"><h2 class="h-md">Уже вышли</h2><ul>${out.map(g => `
          <li>${headerImg(g.appId, g.title, g.img)}<div><h3 class="title">${calTitle(g)}</h3><p class="label muted">${g.day ? calDayText(g.day) : calReleaseText(g.release)}</p></div>${calWaiters(g, 3)}${g.waiters.includes(currentUser.steam_id) ? `<button type="button" class="link" data-cal-want="${esc(g.key)}" aria-label="Убрать из своего списка: ${esc(g.title)}">Убрать</button>` : ''}</li>`).join('')}</ul></section>` });
      }
      return blocks;
    }

    // Заголовок выбранного человека. Пол не угадываем: «ждёт» подходит всем.
    function calPersonBlock(n) {
      const me = calIsMe(calPerson);
      return { id: 'person', html: `<div class="cal-person"><h2 class="h-lg">${me ? 'Твой список' : `${n ? 'Ждёт ' : ''}${esc(calName(calPerson))}`}</h2><p class="label muted num">${n ? `${n} ${pluralRu(n, 'игра', 'игры', 'игр')}` : me ? '' : 'пока ничего не ждёт'}</p></div>` };
    }

    const calSkeleton = [
      { id: 'skel', html: `<div class="cal-skel" aria-hidden="true"><span></span><span></span><span></span></div>` }
    ];

    function renderCalendar() {
      const first = !calVisible;
      calVisible = true;
      if (first && !(calError && !calData)) loadCalendar();
      // Человека могли заблокировать, пока его список был открыт
      if (calPerson && users.length && !calUser(calPerson)) { calPerson = null; saveCurrentRoute(true); }
      const $ = id => document.getElementById(id);
      const games = calData ? calGames() : [];
      renderCalPeople(games);
      renderCalActions();
      $('view-calendar').setAttribute('aria-busy', String(!calData && !calError));

      const blank = !calData;
      $('cal-side').classList.toggle('is-off', blank);
      if (blank) {
        $('cal-torn').classList.add('hidden');
        calPatch($('cal-person'), []);
        calPatch($('cal-list'), []);
        calPatch($('cal-later'), []);
        calPatch($('cal-lead'), calError
          ? [{ id: 'error', html: `<div class="empty" role="alert"><p class="plate err">${esc(calError)}</p><button type="button" class="btn-2" data-cal-retry>Загрузить ещё раз</button></div>` }]
          : calSkeleton);
        paintIcons();
        return;
      }

      const meOpen = calPerson && calIsMe(calPerson);
      const view = calArrange(calPerson ? {
        games: games.filter(g => g.waiters.includes(calPerson) || (meOpen && calLeft.has(g.key))),
        birthdays: calData.birthdays.filter(b => b.userId === calPerson),
        meetups: []
      } : { ...calData, games });
      const waiting = calPerson ? games.filter(g => !calIsOut(g) && g.waiters.includes(calPerson)).length : games.length;

      calPatch($('cal-person'), calPerson ? [calPersonBlock(waiting)] : []);
      const list = calListBlocks(view), later = calLaterBlocks(view);
      const add = '<button type="button" class="btn-2" data-cal-add-open aria-haspopup="dialog"><i data-lucide="plus" class="icon"></i>Выбрать игру</button>';
      let lead = [];
      if (view.hero) lead = [{ id: 'lead', html: calLead(view.hero) }];
      else if (!view.late.length && !view.out.length) {
        const none = (head, text) => [{ id: 'none', html: `<div class="empty cal-none"><p class="h-md">${head}</p><p class="soft">${text}</p>${add}</div>` }];
        if (!calPerson) lead = none('Здесь будут игры, которые вы ждёте', 'Выбери их из списка будущих игр Steam: даты и обратный отсчёт подтянутся сами.');
        else if (meOpen) lead = none('Здесь будут игры, которые ты ждёшь', 'Выбери первую из списка будущих игр Steam.');
      }
      calPatch($('cal-lead'), lead);
      calPatch($('cal-list'), list.length ? list : (view.hero && !later.length ? [{ id: 'end', html: '<p class="soft">Дальше пока пусто. Добавь ещё игру или встречу.</p>' }] : []));
      calPatch($('cal-later'), later);
      $('cal-torn').classList.toggle('hidden', !later.length);
      $('cal-side').classList.toggle('is-off', !view.marks.size);
      $('btn-cal-month').disabled = !view.marks.size;
      renderCalMonth(view.marks);
      paintIcons();
    }

    function openCalPerson(id) {
      const next = id || null;
      if (next === calPerson) return;
      calPerson = next;
      calLeft.clear();
      calMonth = '';
      renderApp(false);
    }

    function showCalDay(id) {
      const el = document.getElementById(id);
      if (!el) return;
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
      el.focus({ preventScroll: true });
      el.classList.add('is-found');
      setTimeout(() => el.classList.remove('is-found'), 1600);
    }

    const calFind = key => calGames().find(g => g.key === key) || calLeft.get(key);

    document.getElementById('nav-calendar').onclick = document.getElementById('mnav-calendar').onclick = () => {
      activeView = 'calendar';
      calPerson = null;
      openEmojiPickerId = null;
      renderApp(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    document.getElementById('btn-cal-month').onclick = e => {
      const btn = e.currentTarget, open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      document.getElementById('cal-side').classList.toggle('is-open', open);
    };

    document.getElementById('view-calendar').addEventListener('click', e => {
      const hit = name => { const el = e.target.closest(`[data-cal-${name}]`); return el && el.closest('#view-calendar') ? el : null; };
      let el;
      if ((el = hit('want'))) { const g = calFind(el.dataset.calWant); if (g) calToggle(g); }
      else if ((el = hit('person'))) {
        const inStrip = el.closest('#cal-people');
        openCalPerson(el.dataset.calPerson);
        if (!inStrip) window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      else if ((el = hit('waiters'))) {
        const key = el.dataset.calWaiters;
        if (!calOpenWaiters.delete(key)) calOpenWaiters.add(key);
        renderCalendar();
      }
      else if ((el = hit('day'))) showCalDay(el.dataset.calDay);
      else if ((el = hit('month'))) {
        const [y, m] = calParts(calMonth);
        const d = new Date(Date.UTC(y, m - 1 + Number(el.dataset.calMonth), 1));
        calMonth = `${d.getUTCFullYear()}-${calPad(d.getUTCMonth() + 1)}`;
        renderCalendar();
      }
      else if ((el = hit('date'))) { const g = calFind(el.dataset.calDate); if (g) openCalDate(g); }
      else if ((el = hit('meet'))) { const m = calData.meetups.find(x => x.id === el.dataset.calMeet); if (m) openCalMeet(m); }
      else if (hit('people-all')) { calShowAllPeople = !calShowAllPeople; renderCalendar(); }
      else if (hit('undated-all')) { calShowAllUndated = true; renderCalendar(); }
      else if (hit('add-open')) openCalAdd();
      else if (hit('retry')) { calError = ''; loadCalendar(); renderCalendar(); }
    });
    document.getElementById('btn-cal-add').onclick = () => openCalAdd();
    document.getElementById('btn-cal-meet').onclick = () => openCalMeet(null);
    document.getElementById('btn-cal-bday').onclick = () => openCalBirthday();
