    // ===== 4-DIGIT PIN GATE LOGIC =====
    (function setupPinGate() {
      const inputs = Array.from(document.querySelectorAll('#pin-inputs-row input[data-pin-idx]'));
      const btn = document.getElementById('btn-verify-pin');
      const errBox = document.getElementById('pin-error-msg');
      const card = document.getElementById('pin-card');
      if (!inputs.length || !btn) return;

      async function submitPin() {
        const code = inputs.map(i => i.value.trim()).join('');
        if (!/^\d{4}$/.test(code)) {
          errBox.textContent = 'Нужны все 4 цифры';
          errBox.classList.remove('hidden');
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Проверяем…';
        errBox.classList.add('hidden');
        try {
          const r = await fetch('/api/access-code/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code })
          });
          const d = await r.json().catch(() => ({}));
          if (r.ok && d.ok) {
            window.location.reload();
            return;
          }
          errBox.textContent = d.error || 'Неверный код доступа';
          errBox.classList.remove('hidden');
          card.classList.remove('anim-pin-shake');
          void card.offsetWidth;
          card.classList.add('anim-pin-shake');
          inputs.forEach(i => { i.value = ''; });
          inputs[0].focus();
        } catch {
          errBox.textContent = 'Нет связи с сайтом. Попробуй ещё раз.';
          errBox.classList.remove('hidden');
        } finally {
          btn.disabled = false;
          btn.textContent = 'Войти';
        }
      }

      inputs.forEach((inp, idx) => {
        inp.addEventListener('input', () => {
          const digits = inp.value.replace(/\D/g, '');
          if (digits.length > 1) {
            digits.slice(0, 4).split('').forEach((ch, j) => {
              if (inputs[j]) inputs[j].value = ch;
            });
            inputs[Math.min(3, digits.length - 1)].focus();
            if (digits.length >= 4) submitPin();
            return;
          }
          inp.value = digits;
          if (digits && idx < 3) inputs[idx + 1].focus();
          if (inputs.every(i => /^\d$/.test(i.value))) submitPin();
        });
        inp.addEventListener('keydown', e => {
          if (e.key === 'Backspace' && !inp.value && idx > 0) {
            inputs[idx - 1].focus();
          } else if (e.key === 'Enter') {
            submitPin();
          }
        });
        inp.addEventListener('paste', e => {
          const txt = (e.clipboardData || window.clipboardData)?.getData('text') || '';
          const digits = txt.replace(/\D/g, '').slice(0, 4);
          if (digits) {
            e.preventDefault();
            digits.split('').forEach((ch, j) => { if (inputs[j]) inputs[j].value = ch; });
            inputs[Math.min(3, digits.length - 1)].focus();
            if (digits.length === 4) submitPin();
          }
        });
      });
      btn.onclick = submitPin;
    })();
