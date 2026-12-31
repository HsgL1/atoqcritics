    // ===== КАЛЕНДАРЬ: окна =====
    const openCalWindow = () => CAL_WINDOWS.find(id => !document.getElementById(id).classList.contains('hidden')) || '';

    function closeCalWindow() {
      const id = openCalWindow();
      if (id) document.getElementById(id).classList.add('hidden');
    }

    function showCalWindow(id) {
      const win = document.getElementById(id);
      calWindowError(win, '');
      win.classList.remove('hidden');
      paintIcons();
    }

    CAL_WINDOWS.forEach(id => document.getElementById(id).addEventListener('click', e => {
      if (e.target.id === id || e.target.closest('[data-cal-close]')) closeCalWindow();
    }));

    function calWindowError(win, text) {
      win.querySelectorAll('.cal-err').forEach(box => { box.innerHTML = text ? `<p class="plate err">${esc(text)}</p>` : ''; });
    }

    // Пока сохраняется, кнопки окна не нажимаются. Возвращает ответ или null, если не вышло.
    async function calSave(win, work) {
      const buttons = [...win.querySelectorAll('.modal-foot button')];
      if (buttons.some(b => b.disabled)) return null;
      calWindowError(win, '');
      const focus = document.activeElement;
      buttons.forEach(b => { b.disabled = true; });
      try {
        return await work();
      } catch (err) {
        calWindowError(win, err.message);
        return null;
      } finally {
        buttons.forEach(b => { b.disabled = false; });
        if (win.contains(focus) && !win.classList.contains('hidden')) focus.focus({ preventScroll: true });
      }
    }

    // ===== ДАТА СВОЕЙ ИГРЫ: сначала точность, потом нужные поля =====
    const CAL_EXACT = [['day', 'Точный день'], ['month', 'Месяц'], ['quarter', 'Квартал'], ['year', 'Год'], ['tba', 'Неизвестно']];
    const calOptions = (list, value) => list.map(([v, t]) => `<option value="${v}"${String(v) === String(value) ? ' selected' : ''}>${t}</option>`).join('');

    function calYears(saved) {
      const y = new Date().getFullYear(), list = Array.from({ length: 11 }, (_, i) => y + i);
      if (saved && !list.includes(Number(saved))) list.unshift(Number(saved));
      return list.map(v => [v, v]);
    }

    function renderCalDate(prefix, release = { kind: 'day', period: '' }) {
      // Предлагаем срок чуть впереди: следующий месяц или следующий квартал
      const now = new Date();
      now.setDate(1);
      now.setMonth(now.getMonth() + (release.kind === 'quarter' ? 3 : 1));
      const kind = release.kind === 'soon' ? 'tba' : release.kind;
      const period = release.period || '';
      const year = period.slice(0, 4) || now.getFullYear();
      const field = (name, label, control) => `<div class="field"><label for="${prefix}-${name}">${label}</label>${control}</div>`;
      const select = (name, options) => `<select id="${prefix}-${name}">${options}</select>`;
      const yearField = field('year', 'Год', select('year', calOptions(calYears(period.slice(0, 4)), year)));
      const rows = {
        day: field('day', 'День выхода', `<input id="${prefix}-day" type="date" value="${esc(kind === 'day' ? period : '')}" />`),
        month: `<div class="cal-dm">${field('month', 'Месяц', select('month', calOptions(CAL_MONTHS.map((m, i) => [calPad(i + 1), calUpper(m)]), period.slice(5) || calPad(now.getMonth() + 1))))}${yearField}</div>`,
        quarter: `<div class="cal-dm">${field('quarter', 'Квартал', select('quarter', calOptions([1, 2, 3, 4].map(q => [`Q${q}`, `${q} квартал`]), period.slice(5) || `Q${Math.floor(now.getMonth() / 3) + 1}`)))}${yearField}</div>`,
        year: yearField,
        tba: ''
      };
      const box = document.getElementById(`${prefix}-box`) || document.getElementById(prefix);
      box.innerHTML = field('kind', 'Что известно о дате', select('kind', calOptions(CAL_EXACT, kind))) + rows[kind];
      document.getElementById(`${prefix}-kind`).onchange = e => {
        renderCalDate(prefix, { kind: e.target.value, period: '' });
        document.getElementById(`${prefix}-kind`).focus();
      };
    }

    function readCalDate(prefix) {
      const v = name => document.getElementById(`${prefix}-${name}`).value;
      const kind = v('kind');
      if (kind === 'day') {
        if (!v('day')) throw new Error('Выбери день выхода или другую точность.');
        return { kind, period: v('day') };
      }
      if (kind === 'month') return { kind, period: `${v('year')}-${v('month')}` };
      if (kind === 'quarter') return { kind, period: `${v('year')}-${v('quarter')}` };
      return kind === 'year' ? { kind, period: v('year') } : { kind: 'tba', period: null };
    }

    let calDateKey = '';
    function openCalDate(game) {
      calDateKey = game.key;
      document.getElementById('cal-date-game').textContent = game.title;
      renderCalDate('cal-date-fields', game.release);
      showCalWindow('cal-date-modal');
    }
    document.querySelector('#cal-date-modal form').onsubmit = async e => {
      e.preventDefault();
      const win = document.getElementById('cal-date-modal');
      const saved = await calSave(win, async () => calApi('PUT', `/games/${encodeURIComponent(calDateKey)}`, { release: readCalDate('cal-date-fields') }));
      if (saved) { closeCalWindow(); showToast('Дата сохранена'); }
    };

    // ===== ДЕНЬ РОЖДЕНИЯ =====
    const CAL_MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    function fillCalBirthday(day, month) {
      const max = month ? CAL_MONTH_DAYS[month - 1] : 31;
      const empty = value => (value ? [] : [['', 'Выбери']]);
      const days = Array.from({ length: max }, (_, i) => [i + 1, i + 1]);
      document.getElementById('cal-bday-day').innerHTML = calOptions([...empty(day), ...days], Math.min(day, max) || '');
      document.getElementById('cal-bday-month').innerHTML = calOptions([...empty(month), ...CAL_MONTHS_OF.map((m, i) => [i + 1, m])], month || '');
    }
    function openCalBirthday() {
      const mine = calData.birthdays.find(b => calIsMe(b.userId));
      fillCalBirthday(mine ? mine.day : 0, mine ? mine.month : 0);
      document.getElementById('btn-cal-bday-del').classList.toggle('hidden', !mine);
      showCalWindow('cal-bday-modal');
    }
    document.getElementById('cal-bday-month').onchange = e => {
      fillCalBirthday(Number(document.getElementById('cal-bday-day').value), Number(e.target.value));
    };
    document.querySelector('#cal-bday-modal form').onsubmit = async e => {
      e.preventDefault();
      const body = { day: Number(document.getElementById('cal-bday-day').value), month: Number(document.getElementById('cal-bday-month').value) };
      if (await calSave(document.getElementById('cal-bday-modal'), async () => {
        if (!body.day || !body.month) throw new Error('Выбери день и месяц.');
        return calApi('PUT', '/birthday', body);
      })) { closeCalWindow(); showToast('День рождения в календаре'); }
    };
    document.getElementById('btn-cal-bday-del').onclick = async () => {
      if (await calSave(document.getElementById('cal-bday-modal'), () => calApi('DELETE', '/birthday'))) { closeCalWindow(); showToast('День рождения убран'); }
    };

    // ===== ВСТРЕЧА =====
    let calMeetId = '';
    function askCalMeetDelete(on, meet) {
      const own = !meet || calIsMe(meet.authorId);
      document.getElementById('cal-meet-ask').classList.toggle('hidden', !on);
      document.getElementById('cal-meet-foot-del').classList.toggle('hidden', !on);
      document.getElementById('cal-meet-foot').classList.toggle('hidden', on);
      document.getElementById('cal-meet-fields').classList.toggle('hidden', on);
      if (!on) return;
      document.getElementById('cal-meet-title').textContent = 'Удалить встречу?';
      document.getElementById('cal-meet-ask').textContent = `«${meet.title}» пропадёт из календаря у всех.${own ? '' : ` Её создал другой человек: ${calName(meet.authorId)}.`}`;
      document.getElementById('btn-cal-meet-keep').focus();
    }
    function openCalMeet(meet) {
      const v = (id, value) => { document.getElementById(id).value = value; };
      const start = meet ? new Date(meet.startsAt) : null;
      calMeetId = meet ? meet.id : '';
      document.getElementById('cal-meet-title').textContent = meet ? 'Изменить встречу' : 'Новая встреча';
      v('cal-meet-name', meet ? meet.title : '');
      v('cal-meet-date', start ? calDayKey(start) : '');
      v('cal-meet-time', start ? `${calPad(start.getHours())}:${calPad(start.getMinutes())}` : '19:00');
      v('cal-meet-note', meet ? meet.note : '');
      document.getElementById('cal-meet-date').min = calToday();
      document.getElementById('btn-cal-meet-del').classList.toggle('hidden', !meet);
      askCalMeetDelete(false);
      showCalWindow('cal-meet-modal');
      // Чужую встречу админ может только удалить
      if (meet && !calIsMe(meet.authorId)) askCalMeetDelete(true, meet);
    }
    const calOpenedMeet = () => calData.meetups.find(m => m.id === calMeetId);
    document.getElementById('btn-cal-meet-del').onclick = () => { const m = calOpenedMeet(); if (m) askCalMeetDelete(true, m); else closeCalWindow(); };
    document.getElementById('btn-cal-meet-keep').onclick = () => {
      const m = calOpenedMeet();
      if (!m || !calIsMe(m.authorId)) { closeCalWindow(); return; }
      document.getElementById('cal-meet-title').textContent = 'Изменить встречу';
      askCalMeetDelete(false);
      document.getElementById('btn-cal-meet-del').focus();
    };
    document.getElementById('btn-cal-meet-kill').onclick = async () => {
      const done = await calSave(document.getElementById('cal-meet-modal'), () => calApi('DELETE', `/meetups/${encodeURIComponent(calMeetId)}`));
      if (done) { closeCalWindow(); showToast('Встреча удалена'); }
    };
    document.querySelector('#cal-meet-modal form').onsubmit = async e => {
      e.preventDefault();
      if (document.getElementById('cal-meet-foot').classList.contains('hidden')) return;
      const v = id => document.getElementById(id).value.trim();
      const done = await calSave(document.getElementById('cal-meet-modal'), async () => {
        if (!v('cal-meet-name')) throw new Error('Напиши, что делаем.');
        // Время вводится и показывается в поясе того, кто смотрит
        const startsAt = new Date(`${v('cal-meet-date')}T${v('cal-meet-time')}`).getTime();
        if (!Number.isFinite(startsAt)) throw new Error('Выбери день и время.');
        const body = { title: v('cal-meet-name'), startsAt, note: v('cal-meet-note') };
        return calMeetId ? calApi('PUT', `/meetups/${encodeURIComponent(calMeetId)}`, body) : calApi('POST', '/meetups', body);
      });
      if (done) { closeCalWindow(); showToast(calMeetId ? 'Встреча изменена' : 'Встреча в календаре'); }
    };
