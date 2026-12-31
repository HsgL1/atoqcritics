    const esc = s => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    function formatCommentTime(ts) {
      if (!ts) return '';
      const diffSec = Math.floor((Date.now() - Number(ts)) / 1000);
      if (diffSec < 45) return 'только что';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin} мин назад`;
      const diffH = Math.floor(diffMin / 60);
      if (diffH < 24) return `${diffH} ч назад`;
      return new Date(Number(ts)).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    }
    // Слово и токен цвета для балла. Пороги: 90, 75, 55.
    const scoreMeta = s => s >= 90
      ? { key: 'master', l: 'Шедевр', c: 'var(--score-master)' }
      : s >= 75
        ? { key: 'great', l: 'Отлично', c: 'var(--score-great)' }
        : s >= 55
          ? { key: 'ok', l: 'Неплохо', c: 'var(--score-ok)' }
          : { key: 'weak', l: 'Слабо', c: 'var(--score-weak)' };

    const TAG_SHAPE = '<svg class="tag-shape" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><path d="M9 0H91C91 5 93 8 95.500 12C101 21 101 39 95.500 48C93 52 91 55 91 60H9C9 55 7 52 4.500 48C-1 39-1 21 4.500 12C7 8 9 5 9 0Z"/></svg>';

    // Ценник с баллом. extra: 'tag-lg' для крупного, 'slap' для прилёта.
    function scoreTag(score, extra = '') {
      const m = scoreMeta(score);
      return `<span class="tag tag-${m.key} ${extra}">${TAG_SHAPE}<span class="tag-num">${score}</span><span class="sr">из 100, ${m.l}</span></span>`;
    }

    // Доля заполнения полоски критерия, от 0 до 1. Цвет у всех пяти один, его задаёт стиль .crit-line.
    function criterionFill(score, maxVal = 20) {
      return Math.min(1, Math.max(0, (Number(score) || 0) / (maxVal || 20)));
    }

    // Список критериев: подпись, балл и тонкая полоска. rows: [{ label, val, max }]
    function renderCriteria(rows) {
      return `<dl class="crit">${rows.map(r => `<div class="crit-row"><dt>${r.label}</dt><dd><span class="crit-val">${r.val}<span class="sr"> из ${r.max}</span></span><span class="crit-line" aria-hidden="true"><span style="transform:scaleX(${criterionFill(r.val, r.max).toFixed(3)})"></span></span></dd></div>`).join('')}</dl>`;
    }

    const formatHours = v => `${(Number(v) >= 100 ? Math.round(Number(v)) : Math.round(Number(v) * 10) / 10).toLocaleString('ru-RU')} ч`;

    // Короткие предлоги не остаются в конце строки. Вызывать после esc().
    const noOrphans = html => html.replace(/(^|[\s«])([а-яё]{1,2}) /gi, '$1$2\u00a0');

    // Включает или выключает кнопку-переключатель: класс для вида, aria для скринридера.
    function markOn(el, on, attr = 'aria-pressed') {
      if (!el) return;
      el.classList.toggle('is-on', on);
      if (attr === 'aria-current') {
        if (on) el.setAttribute(attr, 'page');
        else el.removeAttribute(attr);
      } else el.setAttribute(attr, String(on));
    }

    // Список, который лежит наготове: окно открывается с ним сразу. Устаревший тоже показывается сразу,
    // а новый загрузится к следующему разу, чтобы строки не прыгали под пальцем.
    function readyList(load, maxAgeMs = 10 * 60 * 1000) {
      let data = null, at = 0, loading = null;
      const refresh = () => (loading ||= load()
        .then(d => { data = d; at = Date.now(); return d; })
        .finally(() => { loading = null; }));
      return {
        refresh,
        peek() {
          if (data && Date.now() - at > maxAgeMs) refresh().catch(() => {});
          return data;
        }
      };
    }

    function paintIcons() {
      if (window.lucide) lucide.createIcons();
    }

    // ===== ОБЛОЖКИ =====
    // Заглушка рисуется цветами из токенов: внутри картинки переменные CSS не работают.
    const cssToken = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

    function drawFallback(title, w, h, size, perLine) {
      const lines = [];
      String(title || 'Игра').trim().split(/\s+/).forEach(word => {
        const last = lines[lines.length - 1];
        if (last && (last + ' ' + word).length <= perLine) lines[lines.length - 1] = last + ' ' + word;
        else lines.push(word.slice(0, perLine));
      });
      const shown = lines.slice(0, 4);
      const x = Math.round(w * 0.1);
      const top = h * 0.88 - (shown.length - 1) * size * 1.2;
      const text = shown.map((l, i) => `<text x="${x}" y="${Math.round(top + i * size * 1.2)}">${esc(l)}</text>`).join('');
      const y = Math.round(h * 0.34);
      const crack = `M0 ${y + 26}L${w * 0.16} ${y + 15}L${w * 0.3} ${y + 19}L${w * 0.47} ${y + 4}L${w * 0.61} ${y + 9}L${w * 0.8} ${y - 9}L${w} ${y - 14}V${y - 7}L${w * 0.81} ${y}L${w * 0.6} ${y + 15}L${w * 0.46} ${y + 13}L${w * 0.31} ${y + 26}L${w * 0.15} ${y + 24}L0 ${y + 31}Z`;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${cssToken('--surface-raised')}"/><path d="${crack}" fill="${cssToken('--paper')}"/><g fill="${cssToken('--on-surface')}" font-family="Onest,system-ui,sans-serif" font-size="${size}" font-weight="600">${text}</g></svg>`;
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
    const makeFallbackCover = title => drawFallback(title, 460, 215, 26, 24);
    const makeVerticalFallbackPoster = title => drawFallback(title, 300, 450, 30, 14);

    // У своих игр без обложки в базе лежит заглушка, нарисованная ещё в старых цветах. Её рисуем заново.
    const realImg = img => (img && !/^data:image\/svg/.test(img) ? img : '');
    // Поиск Steam отдаёт картинку 231×87, в обзорах она мыльная. Обычную 460×215 берём рядом с ней,
    // а если у файлов игры зашифрованные папки, адрес знает только сервер.
    function sharpImg(appId, img) {
      const src = realImg(img);
      if (!(appId > 0) || !/\/capsule_(231x87|184x69|sm_120)/.test(src)) return src;
      return /\/[0-9a-f]{40}\//.test(src) ? `/api/steam/art/${appId}` : src.replace(/\/capsule_[^/]*$/, '/header.jpg');
    }
    const coverSrc = (appId, title, img) => sharpImg(appId, img) || (appId > 0 ? `/api/steam/cover/${appId}` : makeFallbackCover(title));

    // Широкая обложка 460×215. big: для крупных мест, просит у сервера картинку до 920×430,
    // а обычная остаётся запасной.
    function headerImg(appId, title, img, cls = '', big = false) {
      const usual = coverSrc(appId, title, img);
      const useBig = big && appId > 0;
      const src = useBig ? `/api/steam/art/${appId}` : usual;
      return `<img class="cover ${cls}" data-kind="header" src="${esc(src)}"${useBig ? ` data-usual="${esc(usual)}"` : ''} data-appid="${appId}" data-title="${esc(title)}" loading="lazy" decoding="async" onerror="handleCoverError(this)" alt="" width="460" height="215" />`;
    }

    // Высокая обложка 2:3
    // В файле library_600x900.jpg на деле 300×450, а в _2x 600×900. Браузер сам берёт нужный по ширине места и экрану.
    function posterImg(appId, title, img, cls = '', sizes = '170px') {
      const dir = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${Number(appId)}/library_600x900`;
      const src = appId > 0
        ? `${dir}.jpg`
        : (realImg(img) || makeVerticalFallbackPoster(title));
      const sharp = appId > 0 ? ` srcset="${dir}.jpg 300w, ${dir}_2x.jpg 600w" sizes="${sizes}"` : '';
      return `<img class="cover ${cls}" data-kind="poster"${sharp} src="${esc(src)}" draggable="false" data-appid="${appId}" data-title="${esc(title)}" data-header-img="${esc(sharpImg(appId, img))}" loading="lazy" decoding="async" onload="handlePosterLoad(this)" onerror="handlePosterError(this)" alt="" width="600" height="900" />`;
    }

    const avatarImg = (src, cls = '') => `<img class="avatar ${cls}" src="${esc(src || '/logo.jpg')}" alt="" width="40" height="40" loading="lazy" />`;

    window.handleCoverError = function(img) {
      if (img.dataset.usual) { const usual = img.dataset.usual; delete img.dataset.usual; img.src = usual; return; }
      const step = Number(img.dataset.fbStep || 0);
      const appId = Number(img.dataset.appid || 0);
      const title = img.dataset.title || img.alt || 'Игра';
      img.dataset.fbStep = String(step + 1);
      if (appId > 0) {
        if (step === 0) { img.src = `/api/steam/cover/${appId}`; return; }
        if (step === 1) { img.src = `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`; return; }
        if (step === 2) { img.src = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_616x353.jpg`; return; }
      }
      img.onerror = null;
      img.src = makeFallbackCover(title);
    };

    window.handlePosterError = function(img) {
      img.removeAttribute('srcset');
      const step = Number(img.dataset.fbStep || 0);
      const appId = Number(img.dataset.appid || 0);
      const headerFallback = img.dataset.headerImg || '';
      const title = img.dataset.title || img.alt || 'Игра';
      img.dataset.fbStep = String(step + 1);
      if (appId > 0) {
        if (step === 0) { img.src = `/api/steam/poster/${appId}`; return; }
        if (step === 1) { img.src = `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/library_600x900_2x.jpg`; return; }
        if (step === 2 && headerFallback) { img.src = headerFallback; return; }
        if (step === 3) { img.src = `/api/steam/cover/${appId}`; return; }
      }
      img.onerror = null;
      img.src = makeVerticalFallbackPoster(title);
    };

    // Если у игры нашлась только широкая картинка, она показывается целиком на ровной подложке.
    window.handlePosterLoad = function(img) {
      const isLandscape = img.naturalWidth > 0 && img.naturalHeight > 0 && (img.naturalWidth / img.naturalHeight) > 1.3;
      img.classList.toggle('is-wide', isLandscape);
    };

    // Дорожка ползунка: заполненная часть костью, остальное серым
    function sliderTrackBg(val, maxVal = 20) {
      const pct = Math.min(100, Math.max(0, (Number(val) / maxVal) * 100));
      return `linear-gradient(to right, var(--neutral) ${pct}%, var(--outline-strong) ${pct}%)`;
    }
