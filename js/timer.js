    // ---------- KITCHEN TIMER & AUDIO CHIME ----------
    function playChime() {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        [523.25, 659.25, 783.99].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.15, ctx.currentTime + i * 0.16);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.16 + 0.5);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + i * 0.16);
          osc.stop(ctx.currentTime + i * 0.16 + 0.5);
        });
      } catch (e) {
        // Audio blocked or unsupported
      }
    }

    function tickTimer() {
      if (!state.timerRunning) return;
      state.timerSecondsLeft = Math.max(0, Math.ceil((state.timerDeadline - Date.now()) / 1000));
      updateTimerDisplay();
      if (state.timerSecondsLeft === 0) {
        clearInterval(state.timerInterval);
        state.timerRunning = false;
        document.getElementById('btn-timer-toggle').textContent = 'Done';
        playChime();
        showToast('Timer finished: ' + document.getElementById('timer-label').textContent + '!');
      }
    }

    function startTimer(seconds, label = 'Kitchen Timer') {
      clearInterval(state.timerInterval);
      state.timerSecondsLeft = seconds;
      state.timerInitialSeconds = seconds;
      state.timerDeadline = Date.now() + seconds * 1000;
      state.timerRunning = true;
      document.getElementById('timer-label').textContent = label;
      document.getElementById('timer-widget').classList.remove('hidden');
      document.getElementById('btn-timer-toggle').textContent = 'Pause';
      updateTimerDisplay();
      state.timerInterval = setInterval(tickTimer, 250);
    }

    function updateTimerDisplay() {
      const s = Math.max(0, state.timerSecondsLeft);
      const mins = Math.floor(s / 60);
      const secs = s % 60;
      document.getElementById('timer-display').textContent =
        `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    // ---------- WAKE LOCK ----------
    async function toggleWakeLock() {
      const label = document.getElementById('wake-lock-label');
      if (state.wakeLock) {
        try { await state.wakeLock.release(); } catch (e) {}
        state.wakeLock = null;
        label.textContent = 'Keep Screen On';
        showToast('Screen sleep restored.');
        return;
      }
      if ('wakeLock' in navigator) {
        try {
          state.wakeLock = await navigator.wakeLock.request('screen');
          label.textContent = 'Screen On ✓';
          showToast('Screen will stay awake while cooking.');
        } catch (e) {
          showToast('Wake Lock not permitted in this preview.');
        }
      } else {
        showToast('Wake Lock not supported on this browser.');
      }
    }

