    // ===== КАЛЕНДАРЬ: даты и раскладка по группам =====
    // Неточная дата нигде не превращается в конкретный день: у неё своя группа и своя подпись.
    const CAL_MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
    const CAL_MONTHS_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    const CAL_MONTHS_IN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
    const CAL_WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
    const CAL_WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

    const calPad = n => String(n).padStart(2, '0');
    const calUpper = s => s.charAt(0).toUpperCase() + s.slice(1);
    // День живёт строкой 'ГГГГ-ММ-ДД' в поясе смотрящего: так дни удобно сравнивать и складывать в группы
    const calDayKey = date => `${date.getFullYear()}-${calPad(date.getMonth() + 1)}-${calPad(date.getDate())}`;
    const calToday = () => calDayKey(new Date());
    const calParts = day => day.split('-').map(Number);
    const calDayNum = day => { const [y, m, d] = calParts(day); return Date.UTC(y, m - 1, d) / 864e5; };
    const calWeekday = day => new Date(calDayNum(day) * 864e5).getUTCDay();
    const calDaysTo = day => calDayNum(day) - calDayNum(calToday());

    function calDayText(day) {
      const [y, m, d] = calParts(day);
      return `${d} ${CAL_MONTHS_OF[m - 1]}${y === new Date().getFullYear() ? '' : ` ${y}`}`;
    }

    function calCountdown(day) {
      const n = calDaysTo(day);
      if (n === 0) return 'сегодня';
      if (n === 1) return 'завтра';
      if (n === 2) return 'послезавтра';
      return `через ${n} ${pluralRu(n, 'день', 'дня', 'дней')}`;
    }

    // Точный день выхода или '', если известен только месяц, квартал или год
    function calGameDay(g) {
      const r = g.release || {};
      if (r.kind !== 'day') return '';
      return r.at ? calDayKey(new Date(r.at)) : (r.period || '');
    }

    // Steam сам говорит, что игра вышла, а своя вышла, когда настал её день
    function calIsOut(g) {
      const day = g.appId ? '' : calGameDay(g);
      return Boolean(g.released || (day && day <= calToday()));
    }

    function calReleaseText(release) {
      const { kind, period } = release || {};
      if (kind === 'day') return calDayText(calGameDay({ release }));
      if (kind === 'month') { const [y, m] = calParts(period); return `${CAL_MONTHS[m - 1]} ${y}`; }
      if (kind === 'quarter') return `${period.slice(6)} квартал ${period.slice(0, 4)}`;
      if (kind === 'year') return `${period} год`;
      return kind === 'soon' ? 'Скоро' : 'Дата не объявлена';
    }

    // Когда кончается неточный срок: месяц 'ГГГГ-ММ'
    function calPeriodEnd({ kind, period }) {
      if (kind === 'month') return period;
      if (kind === 'quarter') return `${period.slice(0, 4)}-${calPad(Number(period.slice(6)) * 3)}`;
      return `${period}-12`;
    }

    // Ближайший день рождения. 29 февраля в невисокосный год стоит на 28-м.
    function calNextBirthday({ day, month }) {
      const today = calToday();
      const inYear = y => {
        const leap = new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1;
        return `${y}-${calPad(month)}-${calPad(month === 2 && day === 29 && !leap ? 28 : day)}`;
      };
      const y = calParts(today)[0];
      return inYear(y) >= today ? inYear(y) : inYear(y + 1);
    }

    // Раскладывает календарь: главная игра, лента по месяцам, задержки, игры без даты и вышедшие.
    function calArrange({ games, birthdays, meetups }) {
      const today = calToday();
      const thisMonth = today.slice(0, 7);
      const months = new Map(), periods = new Map();
      const late = [], undated = [], out = [], exact = [];
      const month = key => { if (!months.has(key)) months.set(key, { days: new Map(), vague: [] }); return months.get(key); };
      const dayOf = day => {
        const { days } = month(day.slice(0, 7));
        if (!days.has(day)) days.set(day, { games: [], birthdays: [], meetups: [] });
        return days.get(day);
      };

      games.forEach(g => {
        const day = calGameDay(g);
        const { kind, period } = g.release;
        if (calIsOut(g)) out.push({ ...g, day });
        else if (day) (day < today ? late : exact).push({ ...g, day });
        else if (!period || calPeriodEnd(g.release) < thisMonth) undated.push({ ...g, missed: Boolean(period) });
        else if (kind === 'month') month(period).vague.push(g);
        else { if (!periods.has(period)) periods.set(period, []); periods.get(period).push(g); }
      });

      const byLove = (a, b) => b.waiters.length - a.waiters.length || a.title.localeCompare(b.title);
      exact.sort((a, b) => a.day.localeCompare(b.day) || byLove(a, b));
      undated.sort((a, b) => Number(a.missed) - Number(b.missed) || byLove(a, b));
      late.sort((a, b) => b.day.localeCompare(a.day));
      out.sort((a, b) => b.day.localeCompare(a.day));
      periods.forEach(list => list.sort(byLove));

      // Главная игра: ближайшая с точным днём. Если точных дат нет, та, которую ждёт больше всего людей.
      const hero = exact[0] || [...periods.values(), ...[...months.values()].map(m => m.vague), undated.filter(g => !g.missed)].flat().sort(byLove)[0] || null;
      exact.forEach(g => { if (g !== hero) dayOf(g.day).games.push(g); });
      if (hero && !hero.day) {
        const drop = list => { const at = list.indexOf(hero); if (at >= 0) list.splice(at, 1); };
        periods.forEach(drop); months.forEach(m => drop(m.vague)); drop(undated);
      }
      birthdays.forEach(b => dayOf(calNextBirthday(b)).birthdays.push(b));
      meetups.forEach(m => dayOf(calDayKey(new Date(m.startsAt))).meetups.push(m));
      months.forEach((m, key) => { if (!m.days.size && !m.vague.length) months.delete(key); });
      periods.forEach((list, key) => { if (!list.length) periods.delete(key); });

      // Месяц, потом квартал, который им кончается, потом год
      const line = [
        ...[...months].map(([key, m]) => ({ sort: `${key}-0`, type: 'month', key, ...m, days: [...m.days].sort((a, b) => a[0].localeCompare(b[0])) })),
        ...[...periods].map(([key, list]) => {
          const kind = key.includes('Q') ? 'quarter' : 'year';
          return { sort: `${calPeriodEnd({ kind, period: key })}-${kind === 'year' ? 2 : 1}`, type: kind, key, games: list };
        })
      ].sort((a, b) => a.sort.localeCompare(b.sort));

      // Что стоит на каждом дне: для сетки месяца
      const marks = new Map();
      const mark = (day, kind, name, target) => {
        if (!marks.has(day)) marks.set(day, { games: [], birthdays: [], meetups: [], target });
        marks.get(day)[kind].push(name);
      };
      if (hero && hero.day) mark(hero.day, 'games', hero.title, 'cal-hero');
      line.forEach(g => (g.days || []).forEach(([day, d]) => {
        d.games.forEach(x => mark(day, 'games', x.title, `cal-d-${day}`));
        d.birthdays.forEach(x => mark(day, 'birthdays', x.userId, `cal-d-${day}`));
        d.meetups.forEach(x => mark(day, 'meetups', x.title, `cal-d-${day}`));
      }));
      late.forEach(g => mark(g.day, 'games', g.title, 'cal-late'));
      out.forEach(g => { if (g.day) mark(g.day, 'games', g.title, 'cal-out'); });

      return { hero, line, late, undated, out, marks };
    }
