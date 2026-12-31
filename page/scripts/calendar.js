    // ===== КАЛЕНДАРЬ: загрузка и экран =====
    let calData = null;            // последний ответ сервера
    let calError = '';
    let calLoading = null;
    let calFresh = false;          // календарь уже пришёл с сервера, а не из сохранённой копии
    let calChanges = 0;            // сколько перемен отправлено с этой страницы
    let calVisible = false;        // вкладка сейчас на экране
    let calPerson = null;          // чей список выбран, null: все
    let calMonth = '';             // месяц в сетке, 'ГГГГ-ММ'
    let calShowAllPeople = false, calShowAllUndated = false;
    const calPending = new Map();  // отметки «Жду», на которые сервер ещё не ответил: ключ игры, { on, game }
    const calLeft = new Map();     // игры, с которых отметка снята только что: их можно вернуть на том же месте
    const calOpenWaiters = new Set();
    const CAL_PEOPLE_SHOWN = 9, CAL_UNDATED_SHOWN = 12;
    const calNarrow = window.matchMedia('(max-width: 639px)');

    const calUser = id => users.find(u => u.steam_id === id);
    const calName = id => (calUser(id) || {}).name || 'Кто-то';
    const calIsMe = id => Boolean(currentUser && currentUser.steam_id === id);

    // Запрос к календарю. Ошибка всегда приходит текстом, который можно показать.
    async function calApi(method, path, body) {
      if (method !== 'GET') calChanges++;
      let r;
      try {
        r = await fetch('/api/calendar' + path, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined
        });
      } catch {
        throw new Error('Нет связи с сайтом. Попробуй ещё раз.');
      }
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) throw Object.assign(new Error((d && d.error) || 'Сайт не ответил. Попробуй ещё раз.'), { status: r.status });
      if (Array.isArray(d.meetups)) calTake(d);
      return d;
    }

    // Календарь из сохранённой копии. Испорченная запись хуже пустой: тогда ждём сервер.
    function readCalendarCopy(c) {
      const text = v => typeof v === 'string';
      const ok = c && [c.games, c.birthdays, c.meetups].every(Array.isArray)
        && c.games.every(g => g && text(g.key) && text(g.title) && Array.isArray(g.waiters) && g.release && text(g.release.kind) && (g.release.period === null || text(g.release.period)))
        && c.birthdays.every(b => b && text(b.userId) && Number.isInteger(b.day) && Number.isInteger(b.month))
        && c.meetups.every(m => m && text(m.id) && text(m.title) && Number.isFinite(m.startsAt));
      if (!ok) return null;
      // Прошедшие встречи сервер перестаёт присылать через 12 часов
      return { games: c.games, birthdays: c.birthdays, meetups: c.meetups.filter(m => m.startsAt > Date.now() - 12 * 60 * 60 * 1000) };
    }

    // Крупные картинки, с которых начинается экран: пусть скачаются до нажатия на вкладку
    function warmCalendarArt() {
      if (!calData || (navigator.connection && navigator.connection.saveData)) return;
      const { hero, line } = calArrange({ ...calData, games: calGames() });
      const rows = line.flatMap(p => (p.days || []).flatMap(([, d]) => d.games));
      [hero, ...rows].filter(g => g && g.appId > 0).slice(0, 3).forEach(g => { new Image().src = `/api/steam/art/${g.appId}`; });
    }

    function calTake(d) {
      calData = { games: d.games || [], birthdays: d.birthdays || [], meetups: d.meetups || [] };
      calError = '';
      if (calVisible) renderCalendar();
      syncCalAdd();
    }

    function loadCalendar() {
      if (calLoading) return calLoading;
      calLoading = (async () => {
        try {
          // Пока сервер не узнал человека, он может ещё просыпаться: тогда ждём его дольше
          let d, before;
          do {
            // Пока шёл ответ, здесь что-то поменяли: он уже устарел, спрашиваем заново
            before = calChanges;
            const r = await fetchWhenAwake('/api/calendar', snapshotAllowed ? 2 : 40);
            d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || 'Календарь не загрузился.');
          } while (before !== calChanges);
          calFresh = true;
          calTake(d);
          saveSnapshot();
        } catch (err) {
          // Старый календарь на экране лучше ошибки, а пока вкладка закрыта, ошибку показывать некому
          if (calData || !calVisible) return;
          calError = err.message === 'server is not answering' ? 'Календарь не загрузился: сайт не отвечает.' : err.message;
          if (calVisible) renderCalendar();
        } finally {
          calLoading = null;
        }
      })();
      return calLoading;
    }

    // Кто-то другой поменял календарь
    let calUpdateTimer = null;
    function calendarUpdated() {
      if (!calData) return;
      clearTimeout(calUpdateTimer);
      calUpdateTimer = setTimeout(async () => { await calLoading; loadCalendar(); }, 300);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && calData && currentUser) loadCalendar(); });
    calNarrow.addEventListener('change', () => { if (calVisible) renderCalendar(); });

    function leaveCalendar() {
      if (!calVisible) return;
      calVisible = false;
      calLeft.clear();
      calOpenWaiters.clear();
    }

    // Игры с учётом отметок, которые ещё летят на сервер, и только что снятых
    function calGames() {
      const me = currentUser.steam_id;
      const map = new Map((calData ? calData.games : []).map(g => [g.key, { ...g, waiters: [...g.waiters] }]));
      calPending.forEach(({ on, game }, key) => {
        const g = map.get(key) || (on ? { ...game, waiters: [] } : null);
        if (!g) return;
        g.waiters = g.waiters.filter(id => id !== me);
        if (on) g.waiters.push(me);
        map.set(key, g);
      });
      calLeft.forEach((game, key) => { if (!map.has(key)) map.set(key, { ...game, waiters: [] }); });
      return [...map.values()].filter(g => g.waiters.length || calLeft.has(g.key));
    }
    const calMine = key => { const g = calGames().find(x => x.key === key); return Boolean(g && g.waiters.includes(currentUser.steam_id)); };

    async function calToggle(game) {
      const { key } = game;
      if (calPending.has(key)) return;
      const on = !calMine(key);
      const onServer = calData && calData.games.some(g => g.key === key);
      calPending.set(key, { on, game });
      if (!on && !calIsOut(game)) calLeft.set(key, game);
      if (calVisible) renderCalendar();
      syncCalAdd();
      try {
        if (!on) await calApi('DELETE', `/waits/${encodeURIComponent(key)}`);
        else {
          const fresh = game.appId > 0 ? { appId: game.appId } : { title: game.title, release: { kind: game.release.kind, period: game.release.period } };
          try {
            await calApi('POST', '/waits', onServer ? { key } : fresh);
          } catch (err) {
            // Пока страница была открыта, последний ожидающий ушёл: заводим игру заново
            if (!onServer || err.status !== 404) throw err;
            await calApi('POST', '/waits', fresh);
          }
        }
        if (on) calLeft.delete(key);
      } catch (err) {
        if (!on) calLeft.delete(key);
        showToast(err.message);
      } finally {
        calPending.delete(key);
        if (calVisible) renderCalendar();
        syncCalAdd();
      }
    }

    // Меняет в списке только те блоки, что изменились: картинки не мигают, фокус не теряется.
    function calPatch(box, items) {
      const old = new Map([...box.children].map(el => [el.dataset.b, el]));
      const focus = document.activeElement;
      let next = box.firstElementChild;
      items.forEach(({ id, html }) => {
        let el = old.get(id);
        old.delete(id);
        if (!el || el._html !== html) {
          const t = document.createElement('template');
          t.innerHTML = html.trim();
          const fresh = t.content.firstElementChild;
          fresh.dataset.b = id;
          fresh._html = html;
          if (el) {
            const ready = [...el.querySelectorAll('img.cover')];
            fresh.querySelectorAll('img.cover').forEach(img => {
              const same = ready.find(x => x.dataset.appid === img.dataset.appid && x.dataset.title === img.dataset.title && x.className.replace(' is-wide', '') === img.className);
              if (same) img.replaceWith(same);
            });
            const hadFocus = el.contains(focus) ? [...el.querySelectorAll('a, button')].indexOf(focus) : -1;
            if (next === el) next = el.nextElementSibling;
            el.replaceWith(fresh);
            if (hadFocus >= 0) { const all = fresh.querySelectorAll('a, button'); if (all.length) all[Math.min(hadFocus, all.length - 1)].focus({ preventScroll: true }); }
          }
          el = fresh;
        }
        if (el === next) next = next.nextElementSibling;
        else if (el.parentNode !== box || el.nextElementSibling !== next) box.insertBefore(el, next); // лишняя перестановка снимает фокус
      });
      old.forEach(el => {
        if (el.contains(focus)) document.getElementById('cal-h').focus({ preventScroll: true });
        el.remove();
      });
    }

    // ===== КУСКИ ЭКРАНА =====
    const calSteam = g => `https://store.steampowered.com/app/${Number(g.appId)}/`;
    const calTitle = g => (g.appId > 0
      ? `<a class="by" href="${calSteam(g)}" target="_blank" rel="noopener" title="Страница в Steam">${esc(g.title)}<span class="sr">, страница в Steam</span></a>`
      : esc(g.title));

    function calToggleBtn(g, small = false) {
      const mine = g.waiters.includes(currentUser.steam_id);
      const word = mine ? 'Жду' : (g.waiters.length ? 'Тоже жду' : 'Вернуть');
      return `<button type="button" class="${small ? 'icon-btn' : 'btn-2'} cal-want${mine ? ' is-on' : ''}" data-cal-want="${esc(g.key)}" aria-pressed="${mine}" aria-label="${mine || !g.waiters.length ? word : 'Тоже жду'}: ${esc(g.title)}" title="${mine ? 'Убрать из своего списка' : 'Добавить в свой список'}">${mine ? '<i data-lucide="check" class="icon"></i>' : g.waiters.length ? '<i data-lucide="plus" class="icon"></i>' : '<i data-lucide="undo-2" class="icon"></i>'}${small ? '' : word}</button>`;
    }

    // Кто ждёт: одного называем по имени, остальных аватарками, хвост за «+N»
    function calWaiters(g, slots) {
      const list = g.waiters;
      if (!list.length) return '<p class="cal-ws label muted">Больше никто не ждёт</p>';
      const open = calOpenWaiters.has(g.key);
      const named = open || list.length === 1;
      const shown = open || list.length <= slots ? list : list.slice(0, slots - 1);
      const people = shown.map(id => `<button type="button" class="cal-w" data-cal-person="${esc(id)}" title="${esc(calName(id))}" aria-label="Что ждёт ${esc(calName(id))}">${avatarImg((calUser(id) || {}).avatar)}${named ? `<span>${esc(calName(id))}</span>` : ''}</button>`).join('');
      const rest = list.length - shown.length;
      const more = rest ? `<button type="button" class="cal-w cal-w-n num" data-cal-waiters="${esc(g.key)}" aria-expanded="false" aria-label="Показать всех, кто ждёт ${esc(g.title)}: ${list.length}">+${rest}</button>` : '';
      const less = open && list.length > slots ? `<button type="button" class="link" data-cal-waiters="${esc(g.key)}" aria-expanded="true">Свернуть</button>` : '';
      return `<div class="cal-ws${named ? ' cal-ws-named' : ''}" role="group" aria-label="Кто ждёт">${people}${more}${less}</div>`;
    }

    const calCanDate = g => !g.appId && Boolean(currentUser.isAdmin || g.waiters.includes(currentUser.steam_id));
    const calDateLink = g => (calCanDate(g) ? `<button type="button" class="link" data-cal-date="${esc(g.key)}" aria-haspopup="dialog" aria-label="Изменить дату: ${esc(g.title)}">Изменить дату</button>` : '');

    // Игра с точным днём: крупная строка
    const calGameRow = g => `
      <article class="cal-g">
        ${headerImg(g.appId, g.title, g.img, '', true)}
        <div class="cal-g-t"><h4 class="title">${calTitle(g)}</h4>${g.isDlc ? '<p class="label-sm muted">Дополнение</p>' : ''}${calDateLink(g)}</div>
        ${calWaiters(g, calNarrow.matches ? 3 : 4)}
        ${calToggleBtn(g)}
      </article>`;

    // Игра без точного дня: маленькая, без числа
    function calGameTile(g, note = '') {
      const text = [note, g.isDlc ? 'Дополнение' : ''].filter(Boolean).join(', ');
      return `
      <li class="cal-t">
        ${headerImg(g.appId, g.title, g.img)}
        <div class="cal-t-t"><h3 class="label">${calTitle(g)}</h3>${text ? `<p class="label-sm muted">${esc(text)}</p>` : ''}${calDateLink(g)}</div>
        ${calWaiters(g, 3)}
        ${calToggleBtn(g, true)}
      </li>`;
    }

    const calBirthdayRow = (b, today) => `
      <p class="cal-b"><button type="button" class="cal-w" data-cal-person="${esc(b.userId)}" aria-label="Что ждёт ${esc(calName(b.userId))}">${avatarImg((calUser(b.userId) || {}).avatar)}</button><span><b>${esc(calName(b.userId))}</b>${today ? 'день рождения сегодня' : 'день рождения'}</span></p>`;

    function calMeetRow(m) {
      const mine = calIsMe(m.authorId);
      const can = mine || currentUser.isAdmin;
      const start = new Date(m.startsAt);
      const time = `${calPad(start.getHours())}:${calPad(start.getMinutes())}`;
      return `
      <div class="cal-m">
        <p><b>${m.startsAt < Date.now() ? 'с ' : ''}<span class="num">${time}</span> ${esc(m.title)}</b>${m.note ? `<span>${esc(m.note)}</span>` : ''}<span class="label-sm">Зовёт ${esc(calName(m.authorId))}</span></p>
        ${can ? `<button type="button" class="icon-btn" data-cal-meet="${esc(m.id)}" aria-haspopup="dialog" title="${mine ? 'Изменить' : 'Удалить'}" aria-label="${mine ? 'Изменить' : 'Удалить'} встречу: ${esc(m.title)}">${mine ? '<i data-lucide="pencil" class="icon"></i>' : '<i data-lucide="trash-2" class="icon"></i>'}</button>` : ''}
      </div>`;
    }

    function calDayBlock(day, d) {
      const wd = calWeekday(day), n = calDaysTo(day), near = n === 0 || n === 1;
      const kind = d.games.length ? 'g' : d.birthdays.length ? 'b' : 'm';
      return `
      <section class="cal-day cal-day-${kind}" id="cal-d-${day}" tabindex="-1">
        <h3 class="cal-n"><span class="sr">${calDayText(day)}, ${CAL_WEEKDAYS[wd]}</span><span class="cal-n-d num" aria-hidden="true">${calParts(day)[2]}</span><span class="cal-n-w label-sm muted" aria-hidden="true">${near ? calCountdown(day) : `<span class="cal-wd-l">${CAL_WEEKDAYS[wd]}</span><span class="cal-wd-s">${CAL_WEEKDAYS_SHORT[wd]}</span>`}</span></h3>
        <div class="cal-ev">${d.games.map(calGameRow).join('')}${d.birthdays.map(b => calBirthdayRow(b, n === 0)).join('')}${d.meetups.map(calMeetRow).join('')}</div>
      </section>`;
    }

    // Отрывной листок с числом: повторяет дату, поэтому скринридеру не нужен
    const calSheet = day => { const [, m, d] = calParts(day); return `
      <svg class="cal-sheet" viewBox="0 0 128 140" aria-hidden="true"><path class="ps-bg" d="M4 9L15 6 27 8 40 5 52 7 66 4 79 7 92 5 104 8 117 5 125 7 124 38 126 70 124 101 125 124 116 129 109 124 99 131 88 126 80 134 69 128 58 135 47 129 38 136 28 128 17 133 9 126 3 130 5 98 2 66 5 36Z"/><path class="cal-sheet-l" d="M16 34H112"/><text class="cal-sheet-m" x="64" y="26" text-anchor="middle">${CAL_MONTHS_OF[m - 1].toUpperCase()}</text><text class="ps-t" x="60" y="103" text-anchor="middle">${d}</text></svg>`; };

    function calLead(g) {
      const facts = g.day
        ? `<p class="h-md quiet">${calUpper(calCountdown(g.day))}</p><p class="label">${calDayText(g.day)}, ${CAL_WEEKDAYS[calWeekday(g.day)]}</p>`
        : `<p class="h-md quiet">${esc(calReleaseText(g.release))}</p><p class="label">Точных дат пока нет</p>`;
      return `
      <article id="cal-hero" class="cal-lead film-host" tabindex="-1">
        <div class="cal-lead-art"><span class="film" aria-hidden="true"></span>${headerImg(g.appId, g.title, g.img, '', true)}${g.day ? calSheet(g.day) : ''}</div>
        <div class="cal-lead-t">
          <h2 class="${g.title.length > 44 ? 'h-md' : 'h-lg'}">${esc(g.title)}</h2>
          <div class="cal-lead-when">${facts}${g.isDlc ? '<p class="label muted">Дополнение</p>' : ''}</div>
          <div class="cal-lead-a">${calWaiters(g, 4)}${calToggleBtn(g)}</div>
          ${g.appId > 0 ? `<a class="link" href="${calSteam(g)}" target="_blank" rel="noopener">Страница в Steam</a>` : calDateLink(g)}
        </div>
      </article>`;
    }

    // ===== СЕТКА МЕСЯЦА =====
    // Вид отметок различает форма: игра залита, день рождения обведён кругом, встреча отмечена точкой.
    function renderCalMonth(marks) {
      const thisMonth = calToday().slice(0, 7);
      const last = [...marks.keys()].sort().pop() || thisMonth;
      // Сетка открывается на месяце, где есть что-то впереди
      if (!calMonth) calMonth = ([...marks.keys()].sort().find(day => day >= calToday()) || thisMonth).slice(0, 7);
      if (calMonth < thisMonth) calMonth = thisMonth;
      const [y, m] = calParts(calMonth);
      const lead = (calWeekday(`${calMonth}-01`) + 6) % 7, total = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const cell = d => {
        const day = `${calMonth}-${calPad(d)}`, on = marks.get(day), today = day === calToday();
        const cls = `cal-c num${on && on.games.length ? ' is-game' : ''}${on && on.birthdays.length ? ' is-bday' : ''}${on && on.meetups.length ? ' is-meet' : ''}${today ? ' is-today' : ''}`;
        if (!on) return `<span class="${cls}"${today ? ' aria-current="date"' : ''}><span>${d}</span></span>`;
        const what = [
          on.games.length ? `игры: ${on.games.join(', ')}` : '',
          on.birthdays.length ? `день рождения: ${on.birthdays.map(calName).join(', ')}` : '',
          on.meetups.length ? `встречи: ${on.meetups.join(', ')}` : ''
        ].filter(Boolean).join('; ');
        return `<button type="button" class="${cls}" data-cal-day="${on.target}" title="${esc(calUpper(what))}" aria-label="${calDayText(day)}, ${esc(what)}"${today ? ' aria-current="date"' : ''}><span>${d}</span></button>`;
      };
      const cells = [...Array(lead).fill(''), ...Array.from({ length: total }, (_, i) => cell(i + 1))];
      while (cells.length % 7) cells.push('');
      const rows = [];
      for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).map(c => `<td>${c}</td>`).join('')}</tr>`);
      calPatch(document.getElementById('cal-side'), [{ id: 'month', html: `
        <div>
          <div class="cal-side-h">
            <h2 class="h-md" aria-live="polite">${calUpper(CAL_MONTHS[m - 1])} ${y}</h2>
            <button type="button" class="icon-btn" data-cal-month="-1" aria-label="Предыдущий месяц"${calMonth <= thisMonth ? ' disabled' : ''}><i data-lucide="chevron-left" class="icon"></i></button>
            <button type="button" class="icon-btn" data-cal-month="1" aria-label="Следующий месяц"${calMonth >= last.slice(0, 7) ? ' disabled' : ''}><i data-lucide="chevron-right" class="icon"></i></button>
          </div>
          <table class="cal-grid"><thead><tr>${[1, 2, 3, 4, 5, 6, 0].map(d => `<th scope="col" class="label-sm muted" abbr="${CAL_WEEKDAYS[d]}">${CAL_WEEKDAYS_SHORT[d]}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>
          <p class="cal-key label-sm muted" aria-hidden="true"><span><i class="cal-k is-game"></i>игра</span><span><i class="cal-k is-bday"></i>день рождения</span><span><i class="cal-k is-meet"></i>встреча</span></p>
        </div>` }]);
    }
