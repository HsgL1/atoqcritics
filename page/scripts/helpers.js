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
    const scoreMeta = s => s >= 90
      ? { l: 'Шедевр', c: '#d9ff00', bg: 'linear-gradient(135deg, #d9ff00 0%, #9ef01a 100%)', shadow: '0 8px 24px rgba(217,255,0,0.28)' }
      : s >= 75
        ? { l: 'Отлично', c: '#38e8b0', bg: 'linear-gradient(135deg, #5ce1e6 0%, #34d399 100%)', shadow: '0 8px 24px rgba(56,232,176,0.25)' }
        : s >= 55
          ? { l: 'Неплохо', c: '#fbbf24', bg: 'linear-gradient(135deg, #fde047 0%, #f59e0b 100%)', shadow: '0 8px 24px rgba(251,191,36,0.24)' }
          : { l: 'Слабо', c: '#fb7185', bg: 'linear-gradient(135deg, #fb7185 0%, #f43f5e 100%)', shadow: '0 8px 24px rgba(244,63,94,0.26)' };

    function criterionFill(score, maxVal = 20) {
      const pct = ((Number(score) || 0) / (maxVal || 20)) * 100;
      if (pct >= 84) return { bg: 'linear-gradient(90deg, rgba(163,230,53,0.34) 0%, rgba(132,204,22,0.48) 100%)', edge: 'rgba(217,255,0,0.75)' };
      if (pct >= 64) return { bg: 'linear-gradient(90deg, rgba(56,217,169,0.28) 0%, rgba(92,225,230,0.44) 100%)', edge: 'rgba(92,225,230,0.75)' };
      if (pct >= 44) return { bg: 'linear-gradient(90deg, rgba(251,191,36,0.26) 0%, rgba(245,158,11,0.42) 100%)', edge: 'rgba(251,191,36,0.75)' };
      return { bg: 'linear-gradient(90deg, rgba(251,113,133,0.28) 0%, rgba(244,63,94,0.44) 100%)', edge: 'rgba(251,113,133,0.75)' };
    }

    function makeFallbackCover(title) {
      const safe = String(title || 'GAME').slice(0, 26).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="215" viewBox="0 0 460 215"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#1b2838"/><stop offset="100%" stop-color="#0b1019"/></linearGradient></defs><rect width="460" height="215" fill="url(#g)"/><circle cx="390" cy="40" r="85" fill="#d9ff00" fill-opacity="0.12"/><circle cx="70" cy="180" r="95" fill="#66c0f4" fill-opacity="0.14"/><text x="230" y="106" fill="#eaf4ff" font-family="Inter,sans-serif" font-size="20" font-weight="800" text-anchor="middle">${safe}</text><text x="230" y="132" fill="#66c0f4" font-family="Inter,sans-serif" font-size="11" font-weight="600" letter-spacing="2" text-anchor="middle">ATOQCRITICS</text></svg>`;
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    window.handleCoverError = function(img) {
      const step = Number(img.dataset.fbStep || 0);
      const appId = Number(img.dataset.appid || 0);
      const title = img.alt || 'GAME';
      img.dataset.fbStep = String(step + 1);
      if (appId > 0) {
        if (step === 0) { img.src = `/api/steam/cover/${appId}`; return; }
        if (step === 1) { img.src = `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`; return; }
        if (step === 2) { img.src = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_616x353.jpg`; return; }
      }
      img.onerror = null;
      img.src = makeFallbackCover(title);
    };

    function makeVerticalFallbackPoster(title) {
      const safe = String(title || 'GAME').slice(0, 22).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#1b2838"/><stop offset="100%" stop-color="#090c12"/></linearGradient></defs><rect width="300" height="450" fill="url(#g)"/><circle cx="250" cy="60" r="85" fill="#d9ff00" fill-opacity="0.12"/><circle cx="50" cy="390" r="95" fill="#66c0f4" fill-opacity="0.15"/><text x="150" y="218" fill="#eaf4ff" font-family="Inter,sans-serif" font-size="18" font-weight="800" text-anchor="middle">${safe}</text><text x="150" y="246" fill="#66c0f4" font-family="Inter,sans-serif" font-size="10" font-weight="700" letter-spacing="2" text-anchor="middle">ATOQCRITICS</text></svg>`;
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    window.handlePosterError = function(img) {
      const step = Number(img.dataset.fbStep || 0);
      const appId = Number(img.dataset.appid || 0);
      const headerFallback = img.dataset.headerImg || '';
      const title = img.alt || 'GAME';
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

    window.handlePosterLoad = function(img) {
      const wrap = img.parentElement;
      if (!wrap) return;
      const oldBg = wrap.querySelector('.poster-ambient-bg');
      const isLandscape = img.naturalWidth > 0 && img.naturalHeight > 0 && (img.naturalWidth / img.naturalHeight) > 1.3;
      if (isLandscape) {
        img.classList.remove('object-cover', 'group-hover:scale-105');
        img.classList.add('object-contain', 'relative', 'z-[1]', 'p-1.5', 'drop-shadow-[0_6px_16px_rgba(0,0,0,0.75)]');
        if (!oldBg) {
          const bg = document.createElement('div');
          bg.className = 'poster-ambient-bg absolute inset-0 bg-center bg-cover scale-125 blur-xl opacity-55 pointer-events-none';
          bg.style.backgroundImage = `url("${img.currentSrc || img.src}")`;
          wrap.insertBefore(bg, img);
        } else {
          oldBg.style.backgroundImage = `url("${img.currentSrc || img.src}")`;
        }
      } else {
        if (oldBg) oldBg.remove();
        img.classList.remove('object-contain', 'relative', 'z-[1]', 'p-1.5', 'drop-shadow-[0_6px_16px_rgba(0,0,0,0.75)]');
        img.classList.add('object-cover', 'group-hover:scale-105');
      }
    };

    function sliderTrackBg(val, color, maxVal = 20) {
      const pct = Math.min(100, Math.max(0, (Number(val) / maxVal) * 100));
      return `linear-gradient(to right, ${color} 0%, ${color} ${pct}%, rgba(255,255,255,0.10) ${pct}%, rgba(255,255,255,0.10) 100%)`;
    }
