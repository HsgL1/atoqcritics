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
      }, 190);
    }

    function showToast(msg) {
      const box = document.getElementById('toast-container');
      const el = document.createElement('div');
      el.className = 'liquid-glass-strong anim-card px-4 py-2.5 rounded-2xl text-xs sm:text-sm text-white border border-[#d9ff00]/35 flex items-center gap-2 pointer-events-auto';
      el.innerHTML = `<span class="w-2 h-2 rounded-full bg-[#d9ff00]"></span><span>${esc(msg)}</span>`;
      box.appendChild(el);
      setTimeout(() => {
        el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
        el.style.opacity = '0';
        el.style.transform = 'translateY(8px)';
        setTimeout(() => el.remove(), 260);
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
      }, 370);
    }
