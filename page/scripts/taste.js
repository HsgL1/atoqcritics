    // ==================== TASTE MATCH ====================
    const TASTE_MIN_COMMON = 3;
    let tasteOpen = true;

    const reviewGameKey = r => r.appId > 0 ? `steam_${r.appId}` : `custom_${String(r.gameTitle || '').trim().toLowerCase()}`;
    const average = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
    const pluralRu = (n, one, few, many) => {
      const d = Math.abs(n) % 100, u = d % 10;
      if (d > 10 && d < 20) return many;
      return u === 1 ? one : (u >= 2 && u <= 4 ? few : many);
    };
    
    // Two people match by 100% when they give their common games equal scores;
    // every point of the average difference takes 2% away.
    function compareTaste(meId, otherId, source = reviews) {
      const mine = new Map(source.filter(r => r.userId === meId).map(r => [reviewGameKey(r), r]));
      const pairs = source
        .filter(r => r.userId === otherId && mine.has(reviewGameKey(r)))
        .map(r => {
          const m = mine.get(reviewGameKey(r));
          return { mine: m, other: r, diff: Math.abs(m.total - r.total) };
        });
      const pct = pairs.length ? Math.max(0, Math.round(100 - 2 * average(pairs.map(p => p.diff)))) : 0;
      const criteria = CRITERIA.map(c => {
        const both = pairs.filter(p => !(c.key === 'narrative' && (p.mine.noNarrative || p.other.noNarrative)));
        const on20 = r => Number(r.scores[c.key] || 0) * (r.noNarrative ? 20 / 25 : 1);
        return { ...c, count: both.length, mine: average(both.map(p => on20(p.mine))), other: average(both.map(p => on20(p.other))) };
      }).filter(c => c.count);
      return { pairs, pct, enough: pairs.length >= TASTE_MIN_COMMON, criteria };
    }

    function tasteLabel(pct) {
      return pct >= 90 ? 'Почти один вкус' : pct >= 80 ? 'Очень похожие вкусы' : pct >= 65 ? 'Во многом сходитесь' : pct >= 45 ? 'Есть о чём поспорить' : 'Совсем разные вкусы';
    }

    // Одна общая игра: твой балл и балл друга
    function renderTastePair(p, name) {
      const side = (who, total) => `<span class="p-side"><span class="label-sm muted">${who}</span>${scoreTag(total)}</span>`;
      return `<li class="p-pair">${headerImg(p.other.appId, p.other.gameTitle, p.other.gameImg)}<span class="title">${esc(p.other.gameTitle)}</span>${side('Ты', p.mine.total)}${side(name, p.other.total)}</li>`;
    }

    const oneDigit = v => v.toFixed(1).replace('.', ',');

    function renderTasteWithOther(u) {
      const t = compareTaste(currentUser.steam_id, u.steam_id);
      const name = esc(u.name);
      if (!t.enough) {
        const need = TASTE_MIN_COMMON - t.pairs.length;
        return `<h2 class="h-md">Совпадение вкусов появится, когда вы оба оцените ещё ${need} ${pluralRu(need, 'общую игру', 'общие игры', 'общих игр')}</h2>`;
      }
      const byDiff = [...t.pairs].sort((a, b) => a.diff - b.diff || b.other.total - a.other.total);
      const agreed = byDiff.slice(0, 3);
      const argued = byDiff.slice(3).filter(p => p.diff > 0).reverse().slice(0, 3);
      const inMyLists = new Set(userGameLists.filter(x => x.userId === currentUser.steam_id)
        .map(x => reviewGameKey(x)));
      const advice = reviews
        .filter(r => r.userId === u.steam_id && r.total >= 85 && !hasUserReviewedGame(r.appId, r.gameTitle) && !inMyLists.has(reviewGameKey(r)))
        .sort((a, b) => b.total - a.total).slice(0, 3);
      const bar = v => `<span class="crit-line" aria-hidden="true"><span style="transform:scaleX(${Math.min(1, v / 20).toFixed(3)})"></span></span>`;
      const details = !tasteOpen ? '' : `
        <div class="p-vs-in">
          <div><h3 class="h-md">Сошлись</h3><ul>${agreed.map(p => renderTastePair(p, name)).join('')}</ul></div>
          ${argued.length ? `<div><h3 class="h-md">Разошлись</h3><ul>${argued.map(p => renderTastePair(p, name)).join('')}</ul></div>` : ''}
          <div>
            <h3 class="h-md">Кто за что ставит</h3>
            <p class="label muted">Средний балл по критериям, из 20</p>
            <dl class="p-crit">
              ${t.criteria.map(c => `
                <div>
                  <dt class="label">${c.label}</dt>
                  <dd><span class="label-sm muted">Ты</span>${bar(c.mine)}<span class="label num">${oneDigit(c.mine)}</span></dd>
                  <dd class="p-crit-b"><span class="label-sm muted">${name}</span>${bar(c.other)}<span class="label num">${oneDigit(c.other)}</span></dd>
                </div>`).join('')}
            </dl>
          </div>
          ${advice.length ? `<div>
            <h3 class="h-md">Ставит высоко, а у тебя оценки нет</h3>
            <ul>${advice.map(r => `
              <li class="p-pair p-tip">${headerImg(r.appId, r.gameTitle, r.gameImg)}<span class="title">${esc(r.gameTitle)}</span>${scoreTag(r.total)}<button type="button" class="btn-2" data-taste-want="${esc(r.id)}" title="Добавить в «Хочу поиграть»">Хочу</button></li>`).join('')}</ul>
          </div>` : ''}
        </div>`;
      return `
        <div class="p-vs-top">
          <span class="p-vs-ava">${avatarImg(currentUser.avatar, 'avatar-xl')}${avatarImg(u.avatar, 'avatar-xl')}</span>
          <h2 class="h-lg">${tasteLabel(t.pct)}, <span class="num">${t.pct}%</span></h2>
          <p class="label soft num">${t.pairs.length} ${pluralRu(t.pairs.length, 'общая игра', 'общие игры', 'общих игр')}, средняя разница ${oneDigit(average(t.pairs.map(p => p.diff)))}</p>
        </div>
        ${details}
        <button type="button" data-taste-toggle="1" aria-expanded="${tasteOpen}" class="link">${tasteOpen ? 'Свернуть сравнение' : 'Сравнить подробно'}</button>`;
    }

    function tasteRanking(source = reviews) {
      return users
        .filter(u => u.steam_id !== currentUser.steam_id)
        .map(u => ({ u, t: compareTaste(currentUser.steam_id, u.steam_id, source) }))
        .filter(x => x.t.enough)
        .sort((a, b) => b.t.pct - a.t.pct || b.t.pairs.length - a.t.pairs.length);
    }

    function renderOwnTaste() {
      const rows = tasteRanking();
      if (!rows.length) return '';
      // Главный спор: общая игра, где ваши баллы разошлись сильнее всего
      const beef = rows.flatMap(({ u, t }) => t.pairs.map(p => ({ ...p, u }))).sort((a, b) => b.diff - a.diff)[0];
      const pal = ({ u, t }, i) => `
        <li class="p-pal go${i ? '' : ' p-pal-1'}">
          ${avatarImg(u.avatar, i ? '' : 'avatar-xl')}
          <p><b class="${i ? 'title' : 'h-lg'}">${esc(u.name)}</b><span class="label soft">${tasteLabel(t.pct)}, ${t.pairs.length} ${pluralRu(t.pairs.length, 'общая игра', 'общие игры', 'общих игр')}</span></p>
          <span class="${i ? 'h-md' : 'h-lg'} num">${t.pct}%</span>
          <button type="button" class="hit" data-open-profile="${esc(u.steam_id)}" aria-label="Профиль: ${esc(u.name)}"></button>
        </li>`;
      return `
        <section aria-labelledby="p-taste-h"><h2 class="h-lg" id="p-taste-h">С кем у тебя один вкус</h2><ul class="p-pals">${rows.map(pal).join('')}</ul></section>
        ${beef && beef.diff >= 10 ? `
        <section class="p-beef go" aria-labelledby="p-beef-h">
          <h2 class="h-md" id="p-beef-h">Главный спор: ${esc(beef.other.gameTitle)}</h2>
          <div class="p-beef-art">
            ${headerImg(beef.other.appId, beef.other.gameTitle, beef.other.gameImg, '', true)}
            <span class="p-duel p-duel-a">${avatarImg(currentUser.avatar)}${scoreTag(beef.mine.total, 'tag-lg')}</span>
            <span class="p-duel p-duel-b">${avatarImg(beef.u.avatar)}${scoreTag(beef.other.total, 'tag-lg')}</span>
          </div>
          <p class="label soft">Ты и ${esc(beef.u.name)}</p>
          <button type="button" class="hit" data-home-jump-game="${esc(beef.other.gameTitle)}" aria-label="Открыть в ленте: ${esc(beef.other.gameTitle)}"></button>
        </section>` : ''}`;
    }

    function renderTasteBlock(u) {
      const box = document.getElementById('profile-taste');
      const own = u.steam_id === currentUser.steam_id;
      const html = own ? renderOwnTaste() : renderTasteWithOther(u);
      box.innerHTML = html;
      box.className = `wrap ${own ? 'p-taste' : 'p-vs'}${html ? '' : ' hidden'}`;
    }
