    let lockedScrollY = 0;
    let isScrollLocked = false;

    let modalCloseTimer = null;

    function openModal() {
      clearTimeout(modalCloseTimer);
      const modal = document.getElementById('review-modal');
      const panel = modal.firstElementChild;
      modal.classList.remove('hidden', 'anim-modal-bg-out');
      if (panel) panel.classList.remove('anim-modal-panel-out');
      if (!isScrollLocked) {
        lockedScrollY = window.scrollY || window.pageYOffset || 0;
        isScrollLocked = true;
        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
        document.body.style.position = 'fixed';
        document.body.style.top = `-${lockedScrollY}px`;
        document.body.style.left = '0';
        document.body.style.right = '0';
        document.body.style.width = '100%';
      }
    }

    function closeModal() {
      const modal = document.getElementById('review-modal');
      if (modal.classList.contains('hidden')) return;
      const panel = modal.firstElementChild;
      modal.classList.add('anim-modal-bg-out');
      if (panel) panel.classList.add('anim-modal-panel-out');
      clearTimeout(modalCloseTimer);
      modalCloseTimer = setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('anim-modal-bg-out');
        if (panel) panel.classList.remove('anim-modal-panel-out');
        if (isScrollLocked) {
          isScrollLocked = false;
          document.documentElement.style.overflow = '';
          document.body.style.overflow = '';
          document.body.style.position = '';
          document.body.style.top = '';
          document.body.style.left = '';
          document.body.style.right = '';
          document.body.style.width = '';
          window.scrollTo(0, lockedScrollY);
        }
      }, 160);
    }

    function showToast(msg) {
      const box = document.getElementById('toast-container');
      const el = document.createElement('div');
      el.className = 'toast glass anim-popover';
      el.innerHTML = `<span>${esc(msg)}</span>`;
      box.appendChild(el);
      setTimeout(() => {
        el.classList.add('toast-out');
        setTimeout(() => el.remove(), 170);
      }, 2400);
    }

    function hideBootLoader() {
      const el = document.getElementById('boot-loader');
      if (!el || el.classList.contains('hidden')) return;
      el.classList.add('boot-loader-out');
      setTimeout(() => {
        el.classList.add('hidden');
        const ring = el.querySelector('.boot-ring-smooth');
        if (ring) ring.style.animation = 'none';
      }, 260);
    }

    // Пока открыто окно, страница под ним не ловит фокус. После закрытия фокус возвращается на место.
    const CAL_WINDOWS = ['cal-add-modal', 'cal-date-modal', 'cal-bday-modal', 'cal-meet-modal'];
    (function guardWindows() {
      const outer = ['review-modal', 'admin-modal', 'meta-modal', 'logout-modal', ...CAL_WINDOWS].map(id => document.getElementById(id));
      const game = document.getElementById('game-modal');
      const under = [...document.querySelectorAll('#app-shell > header, #app-shell > main, #mobile-bottom-nav, #notif-panel')];
      const isOpen = el => !el.classList.contains('hidden');
      const stack = []; // открытые окна и то, что было в фокусе перед каждым

      function sync() {
        const outerOpen = outer.some(isOpen);
        under.forEach(el => { el.inert = outerOpen || isOpen(game); });
        game.inert = outerOpen;
        [game, ...outer].forEach(el => {
          const at = stack.findIndex(x => x.el === el);
          if (isOpen(el) && at < 0) {
            stack.push({ el, back: lastFocus });
            const panel = el.firstElementChild;
            if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
          } else if (!isOpen(el) && at >= 0) {
            const [{ back }] = stack.splice(at, 1);
            if (back && back.isConnected && back.offsetParent) back.focus({ preventScroll: true });
          }
        });
      }

      let lastFocus = null;
      document.addEventListener('focusin', e => {
        // Окно само ставит фокус в поле раньше, чем попадает в stack: возвращать надо не туда
        const win = e.target.closest('.scrim');
        if (!win || stack.some(x => x.el === win)) lastFocus = e.target;
      });
      const watch = new MutationObserver(sync);
      [game, ...outer].forEach(el => watch.observe(el, { attributes: true, attributeFilter: ['class'] }));

      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || !stack.length) return;
        const { el } = stack[stack.length - 1];
        if (el.id === 'meta-modal') closeMetaModal();
        else if (el.id === 'game-modal') closeGameWindow();
        else if (el.id !== 'review-modal') el.classList.add('hidden');
      });
    })();

    // Тень под верхним меню появляется, только когда страница прокручена
    (function setupHeaderShadow() {
      const mark = () => { if (!isScrollLocked) document.documentElement.classList.toggle('scrolled', window.scrollY > 16); };
      window.addEventListener('scroll', mark, { passive: true });
      mark();
    })();
