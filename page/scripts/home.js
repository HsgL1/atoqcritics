    // Первая фраза обзора становится заголовком, остальное читается текстом
    const LEAD_HEAD_MAX = 90;
    function splitLead(text) {
      const t = String(text || '').trim();
      const m = t.match(/^[\s\S]*?[.!?…](?=\s|$)/);
      const head = m ? m[0] : t;
      if (head.length > LEAD_HEAD_MAX || head.includes('\n')) return { head: '', rest: t };
      return { head: head.replace(/\.$/, ''), rest: t.slice(head.length).trim() };
    }

    const proseHtml = text => String(text || '').trim().split(/\n{2,}/).filter(Boolean).map(p => `<p>${noOrphans(esc(p))}</p>`).join('');

    // Главный обзор первого экрана: самый свежий, где есть что почитать
    function pickLead() {
      const withText = [...reviews].filter(r => r.text && r.text.trim()).sort((a, b) => b.createdAt - a.createdAt);
      return withText.find(r => r.text.trim().length >= 60) || withText[0] || null;
    }

    function renderHomeLead(lead) {
      const box = document.getElementById('home-lead');
      if (!lead) {
        box.innerHTML = `
          <h1 class="display lead-head lead-none">Тут пока тихо</h1>
          <p class="prose lead-text lead-none">Здесь появится самый свежий обзор. Нажми «Новый обзор» и начни первым.</p>`;
        return;
      }
      const { head, rest } = splitLead(lead.text);
      const m = scoreMeta(lead.total);
      const hours = lead.currentHours || lead.hoursPlayed;
      box.innerHTML = `
        <h1 class="display lead-head${head ? '' : ' lead-game'}">${head ? `«${noOrphans(esc(head))}»` : esc(lead.gameTitle)}</h1>
        <div class="lead-by go">${avatarImg(lead.authorAvatar)}<p><b>${esc(lead.authorName)}</b>${hours ? `<span>${formatHours(hours)} в игре</span>` : ''}<time>${formatCommentTime(lead.createdAt)}</time></p><button type="button" class="hit" data-open-profile="${esc(lead.userId)}" aria-label="Профиль: ${esc(lead.authorName)}"></button></div>
        <div class="lead-text">
          ${rest ? `<div class="prose">${proseHtml(rest)}</div>` : ''}
          <div class="lead-acts">
            <div class="acts" data-card-actions="${esc(lead.id)}" data-compact="1">${renderCompactActions(lead)}</div>
            <button type="button" class="link" data-home-jump-game="${esc(lead.gameTitle)}">Открыть в ленте</button>
          </div>
        </div>
        <figure class="lead-fig">
          <div class="lead-art"><span class="film" aria-hidden="true"></span>${posterImg(lead.appId, lead.gameTitle, lead.gameImg, '', '400px')}</div>
          <figcaption>${scoreTag(lead.total, 'tag-lg')}<div><p class="h-md">${head ? esc(lead.gameTitle) : m.l}</p>${head ? `<p class="title soft">${m.l}</p>` : ''}</div></figcaption>
        </figure>`;
    }

    // Короткие фразы других людей: по одной от каждого, до четырёх
    function renderHomeSays(lead) {
      const box = document.getElementById('home-says');
      const byUser = new Map();
      [...reviews].sort((a, b) => b.createdAt - a.createdAt).forEach(r => {
        const text = (r.text || '').trim();
        if (!text || text.length > 140 || (lead && (r.userId === lead.userId || r.id === lead.id)) || byUser.has(r.userId)) return;
        byUser.set(r.userId, { ...r, text });
      });
      const says = [...byUser.values()].slice(0, 4).sort((a, b) => b.comments.length - a.comments.length);
      box.classList.toggle('hidden', !says.length);
      if (!says.length) { box.innerHTML = ''; return; }
      const size = (t, i) => (i === 0 ? (t.length <= 80 ? 'h-lg' : 'h-md') : (i < 3 && t.length <= 90 ? 'h-md' : 'title'));
      box.innerHTML = `
        <h2 class="h-md quiet" id="says-h">Другие сказали короче</h2>
        <div class="says-art">${headerImg(says[0].appId, says[0].gameTitle, says[0].gameImg, '', true)}</div>
        ${says.map((r, i) => `
          <figure class="say go say-${i + 1}">
            <blockquote class="${size(r.text, i)}">${noOrphans(esc(r.text))}</blockquote>
            <figcaption>${scoreTag(r.total)}<span class="label by">${esc(r.authorName)} про ${esc(r.gameTitle)}</span></figcaption>
            <button type="button" class="hit" data-home-jump-game="${esc(r.gameTitle)}" aria-label="Открыть в ленте: ${esc(r.gameTitle)}"></button>
          </figure>`).join('')}`;
    }

    function renderHomeStats() {
      // Group reviews by unique game (Steam appId or custom lowercase title)
      const gameMap = new Map();
      reviews.forEach(r => {
        const key = r.appId > 0 ? `steam_${r.appId}` : `custom_${(r.gameTitle || '').trim().toLowerCase()}`;
        if (!gameMap.has(key)) {
          gameMap.set(key, {
            key,
            appId: r.appId,
            title: r.gameTitle,
            img: r.gameImg,
            scores: [],
            authors: []
          });
        }
        const entry = gameMap.get(key);
        entry.scores.push(Number(r.total) || 0);
        entry.authors.push(r.authorName);
        if (!entry.img && r.gameImg) entry.img = r.gameImg;
      });

      const uniqueGames = Array.from(gameMap.values()).map(g => ({
        ...g,
        avg: Math.round(g.scores.reduce((a, b) => a + b, 0) / g.scores.length),
        count: g.scores.length
      }));

      const totalReviews = reviews.length;
      const totalUniqueGames = uniqueGames.length;
      const globalAvg = totalUniqueGames
        ? Math.round(uniqueGames.reduce((a, g) => a + g.avg, 0) / totalUniqueGames)
        : 0;

      const lead = pickLead();
      renderHomeLead(lead);
      renderHomeSays(lead);
      document.getElementById('view-home').classList.toggle('home-empty', !totalReviews);

      // 1) Игры по категориям одной фразой, каждая категория открывает каталог
      const cats = [
        { key: 'master', label: 'Шедевр', words: ['шедевр', 'шедевра', 'шедевров'], range: 'от 90 до 100', count: uniqueGames.filter(g => g.avg >= 90).length },
        { key: 'great', label: 'Отлично', words: ['отличная', 'отличные', 'отличных'], range: 'от 75 до 89', count: uniqueGames.filter(g => g.avg >= 75 && g.avg < 90).length },
        { key: 'ok', label: 'Неплохо', words: ['неплохая', 'неплохие', 'неплохих'], range: 'от 55 до 74', count: uniqueGames.filter(g => g.avg >= 55 && g.avg < 75).length },
        { key: 'weak', label: 'Слабо', words: ['слабая', 'слабые', 'слабых'], range: 'от 0 до 54', count: uniqueGames.filter(g => g.avg < 55).length }
      ];
      const shown = cats.filter(c => c.count > 0);

      document.getElementById('home-dist-subtitle').textContent = totalUniqueGames
        ? `${totalUniqueGames} ${pluralRu(totalUniqueGames, 'игра', 'игры', 'игр')} на всех:`
        : 'Игры по категориям появятся после первых оценок';

      document.getElementById('home-category-grid').innerHTML = shown.map((c, i) => {
        const pct = Math.round((c.count / totalUniqueGames) * 100);
        return `<span class="split-p">${i && i === shown.length - 1 ? 'и ' : ''}<button type="button" class="split-w split-${c.key}" data-jump-games-cat="${c.key}" title="${c.label}, ${c.range}: ${pct}% игр">${c.count} ${pluralRu(c.count, ...c.words)}</button>${i < shown.length - 2 ? ',' : ''}</span>`;
      }).join(' ');

      const stackedEl = document.getElementById('home-stacked-bar');
      stackedEl.innerHTML = shown.map(c => `<button type="button" data-jump-games-cat="${c.key}" aria-label="${c.label}: ${c.count}, открыть в каталоге" class="strip-p split-${c.key}" style="flex-grow:${c.count}"></button>`).join('');

      // 2) Цифры сайта одной строкой
      document.getElementById('home-kpi-row').innerHTML = [
        `${totalReviews} ${pluralRu(totalReviews, 'обзор', 'обзора', 'обзоров')}`,
        totalReviews ? `средняя оценка игры ${globalAvg}` : '',
        `гиен на сайте ${users.length}`
      ].filter(Boolean).map(t => `<span>${t}</span>`).join('');

      // 3) Лучшие и худшие игры сайта
      function renderSiteGameRow(g, cls) {
        const who = g.count === 1 ? `Оценка от ${esc(g.authors[0])}` : `${g.count} ${pluralRu(g.count, 'оценка', 'оценки', 'оценок')}`;
        return `<li class="go" title="${who}"><span class="pick ${cls}">${esc(g.title)}</span> ${scoreTag(g.avg)}<button type="button" class="hit" data-home-jump-game="${esc(g.title)}" aria-label="Открыть в ленте: ${esc(g.title)}"></button></li>`;
      }

      const bestGames = [...uniqueGames].sort((a, b) => b.avg - a.avg || b.count - a.count).slice(0, 5);
      const worstGames = [...uniqueGames].sort((a, b) => a.avg - b.avg || b.count - a.count).slice(0, 5);

      document.getElementById('home-top-best').innerHTML = bestGames.length
        ? bestGames.map((g, i) => renderSiteGameRow(g, i === 0 ? 'h-lg' : i < 3 ? 'h-md' : 'title')).join('')
        : '<li class="soft">Пока нет оценённых игр</li>';

      document.getElementById('home-top-worst').innerHTML = worstGames.length
        ? `<li class="worst-art" aria-hidden="true">${headerImg(worstGames[0].appId, worstGames[0].title, worstGames[0].img, '', true)}</li>` + worstGames.map(g => renderSiteGameRow(g, 'title')).join('')
        : '<li class="soft">Пока нет оценённых игр</li>';

      // 4) Кто сколько пишет: линия над человеком тем длиннее, чем больше обзоров
      const userStats = users.map(u => {
        const uRevs = reviews.filter(r => r.userId === u.steam_id);
        const avg = uRevs.length ? Math.round(uRevs.reduce((a, b) => a + (Number(b.total) || 0), 0) / uRevs.length) : null;
        return { ...u, reviewCount: uRevs.length, avg };
      }).sort((a, b) => b.reviewCount - a.reviewCount);

      const maxReviews = Math.max(1, ...userStats.map(u => u.reviewCount));
      const list = document.getElementById('home-active-users');
      // Одна линия на всех выглядит честно, только пока людей мало и никто не отстал слишком сильно
      const oneLine = userStats.length <= 6 && userStats.every(u => u.reviewCount >= maxReviews * 0.3);
      list.classList.toggle('who-many', !oneLine);
      list.innerHTML = userStats.length
        ? userStats.map(u => `
            <li class="go" style="--n:${u.reviewCount};--w:${(u.reviewCount / maxReviews).toFixed(3)}">
              ${avatarImg(u.avatar)}
              <p><b>${esc(u.name)}</b><span>${u.reviewCount ? `${u.reviewCount} ${pluralRu(u.reviewCount, 'обзор', 'обзора', 'обзоров')}, в среднем ${u.avg}` : 'пока без оценок'}</span></p>
              <button type="button" class="hit" data-open-profile="${esc(u.steam_id)}" aria-label="Профиль: ${esc(u.name)}"></button>
            </li>`).join('')
        : '<li class="soft">Пока никого</li>';
    }
