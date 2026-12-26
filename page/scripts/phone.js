    let deferredInstallPrompt = null;
    const isStandalonePwa = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredInstallPrompt = e;
    });

    // True Telegram-style keyboard lift: lifts active input UP above keyboard and slides BACK DOWN when keyboard closes
    (function setupMobileKeyboardLift() {
      const root = document.documentElement;
      let baseViewportHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      let savedScrollBeforeKb = null;
      let kbWasOpen = false;

      function liftActiveField(el) {
        if (!el || !isTouchDevice()) return;
        if (el.closest('#review-modal') || el.closest('#meta-modal')) {
          setTimeout(() => {
            try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch {}
          }, 120);
          return;
        }
        const vvH = window.visualViewport ? window.visualViewport.height : window.innerHeight;
        const rect = el.getBoundingClientRect();
        // Keep the active input neatly ~28px above the top of the keyboard
        const desiredBottom = vvH - 28;
        if (rect.bottom > desiredBottom) {
          const delta = rect.bottom - desiredBottom;
          window.scrollBy({ top: delta, behavior: 'smooth' });
        }
      }

      function syncViewport() {
        const vv = window.visualViewport;
        const curH = vv ? vv.height : window.innerHeight;
        if (curH > baseViewportHeight) baseViewportHeight = curH;
        const kbFromWindow = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
        const kbFromBase = Math.max(0, Math.round(baseViewportHeight - curH));
        const kb = Math.max(kbFromWindow, kbFromBase);

        root.style.setProperty('--kb-height', `${kbFromWindow}px`);
        root.style.setProperty('--vv-height', `${Math.round(curH)}px`);

        const isOpenNow = kb > 110;
        document.body.classList.toggle('kb-open', isOpenNow);
        if (isOpenNow && !kbWasOpen) {
          kbWasOpen = true;
          const active = document.activeElement;
          if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
            setTimeout(() => liftActiveField(active), 70);
          }
        } else if (!isOpenNow && kbWasOpen) {
          kbWasOpen = false;
          if (savedScrollBeforeKb !== null && !isScrollLocked) {
            const targetY = savedScrollBeforeKb;
            savedScrollBeforeKb = null;
            window.scrollTo({ top: targetY, behavior: 'smooth' });
          }
        }
      }

      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncViewport);
        window.visualViewport.addEventListener('scroll', syncViewport);
      }
      window.addEventListener('resize', syncViewport);

      document.addEventListener('focusin', e => {
        if (!isTouchDevice()) return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
          if (savedScrollBeforeKb === null && !isScrollLocked) {
            savedScrollBeforeKb = window.scrollY || window.pageYOffset || 0;
          }
          setTimeout(() => {
            syncViewport();
            liftActiveField(e.target);
          }, 180);
        }
      });

      document.addEventListener('focusout', () => {
        setTimeout(() => {
          const active = document.activeElement;
          const stillTyping = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
          if (!stillTyping && savedScrollBeforeKb !== null && !isScrollLocked) {
            const targetY = savedScrollBeforeKb;
            savedScrollBeforeKb = null;
            kbWasOpen = false;
            window.scrollTo({ top: targetY, behavior: 'smooth' });
          }
          syncViewport();
        }, 160);
      });
    })();

        if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      });
    }
