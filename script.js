(() => {
  /* =====================================================================
     CONFIG — Durations, Themes & Quality Scaling
     ===================================================================== */
  const IS_MOBILE = window.innerWidth < 768 || navigator.maxTouchPoints > 1;

  const WORLDS = [
    {
      id: 0,
      label: '01 GARDEN',
      duration: 21.0,
      grad1: 'rgba(255, 178, 92, 0.22)',
      grad2: 'rgba(188, 76, 62, 0.14)',
      border: 'rgba(255, 206, 138, 0.28)',
      accent: '#ffd394',
      glow: 'rgba(255, 211, 148, 0.62)'
    },
    {
      id: 1,
      label: '02 FIREWORKS',
      duration: 19.5,
      grad1: 'rgba(255, 114, 96, 0.22)',
      grad2: 'rgba(248, 188, 76, 0.16)',
      border: 'rgba(255, 184, 118, 0.30)',
      accent: '#ffd27f',
      glow: 'rgba(255, 210, 127, 0.68)'
    },
    {
      id: 2,
      label: '03 FROZEN LAKE',
      duration: 21.0,
      grad1: 'rgba(62, 232, 198, 0.20)',
      grad2: 'rgba(92, 142, 255, 0.16)',
      border: 'rgba(124, 240, 224, 0.30)',
      accent: '#82f6e2',
      glow: 'rgba(130, 246, 226, 0.64)'
    }
  ];

  const GARDEN_NIGHT_THEME = {
    grad1: 'rgba(232, 78, 142, 0.24)',
    grad2: 'rgba(72, 138, 255, 0.16)',
    border: 'rgba(248, 152, 198, 0.32)',
    accent: '#ff96c4',
    glow: 'rgba(255, 150, 196, 0.66)'
  };

  /* =====================================================================
     Math, Color & Deterministic Random Utilities
     ===================================================================== */
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) {
    const k = clamp((x - e0) / (e1 - e0), 0, 1);
    return k * k * (3 - 2 * k);
  }
  function createRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function hexToRGBA(hex, alpha) {
    const clean = String(hex).replace('#', '').trim();
    const full = clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.slice(0, 6);
    const n = parseInt(full, 16);
    if (!Number.isFinite(n)) return `rgba(255, 255, 255, ${alpha})`;
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  function init() {
    /* =====================================================================
       Safe DOM Lookups
       ===================================================================== */
    const missingIds = [];
    const $ = (id) => {
      const el = document.getElementById(id);
      if (!el) missingIds.push(id);
      return el;
    };

    const glCanvas = $('gl-canvas');
    const fwCanvas = $('fw-canvas');
    const fwCtx = fwCanvas ? fwCanvas.getContext('2d') : null;
    const veil = $('veil');
    const worldLabel = $('world-label');
    const tapHint = $('tap-hint');
    const tourFill = $('tour-progress-fill');
    const worldBtns = Array.from(document.querySelectorAll('.hud-btn[data-world]'));
    const btnTour = $('btn-tour');
    const btnPause = $('btn-pause');

    const player = $('player');
    const btnPlayAudio = $('btn-play-audio');
    const btnMute = $('btn-mute');
    const btnCollapse = $('btn-collapse');
    const btnExpand = $('btn-expand');
    const waveCanvas = $('wave-canvas');
    const miniWaveCanvas = $('mini-wave-canvas');
    const waveCtx = waveCanvas ? waveCanvas.getContext('2d') : null;
    const miniWaveCtx = miniWaveCanvas ? miniWaveCanvas.getContext('2d') : null;
    const timeReadout = $('time-readout');
    const progressHit = $('progress-hit');
    const progressFill = $('progress-fill');
    const audio = $('bg-audio');

    if (missingIds.length > 0) {
      console.warn('[scene] Missing expected element IDs in HTML:', missingIds.join(', '));
    }

    function reportError(msg, err) {
      console.error('[scene]', msg, err || '');
      if (tapHint) {
        tapHint.textContent = msg;
        tapHint.classList.add('is-visible');
      }
    }

    /* =====================================================================
       Global State
       ===================================================================== */
    const state = {
      world: 0,
      worldTime: 0,
      autoTour: true,
      paused: false,
      pendingWorld: null,
      veilAlpha: 0,
      audioPlaying: false,
      audioMuted: false,
      audioError: false,
      isScrubbing: false,
      hintDismissed: false,
      gardenNightThemeApplied: false,
      accentColor: WORLDS[0].accent,
      accentGlow: WORLDS[0].glow,
      lookX: 0,
      lookY: 0,
      targetLookX: 0,
      targetLookY: 0,
      pointerDown: false,
      lastPX: 0,
      lastPY: 0
    };

    let W = Math.max(1, window.innerWidth);
    let H = Math.max(1, window.innerHeight);
    let DPR = Math.min(window.devicePixelRatio || 1, 2);

    if (glCanvas) {
      const r = glCanvas.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) {
        glCanvas.style.position = 'fixed';
        glCanvas.style.inset = '0';
        glCanvas.style.width = '100%';
        glCanvas.style.height = '100%';
        glCanvas.style.display = 'block';
      }
    }

    /* =====================================================================
       Theme Switching & HUD
       ===================================================================== */
    function setThemeVars(t) {
      const root = document.documentElement.style;
      root.setProperty('--p-grad-1', t.grad1);
      root.setProperty('--p-grad-2', t.grad2);
      root.setProperty('--p-border', t.border);
      root.setProperty('--p-accent', t.accent);
      root.setProperty('--p-accent-glow', t.glow);
      state.accentColor = t.accent;
      state.accentGlow = t.glow;
    }

    function applyWorldTheme(idx) {
      const w = WORLDS[idx] || WORLDS[0];
      setThemeVars(w);
      state.gardenNightThemeApplied = false;
      if (worldLabel) worldLabel.textContent = w.label;
      worldBtns.forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.world) === idx);
      });
      if (glCanvas) {
        glCanvas.classList.toggle('is-active', idx !== 1);
        glCanvas.style.visibility = idx === 1 ? 'hidden' : 'visible';
      }
      if (fwCanvas) {
        fwCanvas.classList.toggle('is-active', idx === 1);
        fwCanvas.style.visibility = idx === 1 ? 'visible' : 'hidden';
      }
    }

    function switchWorld(idx) {
      if (idx === state.world && state.pendingWorld === null) return;
      state.pendingWorld = idx;
    }

    worldBtns.forEach((b) => {
      b.addEventListener('click', () => switchWorld(Number(b.dataset.world)));
    });

    if (btnTour) {
      btnTour.addEventListener('click', () => {
        state.autoTour = !state.autoTour;
        btnTour.classList.toggle('is-active', state.autoTour);
        btnTour.setAttribute('aria-pressed', String(state.autoTour));
      });
    }

    if (btnPause) {
      btnPause.addEventListener('click', () => {
        state.paused = !state.paused;
        btnPause.textContent = state.paused ? 'PLAY' : 'PAUSE';
        btnPause.classList.toggle('is-active', state.paused);
        btnPause.setAttribute('aria-pressed', String(state.paused));
      });
    }

    function onPointerMoveParallax(e) {
      if (e.pointerType === 'mouse' && !state.pointerDown) {
        state.targetLookX = clamp((e.clientX / W) * 2 - 1, -1, 1);
        state.targetLookY = clamp((e.clientY / H) * 2 - 1, -1, 1);
      } else if (state.pointerDown) {
        const dx = e.clientX - state.lastPX;
        const dy = e.clientY - state.lastPY;
        state.lastPX = e.clientX;
        state.lastPY = e.clientY;
        state.targetLookX = clamp(state.targetLookX + dx * 0.004, -1.2, 1.2);
        state.targetLookY = clamp(state.targetLookY + dy * 0.004, -1.0, 1.0);
      }
    }

    window.addEventListener('pointerdown', (e) => {
      if (e.target && e.target.closest && e.target.closest('.glass')) return;
      state.pointerDown = true;
      state.lastPX = e.clientX;
      state.lastPY = e.clientY;
      if (!state.audioPlaying && !state.hintDismissed) tryPlayAudio();
    });
    window.addEventListener('pointermove', onPointerMoveParallax);
    window.addEventListener('pointerup', () => { state.pointerDown = false; });
    window.addEventListener('pointercancel', () => { state.pointerDown = false; });

    /* =====================================================================
       Audio Player + Auto-Scroll + Adaptive Oscilloscope
       ===================================================================== */
    function formatTime(sec) {
      if (!Number.isFinite(sec) || sec < 0) return '--:--';
      const s = Math.floor(sec);
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }

    function syncAudioUI() {
      if (player) {
        player.classList.toggle('is-playing', state.audioPlaying);
        player.classList.toggle('is-muted', state.audioMuted);
      }
      if (!timeReadout) return;
      if (state.audioError || !audio) {
        timeReadout.textContent = 'NO AUDIO';
        return;
      }
      const cur = audio.currentTime || 0;
      const dur = audio.duration;
      const ok = Number.isFinite(dur) && dur > 0;
      timeReadout.textContent = `${formatTime(cur)} / ${ok ? formatTime(dur) : '--:--'}`;
      if (ok && !state.isScrubbing && progressFill && progressHit) {
        const pct = clamp((cur / dur) * 100, 0, 100);
        progressFill.style.width = `${pct}%`;
        progressHit.setAttribute('aria-valuenow', String(Math.round(pct)));
      }
    }

    function syncTrackScroll() {
      if (!player || player.classList.contains('is-collapsed')) return;
      const meta = document.querySelector('.track-meta');
      if (!meta || meta.clientWidth < 20) return;
      const maxW = meta.clientWidth;
      ['track-title', 'track-artist'].forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.remove('is-scrolling');
        el.style.removeProperty('--scroll-dist');
        el.style.removeProperty('--scroll-dur');
        const overflow = Math.ceil(el.scrollWidth - maxW);
        if (overflow > 4) {
          el.style.setProperty('--scroll-dist', `${overflow + 8}px`);
          el.style.setProperty('--scroll-dur', `${Math.max(8, overflow * 0.08 + 4).toFixed(1)}s`);
          el.classList.add('is-scrolling');
        }
      });
    }

    function dismissHint() {
      if (!state.hintDismissed) {
        state.hintDismissed = true;
        if (tapHint) tapHint.classList.remove('is-visible');
      }
    }

    async function tryPlayAudio() {
      if (!audio || state.audioError) return;
      try {
        await audio.play();
        state.audioPlaying = true;
        dismissHint();
        syncAudioUI();
      } catch {
        state.audioPlaying = false;
        syncAudioUI();
      }
    }

    if (tapHint) {
      tapHint.addEventListener('click', (e) => {
        e.stopPropagation();
        tryPlayAudio();
      });
    }
    if (btnPlayAudio) {
      btnPlayAudio.addEventListener('click', () => {
        if (!audio) return;
        if (state.audioPlaying) {
          audio.pause();
          state.audioPlaying = false;
          syncAudioUI();
        } else {
          tryPlayAudio();
        }
      });
    }
    if (btnMute) {
      btnMute.addEventListener('click', () => {
        state.audioMuted = !state.audioMuted;
        if (audio) audio.muted = state.audioMuted;
        syncAudioUI();
      });
    }
    if (btnCollapse && player) {
      btnCollapse.addEventListener('click', () => {
        player.classList.add('is-collapsed');
        setTimeout(resizeWaves, 320);
      });
    }
    if (btnExpand && player) {
      btnExpand.addEventListener('click', () => {
        player.classList.remove('is-collapsed');
        requestAnimationFrame(() => { resizeWaves(); syncTrackScroll(); });
        setTimeout(() => { resizeWaves(); syncTrackScroll(); }, 320);
      });
    }
    if (audio) {
      audio.addEventListener('play', () => { state.audioPlaying = true; dismissHint(); syncAudioUI(); });
      audio.addEventListener('pause', () => { state.audioPlaying = false; syncAudioUI(); });
      audio.addEventListener('loadedmetadata', syncAudioUI);
      audio.addEventListener('timeupdate', syncAudioUI);
      audio.addEventListener('error', () => { state.audioError = true; syncAudioUI(); });
    }

    function seekFromEvent(e) {
      if (!audio || !progressHit || !progressFill) return;
      const dur = audio.duration;
      if (!Number.isFinite(dur) || dur <= 0) return;
      const r = progressHit.getBoundingClientRect();
      if (r.width <= 0) return;
      const pct = clamp((e.clientX - r.left) / r.width, 0, 1);
      audio.currentTime = pct * dur;
      progressFill.style.width = `${pct * 100}%`;
      progressHit.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
      syncAudioUI();
    }

    if (progressHit) {
      progressHit.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        state.isScrubbing = true;
        seekFromEvent(e);
      });
    }
    window.addEventListener('pointermove', (e) => { if (state.isScrubbing) seekFromEvent(e); });
    window.addEventListener('pointerup', () => { state.isScrubbing = false; });
    window.addEventListener('pointercancel', () => { state.isScrubbing = false; });

    let waveSize = { w: 180, h: 26 };
    let miniWaveSize = { w: 28, h: 20 };
    let waveEnergy = 0;

    function resizeWaves() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (waveCanvas && waveCtx) {
        const r1 = waveCanvas.getBoundingClientRect();
        if (r1.width > 0 && r1.height > 0) {
          waveSize = { w: Math.round(r1.width), h: Math.round(r1.height) };
          waveCanvas.width = waveSize.w * dpr;
          waveCanvas.height = waveSize.h * dpr;
          waveCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }
      if (miniWaveCanvas && miniWaveCtx) {
        const r2 = miniWaveCanvas.getBoundingClientRect();
        if (r2.width > 0 && r2.height > 0) {
          miniWaveSize = { w: Math.round(r2.width), h: Math.round(r2.height) };
          miniWaveCanvas.width = miniWaveSize.w * dpr;
          miniWaveCanvas.height = miniWaveSize.h * dpr;
          miniWaveCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }
    }

    function drawWave(wCtx, w, h, t, energy, isMini) {
      if (!wCtx || w <= 0 || h <= 0) return;
      wCtx.clearRect(0, 0, w, h);
      const mid = h * 0.5;
      const amp = h * (isMini ? 0.35 : 0.42) * energy;
      wCtx.beginPath();
      for (let x = 0; x <= w; x += 1.5) {
        const n = x / w;
        const env = Math.pow(Math.sin(n * Math.PI), 2);
        const y = mid + (
          Math.sin(n * Math.PI * (isMini ? 5 : 12) - t * 4.2) * 0.64 +
          Math.sin(n * Math.PI * (isMini ? 9 : 21) + t * 6.0) * 0.30
        ) * amp * env;
        if (x === 0) wCtx.moveTo(x, y);
        else wCtx.lineTo(x, y);
      }
      wCtx.strokeStyle = energy > 0.05 ? state.accentColor : 'rgba(255,255,255,0.32)';
      wCtx.lineWidth = isMini ? 1.3 : 1.2;
      wCtx.shadowColor = energy > 0.05 ? state.accentGlow : 'transparent';
      wCtx.shadowBlur = energy > 0.05 ? 7 : 0;
      wCtx.stroke();
      wCtx.shadowBlur = 0;
    }

    /* =====================================================================
       Text & Parametric Heart Point Samplers
       ===================================================================== */
    function sampleScriptPoints(text, maxPxWidth, maxPxHeight, targetStep) {
      const off = document.createElement('canvas');
      const cw = Math.max(420, Math.round(maxPxWidth));
      const fontSize = Math.round(clamp(maxPxWidth / (text.length * 0.38), 64, maxPxHeight));
      const ch = Math.round(fontSize * 1.9);
      off.width = cw;
      off.height = ch;

      const oCtx = off.getContext('2d');
      oCtx.clearRect(0, 0, cw, ch);
      oCtx.fillStyle = '#fff';
      oCtx.textAlign = 'center';
      oCtx.textBaseline = 'middle';
      oCtx.font = `400 ${fontSize}px "Great Vibes", Georgia, cursive`;
      oCtx.fillText(text, cw * 0.5, ch * 0.52);

      const img = oCtx.getImageData(0, 0, cw, ch).data;
      const pts = [];
      for (let y = 0; y < ch; y += targetStep) {
        for (let x = 0; x < cw; x += targetStep) {
          if (img[(y * cw + x) * 4 + 3] > 120) {
            pts.push({
              x: x - cw * 0.5,
              y: y - ch * 0.52,
              nx: (x - cw * 0.5) / (cw * 0.5),
              ny: (ch * 0.52 - y) / (ch * 0.5)
            });
          }
        }
      }
      return { pts, width: cw, height: ch };
    }

    function generateHeartPoints(count, seed) {
      const rng = createRng(seed);
      const pts = [];
      for (let i = 0; i < count; i++) {
        const isEdge = i < count * 0.68;
        const a = isEdge
          ? (i / (count * 0.68)) * Math.PI * 2 + (rng() - 0.5) * 0.04
          : rng() * Math.PI * 2;
        const scale = isEdge ? 0.96 + rng() * 0.08 : Math.pow(rng(), 0.46) * 0.94;
        const hx = 16 * Math.pow(Math.sin(a), 3);
        const hy = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
        pts.push({
          nx: (hx / 17.5) * scale,
          ny: ((hy + 2.0) / 16.5) * scale,
          z: (rng() - 0.5) * (isEdge ? 0.35 : 0.72),
          edge: isEdge ? 1 : 0
        });
      }
      return pts;
    }

    /* =====================================================================
       High-Res Procedural Canvas Textures
       ===================================================================== */
    function makeGlowTexture(innerRGBA, midRGBA) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const gCtx = c.getContext('2d');
      const g = gCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0.0, innerRGBA);
      g.addColorStop(0.24, midRGBA);
      g.addColorStop(0.65, 'rgba(0,0,0,0.06)');
      g.addColorStop(1.0, 'rgba(0,0,0,0)');
      gCtx.fillStyle = g;
      gCtx.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    }

    function makePetalTexPair(dayStops, nightStops, veinColor, seed) {
      const rng = createRng(seed);
      function paint(stops, isNight) {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 256;
        const pCtx = c.getContext('2d');
        const grad = pCtx.createLinearGradient(0, 256, 0, 0);
        stops.forEach(([pos, col]) => grad.addColorStop(pos, col));
        pCtx.fillStyle = grad;
        pCtx.fillRect(0, 0, 256, 256);

        pCtx.lineWidth = isNight ? 1.4 : 1.05;
        pCtx.strokeStyle = isNight ? 'rgba(255,255,255,0.22)' : veinColor;
        for (let i = -14; i <= 14; i++) {
          pCtx.beginPath();
          pCtx.moveTo(128 + i * 2.5, 256);
          pCtx.bezierCurveTo(
            128 + i * 6.5, 178,
            128 + i * 12 + (rng() - 0.5) * 6, 86,
            128 + i * 15, 3
          );
          pCtx.stroke();
        }
        if (isNight) {
          const edge = pCtx.createLinearGradient(0, 0, 0, 86);
          edge.addColorStop(0, 'rgba(255,255,255,0.56)');
          edge.addColorStop(1, 'rgba(255,255,255,0)');
          pCtx.fillStyle = edge;
          pCtx.fillRect(0, 0, 256, 86);
        }
        for (let i = 0; i < 1400; i++) {
          const x = rng() * 256;
          const y = rng() * 256;
          pCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.038)';
          pCtx.fillRect(x, y, 1.4, 2.3);
        }
        return new THREE.CanvasTexture(c);
      }
      return { day: paint(dayStops, false), night: paint(nightStops, true) };
    }

    function makeFlowerAtlasPair() {
      const cols = 4;
      const rows = 2;
      const cell = 256;
      const dayC = document.createElement('canvas');
      const nightC = document.createElement('canvas');
      dayC.width = nightC.width = cols * cell;
      dayC.height = nightC.height = rows * cell;
      const dCtx = dayC.getContext('2d');
      const nCtx = nightC.getContext('2d');

      const specs = [
        { rings: 4, count: [6, 9, 12, 14], day: ['#c84c70', '#f69eb8', '#ffe4ee'], night: ['#4f0a28', '#ff2f80', '#ffd6f0'], core: '#f6d06b', nightCore: '#fff1a8' },
        { rings: 5, count: [6, 8, 11, 13, 15], day: ['#b63b22', '#f47848', '#ffc49e'], night: ['#3b0d14', '#ff5245', '#ffd89e'], core: '#ffdf88', nightCore: '#fff6c9' },
        { rings: 1, count: [9], day: ['#740828', '#d41d52', '#f86892'], night: ['#2b021a', '#ff1d6f', '#ffb3d6'], core: '#e9ad2d', nightCore: '#ffe66d', cosmos: true },
        { rings: 5, count: [7, 10, 14, 16, 18], day: ['#b03804', '#f6760c', '#ffc83a'], night: ['#401200', '#ff6d00', '#fff08a'], core: '#ffd447', nightCore: '#fff7c2', ruffle: true },
        { rings: 4, count: [5, 7, 10, 12], day: ['#38030e', '#a40e2c', '#e64262'], night: ['#26000e', '#ff1249', '#ff9db8'], core: '#630519', nightCore: '#ff8ea9' },
        { rings: 4, count: [5, 8, 10, 12], day: ['#af907e', '#e8d8ca', '#fffaf4'], night: ['#192d57', '#6da8ff', '#dcf7ff'], core: '#e3c08d', nightCore: '#ffffff' },
        { rings: 2, count: [10, 14], day: ['#342f88', '#6874dc', '#bac8ff'], night: ['#0c1c45', '#2196ff', '#a8f8ff'], core: '#ebe8ff', nightCore: '#ffffff', cosmos: true },
        { rings: 4, count: [8, 11, 14, 16], day: ['#542a76', '#a260cc', '#e8bcff'], night: ['#1e073d', '#a23dff', '#f1c2ff'], core: '#f2ca63', nightCore: '#fff2ab' }
      ];

      specs.forEach((sp, idx) => {
        const cx = (idx % cols) * cell + cell * 0.5;
        const cy = Math.floor(idx / cols) * cell + cell * 0.5;
        const rng = createRng(900 + idx * 71);

        function drawOne(gCtx, palette, coreCol, isNight) {
          gCtx.save();
          gCtx.translate(cx, cy);
          if (isNight) {
            const halo = gCtx.createRadialGradient(0, 0, 10, 0, 0, 120);
            halo.addColorStop(0, hexToRGBA(palette[1], 0.7));
            halo.addColorStop(0.55, hexToRGBA(palette[1], 0.22));
            halo.addColorStop(1, 'rgba(0,0,0,0)');
            gCtx.fillStyle = halo;
            gCtx.beginPath();
            gCtx.arc(0, 0, 120, 0, Math.PI * 2);
            gCtx.fill();
          }
          for (let r = sp.rings - 1; r >= 0; r--) {
            const frac = sp.rings === 1 ? 0.9 : r / (sp.rings - 1);
            const pCount = sp.count[r];
            const dist = sp.cosmos ? 48 : 16 + frac * 54;
            const pLen = sp.cosmos ? 58 : 26 + frac * 34;
            const pWid = sp.cosmos ? 26 : (sp.ruffle ? 17 : 26 + frac * 14);
            for (let i = 0; i < pCount; i++) {
              const ang = (i / pCount) * Math.PI * 2 + r * 0.42 + (rng() - 0.5) * 0.14;
              gCtx.save();
              gCtx.rotate(ang);
              const grad = gCtx.createLinearGradient(dist - pLen * 0.5, 0, dist + pLen * 0.5, 0);
              grad.addColorStop(0, palette[0]);
              grad.addColorStop(0.58, palette[1]);
              grad.addColorStop(1, palette[2]);
              gCtx.fillStyle = grad;
              gCtx.strokeStyle = isNight ? 'rgba(255,255,255,0.42)' : 'rgba(0,0,0,0.16)';
              gCtx.lineWidth = isNight ? 1.4 : 0.9;
              gCtx.beginPath();
              if (sp.cosmos) {
                gCtx.moveTo(8, 0);
                gCtx.quadraticCurveTo(dist, -pWid, dist + pLen * 0.85, -pWid * 0.48);
                gCtx.lineTo(dist + pLen * 0.72, 0);
                gCtx.lineTo(dist + pLen * 0.85, pWid * 0.48);
                gCtx.quadraticCurveTo(dist, pWid, 8, 0);
              } else {
                gCtx.ellipse(dist, 0, pLen * 0.58, pWid * 0.52, 0, 0, Math.PI * 2);
              }
              gCtx.fill();
              gCtx.stroke();
              gCtx.restore();
            }
          }
          const coreR = sp.cosmos ? 22 : 13;
          const cg = gCtx.createRadialGradient(0, 0, 2, 0, 0, coreR);
          cg.addColorStop(0, '#ffffff');
          cg.addColorStop(0.45, coreCol);
          cg.addColorStop(1, palette[0]);
          gCtx.fillStyle = cg;
          gCtx.beginPath();
          gCtx.arc(0, 0, coreR, 0, Math.PI * 2);
          gCtx.fill();
          for (let d = 0; d < 24; d++) {
            const a = rng() * Math.PI * 2;
            const rad = rng() * (coreR * 0.85);
            gCtx.fillStyle = isNight ? 'rgba(255,255,255,0.88)' : 'rgba(255,235,165,0.78)';
            gCtx.beginPath();
            gCtx.arc(Math.cos(a) * rad, Math.sin(a) * rad, 1.4 + rng() * 1.4, 0, Math.PI * 2);
            gCtx.fill();
          }
          gCtx.restore();
        }
        drawOne(dCtx, sp.day, sp.core, false);
        drawOne(nCtx, sp.night, sp.nightCore, true);
      });

      return { day: new THREE.CanvasTexture(dayC), night: new THREE.CanvasTexture(nightC) };
    }

    function makeIceCracksTexture(isDeepLayer) {
      const size = 1024;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const iCtx = c.getContext('2d');
      iCtx.clearRect(0, 0, size, size);
      const rng = createRng(isDeepLayer ? 4417 : 8821);

      function branch(x, y, ang, len, depth, width) {
        if (depth <= 0 || len < 14) return;
        const steps = Math.max(4, Math.round(len / 18));
        let cx = x;
        let cy = y;
        let curAng = ang;
        iCtx.beginPath();
        iCtx.moveTo(cx, cy);
        for (let s = 0; s < steps; s++) {
          curAng += (rng() - 0.5) * 0.36;
          cx += Math.cos(curAng) * (len / steps);
          cy += Math.sin(curAng) * (len / steps);
          iCtx.lineTo(cx, cy);
          if (depth > 1 && rng() < 0.3) {
            branch(
              cx, cy,
              curAng + (rng() > 0.5 ? 1 : -1) * (0.48 + rng() * 0.6),
              len * (0.38 + rng() * 0.25),
              depth - 1,
              width * 0.58
            );
          }
        }
        iCtx.strokeStyle = isDeepLayer
          ? `rgba(74, 158, 224, ${clamp(0.14 + width * 0.08, 0.1, 0.36)})`
          : `rgba(226, 248, 255, ${clamp(0.24 + width * 0.22, 0.16, 0.88)})`;
        iCtx.lineWidth = width;
        iCtx.lineCap = 'round';
        iCtx.stroke();
      }

      iCtx.shadowColor = isDeepLayer ? 'rgba(56,142,218,0.5)' : 'rgba(160,228,255,0.85)';
      iCtx.shadowBlur = isDeepLayer ? 12 : 4;

      const origins = isDeepLayer ? 16 : 22;
      for (let i = 0; i < origins; i++) {
        const ox = rng() * size;
        const oy = rng() * size;
        const rays = 2 + Math.floor(rng() * 3);
        for (let r = 0; r < rays; r++) {
          branch(ox, oy, rng() * Math.PI * 2, 130 + rng() * 260, 3, isDeepLayer ? 2.8 : 1.35);
        }
      }
      if (!isDeepLayer) {
        for (let b = 0; b < 95; b++) {
          const bx = rng() * size;
          const by = rng() * size;
          const br = 1.2 + rng() * 4.2;
          iCtx.fillStyle = `rgba(210, 240, 255, ${0.12 + rng() * 0.24})`;
          iCtx.beginPath();
          iCtx.arc(bx, by, br, 0, Math.PI * 2);
          iCtx.fill();
        }
      }

      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    }

    function makeSnowflakeTexture() {
      const s = 128;
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const fCtx = c.getContext('2d');
      fCtx.translate(s * 0.5, s * 0.5);
      const glow = fCtx.createRadialGradient(0, 0, 2, 0, 0, 58);
      glow.addColorStop(0, 'rgba(235, 252, 255, 0.92)');
      glow.addColorStop(0.26, 'rgba(155, 228, 255, 0.34)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      fCtx.fillStyle = glow;
      fCtx.beginPath();
      fCtx.arc(0, 0, 58, 0, Math.PI * 2);
      fCtx.fill();

      fCtx.strokeStyle = 'rgba(242, 252, 255, 0.96)';
      fCtx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        fCtx.save();
        fCtx.rotate((i / 6) * Math.PI * 2);
        fCtx.lineWidth = 2.4;
        fCtx.beginPath();
        fCtx.moveTo(0, 0);
        fCtx.lineTo(0, -48);
        fCtx.stroke();
        [18, 30, 40].forEach((y, idx) => {
          const len = 18 - idx * 4.5;
          fCtx.lineWidth = 1.8 - idx * 0.3;
          fCtx.beginPath();
          fCtx.moveTo(0, -y);
          fCtx.lineTo(-len * 0.72, -y - len * 0.65);
          fCtx.moveTo(0, -y);
          fCtx.lineTo(len * 0.72, -y - len * 0.65);
          fCtx.stroke();
        });
        fCtx.restore();
      }
      return new THREE.CanvasTexture(c);
    }

    function makeSmokeTexture() {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
      g.addColorStop(0, 'rgba(210, 225, 240, 0.48)');
      g.addColorStop(0.45, 'rgba(170, 194, 218, 0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    }

    /* =====================================================================
       Shared Three.js WebGL Renderer
       ===================================================================== */
    let renderer = null;
    if (typeof THREE === 'undefined') {
      reportError('THREE.JS FAILED TO LOAD — CHECK <SCRIPT> TAG / INTERNET');
    } else if (!glCanvas) {
      reportError('MISSING #gl-canvas ELEMENT IN INDEX.HTML');
    } else {
      try {
        renderer = new THREE.WebGLRenderer({
          canvas: glCanvas,
          antialias: !IS_MOBILE,
          alpha: false,
          powerPreference: 'high-performance'
        });
        renderer.setPixelRatio(DPR);
        renderer.setSize(W, H, false);
        glCanvas.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          reportError('WEBGL CONTEXT LOST');
        });
        glCanvas.addEventListener('webglcontextrestored', () => {
          if (tapHint && !state.hintDismissed) {
            tapHint.textContent = 'CLICK ANYWHERE TO START AUDIO';
          }
        });
      } catch (err) {
        renderer = null;
        reportError('WEBGL FAILED TO INITIALIZE — SEE CONSOLE', err);
      }
    }
    /* =====================================================================
       Shared 3D Petal & Geometry Merge Helpers
       ===================================================================== */
    function createCuppedPetalGeo(width, height, cup, curl, notch, pointed) {
      const uSeg = 8;
      const vSeg = 11;
      const pos = [];
      const uvs = [];
      const idx = [];
      for (let iy = 0; iy <= vSeg; iy++) {
        const v = iy / vSeg;
        let widthProfile;
        if (pointed) {
          widthProfile = Math.sin(Math.pow(v, 0.72) * Math.PI) * (1.0 - Math.pow(v, 3.8) * 0.85) + 0.05 * (1 - v);
        } else {
          widthProfile = Math.pow(Math.max(0, Math.sin(Math.pow(v, 0.68) * Math.PI)), 0.62) * 0.96 + 0.04 * (1 - v);
        }
        for (let ix = 0; ix <= uSeg; ix++) {
          const s = ix / uSeg;
          const u = s * 2 - 1;
          const x = u * (width * 0.5) * widthProfile;
          const topDip = pointed ? 0 : notch * Math.pow(Math.abs(u), 2.0) * Math.pow(v, 3.0);
          const flute = Math.sin(u * (pointed ? 7.5 : 4.5)) * (pointed ? 0.018 : 0.012) * v * v;
          let y = v * height - topDip;
          const cupZ = -cup * u * u * Math.sin(v * Math.PI * 0.92);
          const rt = Math.max(0, (v - 0.48) / 0.52);
          const reflex = curl * rt * rt;
          const z = cupZ + reflex + flute;
          y -= reflex * 0.28;
          pos.push(x, y, z);
          uvs.push(s, v);
        }
      }
      const stride = uSeg + 1;
      for (let iy = 0; iy < vSeg; iy++) {
        for (let ix = 0; ix < uSeg; ix++) {
          const a = iy * stride + ix;
          const b = a + 1;
          const d = a + stride;
          const c = d + 1;
          idx.push(a, b, d, b, c, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    }

    function mergeSimpleGeos(geos) {
      let totalVerts = 0;
      const nonIdx = geos.map((g) => (g.index ? g.toNonIndexed() : g.clone()));
      nonIdx.forEach((g) => { totalVerts += g.attributes.position.count; });

      const pos = new Float32Array(totalVerts * 3);
      const norm = new Float32Array(totalVerts * 3);
      const uv = new Float32Array(totalVerts * 2);
      const hasBloom = nonIdx.every((g) => g.attributes.aBloom);
      const bloom = hasBloom ? new Float32Array(totalVerts * 4) : null;

      let offset = 0;
      nonIdx.forEach((g) => {
        const cnt = g.attributes.position.count;
        pos.set(g.attributes.position.array, offset * 3);
        if (!g.attributes.normal) g.computeVertexNormals();
        norm.set(g.attributes.normal.array, offset * 3);
        if (g.attributes.uv) uv.set(g.attributes.uv.array, offset * 2);
        if (hasBloom) bloom.set(g.attributes.aBloom.array, offset * 4);
        offset += cnt;
      });

      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (hasBloom) merged.setAttribute('aBloom', new THREE.BufferAttribute(bloom, 4));
      return merged;
    }

    /* =====================================================================
       WORLD 1: INFINITE GARDEN (2s Hero Focus -> Accelerating Path Rush -> Heart)
       ===================================================================== */
    function buildGardenWorld() {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(44, W / H, 0.08, 240);

      function gardenPathX(z) {
        return Math.sin(z * 0.032) * 3.8 + Math.sin(z * 0.011) * 5.2;
      }
      function groundHeight(x, z) {
        const px = gardenPathX(z);
        const dx = Math.abs(x - px);
        const valley = smoothstep(1.2, 16.0, dx) * (1.85 + Math.sin(z * 0.055) * 0.7);
        const rolling = Math.sin(x * 0.075) * 0.34 + Math.cos(z * 0.068) * 0.38;
        const pathBed = -Math.exp(-dx * dx * 0.32) * 0.14;
        return valley + rolling + pathBed;
      }

      const uniforms = {
        uTime: { value: 0 },
        uNight: { value: 0 },
        uGather: { value: 0 },
        uDpr: { value: DPR },
        uCamPos: { value: new THREE.Vector3(0, 0, 0) }
      };

      /* 1. Sky Dome — Follows Camera to Infinity + Drifting Sunset Clouds */
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { uTime: uniforms.uTime, uNight: uniforms.uNight },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uNight;
          varying vec3 vDir;

          float hash21(vec2 p) {
            p = fract(p * vec2(234.34, 435.345));
            p += dot(p, p + 34.23);
            return fract(p.x * p.y);
          }
          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
              mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }

          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y * 1.15, 0.0, 1.0);

            vec3 cGold = mix(vec3(0.96, 0.78, 0.50), mix(vec3(0.76, 0.60, 0.48), vec3(0.30, 0.45, 0.66), smoothstep(0.18, 0.85, h)), smoothstep(0.0, 0.45, h));
            vec3 cSun = mix(vec3(1.00, 0.48, 0.22), mix(vec3(0.72, 0.26, 0.28), vec3(0.18, 0.12, 0.28), smoothstep(0.15, 0.78, h)), smoothstep(0.0, 0.42, h));
            vec3 cTwi = mix(vec3(0.48, 0.24, 0.38), mix(vec3(0.16, 0.14, 0.32), vec3(0.04, 0.06, 0.17), smoothstep(0.14, 0.80, h)), smoothstep(0.0, 0.45, h));
            vec3 cNig = mix(vec3(0.08, 0.10, 0.20), mix(vec3(0.03, 0.05, 0.11), vec3(0.01, 0.02, 0.05), smoothstep(0.15, 0.85, h)), smoothstep(0.0, 0.42, h));

            vec3 sky = mix(cGold, cSun, smoothstep(0.0, 0.34, uNight));
            sky = mix(sky, cTwi, smoothstep(0.32, 0.64, uNight));
            sky = mix(sky, cNig, smoothstep(0.60, 0.90, uNight));

            vec3 sunDir = normalize(vec3(0.08, 0.16, -1.0));
            float sunGlow = pow(max(0.0001, dot(d, sunDir)), 6.0);
            float sunCore = smoothstep(0.075, 0.03, length(d - sunDir));
            float sunVis = 1.0 - smoothstep(0.38, 0.74, uNight);
            sky += vec3(1.0, 0.66, 0.32) * sunGlow * sunVis * 0.45;
            sky += vec3(1.0, 0.92, 0.72) * sunCore * sunVis * 0.7;

            if (d.y > 0.04) {
              vec2 cuv = d.xz / (d.y + 0.18) * 1.45 + vec2(uTime * 0.012, -uTime * 0.008);
              float cn = vnoise(cuv) * 0.55 + vnoise(cuv * 2.3 + 4.1) * 0.3 + vnoise(cuv * 5.2 - 1.7) * 0.15;
              float cmask = smoothstep(0.48, 0.78, cn) * smoothstep(0.04, 0.22, d.y) * (1.0 - smoothstep(0.55, 0.92, d.y));
              vec3 cDay = mix(vec3(1.0, 0.86, 0.66), vec3(1.0, 0.48, 0.34), smoothstep(0.15, 0.48, uNight));
              vec3 cNight = vec3(0.10, 0.13, 0.24);
              vec3 cCol = mix(cDay, cNight, smoothstep(0.46, 0.84, uNight));
              sky = mix(sky, cCol, cmask * 0.52);
            }

            float starMask = smoothstep(0.46, 0.82, uNight) * smoothstep(0.04, 0.24, d.y);
            if (starMask > 0.01) {
              vec2 suv = vec2(atan(d.x, d.z + 0.00001) * 44.0, asin(clamp(d.y, -1.0, 1.0)) * 54.0);
              vec2 cell = floor(suv);
              float rnd = hash21(cell);
              if (rnd > 0.966) {
                float tw = 0.55 + 0.45 * sin(uTime * (2.2 + rnd * 4.0) + rnd * 62.8);
                sky += vec3(0.95, 0.96, 1.0) * smoothstep(0.22, 0.0, length(fract(suv) - 0.5)) * tw * starMask * 1.45;
              }
            }

            float moonFade = smoothstep(0.52, 0.82, uNight);
            vec3 moonDir = normalize(vec3(0.32, 0.34, -0.88));
            float mDot = dot(d, moonDir);
            float moonDisc = smoothstep(0.048, 0.04, length(d - moonDir));
            float moonHalo = pow(max(0.0001, mDot), 46.0) * 0.8 + pow(max(0.0001, mDot), 8.0) * 0.15;
            sky += vec3(0.96, 0.95, 0.90) * moonHalo * moonFade;
            sky = mix(sky, vec3(1.0, 0.99, 0.95) * 1.15, moonDisc * moonFade);

            gl_FragColor = vec4(sky, 1.0);
          }
        `
      });
      const skyDome = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 24), skyMat);
      scene.add(skyDome);

      /* 2. Infinite Rolling Meadow Ground + Winding Moss/Petal Pathway */
      const glslGroundFuncs = `
        float gPathX(float z) {
          return sin(z * 0.032) * 3.8 + sin(z * 0.011) * 5.2;
        }
        float gHeight(float x, float z) {
          float dx = abs(x - gPathX(z));
          float valley = smoothstep(1.2, 16.0, dx) * (1.85 + sin(z * 0.055) * 0.7);
          float rolling = sin(x * 0.075) * 0.34 + cos(z * 0.068) * 0.38;
          float pathBed = -exp(-dx * dx * 0.32) * 0.14;
          return valley + rolling + pathBed;
        }
      `;

      const groundGeo = new THREE.PlaneGeometry(170, 170, 96, 96);
      groundGeo.rotateX(-Math.PI / 2);
      const groundMat = new THREE.ShaderMaterial({
        uniforms: { uNight: uniforms.uNight, uCamPos: uniforms.uCamPos },
        vertexShader: `
          uniform vec3 uCamPos;
          varying vec3 vW;
          varying float vDist;
          varying float vPathDist;
          ${glslGroundFuncs}
          void main() {
            float wx = position.x + uCamPos.x;
            float wz = position.z + uCamPos.z - 52.0;
            float wy = gHeight(wx, wz);
            vW = vec3(wx, wy, wz);
            vPathDist = abs(wx - gPathX(wz));
            vDist = length(vec2(wx - uCamPos.x, wz - uCamPos.z));
            gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uNight;
          varying vec3 vW;
          varying float vDist;
          varying float vPathDist;
          void main() {
            float grain = 0.5 + 0.5 * sin(vW.x * 2.4 + sin(vW.z * 1.9)) * cos(vW.z * 2.8);
            float patchNoise = 0.5 + 0.5 * sin(vW.x * 0.22 + vW.z * 0.19) * cos(vW.z * 0.31 - vW.x * 0.15);
            float pathMask = 1.0 - smoothstep(0.82, 1.92, vPathDist);

            vec3 dayGrass = mix(vec3(0.09, 0.20, 0.06), vec3(0.24, 0.38, 0.13), grain * 0.5 + patchNoise * 0.5);
            vec3 dayPath = mix(vec3(0.46, 0.36, 0.24), vec3(0.62, 0.50, 0.34), grain);
            vec3 meadowColorBoost = mix(vec3(0.36, 0.20, 0.28), vec3(0.58, 0.36, 0.18), patchNoise);
            float farMeadow = smoothstep(14.0, 58.0, vDist) * (1.0 - pathMask);
            dayGrass = mix(dayGrass, mix(dayGrass, meadowColorBoost, 0.62), farMeadow);

            vec3 dayCol = mix(dayGrass, dayPath, pathMask * 0.86);
            vec3 duskCol = dayCol * vec3(1.16, 0.72, 0.52);
            vec3 nightGrass = mix(vec3(0.015, 0.036, 0.030), vec3(0.05, 0.05, 0.12), patchNoise);
            vec3 nightPath = vec3(0.045, 0.042, 0.058);
            vec3 nightCol = mix(nightGrass, nightPath, pathMask * 0.72);

            vec3 col = mix(dayCol, duskCol, smoothstep(0.14, 0.48, uNight));
            col = mix(col, nightCol, smoothstep(0.46, 0.86, uNight));

            vec3 fogDay = mix(vec3(0.95, 0.76, 0.50), vec3(0.94, 0.46, 0.28), smoothstep(0.14, 0.46, uNight));
            vec3 fogCol = mix(fogDay, vec3(0.06, 0.08, 0.17), smoothstep(0.46, 0.86, uNight));
            float fogF = smoothstep(20.0, 86.0, vDist);
            gl_FragColor = vec4(mix(col, fogCol, fogF), 1.0);
          }
        `
      });
      const groundMesh = new THREE.Mesh(groundGeo, groundMat);
      groundMesh.frustumCulled = false;
      scene.add(groundMesh);

      /* 3. Infinite-Wrapping Wind-Swaying Grass Blades */
      const bladeSegs = 4;
      const bPos = [];
      const bUv = [];
      const bIdx = [];
      for (let i = 0; i <= bladeSegs; i++) {
        const v = i / bladeSegs;
        const hw = 0.036 * (1 - Math.pow(v, 1.32));
        bPos.push(-hw, v * 1.05, 0, hw, v * 1.05, 0);
        bUv.push(0, v, 1, v);
        if (i < bladeSegs) {
          const a = i * 2;
          bIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const bladeGeo = new THREE.BufferGeometry();
      bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
      bladeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
      bladeGeo.setIndex(bIdx);

      const grassCount = IS_MOBILE ? 2600 : 5200;
      const gOrigin = new Float32Array(grassCount * 3);
      const gSeed = new Float32Array(grassCount * 4);
      const rngG = createRng(1337);
      const gSpanX = 52.0;
      const gSpanZ = 68.0;
      for (let i = 0; i < grassCount; i++) {
        gOrigin[i * 3 + 0] = (rngG() - 0.5) * gSpanX;
        gOrigin[i * 3 + 1] = rngG() * Math.PI * 2;
        gOrigin[i * 3 + 2] = (rngG() - 0.5) * gSpanZ;
        gSeed[i * 4 + 0] = rngG();
        gSeed[i * 4 + 1] = rngG();
        gSeed[i * 4 + 2] = 0.65 + rngG() * 1.05;
        gSeed[i * 4 + 3] = 0.18 + rngG() * 0.9;
      }
      bladeGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(gOrigin, 3));
      bladeGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(gSeed, 4));

      const grassMat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { uTime: uniforms.uTime, uNight: uniforms.uNight, uCamPos: uniforms.uCamPos },
        vertexShader: `
          attribute vec3 aOrigin;
          attribute vec4 aSeed;
          uniform float uTime;
          uniform vec3 uCamPos;
          varying float vH;
          varying float vTint;
          varying float vDist;
          ${glslGroundFuncs}
          void main() {
            float wx = uCamPos.x + mod(aOrigin.x - uCamPos.x + 26.0, 52.0) - 26.0;
            float wz = (uCamPos.z - 26.0) + mod(aOrigin.z - (uCamPos.z - 26.0) + 34.0, 68.0) - 34.0;
            float pDist = abs(wx - gPathX(wz));
            float clearScale = smoothstep(0.65, 1.85, pDist);
            float wy = gHeight(wx, wz) - 0.04;

            float h = uv.y;
            vH = h;
            vTint = aSeed.y;
            vec3 p = position;
            float yaw = aOrigin.y;
            float cy = cos(yaw);
            float sy = sin(yaw);
            float lean = aSeed.w * h * h * 0.5;
            float wind = sin(uTime * 1.65 + aSeed.x * 6.283 + wx * 0.35 + wz * 0.28) * 0.18 * h * h;
            p.z += lean + wind;
            p.x += wind * 0.32;
            p.y *= aSeed.z * clearScale;
            vec3 rotP = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy);
            vec3 wp = rotP + vec3(wx, wy, wz);
            vDist = length(vec2(wx - uCamPos.x, wz - uCamPos.z));
            gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uNight;
          varying float vH;
          varying float vTint;
          varying float vDist;
          void main() {
            vec3 dayTip = vTint < 0.5 ? mix(vec3(0.24, 0.52, 0.14), vec3(0.46, 0.64, 0.18), vTint * 2.0) : mix(vec3(0.46, 0.64, 0.18), vec3(0.76, 0.66, 0.32), (vTint - 0.5) * 2.0);
            vec3 dayCol = mix(vec3(0.05, 0.14, 0.04), dayTip, smoothstep(0.08, 0.92, vH));
            vec3 duskCol = dayCol * vec3(1.18, 0.72, 0.52);
            vec3 nightCol = mix(vec3(0.02, 0.05, 0.05), mix(vec3(0.14, 0.36, 0.28), vec3(0.22, 0.42, 0.52), vTint), smoothstep(0.2, 1.0, vH));
            vec3 col = mix(dayCol, duskCol, smoothstep(0.14, 0.46, uNight));
            col = mix(col, nightCol, smoothstep(0.46, 0.86, uNight));
            vec3 fogDay = mix(vec3(0.95, 0.76, 0.50), vec3(0.94, 0.46, 0.28), smoothstep(0.14, 0.46, uNight));
            vec3 fogCol = mix(fogDay, vec3(0.06, 0.08, 0.17), smoothstep(0.46, 0.86, uNight));
            gl_FragColor = vec4(mix(col, fogCol, smoothstep(18.0, 52.0, vDist) * 0.78), 1.0);
          }
        `
      });
      const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
      grassMesh.frustumCulled = false;
      const ident = new THREE.Matrix4();
      for (let i = 0; i < grassCount; i++) grassMesh.setMatrixAt(i, ident);
      grassMesh.instanceMatrix.needsUpdate = true;
      scene.add(grassMesh);

      /* 4. INFINITE Dense Vibrant Meadow Flower Carpet (X & Z Wrapped to Horizon!) */
      const atlasPair = makeFlowerAtlasPair();
      const meadowCount = IS_MOBILE ? 950 : 2100;
      const fPlaneGeo = new THREE.PlaneGeometry(1, 1);
      const mOrigin = new Float32Array(meadowCount * 3);
      const mTile = new Float32Array(meadowCount * 4);
      const rngM = createRng(7211);
      const mSpanX = 68.0;
      const mSpanZ = 92.0;

      for (let i = 0; i < meadowCount; i++) {
        mOrigin[i * 3 + 0] = (rngM() - 0.5) * mSpanX;
        mOrigin[i * 3 + 1] = 0.52 + rngM() * 1.15;
        mOrigin[i * 3 + 2] = (rngM() - 0.5) * mSpanZ;
        const clusterPatch = Math.floor(
          (Math.sin(mOrigin[i * 3 + 0] * 0.28) + Math.cos(mOrigin[i * 3 + 2] * 0.22) + 2.0) * 2.0
        ) % 8;
        const tileIdx = rngM() < 0.72 ? clusterPatch : Math.floor(rngM() * 8);
        mTile[i * 4 + 0] = (tileIdx % 4) * 0.25;
        mTile[i * 4 + 1] = Math.floor(tileIdx / 4) === 0 ? 0.5 : 0.0;
        mTile[i * 4 + 2] = rngM();
        mTile[i * 4 + 3] = 0.55 + rngM() * 0.95;
      }
      fPlaneGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(mOrigin, 3));
      fPlaneGeo.setAttribute('aTile', new THREE.InstancedBufferAttribute(mTile, 4));

      const meadowMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        side: THREE.DoubleSide,
        uniforms: {
          uDayAtlas: { value: atlasPair.day },
          uNightAtlas: { value: atlasPair.night },
          uNight: uniforms.uNight,
          uTime: uniforms.uTime,
          uCamPos: uniforms.uCamPos
        },
        vertexShader: `
          attribute vec3 aOrigin;
          attribute vec4 aTile;
          uniform float uTime;
          uniform vec3 uCamPos;
          varying vec2 vUv;
          varying float vSeed;
          varying float vDist;
          ${glslGroundFuncs}
          void main() {
            vUv = vec2(aTile.x + uv.x * 0.25, aTile.y + uv.y * 0.5);
            vSeed = aTile.z;
            float wx = uCamPos.x + mod(aOrigin.x - uCamPos.x + 34.0, 68.0) - 34.0;
            float wz = (uCamPos.z - 36.0) + mod(aOrigin.z - (uCamPos.z - 36.0) + 46.0, 92.0) - 46.0;
            float pDist = abs(wx - gPathX(wz));
            float clearScale = smoothstep(0.95, 2.3, pDist) * aTile.w;
            float wy = gHeight(wx, wz) + aOrigin.y * (0.6 + 0.4 * clearScale);

            vec3 p = position * clearScale;
            float sway = sin(uTime * 1.4 + aTile.z * 25.0 + wz * 0.3) * 0.08 * uv.y;
            p.x += sway;
            float angY = -0.35 + (aTile.z - 0.5) * 0.9;
            float angX = -0.58 + (fract(aTile.z * 7.3) - 0.5) * 0.35;
            float cy = cos(angY), sy = sin(angY);
            float cx = cos(angX), sx = sin(angX);
            vec3 r1 = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
            vec3 r2 = vec3(r1.x * cy - r1.z * sy, r1.y, r1.x * sy + r1.z * cy);

            vec3 wp = r2 + vec3(wx, wy, wz);
            vDist = length(vec2(wx - uCamPos.x, wz - uCamPos.z));
            gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uDayAtlas;
          uniform sampler2D uNightAtlas;
          uniform float uNight;
          varying vec2 vUv;
          varying float vSeed;
          varying float vDist;
          void main() {
            vec4 d = texture2D(uDayAtlas, vUv);
            if (d.a < 0.25) discard;
            vec4 n = texture2D(uNightAtlas, vUv);
            float k = smoothstep(0.0, 1.0, (uNight - 0.35 - vSeed * 0.28) / 0.26);
            vec3 dayC = mix(d.rgb, d.rgb * vec3(1.18, 0.78, 0.54), smoothstep(0.10, 0.45, uNight));
            vec3 col = mix(dayC, n.rgb * 1.32, k);
            vec3 fogDay = mix(vec3(0.95, 0.76, 0.50), vec3(0.94, 0.46, 0.28), smoothstep(0.14, 0.46, uNight));
            vec3 fogCol = mix(fogDay, vec3(0.06, 0.08, 0.17), smoothstep(0.46, 0.86, uNight));
            gl_FragColor = vec4(mix(col, fogCol, smoothstep(24.0, 74.0, vDist) * 0.82), d.a);
          }
        `
      });
      const meadowMesh = new THREE.InstancedMesh(fPlaneGeo, meadowMat, meadowCount);
      meadowMesh.frustumCulled = false;
      for (let i = 0; i < meadowCount; i++) meadowMesh.setMatrixAt(i, ident);
      meadowMesh.instanceMatrix.needsUpdate = true;
      scene.add(meadowMesh);

      /* 5. Infinite-Wrapping 3D Multi-Petal Flower Bushes Along the Pathway */
      const petalSmallGeo = createCuppedPetalGeo(0.28, 0.42, 0.11, 0.14, 0.02, false);
      const bushParts = [];
      for (let i = 0; i < 14; i++) {
        const ring = i < 5 ? 0 : 1;
        const cnt = ring === 0 ? 5 : 9;
        const idxIn = ring === 0 ? i : i - 5;
        const pg = petalSmallGeo.clone();
        pg.rotateX(ring === 0 ? 0.55 : 1.05);
        pg.translate(0, 0.08, ring === 0 ? 0.05 : 0.12);
        pg.rotateY((idxIn / cnt) * Math.PI * 2 + ring * 0.35);
        bushParts.push(pg);
      }
      const inst3DFlowerGeo = mergeSimpleGeos(bushParts);
      const bushCount = IS_MOBILE ? 180 : 380;
      const bOrigin = new Float32Array(bushCount * 3);
      const bColor = new Float32Array(bushCount * 3);
      const bSeed = new Float32Array(bushCount * 4);
      const rngB = createRng(5117);
      const paletteHex = [0xf26f94, 0xf67f48, 0xffc63a, 0xd82b62, 0xf8eae2, 0x6c86ef, 0xb866e0, 0xe84864];
      const tmpCol = new THREE.Color();

      for (let i = 0; i < bushCount; i++) {
        bOrigin[i * 3 + 0] = (rngB() - 0.5) * 44.0;
        bOrigin[i * 3 + 1] = 0.45 + rngB() * 0.95;
        bOrigin[i * 3 + 2] = (rngB() - 0.5) * 72.0;
        tmpCol.setHex(paletteHex[Math.floor(rngB() * paletteHex.length)]);
        bColor[i * 3 + 0] = tmpCol.r;
        bColor[i * 3 + 1] = tmpCol.g;
        bColor[i * 3 + 2] = tmpCol.b;
        bSeed[i * 4 + 0] = rngB();
        bSeed[i * 4 + 1] = 0.68 + rngB() * 0.72;
        bSeed[i * 4 + 2] = rngB() * Math.PI * 2;
        bSeed[i * 4 + 3] = 0.5 + rngB() * 0.6;
      }
      inst3DFlowerGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(bOrigin, 3));
      inst3DFlowerGeo.setAttribute('aCol', new THREE.InstancedBufferAttribute(bColor, 3));
      inst3DFlowerGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(bSeed, 4));

      const inst3DMat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { uTime: uniforms.uTime, uNight: uniforms.uNight, uCamPos: uniforms.uCamPos },
        vertexShader: `
          attribute vec3 aOrigin;
          attribute vec3 aCol;
          attribute vec4 aSeed;
          uniform float uTime;
          uniform vec3 uCamPos;
          varying vec3 vCol;
          varying vec3 vN;
          varying float vDist;
          varying float vUvY;
          ${glslGroundFuncs}
          void main() {
            vCol = aCol;
            vUvY = uv.y;
            float wx = uCamPos.x + mod(aOrigin.x - uCamPos.x + 22.0, 44.0) - 22.0;
            float wz = (uCamPos.z - 28.0) + mod(aOrigin.z - (uCamPos.z - 28.0) + 36.0, 72.0) - 36.0;
            float pDist = abs(wx - gPathX(wz));
            float clearScale = smoothstep(1.15, 2.5, pDist) * aSeed.y;
            float wy = gHeight(wx, wz) + aOrigin.y * clearScale;

            vec3 p = position * clearScale;
            float cy = cos(aSeed.z), sy = sin(aSeed.z);
            vec3 rp = vec3(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy);
            float sway = sin(uTime * 1.45 + aSeed.x * 18.0 + wz * 0.25) * 0.08;
            rp.x += sway;
            vN = normalize(vec3(normal.x * cy - normal.z * sy, normal.y, normal.x * sy + normal.z * cy));
            vDist = length(vec2(wx - uCamPos.x, wz - uCamPos.z));
            gl_Position = projectionMatrix * viewMatrix * vec4(rp + vec3(wx, wy, wz), 1.0);
          }
        `,
        fragmentShader: `
          uniform float uNight;
          varying vec3 vCol;
          varying vec3 vN;
          varying float vDist;
          varying float vUvY;
          void main() {
            float diff = 0.56 + 0.44 * max(0.0, dot(normalize(vN), normalize(vec3(0.3, 0.78, 0.55))));
            vec3 dayC = vCol * diff * mix(vec3(1.0), vec3(1.22, 0.78, 0.56), smoothstep(0.14, 0.48, uNight));
            vec3 nightC = vCol * (1.28 + 0.55 * vUvY) + vec3(0.12, 0.08, 0.16);
            vec3 col = mix(dayC, nightC, smoothstep(0.38, 0.78, uNight));
            vec3 fogDay = mix(vec3(0.95, 0.76, 0.50), vec3(0.94, 0.46, 0.28), smoothstep(0.14, 0.46, uNight));
            vec3 fogCol = mix(fogDay, vec3(0.06, 0.08, 0.17), smoothstep(0.46, 0.86, uNight));
            gl_FragColor = vec4(mix(col, fogCol, smoothstep(20.0, 56.0, vDist) * 0.85), 1.0);
          }
        `
      });
      const bushMesh = new THREE.InstancedMesh(inst3DFlowerGeo, inst3DMat, bushCount);
      bushMesh.frustumCulled = false;
      for (let i = 0; i < bushCount; i++) bushMesh.setMatrixAt(i, ident);
      bushMesh.instanceMatrix.needsUpdate = true;
      scene.add(bushMesh);

      /* 6. Ultra-Detailed Foreground Focal Flower Group (First 2s Focus!) */
      const petalPalettes = {
        peony: makePetalTexPair([[0.0, '#b53d60'], [0.55, '#ed8eaa'], [1.0, '#ffdeeb']], [[0.0, '#36041b'], [0.48, '#ff267c'], [1.0, '#ffddf4']], 'rgba(255,210,225,0.2)', 101),
        ranunculus: makePetalTexPair([[0.0, '#b83c24'], [0.55, '#f2784b'], [1.0, '#ffc7a3']], [[0.0, '#3b0a0c'], [0.45, '#ff4d45'], [1.0, '#ffe2ad']], 'rgba(180,60,30,0.18)', 202),
        marigold: makePetalTexPair([[0.0, '#a32f00'], [0.55, '#f06e08'], [1.0, '#ffc23d']], [[0.0, '#3d1000'], [0.52, '#ff6d00'], [1.0, '#fff299']], 'rgba(255,215,100,0.2)', 404),
        redRose: makePetalTexPair([[0.0, '#2e0209'], [0.55, '#8c0c24'], [1.0, '#e33b5c']], [[0.0, '#1e0009'], [0.48, '#ff0d46'], [1.0, '#ffb3c8']], 'rgba(255,120,145,0.15)', 505),
        iceBlue: makePetalTexPair([[0.0, '#363b8c'], [0.58, '#6e82e0'], [1.0, '#c8d6ff']], [[0.0, '#071b40'], [0.52, '#1ea8ff'], [1.0, '#d9fbff']], 'rgba(220,235,255,0.25)', 606)
      };
      const petalGeoWide = createCuppedPetalGeo(0.54, 0.64, 0.16, 0.22, 0.03, false);
      const petalGeoCup = createCuppedPetalGeo(0.42, 0.52, 0.18, 0.14, 0.02, false);
      const stemMat = new THREE.MeshBasicMaterial({ color: 0x183416 });
      const leafGeo = createCuppedPetalGeo(0.24, 0.58, 0.05, 0.14, 0.0, true);
      const leafMat = new THREE.MeshBasicMaterial({ color: 0x224a1b, side: THREE.DoubleSide });
      const heroBlooms = [];

      function buildHeroFocalGroup(cfg, idx) {
        const g = new THREE.Group();
        const gy = groundHeight(cfg.x, cfg.z);
        g.position.set(cfg.x, gy + cfg.h, cfg.z);
        g.rotation.set(cfg.rx, cfg.ry, cfg.rz);
        g.scale.setScalar(cfg.s);
        const pal = petalPalettes[cfg.kind] || petalPalettes.peony;
        const mat = new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          uniforms: {
            uDayMap: { value: pal.day },
            uNightMap: { value: pal.night },
            uNight: uniforms.uNight
          },
          vertexShader: `
            varying vec2 vUv; varying vec3 vN; varying vec3 vV;
            void main() {
              vUv = uv;
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vN = normalize(mat3(modelMatrix) * normal);
              vV = normalize(cameraPosition - wp.xyz);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: `
            uniform sampler2D uDayMap; uniform sampler2D uNightMap; uniform float uNight;
            varying vec2 vUv; varying vec3 vN; varying vec3 vV;
            void main() {
              vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
              float diff = 0.54 + 0.46 * max(0.0, dot(N, normalize(vec3(0.35, 0.72, 0.6))));
              float fres = pow(max(0.0001, 1.0 - max(0.0, dot(N, normalize(vV)))), 2.2);
              vec3 d = texture2D(uDayMap, vUv).rgb * diff + vec3(1.0, 0.80, 0.54) * fres * 0.25;
              vec3 n = texture2D(uNightMap, vUv).rgb + vec3(1.0, 0.72, 0.88) * fres * 0.85;
              gl_FragColor = vec4(mix(d, n, smoothstep(0.4, 0.8, uNight)), 1.0);
            }
          `
        });
        const golden = 2.39996323;
        for (let i = 0; i < 28; i++) {
          const f = i / 27;
          const h = new THREE.Group();
          h.rotation.y = i * golden;
          const m = new THREE.Mesh(f < 0.35 ? petalGeoCup : petalGeoWide, mat);
          m.position.set(0, 0.1 - f * 0.12, 0.03 + Math.pow(f, 1.04) * 0.22);
          m.rotation.x = 0.22 + Math.pow(f, 0.94) * 1.15;
          m.scale.setScalar(0.66 + f * 0.54);
          h.add(m);
          g.add(h);
        }
        const stamen = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd268 }));
        stamen.scale.set(1, 0.55, 1);
        g.add(stamen);
        const stemLen = cfg.h / cfg.s + 0.35;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.038, stemLen, 6), stemMat);
        stem.position.y = -stemLen * 0.5;
        g.add(stem);
        for (let l = 0; l < 2; l++) {
          const lf = new THREE.Mesh(leafGeo, leafMat);
          lf.position.set(0, -stemLen * (0.35 + l * 0.28), 0);
          lf.rotation.set(1.15, l * 2.5, 0.25);
          g.add(lf);
        }
        scene.add(g);
        heroBlooms.push({ obj: g, rx: cfg.rx, rz: cfg.rz, phase: idx * 0.9 });
      }
      [
        { kind: 'peony', x: 1.48, z: -1.1, h: 0.95, s: 0.85, rx: 0.52, ry: -0.4, rz: -0.1 },
        { kind: 'ranunculus', x: 1.05, z: -1.65, h: 0.78, s: 0.72, rx: 0.55, ry: 0.25, rz: 0.08 },
        { kind: 'marigold', x: 1.92, z: -1.55, h: 0.88, s: 0.76, rx: 0.48, ry: -0.22, rz: -0.14 },
        { kind: 'redRose', x: 1.32, z: -2.15, h: 1.02, s: 0.80, rx: 0.44, ry: -0.12, rz: -0.05 },
        { kind: 'iceBlue', x: 2.15, z: -2.35, h: 1.10, s: 0.82, rx: 0.46, ry: -0.35, rz: -0.12 }
      ].forEach(buildHeroFocalGroup);

      /* 7. Fireflies Morphing into a Crisp Glowing ❤ (Anchored Ahead of Camera) */
      const ffCount = IS_MOBILE ? 800 : 1350;
      const ffGeo = new THREE.BufferGeometry();
      const ffPos = new Float32Array(ffCount * 3);
      const ffTarget = new Float32Array(ffCount * 3);
      const ffSeed = new Float32Array(ffCount * 4);
      const heartPts = generateHeartPoints(ffCount, 4242);
      const rngF = createRng(9912);

      for (let i = 0; i < ffCount; i++) {
        ffPos[i * 3 + 0] = (rngF() - 0.5) * 20.0;
        ffPos[i * 3 + 1] = 0.6 + rngF() * 7.2;
        ffPos[i * 3 + 2] = -3.0 - rngF() * 18.0;
        const hp = heartPts[i];
        ffTarget[i * 3 + 0] = hp.nx * 3.15;
        ffTarget[i * 3 + 1] = 3.85 + hp.ny * 2.85;
        ffTarget[i * 3 + 2] = -10.5 + hp.z;
        ffSeed[i * 4 + 0] = rngF();
        ffSeed[i * 4 + 1] = 0.5 + rngF() * 1.1;
        ffSeed[i * 4 + 2] = hp.edge ? 1.15 : 0.7;
        ffSeed[i * 4 + 3] = rngF();
      }
      ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
      ffGeo.setAttribute('aTarget', new THREE.BufferAttribute(ffTarget, 3));
      ffGeo.setAttribute('aSeed', new THREE.BufferAttribute(ffSeed, 4));

      const ffMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: uniforms.uTime,
          uGather: uniforms.uGather,
          uNight: uniforms.uNight,
          uDpr: uniforms.uDpr
        },
        vertexShader: `
          attribute vec3 aTarget;
          attribute vec4 aSeed;
          uniform float uTime;
          uniform float uGather;
          uniform float uNight;
          uniform float uDpr;
          varying float vTwinkle;
          varying float vColorMix;
          varying float vAlpha;
          void main() {
            float gDelay = clamp((uGather - aSeed.x * 0.24) / 0.76, 0.0, 1.0);
            float k = gDelay * gDelay * (3.0 - 2.0 * gDelay);
            float beat = 1.0 + 0.055 * sin(uTime * 3.4) * k;

            vec3 wander = position + vec3(
              sin(uTime * aSeed.y + aSeed.x * 18.0) * 1.8,
              cos(uTime * aSeed.y * 0.75 + aSeed.z * 14.0) * 0.9,
              sin(uTime * 0.55 + aSeed.w * 20.0) * 1.5
            );
            vec3 hTarget = vec3(aTarget.x * beat, (aTarget.y - 3.85) * beat + 3.85, aTarget.z);
            vec3 curPos = mix(wander, hTarget, k);
            curPos.y += sin(uTime * 1.4 + aSeed.x * 12.0) * 0.04 * k;

            vec4 mv = modelViewMatrix * vec4(curPos, 1.0);
            gl_Position = projectionMatrix * mv;
            float baseSz = mix(12.0, 24.0, aSeed.z * 0.65) * uDpr * (6.8 / max(1.0, -mv.z));
            gl_PointSize = clamp(baseSz * mix(1.0, 1.52, k), 2.5, 30.0);

            vTwinkle = 0.58 + 0.42 * sin(uTime * (2.6 + aSeed.y * 2.5) + aSeed.x * 40.0);
            vColorMix = mix(0.25, 0.85, k);
            vAlpha = smoothstep(0.08, 0.56, uNight + 0.18);
          }
        `,
        fragmentShader: `
          varying float vTwinkle;
          varying float vColorMix;
          varying float vAlpha;
          void main() {
            vec2 uv = gl_PointCoord - 0.5;
            float d = length(uv);
            if (d > 0.5) discard;
            float core = exp(-d * d * 26.0);
            float halo = exp(-d * d * 8.0) * 0.55;
            vec3 warmGold = vec3(1.0, 0.85, 0.52);
            vec3 roseHeart = vec3(1.0, 0.34, 0.56);
            vec3 col = mix(warmGold, roseHeart, vColorMix);
            gl_FragColor = vec4(col * 1.45, (core + halo) * vTwinkle * vAlpha);
          }
        `
      });
      const ffGroup = new THREE.Group();
      const ffPoints = new THREE.Points(ffGeo, ffMat);
      ffPoints.frustumCulled = false;
      ffGroup.add(ffPoints);
      scene.add(ffGroup);

      function update(t, visTime) {
        uniforms.uTime.value = visTime;
        const uNight = smoothstep(3.2, 14.5, t);
        uniforms.uNight.value = uNight;
        const uGather = smoothstep(13.0, 17.2, t);
        uniforms.uGather.value = uGather;

        if (uNight > 0.62 && !state.gardenNightThemeApplied && state.world === 0) {
          state.gardenNightThemeApplied = true;
          setThemeVars(GARDEN_NIGHT_THEME);
        } else if (uNight <= 0.62 && state.gardenNightThemeApplied && state.world === 0) {
          state.gardenNightThemeApplied = false;
          setThemeVars(WORLDS[0]);
        }

        for (let i = 0; i < heroBlooms.length; i++) {
          const b = heroBlooms[i];
          b.obj.rotation.x = b.rx + Math.sin(visTime * 1.15 + b.phase) * 0.035;
          b.obj.rotation.z = b.rz + Math.cos(visTime * 0.92 + b.phase) * 0.038;
        }

        /* 0..2s: intimate hero focus; 2s+: gradually accelerating rush to infinity! */
        const rushT = Math.max(0, t - 2.0);
        const travelZ = -Math.pow(rushT, 2.08) * 0.72;
        const focusToPath = smoothstep(1.8, 3.8, t);

        const camZ = 1.65 + travelZ;
        const pathCenterX = gardenPathX(camZ);
        const camX = lerp(0.18, pathCenterX, focusToPath) + state.lookX * 1.15;
        const gy = groundHeight(camX, camZ);
        const camY = gy + lerp(1.22, 2.05 + Math.min(1.4, rushT * 0.06), focusToPath) - state.lookY * 0.42;

        const lookAheadZ = camZ - lerp(3.4, 14.0, focusToPath);
        const lookAtX = lerp(1.42, gardenPathX(lookAheadZ), focusToPath) + state.lookX * 2.2;
        const lookAtY = groundHeight(lookAtX, lookAheadZ) + lerp(0.88, 2.15 + uGather * 1.35, focusToPath);

        camera.position.set(camX, camY, camZ);
        camera.lookAt(lookAtX, lookAtY, lookAheadZ);

        uniforms.uCamPos.value.copy(camera.position);
        skyDome.position.copy(camera.position);
        ffGroup.position.set(gardenPathX(camZ - 10.5), groundHeight(gardenPathX(camZ - 10.5), camZ - 10.5) * 0.25, camZ);
      }

      return { scene, camera, uniforms, update, refreshForUTargets: () => {} };
    }
    /* =====================================================================
       WORLD 2: THE FIREWORKS (Wide Sky, 5-Burst Text, Zero Grey Trail, TASM2 Bridges)
       ===================================================================== */
    function buildFireworksEngine() {
      const trailC = document.createElement('canvas');
      const trailCtx = trailC.getContext('2d');
      const glowC = document.createElement('canvas');
      const glowCtx = glowC.getContext('2d');
      const cityC = document.createElement('canvas');
      const cityCtx = cityC.getContext('2d');
      const webGlowC = document.createElement('canvas');
      const webGlowCtx = webGlowC.getContext('2d');
      const frameC = document.createElement('canvas');
      const frameCtx = frameC.getContext('2d');

      let horizonY = Math.round(H * 0.72);
      let bridgeTowerH = 150;
      let rockets = [];
      let sparks = [];
      let willows = [];
      let textSparks = [];
      let textPts = [];
      let skyFlash = 0;
      let textWaveFired = [];
      let surroundFired = [];

      const TEXT_WAVE = [
        { t: 0.44, xf: 0.16, yf: 0.28, isHero: false, color: '#ffdf9a' },
        { t: 0.50, xf: 0.33, yf: 0.24, isHero: false, color: '#fff2cc' },
        { t: 0.40, xf: 0.50, yf: 0.27, isHero: true,  color: '#ffe2a0' },
        { t: 0.52, xf: 0.67, yf: 0.24, isHero: false, color: '#fff2cc' },
        { t: 0.46, xf: 0.84, yf: 0.28, isHero: false, color: '#ffdf9a' }
      ];

      const SURROUND_WAVE = [
        { t: 1.95, xf: 0.10, yf: 0.36, color: '#ff4f86', sec: '#ffd98c', kind: 'peony' },
        { t: 2.15, xf: 0.90, yf: 0.35, color: '#4cb8ff', sec: '#dcf7ff', kind: 'chrysanthemum' },
        { t: 2.48, xf: 0.24, yf: 0.17, color: '#48ff9c', sec: '#fff4ad', kind: 'peony' },
        { t: 2.72, xf: 0.76, yf: 0.18, color: '#ffba44', sec: '#fff4cc', kind: 'willow' },
        { t: 3.12, xf: 0.40, yf: 0.42, color: '#cb75ff', sec: '#82f6ff', kind: 'peony' },
        { t: 3.40, xf: 0.61, yf: 0.41, color: '#ff7340', sec: '#ffe9a3', kind: 'chrysanthemum' },
        { t: 6.90, xf: 0.18, yf: 0.27, color: '#ffcf7a', sec: '#fff8db', kind: 'willow' },
        { t: 9.45, xf: 0.82, yf: 0.26, color: '#ff96a8', sec: '#fff2ce', kind: 'chrysanthemum' },
        { t: 12.1, xf: 0.30, yf: 0.30, color: '#6ee2ff', sec: '#ffffff', kind: 'peony' }
      ];

      function resize() {
        if (!fwCanvas || !fwCtx) return;
        horizonY = Math.round(H * 0.72);
        const isNarrow = W / H < 0.78;
        bridgeTowerH = Math.round(clamp(H * (isNarrow ? 0.20 : 0.22), isNarrow ? 118 : 138, 198));

        fwCanvas.width = trailC.width = cityC.width = webGlowC.width = frameC.width = Math.max(1, Math.round(W * DPR));
        fwCanvas.height = trailC.height = cityC.height = webGlowC.height = frameC.height = Math.max(1, Math.round(H * DPR));
        fwCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
        trailCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
        cityCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
        webGlowCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
        frameCtx.setTransform(DPR, 0, 0, DPR, 0, 0);

        glowC.width = Math.max(64, Math.round(W * 0.25));
        glowC.height = Math.max(64, Math.round(H * 0.25));

        bakeCityAndBridges();
        refreshText();
      }

      function refreshText() {
        const isNarrow = W / H < 0.78;
        const maxW = isNarrow ? W * 0.92 : Math.min(1080, W * 0.82);
        const maxH = isNarrow ? 92 : 136;
        textPts = sampleScriptPoints('i wanna be urs', maxW, maxH, 3).pts;
      }

      function weaveWebLetters(baseCtx, litCtx, text, xStart, xEnd, cableYAtX, deckY, seed) {
        const spanW = Math.max(40, Math.round(xEnd - xStart));
        const maxH = 148;
        const maskC = document.createElement('canvas');
        maskC.width = spanW;
        maskC.height = maxH;
        const mCtx = maskC.getContext('2d');

        // Tall condensed serif uppercase matching the Brooklyn Bridge TASM2 shot
        let fontPx = Math.round(clamp(maxH * 0.95, 76, 138));
        mCtx.font = `700 ${fontPx}px Georgia, "Times New Roman", serif`;
        let rawW = mCtx.measureText(text).width;
        if (rawW <= 1) rawW = spanW;
        const stretchX = clamp((spanW * 0.96) / rawW, 0.36, 1.35);

        mCtx.save();
        mCtx.translate(spanW * 0.5, maxH * 0.5);
        mCtx.scale(stretchX, 1.18);
        mCtx.fillStyle = '#ffffff';
        mCtx.textAlign = 'center';
        mCtx.textBaseline = 'middle';
        mCtx.fillText(text, 0, 2);
        mCtx.restore();

        const img = mCtx.getImageData(0, 0, spanW, maxH).data;
        const stepX = Math.max(2, Math.round(spanW / 120));
        const stepY = 3;
        const rng = createRng(seed);
        const edgePts = [];
        const allPts = [];

        // Find tight vertical bounds of rendered glyph pixels so letters fill cable-to-deck height
        let minMaskY = maxH;
        let maxMaskY = 0;
        for (let y = 0; y < maxH; y += 2) {
          for (let x = 0; x < spanW; x += 2) {
            if (img[(y * spanW + x) * 4 + 3] > 115) {
              if (y < minMaskY) minMaskY = y;
              if (y > maxMaskY) maxMaskY = y;
            }
          }
        }
        const maskSpanY = Math.max(20, maxMaskY - minMaskY);

        for (let y = minMaskY; y <= maxMaskY; y += stepY) {
          const vNorm = (y - minMaskY) / maskSpanY; // 0 = top under main cable, 1 = bottom above deck
          for (let x = 0; x < spanW; x += stepX) {
            const a = img[(y * spanW + x) * 4 + 3];
            if (a > 115) {
              const worldX = xStart + x;
              const topY = cableYAtX(worldX) + 5;
              const botY = deckY - 6;
              const wy = lerp(topY, botY, vNorm) + (rng() - 0.5) * 1.4;
              const wx = worldX + (rng() - 0.5) * 1.4;

              const leftA = x >= stepX ? img[(y * spanW + (x - stepX)) * 4 + 3] : 0;
              const rightA = x + stepX < spanW ? img[(y * spanW + (x + stepX)) * 4 + 3] : 0;
              const upA = y >= stepY ? img[((y - stepY) * spanW + x) * 4 + 3] : 0;
              const dnA = y + stepY < maxH ? img[((y + stepY) * spanW + x) * 4 + 3] : 0;
              const isEdge = leftA <= 115 || rightA <= 115 || upA <= 115 || dnA <= 115;

              const pt = { x: wx, y: wy, isEdge, v: vNorm };
              allPts.push(pt);
              if (isEdge) edgePts.push(pt);
            }
          }
        }

        function drawSilkPass(ctx, strandCol, edgeCol, nodeCol, glowBoost) {
          ctx.save();
          ctx.lineCap = 'round';

          // Subtle silk guy-threads attaching letter tops to main cable & bottoms toward deck
          ctx.strokeStyle = strandCol;
          ctx.lineWidth = glowBoost ? 0.9 : 0.65;
          ctx.beginPath();
          for (let i = 0; i < edgePts.length; i += 6) {
            const p = edgePts[i];
            if (p.v < 0.12 && rng() < 0.55) {
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(p.x + (rng() - 0.5) * 8, cableYAtX(p.x) + 1);
            } else if (p.v > 0.88 && rng() < 0.42) {
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(p.x + (rng() - 0.5) * 10, deckY - 1);
            }
          }
          ctx.stroke();

          // Crisscrossing interior spider-web lattice (creates organic matted web look)
          ctx.strokeStyle = strandCol;
          ctx.lineWidth = glowBoost ? 0.85 : 0.68;
          ctx.beginPath();
          const maxLinks = Math.min(allPts.length, 1500);
          for (let i = 0; i < maxLinks; i++) {
            const p1 = allPts[Math.floor((i * allPts.length) / maxLinks)];
            const probes = 3;
            for (let k = 0; k < probes; k++) {
              const p2 = allPts[Math.min(allPts.length - 1, Math.max(0, Math.floor(i * allPts.length / maxLinks) + Math.floor((rng() - 0.5) * 44)))];
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const d2 = dx * dx + dy * dy;
              if (d2 > 8 && d2 < 240) {
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(p2.x, p2.y);
              }
            }
          }
          ctx.stroke();

          // Crisp lacy double-contour silk outline wrapping each letter stroke
          ctx.strokeStyle = edgeCol;
          ctx.lineWidth = glowBoost ? 1.3 : 1.05;
          ctx.beginPath();
          for (let i = 0; i < edgePts.length; i++) {
            const p1 = edgePts[i];
            for (let k = 0; k < 2; k++) {
              const j = i + 1 + Math.floor(rng() * 14);
              if (j >= edgePts.length) continue;
              const p2 = edgePts[j];
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              if (dx * dx + dy * dy < 120) {
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(p2.x, p2.y);
              }
            }
          }
          ctx.stroke();

          // Gossamer web knot highlights so letters gleam clearly against dark night sky
          ctx.fillStyle = nodeCol;
          for (let i = 0; i < allPts.length; i += 2) {
            const p = allPts[i];
            const r = p.isEdge ? 0.95 + rng() * 0.55 : 0.6 + rng() * 0.45;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Base ambient moonlight-silver silk baked into city layer
        drawSilkPass(
          baseCtx,
          'rgba(218, 224, 232, 0.36)',
          'rgba(236, 240, 246, 0.62)',
          'rgba(245, 246, 250, 0.52)',
          false
        );

        // Warm champagne-lit pass blended dynamically over fireworks sky flashes
        drawSilkPass(
          litCtx,
          'rgba(255, 222, 168, 0.55)',
          'rgba(255, 236, 198, 0.85)',
          'rgba(255, 248, 224, 0.80)',
          true
        );
      }

      function bakeCityAndBridges() {
        const c = cityCtx;
        c.clearRect(0, 0, W, H);
        webGlowCtx.clearRect(0, 0, W, H);
        const rng = createRng(3030);
        const isNarrow = W / H < 0.78;
        const deckY = horizonY - 26;

        // 1. Distant city skyline concentrated in the center gap & low silhouette behind spans
        const midL = isNarrow ? W * 0.32 : W * 0.34;
        const midR = isNarrow ? W * 0.68 : W * 0.66;
        for (let x = -10; x < W + 20; x += 16 + rng() * 14) {
          const inCenter = x > midL && x < midR;
          const bw = 13 + rng() * 22;
          const centerPeak = inCenter ? 1 - Math.abs((x - W * 0.5) / (W * 0.22)) : 0;
          const bh = inCenter
            ? 24 + Math.max(0, centerPeak) * (44 + rng() * 42) + (rng() < 0.14 ? 26 : 0)
            : 12 + rng() * 26;
          c.fillStyle = inCenter ? '#050811' : '#060a14';
          c.fillRect(x, horizonY - bh, bw, bh + 2);
          if (inCenter && rng() < 0.32) {
            c.fillRect(x + bw * 0.22, horizonY - bh - 12, bw * 0.56, 12);
            c.fillRect(x + bw * 0.46, horizonY - bh - 24, 2, 14);
          }
          for (let wy = horizonY - bh + 5; wy < horizonY - 4; wy += 5) {
            for (let wx = x + 3; wx < x + bw - 3; wx += 4.5) {
              if (rng() < (inCenter ? 0.42 : 0.26)) {
                c.fillStyle = rng() < 0.76
                  ? `rgba(255, 208, 128, ${0.32 + rng() * 0.45})`
                  : `rgba(195, 226, 255, ${0.24 + rng() * 0.32})`;
                c.fillRect(wx, wy, 1.8, 2.2);
              }
            }
          }
        }

        // Shoreline lights glittering along horizon
        for (let x = 0; x < W; x += 3 + rng() * 4) {
          c.fillStyle = rng() < 0.75
            ? `rgba(255, 200, 112, ${0.46 + rng() * 0.46})`
            : `rgba(255, 245, 224, ${0.62 + rng() * 0.34})`;
          c.fillRect(x, horizonY - 2 - rng() * 2.5, 2.0, 1.8);
        }

        // 2. Gothic Twin-Arch Brooklyn-Style Suspension Bridges with Woven Spider-Web Text
        function drawBridge(tx, sideDir, outerEdge, innerEnd, labelText, seed) {
          const topY = horizonY - bridgeTowerH;
          const tw = isNarrow ? 26 : 38;
          const saddleX = tx;
          const saddleY = topY + 12;

          // Smooth parabolic main suspension cable curve along outer span
          const cableY = (x) => {
            const dist = Math.abs(x - saddleX);
            const maxSpan = Math.max(80, Math.abs(outerEdge - saddleX));
            const u = clamp(dist / maxSpan, 0, 1);
            return lerp(saddleY, deckY - 18, Math.pow(u, 1.55));
          };

          const innerCableY = (x) => {
            const dist = Math.abs(x - saddleX);
            const maxSpan = Math.max(40, Math.abs(innerEnd - saddleX));
            const u = clamp(dist / maxSpan, 0, 1);
            return lerp(saddleY, deckY - 4, Math.pow(u, 1.35));
          };

          const webLeft = sideDir < 0 ? Math.max(6, W * 0.02) : tx + tw * 0.65 + (isNarrow ? 6 : 12);
          const webRight = sideDir < 0 ? tx - tw * 0.65 - (isNarrow ? 6 : 12) : Math.min(W - 6, W * 0.98);

          // Vertical suspender cables behind/around the web lettering
          c.strokeStyle = 'rgba(190, 206, 226, 0.28)';
          c.lineWidth = 0.75;
          const suspStep = isNarrow ? 5 : 6;
          c.beginPath();
          const minOut = Math.min(outerEdge, tx);
          const maxOut = Math.max(outerEdge, tx);
          for (let x = minOut; x <= maxOut; x += suspStep) {
            if (Math.abs(x - tx) < tw * 0.45) continue;
            c.moveTo(x, cableY(x));
            c.lineTo(x, deckY);
          }
          const minIn = Math.min(innerEnd, tx);
          const maxIn = Math.max(innerEnd, tx);
          for (let x = minIn; x <= maxIn; x += suspStep + 1) {
            if (Math.abs(x - tx) < tw * 0.45) continue;
            c.moveTo(x, innerCableY(x));
            c.lineTo(x, deckY);
          }
          c.stroke();

          // Diagonal iconic Brooklyn Bridge stay cables fanning from tower saddle
          c.strokeStyle = 'rgba(182, 198, 218, 0.16)';
          c.lineWidth = 0.65;
          c.beginPath();
          for (let k = 1; k <= 7; k++) {
            const targetX = tx + sideDir * (tw * 0.8 + k * ((maxOut - minOut) / 9));
            c.moveTo(saddleX, saddleY + 2);
            c.lineTo(targetX, deckY);
          }
          c.stroke();

          // Weave spider-web text inside the long cable-to-deck envelope!
          weaveWebLetters(c, webGlowCtx, labelText, webLeft, webRight, cableY, deckY, seed);

          // Foreground pair of thick catenary main suspension cables
          [0, 4.5].forEach((off, idx) => {
            c.strokeStyle = idx === 0 ? 'rgba(218, 226, 238, 0.78)' : 'rgba(162, 178, 200, 0.42)';
            c.lineWidth = idx === 0 ? 2.2 : 1.3;
            c.beginPath();
            for (let x = minOut; x <= maxOut; x += 6) {
              const y = cableY(x) + off;
              if (x === minOut) c.moveTo(x, y);
              else c.lineTo(x, y);
            }
            c.stroke();

            c.beginPath();
            for (let x = minIn; x <= maxIn; x += 6) {
              const y = innerCableY(x) + off * 0.8;
              if (x === minIn) c.moveTo(x, y);
              else c.lineTo(x, y);
            }
            c.stroke();
          });

          // Horizontal steel bridge deck + glowing warm roadway lamps
          const deckMin = Math.min(outerEdge, innerEnd);
          const deckMax = Math.max(outerEdge, innerEnd);
          c.fillStyle = '#070a12';
          c.fillRect(deckMin, deckY, deckMax - deckMin, 5.5);
          c.fillStyle = '#0b101d';
          c.fillRect(deckMin, deckY - 2, deckMax - deckMin, 2);

          for (let x = deckMin + 4; x < deckMax - 4; x += 8) {
            const lg = c.createRadialGradient(x, deckY + 1, 0, x, deckY + 1, 5.5);
            lg.addColorStop(0, 'rgba(255, 240, 202, 0.96)');
            lg.addColorStop(0.45, 'rgba(255, 192, 102, 0.36)');
            lg.addColorStop(1, 'rgba(0,0,0,0)');
            c.fillStyle = lg;
            c.beginPath();
            c.arc(x, deckY + 1, 5.5, 0, Math.PI * 2);
            c.fill();
          }

          // Massive gothic double-arch stone Brooklyn Bridge tower
          const pierW = tw * 0.24;
          const archTop = topY + bridgeTowerH * 0.14;
          const archBot = deckY - 4;
          const archH = Math.max(24, archBot - archTop);

          c.fillStyle = '#0e131e';
          // Outer vertical stone buttresses
          c.fillRect(tx - tw * 0.5, topY + 8, pierW, horizonY - topY - 8);
          c.fillRect(tx + tw * 0.5 - pierW, topY + 8, pierW, horizonY - topY - 8);
          // Central vertical mullion pier between twin gothic arches
          c.fillRect(tx - pierW * 0.42, topY + 8, pierW * 0.84, horizonY - topY - 8);
          // Solid lower masonry base beneath deck
          c.fillRect(tx - tw * 0.54, deckY - 2, tw * 1.08, horizonY - deckY + 4);
          // Upper header beam above twin arches + stepped cornice crown
          c.fillRect(tx - tw * 0.52, topY + 6, tw * 1.04, bridgeTowerH * 0.14);
          c.fillRect(tx - tw * 0.58, topY + 2, tw * 1.16, 6);
          c.fillRect(tx - tw * 0.5, topY - 2, tw, 4);

          // Gothic pointed arch shoulders framing the two sky cutouts
          c.fillStyle = '#0e131e';
          [-1, 1].forEach((s) => {
            const cx = tx + s * tw * 0.21;
            const innerW = tw * 0.24;
            c.beginPath();
            c.moveTo(cx - innerW * 0.5, archTop);
            c.lineTo(cx + innerW * 0.5, archTop);
            c.lineTo(cx + innerW * 0.5, archTop + archH * 0.28);
            c.quadraticCurveTo(cx + innerW * 0.2, archTop + archH * 0.04, cx, archTop + 2);
            c.quadraticCurveTo(cx - innerW * 0.2, archTop + archH * 0.04, cx - innerW * 0.5, archTop + archH * 0.28);
            c.closePath();
            c.fill();
          });

          // Subtle stone edge moonlight highlight
          c.strokeStyle = 'rgba(186, 202, 224, 0.24)';
          c.lineWidth = 1.0;
          c.strokeRect(tx - tw * 0.5, topY + 8, tw, deckY - topY - 10);

          // Flagpole + tiny waving flag / red aircraft warning beacon atop tower
          c.strokeStyle = 'rgba(185, 198, 214, 0.65)';
          c.lineWidth = 1.1;
          c.beginPath();
          c.moveTo(tx, topY - 2);
          c.lineTo(tx, topY - 18);
          c.stroke();

          c.fillStyle = 'rgba(195, 58, 66, 0.85)';
          c.beginPath();
          c.moveTo(tx, topY - 17);
          c.lineTo(tx + 9, topY - 15);
          c.lineTo(tx + 7, topY - 11);
          c.lineTo(tx, topY - 12);
          c.closePath();
          c.fill();

          c.fillStyle = 'rgba(255, 76, 68, 0.96)';
          c.beginPath();
          c.arc(tx, topY - 18, 1.8, 0, Math.PI * 2);
          c.fill();
        }

        const txL = isNarrow ? W * 0.435 : W * 0.375;
        const txR = isNarrow ? W * 0.565 : W * 0.625;
        drawBridge(txL, -1, -10, isNarrow ? W * 0.50 : W * 0.485, 'I LOVE U', 4109);
        drawBridge(txR, 1, W + 10, isNarrow ? W * 0.50 : W * 0.515, 'PRISHA', 7312);
      }

      function reset() {
        rockets = [];
        sparks = [];
        willows = [];
        textSparks = [];
        skyFlash = 0;
        textWaveFired = TEXT_WAVE.map(() => false);
        surroundFired = SURROUND_WAVE.map(() => false);
        trailCtx.clearRect(0, 0, W, H);
      }

      function launchRocket(x, targetY, spec) {
        const dist = Math.max(110, horizonY - targetY);
        rockets.push({
          x,
          y: horizonY - 10,
          vx: (Math.random() - 0.5) * 12,
          vy: -Math.sqrt(2 * 168 * dist) * 0.98,
          targetY,
          spec,
          trail: [{ x, y: horizonY - 10 }]
        });
      }

      function pushTrail(p, maxLen) {
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > maxLen) p.trail.shift();
      }

      function spawnTextSlice(cx, cy, waveIdx) {
        const totalBursts = TEXT_WAVE.length;
        const targetCap = IS_MOBILE ? 760 : 1200;
        const step = textPts.length > targetCap ? Math.ceil(textPts.length / targetCap) : 1;
        const textCenterY = clamp(H * 0.25, IS_MOBILE ? 92 : 86, Math.max(100, horizonY - bridgeTowerH - 58));

        for (let i = 0; i < textPts.length; i += step) {
          const pt = textPts[i];
          const tx = W * 0.5 + pt.x;
          // Assign each text pixel geographically to the closest of the 5 bursting rockets
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let b = 0; b < totalBursts; b++) {
            const d = Math.abs(tx - W * TEXT_WAVE[b].xf);
            if (d < bestDist) { bestDist = d; bestIdx = b; }
          }
          if (bestIdx !== waveIdx) continue;

          const ang = Math.random() * Math.PI * 2;
          const spd = 115 + Math.random() * 215;
          textSparks.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 20,
            tx,
            ty: textCenterY + pt.y,
            born: state.worldTime,
            fallRate: 18 + Math.random() * 34,
            phase: Math.random() * Math.PI * 2,
            color: Math.random() > 0.30 ? '#ffe19c' : '#ffffff',
            size: 1.45 + Math.random() * 0.95,
            trail: [{ x: cx, y: cy }]
          });
        }
      }

      function triggerTextBurst(cx, cy, spec, waveIdx) {
        const isHero = !!spec.isHero;
        skyFlash = Math.max(skyFlash, isHero ? 0.90 : 0.45);

        // Wide spherical gold-white burst shell for each of the 5 fireworks
        const ringCount = isHero ? (IS_MOBILE ? 120 : 180) : (IS_MOBILE ? 46 : 74);
        const speedScale = isHero ? (IS_MOBILE ? 240 : 345) : (IS_MOBILE ? 145 : 210);
        for (let i = 0; i < ringCount; i++) {
          const phi = Math.acos(1 - 2 * ((i + 0.5) / ringCount));
          const theta = Math.PI * (1 + Math.sqrt(5)) * i;
          const spd = speedScale * (0.82 + Math.random() * 0.32);
          sparks.push({
            x: cx, y: cy,
            vx: Math.sin(phi) * Math.cos(theta) * spd,
            vy: Math.cos(phi) * spd * 0.86 - 16,
            life: 0, maxLife: (isHero ? 2.5 : 1.8) + Math.random() * 0.75,
            drag: 0.952, gravity: 52,
            color: Math.random() > 0.28 ? spec.color : '#ffffff',
            size: (isHero ? 2.0 : 1.65) + Math.random() * 1.0,
            strobe: Math.random() < 0.38,
            trail: [{ x: cx, y: cy }]
          });
        }

        if (isHero) {
          // Wide jewel-toned peony sub-bursts across the central sky
          const jewelColors = ['#46ff9a', '#4ea8ff', '#ff527a', '#ffb838', '#c870ff', '#48f5ff', '#ff6438', '#e6ff64', '#ff70c8'];
          for (let s = 0; s < 9; s++) {
            const ang = (s / 9) * Math.PI * 2 + 0.25;
            const r = (IS_MOBILE ? 52 : 95) * (0.65 + Math.random() * 0.65);
            const sx = cx + Math.cos(ang) * r;
            const sy = cy + Math.sin(ang) * r * 0.74;
            const col = jewelColors[s];
            const subN = IS_MOBILE ? 34 : 52;
            for (let k = 0; k < subN; k++) {
              const ka = (k / subN) * Math.PI * 2 + Math.random() * 0.12;
              const ks = (IS_MOBILE ? 64 : 96) + Math.random() * 88;
              sparks.push({
                x: sx, y: sy,
                vx: Math.cos(ka) * ks,
                vy: Math.sin(ka) * ks,
                life: -(0.06 + s * 0.03),
                maxLife: 1.7 + Math.random() * 0.7,
                drag: 0.935, gravity: 40,
                color: col, size: 1.7 + Math.random() * 0.9, strobe: true,
                trail: [{ x: sx, y: sy }]
              });
            }
          }

          // Expansive sweeping golden weeping willow
          const wCount = IS_MOBILE ? 95 : 150;
          const wideSpread = Math.min(W * 0.44, IS_MOBILE ? 260 : 460);
          for (let i = 0; i < wCount; i++) {
            const ang = Math.PI * 0.05 + (i / (wCount - 1)) * Math.PI * 0.90;
            willows.push({
              x: cx, y: cy,
              vx: Math.cos(ang) * wideSpread * (0.72 + Math.random() * 0.46),
              vy: -Math.sin(ang) * (IS_MOBILE ? 130 : 210) * (0.70 + Math.random() * 0.40),
              life: -0.22, maxLife: 6.2 + Math.random() * 2.6,
              gravity: 56 + Math.random() * 18, drag: 0.955,
              twinkle: Math.random() * 6.28,
              trail: [{ x: cx, y: cy }]
            });
          }
        }

        // Feed this firework's slice of cursive sparks into "i wanna be urs"
        spawnTextSlice(cx, cy, waveIdx);
      }

      function triggerAccentBurst(cx, cy, spec) {
        skyFlash = Math.max(skyFlash, 0.44);
        const col1 = (spec && spec.color) || '#ffca78';
        const col2 = (spec && spec.sec) || '#ffffff';
        const kind = (spec && spec.kind) || 'peony';

        if (kind === 'willow') {
          const wn = IS_MOBILE ? 42 : 68;
          for (let i = 0; i < wn; i++) {
            const a = (i / wn) * Math.PI * 2 + (Math.random() - 0.5) * 0.1;
            const spd = (IS_MOBILE ? 105 : 165) + Math.random() * 125;
            willows.push({
              x: cx, y: cy,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd * 0.85,
              life: 0, maxLife: 4.5 + Math.random() * 1.8,
              gravity: 52 + Math.random() * 16, drag: 0.954,
              twinkle: Math.random() * 6.28,
              trail: [{ x: cx, y: cy }]
            });
          }
          return;
        }

        const n = IS_MOBILE ? 58 : 96;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
          const spd = (kind === 'chrysanthemum' ? (IS_MOBILE ? 120 : 175) : (IS_MOBILE ? 95 : 145)) + Math.random() * 125;
          sparks.push({
            x: cx, y: cy,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0, maxLife: (kind === 'chrysanthemum' ? 2.5 : 2.1) + Math.random() * 0.75,
            drag: kind === 'chrysanthemum' ? 0.958 : 0.948,
            gravity: 46,
            color: i % 3 === 0 ? col2 : col1,
            size: 1.7 + Math.random() * 0.95,
            strobe: Math.random() < 0.44,
            trail: [{ x: cx, y: cy }]
          });
        }
        if (kind === 'chrysanthemum') {
          for (let i = 0; i < 32; i++) {
            const a = (i / 32) * Math.PI * 2;
            const spd = 48 + Math.random() * 48;
            sparks.push({
              x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
              life: -0.05, maxLife: 1.5, drag: 0.935, gravity: 28,
              color: col2, size: 1.55, strobe: true,
              trail: [{ x: cx, y: cy }]
            });
          }
        }
      }

      function draw(t, dt, visTime) {
        if (!fwCanvas || !fwCtx) return;

        // 1. Launch 5 coordinated text-forming rockets fanned across the sky
        for (let i = 0; i < TEXT_WAVE.length; i++) {
          const tw = TEXT_WAVE[i];
          if (t > tw.t && !textWaveFired[i]) {
            textWaveFired[i] = true;
            launchRocket(W * tw.xf, H * tw.yf, { type: 'text', idx: i, isHero: tw.isHero, color: tw.color });
          }
        }
        // 2. Launch wide surrounding colorful bursts
        for (let i = 0; i < SURROUND_WAVE.length; i++) {
          const sw = SURROUND_WAVE[i];
          if (t > sw.t && !surroundFired[i]) {
            surroundFired[i] = true;
            launchRocket(W * sw.xf, H * sw.yf, { type: 'accent', ...sw });
          }
        }

        // Advance simulation physics
        if (dt > 0) {
          for (let i = rockets.length - 1; i >= 0; i--) {
            const r = rockets[i];
            r.x += r.vx * dt;
            r.y += r.vy * dt;
            r.vy += 168 * dt;
            pushTrail(r, 15);
            if (r.y <= r.targetY || r.vy >= -12) {
              if (r.spec.type === 'text') triggerTextBurst(r.x, r.y, r.spec, r.spec.idx);
              else triggerAccentBurst(r.x, r.y, r.spec);
              rockets.splice(i, 1);
            }
          }

          for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i];
            s.life += dt;
            if (s.life < 0) continue;
            if (s.life >= s.maxLife) { sparks.splice(i, 1); continue; }
            const damp = Math.pow(s.drag, dt * 60);
            s.vx *= damp; s.vy *= damp; s.vy += s.gravity * dt;
            s.x += s.vx * dt; s.y += s.vy * dt;
            pushTrail(s, 8);
          }

          for (let i = willows.length - 1; i >= 0; i--) {
            const w = willows[i];
            w.life += dt;
            if (w.life < 0) continue;
            if (w.life >= w.maxLife || w.y > horizonY + 12) { willows.splice(i, 1); continue; }
            const damp = Math.pow(w.drag, dt * 60);
            w.vx *= damp; w.vy *= damp; w.vy += w.gravity * dt;
            w.x += w.vx * dt; w.y += w.vy * dt;
            pushTrail(w, 13);
          }
        }

        // Clear trail layer completely EVERY frame -> ZERO grey residue!
        trailCtx.clearRect(0, 0, W, H);
        trailCtx.save();
        trailCtx.globalCompositeOperation = 'lighter';
        trailCtx.lineCap = 'round';
        trailCtx.lineJoin = 'round';

        for (let i = 0; i < rockets.length; i++) {
          const r = rockets[i];
          const tr = r.trail;
          for (let k = 1; k < tr.length; k++) {
            const frac = k / tr.length;
            trailCtx.globalAlpha = frac * 0.96;
            trailCtx.strokeStyle = frac > 0.65 ? '#fff6dc' : '#ffc978';
            trailCtx.lineWidth = (r.spec.isHero ? 2.6 : 2.1) * frac;
            trailCtx.beginPath();
            trailCtx.moveTo(tr[k - 1].x, tr[k - 1].y);
            trailCtx.lineTo(tr[k].x, tr[k].y);
            trailCtx.stroke();
          }
        }

        for (let i = 0; i < sparks.length; i++) {
          const s = sparks[i];
          if (s.life < 0) continue;
          const u = 1 - s.life / s.maxLife;
          const alphaCurve = Math.pow(u, 1.35);
          const twinkle = s.strobe && Math.sin(visTime * 28 + i) > 0.35 ? 1.35 : 1.0;
          const tr = s.trail;
          if (tr.length > 1) {
            trailCtx.strokeStyle = s.color;
            for (let k = 1; k < tr.length; k++) {
              const frac = k / tr.length;
              trailCtx.globalAlpha = clamp(alphaCurve * frac * twinkle, 0, 1);
              trailCtx.lineWidth = Math.max(0.5, s.size * (0.3 + 0.7 * u) * frac);
              trailCtx.beginPath();
              trailCtx.moveTo(tr[k - 1].x, tr[k - 1].y);
              trailCtx.lineTo(tr[k].x, tr[k].y);
              trailCtx.stroke();
            }
          }
          if (twinkle > 1.2) {
            trailCtx.globalAlpha = clamp(alphaCurve, 0, 1);
            trailCtx.fillStyle = '#ffffff';
            trailCtx.beginPath();
            trailCtx.arc(s.x, s.y, s.size * 0.85, 0, Math.PI * 2);
            trailCtx.fill();
          }
        }

        for (let i = 0; i < willows.length; i++) {
          const w = willows[i];
          if (w.life < 0) continue;
          const u = 1 - w.life / w.maxLife;
          const alphaCurve = Math.pow(u, 1.22);
          const hot = Math.sin(visTime * 19 + w.twinkle) > 0.4;
          const tr = w.trail;
          for (let k = 1; k < tr.length; k++) {
            const frac = k / tr.length;
            trailCtx.globalAlpha = clamp(alphaCurve * frac * 1.1, 0, 1);
            trailCtx.strokeStyle = hot && frac > 0.5 ? '#fff3c8' : '#f2b14e';
            trailCtx.lineWidth = Math.max(0.5, (hot ? 2.1 : 1.4) * frac);
            trailCtx.beginPath();
            trailCtx.moveTo(tr[k - 1].x, tr[k - 1].y);
            trailCtx.lineTo(tr[k].x, tr[k].y);
            trailCtx.stroke();
          }
          if (hot) {
            trailCtx.globalAlpha = clamp(alphaCurve, 0, 1);
            trailCtx.fillStyle = '#fff9df';
            trailCtx.beginPath();
            trailCtx.arc(w.x, w.y, 1.4, 0, Math.PI * 2);
            trailCtx.fill();
          }
        }
        trailCtx.globalAlpha = 1;
        trailCtx.restore();

        // Crisp pure night sky background
        const f = frameCtx;
        const sky = f.createLinearGradient(0, 0, 0, horizonY);
        sky.addColorStop(0, '#010206');
        sky.addColorStop(0.62, '#040610');
        sky.addColorStop(1, '#0e1120');
        f.fillStyle = sky;
        f.fillRect(0, 0, W, H);

        const rngS = createRng(55);
        for (let i = 0; i < 72; i++) {
          const sx = rngS() * W;
          const sy = rngS() * (horizonY - 40);
          const a = 0.25 + 0.35 * Math.sin(visTime * (1.2 + rngS() * 2.5) + i);
          f.fillStyle = `rgba(225,235,255,${a.toFixed(2)})`;
          f.fillRect(sx, sy, 1.35, 1.35);
        }

        if (skyFlash > 0.004) {
          if (dt > 0) skyFlash = Math.max(0, skyFlash - dt * 1.15);
          if (skyFlash < 0.004) skyFlash = 0;
          const fg = f.createRadialGradient(W * 0.5, H * 0.28, 12, W * 0.5, H * 0.28, W * 0.62);
          fg.addColorStop(0, `rgba(255, 224, 165, ${skyFlash * 0.26})`);
          fg.addColorStop(0.45, `rgba(255, 148, 86, ${skyFlash * 0.12})`);
          fg.addColorStop(1, 'rgba(0,0,0,0)');
          f.fillStyle = fg;
          f.fillRect(0, 0, W, horizonY);
        }

        glowCtx.clearRect(0, 0, glowC.width, glowC.height);
        if ('filter' in glowCtx) glowCtx.filter = 'blur(5px)';
        glowCtx.drawImage(trailC, 0, 0, glowC.width, glowC.height);
        if ('filter' in glowCtx) glowCtx.filter = 'none';

        f.save();
        f.globalCompositeOperation = 'lighter';
        f.globalAlpha = 0.85;
        f.drawImage(glowC, 0, 0, W, H);
        f.globalAlpha = 1.0;
        f.drawImage(trailC, 0, 0, W, H);

        // Text sparks streaming from all 5 bursts into "i wanna be urs"
        const fallStart = 15.2;
        for (let i = 0; i < textSparks.length; i++) {
          const p = textSparks[i];
          const age = t - p.born;
          if (dt > 0) {
            const gAmt = smoothstep(0.60, 2.25, age);
            const damp = Math.pow(0.925, dt * 60);
            p.vx *= damp; p.vy *= damp;
            p.x += p.vx * dt; p.y += p.vy * dt;
            if (gAmt > 0 && t < fallStart) {
              const pull = 1 - Math.exp(-dt * (1.3 + gAmt * 5.2));
              p.x += (p.tx - p.x) * pull;
              p.y += (p.ty - p.y) * pull;
            } else if (t >= fallStart) {
              p.y += p.fallRate * (t - fallStart) * dt * 1.4;
              p.x += Math.sin(visTime * 1.8 + p.phase) * 10 * dt;
            }
            pushTrail(p, gAmt > 0.85 ? 2 : 5);
          }

          const fade = t >= fallStart ? clamp(1 - (t - fallStart) / 3.4, 0, 1) : 1;
          const flick = 0.65 + 0.35 * Math.sin(visTime * 7.5 + p.phase);
          const alpha = fade * flick * smoothstep(0.0, 0.28, age);
          if (alpha < 0.02) continue;

          if (p.trail.length > 1 && age < 2.5) {
            f.strokeStyle = p.color;
            f.lineWidth = p.size * 0.85;
            f.globalAlpha = alpha * 0.45;
            f.beginPath();
            f.moveTo(p.trail[0].x, p.trail[0].y);
            for (let k = 1; k < p.trail.length; k++) f.lineTo(p.trail[k].x, p.trail[k].y);
            f.stroke();
          }
          f.fillStyle = p.color;
          f.globalAlpha = alpha;
          f.beginPath();
          f.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          f.fill();
          if (i % 3 === 0) {
            f.globalAlpha = alpha * 0.22;
            f.beginPath();
            f.arc(p.x, p.y, p.size * 3.6, 0, Math.PI * 2);
            f.fill();
          }
        }
        f.globalAlpha = 1;
        f.restore();

        // City skyline, twin gothic bridges & woven web text (+ warm fireworks illumination)
        const panX = state.lookX * 10;
        f.drawImage(cityC, panX, 0, W, H);
        f.save();
        f.globalCompositeOperation = 'lighter';
        f.globalAlpha = 0.16 + skyFlash * 0.56;
        f.drawImage(webGlowC, panX, 0, W, H);
        f.restore();

        // Composite final view + rippled water reflection
        fwCtx.clearRect(0, 0, W, H);
        fwCtx.drawImage(frameC, 0, 0, W, H);

        const waterH = H - horizonY;
        const waterBase = fwCtx.createLinearGradient(0, horizonY, 0, H);
        waterBase.addColorStop(0, '#080c18');
        waterBase.addColorStop(1, '#020308');
        fwCtx.fillStyle = waterBase;
        fwCtx.fillRect(0, horizonY, W, waterH);

        fwCtx.save();
        fwCtx.globalAlpha = 0.52;
        for (let y = 0; y < waterH; y += 3) {
          const srcY = horizonY - y * 1.15 - 3;
          if (srcY < 0) break;
          if (srcY + 3 > H) continue;
          const waveOff = Math.sin(y * 0.14 + visTime * 2.4) * (1.2 + y * 0.032) + Math.cos(y * 0.07 - visTime * 1.6) * 1.4;
          fwCtx.drawImage(frameC, 0, srcY * DPR, W * DPR, 3 * DPR, waveOff, horizonY + y, W, 3);
        }
        fwCtx.restore();

        const sheen = fwCtx.createLinearGradient(0, horizonY, 0, H);
        sheen.addColorStop(0, 'rgba(3, 5, 12, 0.20)');
        sheen.addColorStop(0.55, 'rgba(3, 5, 12, 0.54)');
        sheen.addColorStop(1, 'rgba(2, 3, 8, 0.86)');
        fwCtx.fillStyle = sheen;
        fwCtx.fillRect(0, horizonY, W, waterH);
      }

      return { resize, refreshText, reset, draw };
    }
    /* =====================================================================
       WORLD 3: THE FROZEN LAKE (3D Alpine Massif, Boreal Forest, 4 Flower Species)
       ===================================================================== */
    function buildFrozenLakeWorld() {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, W / H, 0.08, 460);
      let risePos = 0;
      const uniforms = {
        uTime: { value: 0 },
        uLocalTime: { value: 0 },
        uLift: { value: 0 },
        uRise: { value: 0 },
        uDpr: { value: DPR }
      };

      /* 1. Arctic Night Sky + Multi-Ribbon Aurora Borealis */
      const auroraMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { uTime: uniforms.uTime },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec3 vDir;
          float hash21(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.5);
            return fract(p.x * p.y);
          }
          float ribbon(vec2 p, float freq, float speed, float shift, float yBase) {
            float wave = sin(p.x * freq + uTime * speed + shift) * 0.078
                       + sin(p.x * freq * 2.1 - uTime * speed * 0.65 + shift * 1.4) * 0.032;
            float dy = p.y - (yBase + wave);
            float band = smoothstep(-0.022, 0.032, dy) * exp(-max(0.0, dy) * 4.2);
            float rays = 0.50 + 0.50 * sin(p.x * 28.0 + uTime * 0.8 + sin(p.x * 7.5 + shift) * 2.6);
            rays *= 0.64 + 0.36 * sin(p.x * 62.0 - uTime * 1.25);
            return band * rays;
          }
          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y, 0.0, 1.0);
            vec3 sky = mix(vec3(0.055, 0.132, 0.22), vec3(0.008, 0.022, 0.058), smoothstep(0.0, 0.68, h));
            vec2 suv = vec2(atan(d.x, d.z + 0.00001) * 48.0, asin(clamp(d.y, -1.0, 1.0)) * 56.0);
            float sr = hash21(floor(suv));
            if (sr > 0.966 && h > 0.06) {
              float tw = 0.55 + 0.45 * sin(uTime * 2.4 + sr * 55.0);
              sky += vec3(0.88, 0.96, 1.0) * (1.0 - smoothstep(0.0, 0.22, length(fract(suv) - 0.5))) * tw;
            }
            vec2 ap = vec2(atan(d.x, -d.z + 0.00001), h);
            float r1 = ribbon(ap, 2.3, 0.24, 0.2, 0.18);
            float r2 = ribbon(ap, 3.2, -0.18, 2.1, 0.27);
            float r3 = ribbon(ap, 1.7, 0.14, 4.3, 0.22);
            vec3 aur = vec3(0.14, 0.95, 0.64) * r1 * 0.78
                     + vec3(0.18, 0.78, 0.96) * r2 * 0.58
                     + mix(vec3(0.14, 0.92, 0.66), vec3(0.58, 0.30, 0.92), smoothstep(0.24, 0.58, h)) * r3 * 0.68;
            aur *= smoothstep(0.04, 0.15, h) * (1.0 - smoothstep(0.70, 0.92, h));
            gl_FragColor = vec4(sky + aur, 1.0);
          }
        `
      });
      scene.add(new THREE.Mesh(new THREE.SphereGeometry(320, 48, 32), auroraMat));

      /* 2. FR REALISTIC Glacial Frozen Lake (Exact Reflected Aurora + Subsurface Cracks + Bubbles + Cabin Glow) */
      const deepCrackTex = makeIceCracksTexture(true);
      deepCrackTex.repeat.set(12, 12);
      const surfCrackTex = makeIceCracksTexture(false);
      surfCrackTex.repeat.set(8, 8);

      const iceMat = new THREE.ShaderMaterial({
        uniforms: {
          uDeepCrack: { value: deepCrackTex },
          uSurfCrack: { value: surfCrackTex },
          uTime: uniforms.uTime
        },
        vertexShader: `
          varying vec3 vW;
          varying vec3 vV;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vW = wp.xyz;
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uDeepCrack;
          uniform sampler2D uSurfCrack;
          uniform float uTime;
          varying vec3 vW;
          varying vec3 vV;

          float hash(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 41.2);
            return fract(p.x * p.y);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          float ribbon(vec2 p, float freq, float speed, float shift, float yBase) {
            float wave = sin(p.x * freq + uTime * speed + shift) * 0.078
                       + sin(p.x * freq * 2.1 - uTime * speed * 0.65 + shift * 1.4) * 0.032;
            float dy = p.y - (yBase + wave);
            float band = smoothstep(-0.022, 0.032, dy) * exp(-max(0.0, dy) * 4.2);
            float rays = 0.52 + 0.48 * sin(p.x * 20.0 + uTime * 0.8 + sin(p.x * 6.0 + shift) * 2.2);
            return band * rays;
          }
          float bubbles(vec2 p) {
            vec2 cell = floor(p);
            vec2 lc = fract(p) - 0.5;
            float r = hash(cell);
            if (r < 0.70) return 0.0;
            vec2 off = vec2(hash(cell + 3.1) - 0.5, hash(cell + 7.7) - 0.5) * 0.46;
            return 1.0 - smoothstep(0.02, 0.085 + r * 0.065, length(lc - off));
          }

          void main() {
            vec3 V = normalize(vV);
            vec2 pOffset = V.xz / (abs(V.y) + 0.24);
            vec2 wuv = vW.xz * 0.044;

            vec4 deepCk = texture2D(uDeepCrack, wuv * 0.82 - pOffset * 0.082);
            vec4 midCk = texture2D(uDeepCrack, wuv * 1.15 - pOffset * 0.045 + vec2(0.31, 0.17));
            vec4 surfCk = texture2D(uSurfCrack, wuv * 1.48);

            // Multi-depth columnar trapped methane bubbles
            float bub = bubbles(vW.xz * 1.5 - pOffset * 0.18) * 0.55
                      + bubbles(vW.xz * 2.2 - pOffset * 0.36 + 7.3) * 0.42
                      + bubbles(vW.xz * 3.1 - pOffset * 0.58 + 19.1) * 0.28;

            float frostNoise = noise(vW.xz * 0.13) * 0.65 + noise(vW.xz * 0.42) * 0.35;
            float dist = length(vW.xz);
            float snowBank = smoothstep(0.60, 0.86, frostNoise) * (0.10 + 0.44 * smoothstep(26.0, 96.0, dist));
            float shoreIce = smoothstep(82.0, 114.0, -vW.z) * 0.55;

            float microBump = (noise(vW.xz * 1.05) - 0.5) * 0.055;
            vec3 R = normalize(vec3(-V.x + microBump, max(0.03, abs(V.y)), -V.z + microBump));
            vec2 ap = vec2(atan(R.x, -R.z + 0.00001), clamp(R.y, 0.0, 1.0));
            vec3 aurRefl = vec3(0.025, 0.068, 0.125)
                         + vec3(0.14, 0.90, 0.60) * ribbon(ap, 2.3, 0.24, 0.2, 0.16) * 0.42
                         + vec3(0.18, 0.72, 0.92) * ribbon(ap, 3.2, -0.18, 2.1, 0.25) * 0.34
                         + vec3(0.46, 0.30, 0.84) * ribbon(ap, 1.7, 0.14, 4.3, 0.20) * 0.30;

            float fresnel = pow(max(0.0001, 1.0 - max(0.0, V.y)), 3.0);
            vec3 abyss = mix(vec3(0.008, 0.026, 0.056), vec3(0.028, 0.072, 0.128), clamp(dist / 100.0, 0.0, 1.0));

            vec3 col = abyss
                     + vec3(0.16, 0.46, 0.70) * (deepCk.a * 0.65 + midCk.a * 0.38)
                     + vec3(0.68, 0.86, 0.96) * bub * 0.34;
            col = mix(col, aurRefl, fresnel * 0.72);
            col += vec3(0.84, 0.95, 1.0) * surfCk.a * (1.0 - smoothstep(26.0, 108.0, dist) * 0.72) * 0.88;
            col = mix(col, vec3(0.46, 0.62, 0.76), clamp(snowBank + shoreIce, 0.0, 0.82));

            // Long shimmering amber trail reflecting straight from the distant cabin (~50 km lake perspective)
            float gx = (vW.x + 3.0) / (1.55 + (-vW.z) * 0.032);
            float cabinRefl = exp(-(gx * gx)) * (1.0 - smoothstep(-32.0, -6.0, vW.z)) * smoothstep(-118.0, -90.0, vW.z);
            col += vec3(1.0, 0.72, 0.38) * cabinRefl * (0.34 + 0.16 * sin(vW.z * 0.85 + uTime * 1.4));

            // Subtle moonlight-aqua pool beneath the hero bloom
            col += vec3(0.46, 0.80, 1.0) * exp(-dot(vW.xz, vW.xz) * 0.16) * 0.28;

            // Smooth arctic mist near the far forested shoreline
            float fog = smoothstep(66.0, 175.0, dist);
            col = mix(col, vec3(0.052, 0.112, 0.195), fog * 0.82);
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
      const lakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(380, 380), iceMat);
      lakeMesh.rotation.x = -Math.PI / 2;
      scene.add(lakeMesh);

      /* 3. True 3D Sculpted Ridged fBm Alpine Mountain Ranges */
      function hash2(x, y, seed) {
        const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
        return s - Math.floor(s);
      }
      function valNoise(x, y, seed) {
        const ix = Math.floor(x), iy = Math.floor(y);
        const fx = x - ix, fy = y - iy;
        const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
        return lerp(
          lerp(hash2(ix, iy, seed), hash2(ix + 1, iy, seed), ux),
          lerp(hash2(ix, iy + 1, seed), hash2(ix + 1, iy + 1, seed), ux),
          uy
        );
      }
      function ridgedFbm(x, y, seed) {
        let sum = 0, amp = 0.55, freq = 1.0;
        for (let o = 0; o < 4; o++) {
          const n = 1.0 - Math.abs(valNoise(x * freq, y * freq, seed + o * 19.3) * 2.0 - 1.0);
          sum += n * n * amp;
          freq *= 2.12;
          amp *= 0.48;
        }
        return sum;
      }

      const mountainMat = new THREE.ShaderMaterial({
        uniforms: { uTime: uniforms.uTime },
        vertexShader: `
          varying vec3 vW;
          varying vec3 vN;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vW = wp.xyz;
            vN = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec3 vW;
          varying vec3 vN;
          void main() {
            vec3 N = normalize(vN);
            float dist = length(vW.xz);
            float h = clamp(vW.y / 68.0, 0.0, 1.0);
            float slope = clamp(N.y, 0.0, 1.0);

            // Real rock faces on steep ridges, deep snowpack on ledges & summits
            float snowMask = smoothstep(0.32, 0.72, slope + h * 0.48 + sin(vW.x * 0.09 + vW.z * 0.07) * 0.08);
            vec3 granite = vec3(0.055, 0.092, 0.148) * (0.75 + 0.25 * sin(vW.y * 0.65 + vW.x * 0.05));
            vec3 snow = vec3(0.46, 0.62, 0.76);
            vec3 base = mix(granite, snow, snowMask);

            // Moonlight key + emerald aurora bounce light from high northern sky
            vec3 moonDir = normalize(vec3(0.42, 0.56, 0.71));
            float diff = 0.26 + 0.74 * max(0.0, dot(N, moonDir));
            float aurLight = max(0.0, dot(N, normalize(vec3(-0.2, 0.85, 0.25)))) * (0.28 + 0.12 * sin(uTime * 0.45 + vW.x * 0.02));
            vec3 col = base * diff + vec3(0.08, 0.46, 0.36) * aurLight * snowMask * 0.85;

            // Smooth atmospheric depth haze pulling far peaks kilometers into distance
            float fog = smoothstep(102.0, 235.0, dist);
            col = mix(col, vec3(0.052, 0.118, 0.205), fog * 0.78);
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });

      function buildSculptedRange(radiusZ, spanX, depthZ, maxH, valleyDip, seed) {
        const sx = 128;
        const sz = 14;
        const pos = [];
        const idx = [];
        for (let iz = 0; iz <= sz; iz++) {
          const vz = iz / sz; // 0 = front lake edge, 1 = back ridge
          for (let ix = 0; ix <= sx; ix++) {
            const ux = ix / sx;
            const worldX = (ux - 0.5) * spanX;
            const curveBack = (worldX * worldX) * 0.0014;
            const worldZ = radiusZ - vz * depthZ + curveBack;

            // Dramatic twin mountain flanks framing the central valley behind the lodge
            const ridgeEnv = Math.sin(vz * Math.PI);
            const valley = 1.0 - valleyDip * Math.exp(-Math.pow((ux - 0.48) * 4.1, 2));
            const peakNoise = ridgedFbm(ux * 6.8, vz * 2.4, seed);
            const h = Math.max(-0.5, peakNoise * maxH * ridgeEnv * valley - (vz === 0 || vz === 1 ? 0.6 : 0));
            pos.push(worldX, h, worldZ);
          }
        }
        const stride = sx + 1;
        for (let iz = 0; iz < sz; iz++) {
          for (let ix = 0; ix < sx; ix++) {
            const a = iz * stride + ix;
            const b = a + 1;
            const c = a + stride;
            const d = c + 1;
            idx.push(a, c, b, b, c, d);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return new THREE.Mesh(geo, mountainMat);
      }

      scene.add(buildSculptedRange(-162, 430, 56, 78, 0.42, 19));  // Towering far glacial massif (~2 km behind cabin)
      scene.add(buildSculptedRange(-132, 360, 34, 42, 0.56, 47));  // Mid-range alpine shoulders
      scene.add(buildSculptedRange(-106, 310, 22, 12, 0.72, 83));  // Far shoreline forested hills meeting the ice

      /* 4. Panoramic Snow-Laden Boreal Pine Forest Wrapping the Entire Lake Shoreline! */
      function buildBorealPineGeo() {
        const parts = [];
        const trunk = new THREE.CylinderGeometry(0.11, 0.18, 1.35, 5);
        trunk.translate(0, 0.65, 0);
        const setTier = (g, tVal) => {
          const cnt = g.attributes.position.count;
          const b = new Float32Array(cnt * 4);
          for (let i = 0; i < cnt; i++) b[i * 4 + 3] = tVal;
          g.setAttribute('aBloom', new THREE.BufferAttribute(b, 4));
          return g;
        };
        parts.push(setTier(trunk, -1.0));
        [
          { r: 1.52, h: 2.15, y: 2.05 },
          { r: 1.24, h: 1.95, y: 3.15 },
          { r: 0.96, h: 1.75, y: 4.18 },
          { r: 0.68, h: 1.55, y: 5.05 },
          { r: 0.42, h: 1.30, y: 5.82 }
        ].forEach((tier, ti) => {
          const cone = new THREE.ConeGeometry(tier.r, tier.h, 7);
          cone.rotateY(ti * 0.52);
          cone.translate(0, tier.y, 0);
          parts.push(setTier(cone, ti / 4));
        });
        return mergeSimpleGeos(parts);
      }

      const pineGeo = buildBorealPineGeo();
      const pineCount = IS_MOBILE ? 220 : 420;
      const pineInst = new Float32Array(pineCount * 4); // x, yOffset, z, scale
      const rngP = createRng(9042);

      for (let i = 0; i < pineCount; i++) {
        const u = i / pineCount;
        // Wide horseshoe amphitheater wrapping the far shoreline around left & right flanks
        const angle = (u - 0.5) * Math.PI * 1.12 + (rngP() - 0.5) * 0.08;
        const distBank = 104 + rngP() * 28;
        let px = Math.sin(angle) * distBank * 1.22;
        let pz = -Math.cos(angle) * distBank;
        // Keep tiny clear opening directly in front of the distant cabin pier
        if (Math.abs(px + 3.0) < 6.8 && pz > -114.5) {
          pz -= 9.5 + rngP() * 8.0;
        }
        const hillLift = Math.max(0, (-pz - 106) * 0.14);
        pineInst[i * 4 + 0] = px;
        pineInst[i * 4 + 1] = hillLift;
        pineInst[i * 4 + 2] = pz;
        pineInst[i * 4 + 3] = 0.85 + rngP() * 0.95;
      }
      pineGeo.setAttribute('aInst', new THREE.InstancedBufferAttribute(pineInst, 4));

      const pineMat = new THREE.ShaderMaterial({
        uniforms: { uTime: uniforms.uTime },
        vertexShader: `
          attribute vec4 aBloom;
          attribute vec4 aInst;
          uniform float uTime;
          varying vec3 vN;
          varying float vTier;
          varying float vDist;
          varying float vY;
          void main() {
            vTier = aBloom.w;
            vec3 p = position * aInst.w;
            float sway = sin(uTime * 0.9 + aInst.x * 0.25 + aInst.z * 0.18) * 0.065 * max(0.0, position.y);
            p.x += sway;
            vec3 wp = p + vec3(aInst.x, aInst.y, aInst.z);
            vN = normalize(normal);
            vY = position.y / 6.5;
            vDist = length(wp.xz);
            gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vN;
          varying float vTier;
          varying float vDist;
          varying float vY;
          void main() {
            if (vTier < -0.5) {
              gl_FragColor = vec4(0.032, 0.042, 0.058, 1.0);
              return;
            }
            float up = max(0.0, vN.y);
            vec3 needles = vec3(0.024, 0.062, 0.072);
            vec3 snowCap = vec3(0.42, 0.58, 0.72);
            float snow = smoothstep(0.28, 0.62, up + vY * 0.18);
            vec3 col = mix(needles, snowCap, snow * 0.76);
            // Subtle aurora rim from above
            col += vec3(0.05, 0.28, 0.24) * up * 0.48;
            float fog = smoothstep(78.0, 178.0, vDist);
            gl_FragColor = vec4(mix(col, vec3(0.052, 0.112, 0.195), fog * 0.74), 1.0);
          }
        `
      });
      const pineMesh = new THREE.InstancedMesh(pineGeo, pineMat, pineCount);
      pineMesh.frustumCulled = false;
      const ident = new THREE.Matrix4();
      for (let i = 0; i < pineCount; i++) pineMesh.setMatrixAt(i, ident);
      pineMesh.instanceMatrix.needsUpdate = true;
      scene.add(pineMesh);

      /* 5. Realistic Distant Timber A-Frame Chalet + Pier + Smoke (~50 km Far Scale) */
      const cabin = new THREE.Group();
      cabin.position.set(-3.0, 0.0, -108.0);
      cabin.scale.setScalar(0.95);

      const darkTimber = new THREE.MeshBasicMaterial({ color: 0x0d131d });
      const snowRoofMat = new THREE.MeshBasicMaterial({ color: 0x5c7c96 });

      const snowMound = new THREE.Mesh(new THREE.SphereGeometry(5.6, 12, 8), new THREE.MeshBasicMaterial({ color: 0x364f68 }));
      snowMound.scale.set(1.5, 0.18, 1.1);
      snowMound.position.y = -0.15;
      cabin.add(snowMound);

      // Tiny wooden lake dock stretching slightly onto the frozen ice
      const dock = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 4.4), darkTimber);
      dock.position.set(0, 0.16, 3.6);
      cabin.add(dock);
      [-0.48, 0.48].forEach((px) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 0.14), darkTimber);
        post.position.set(px, 0.45, 5.5);
        cabin.add(post);
        const lan = new THREE.Sprite(new THREE.SpriteMaterial({
          map: makeGlowTexture('rgba(255,214,138,0.95)', 'rgba(255,148,68,0.34)'),
          blending: THREE.AdditiveBlending, transparent: true, depthWrite: false
        }));
        lan.position.set(px, 0.96, 5.5);
        lan.scale.set(1.9, 1.9, 1);
        cabin.add(lan);
      });

      const baseDeck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 3.2), darkTimber);
      baseDeck.position.y = 0.24;
      cabin.add(baseDeck);
      const body = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.55, 2.5), darkTimber);
      body.position.y = 1.06;
      cabin.add(body);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.85, 2.55, 4), darkTimber);
      roof.position.y = 2.95;
      roof.rotation.y = Math.PI * 0.25;
      cabin.add(roof);

      const snowCap = new THREE.Mesh(new THREE.ConeGeometry(2.94, 2.58, 4), snowRoofMat);
      snowCap.position.set(0, 3.05, -0.05);
      snowCap.rotation.y = Math.PI * 0.25;
      snowCap.scale.set(1.03, 0.85, 1.03);
      cabin.add(snowCap);

      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.5, 0.36), darkTimber);
      chimney.position.set(0.82, 3.15, -0.45);
      cabin.add(chimney);

      const winMat = new THREE.MeshBasicMaterial({ color: 0xffd592 });
      const lowerWin = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.82), winMat);
      lowerWin.position.set(0, 1.05, 1.27);
      cabin.add(lowerWin);
      const loftWin = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.56), winMat);
      loftWin.position.set(0, 2.22, 1.02);
      cabin.add(loftWin);

      const mullionMat = new THREE.MeshBasicMaterial({ color: 0x161214 });
      const mV = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.84), mullionMat);
      mV.position.set(0, 1.05, 1.28);
      cabin.add(mV);
      const mH = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.06), mullionMat);
      mH.position.set(0, 1.05, 1.28);
      cabin.add(mH);

      const hearthHalo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeGlowTexture('rgba(255,216,148,0.88)', 'rgba(255,142,68,0.28)'),
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false
      }));
      hearthHalo.position.set(0, 1.15, 1.65);
      hearthHalo.scale.set(16.0, 12.5, 1);
      cabin.add(hearthHalo);

      const smokeTex = makeSmokeTexture();
      const smokePuffs = [];
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: smokeTex, transparent: true, depthWrite: false, opacity: 0.24
        }));
        cabin.add(sp);
        smokePuffs.push({ sp, phase: i / 6 });
      }
      scene.add(cabin);

      /* 6. HERO Moonlit Sacred Lotus (Double-Cupped Ribbed Opalescent Petals + Reflection) */
      const heroPetalGeo = createCuppedPetalGeo(0.76, 1.56, 0.22, 0.28, 0.0, true);
      const sepalGeo = createCuppedPetalGeo(0.62, 1.02, 0.14, 0.16, 0.0, true);
      const heroPetalMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uTime: uniforms.uTime, uDim: { value: 1.0 } },
        vertexShader: `
          varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime; uniform float uDim;
          varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main() {
            vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
            vec3 V = normalize(vV);
            float fres = pow(max(0.0001, 1.0 - max(0.0, dot(N, V))), 1.85);
            float ribs = 0.5 + 0.5 * sin((vUv.x - 0.5) * 44.0 + vUv.y * 4.0);
            float midDx = (vUv.x - 0.5) * 14.0;
            float midrib = exp(-(midDx * midDx)) * (1.0 - vUv.y * 0.4);
            float tipGlow = smoothstep(0.56, 1.0, vUv.y);
            vec3 col = mix(vec3(0.11, 0.28, 0.58), vec3(0.56, 0.84, 0.98), vUv.y * 0.85);
            col += vec3(0.95, 0.68, 0.78) * (1.0 - vUv.y) * 0.26;
            col += vec3(0.32, 0.66, 0.92) * (ribs * 0.12 + midrib * 0.28);
            col += vec3(0.94, 0.98, 1.0) * (fres * 1.05 + tipGlow * 0.36);
            col += vec3(1.0, 0.64, 0.42) * exp(-vUv.y * 4.8) * 0.52;
            float alpha = clamp((0.38 + fres * 0.56 + tipGlow * 0.22) * uDim, 0.0, 0.94);
            gl_FragColor = vec4(col * (0.86 + 0.22 * uDim), alpha);
          }
        `
      });
      const reflPetalMat = heroPetalMat.clone();
      reflPetalMat.uniforms = { uTime: uniforms.uTime, uDim: { value: 0.34 } };

      const heroPetalPivots = [];
      const reflPetalPivots = [];
      function buildHeroLotus(isRefl) {
        const g = new THREE.Group();
        const mat = isRefl ? reflPetalMat : heroPetalMat;
        const pivots = isRefl ? reflPetalPivots : heroPetalPivots;
        const tiers = [
          { n: 6, rad: 0.12, sc: 0.66, closed: 0.15, open: 0.40, geo: heroPetalGeo },
          { n: 9, rad: 0.21, sc: 0.92, closed: 0.28, open: 0.86, geo: heroPetalGeo },
          { n: 12, rad: 0.30, sc: 1.12, closed: 0.42, open: 1.28, geo: heroPetalGeo },
          { n: 8, rad: 0.34, sc: 0.94, closed: 0.72, open: 1.50, geo: sepalGeo }
        ];
        tiers.forEach((tr, ti) => {
          for (let i = 0; i < tr.n; i++) {
            const h = new THREE.Group();
            h.rotation.y = (i / tr.n) * Math.PI * 2 + ti * 0.34;
            const p = new THREE.Group();
            p.position.set(0, 0.04, tr.rad);
            const m = new THREE.Mesh(tr.geo, mat);
            m.scale.setScalar(tr.sc);
            p.add(m);
            h.add(p);
            g.add(h);
            pivots.push({ p, closed: tr.closed, open: tr.open, tier: ti, phase: i * 0.48 + ti });
          }
        });
        if (!isRefl) {
          const filMat = new THREE.MeshBasicMaterial({ color: 0xffd092 });
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2;
            const r = 0.08 + (i % 2) * 0.06;
            const fil = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.40, 4), filMat);
            fil.position.set(Math.cos(a) * r, 0.22, Math.sin(a) * r);
            fil.rotation.z = -Math.cos(a) * 0.22;
            fil.rotation.x = Math.sin(a) * 0.22;
            g.add(fil);
            const tip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff5d4 }));
            tip.position.set(Math.cos(a) * (r + 0.05), 0.43, Math.sin(a) * (r + 0.05));
            g.add(tip);
          }
        }
        const coreHalo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: makeGlowTexture('rgba(255,240,210,0.95)', 'rgba(255,158,92,0.48)'),
          blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: isRefl ? 0.24 : 0.82
        }));
        coreHalo.position.y = 0.42;
        coreHalo.scale.setScalar(isRefl ? 2.0 : 2.8);
        g.add(coreHalo);
        return g;
      }
      const heroLotus = buildHeroLotus(false);
      heroLotus.position.set(0, 0.03, 0);
      scene.add(heroLotus);
      const heroLotusRefl = buildHeroLotus(true);
      heroLotusRefl.position.set(0, -0.04, 0);
      heroLotusRefl.scale.y = -1;
      scene.add(heroLotusRefl);

      /* 7. 4 DISTINCT AESTHETIC FLOWER SPECIES — Staggered Natural Bloom + Living Breeze! */
      function tagBloom(geo, ang, closed, open, tier) {
        const cnt = geo.attributes.position.count;
        const b = new Float32Array(cnt * 4);
        for (let v = 0; v < cnt; v++) {
          b[v * 4 + 0] = ang;
          b[v * 4 + 1] = closed;
          b[v * 4 + 2] = open;
          b[v * 4 + 3] = tier;
        }
        geo.setAttribute('aBloom', new THREE.BufferAttribute(b, 4));
        return geo;
      }

      // Species 1: Frost Star Lily / Orchid (6 slender gracefully recurved star petals)
      const starParts = [];
      const lilyOuter = createCuppedPetalGeo(0.28, 1.38, 0.08, 0.42, 0.0, true);
      const lilyInner = createCuppedPetalGeo(0.36, 1.22, 0.14, 0.32, 0.0, true);
      for (let i = 0; i < 3; i++) {
        starParts.push(tagBloom(lilyOuter.clone(), (i / 3) * Math.PI * 2, 0.16, 1.24, 0.0));
        starParts.push(tagBloom(lilyInner.clone(), ((i + 0.5) / 3) * Math.PI * 2, 0.10, 0.88, 0.35));
      }
      const starLilyGeo = mergeSimpleGeos(starParts);

      // Species 2: Winter Frost Peony / Rose (20 lush Fibonacci cupped ruffled petals)
      const peonyParts = [];
      const rosePetal = createCuppedPetalGeo(0.56, 0.78, 0.22, 0.20, 0.02, false);
      const goldenAng = 2.39996323;
      for (let i = 0; i < 20; i++) {
        const f = i / 19;
        const g = rosePetal.clone();
        g.scale(0.58 + f * 0.62, 0.64 + f * 0.52, 0.6 + f * 0.5);
        peonyParts.push(tagBloom(g, i * goldenAng, 0.14 + f * 0.22, 0.36 + f * 0.96, 0.65 - f * 0.65));
      }
      const peonyGeo = mergeSimpleGeos(peonyParts);

      // Species 3: Aurora Crystal Tulip (tall slender swaying goblet bloom on stem)
      const tulipParts = [];
      const tStem = new THREE.CylinderGeometry(0.024, 0.036, 0.95, 5);
      tStem.translate(0, 0.47, 0);
      tulipParts.push(tagBloom(tStem, 0, 0, 0, -1.0));
      const tPetal = createCuppedPetalGeo(0.46, 0.98, 0.22, -0.06, 0.0, true);
      for (let i = 0; i < 6; i++) {
        const g = tPetal.clone();
        g.translate(0, 0.88, 0.02);
        tulipParts.push(tagBloom(g, (i / 6) * Math.PI * 2 + (i % 2) * 0.08, 0.08, 0.38 + (i % 2) * 0.14, (i % 2) * 0.22));
      }
      const tulipGeo = mergeSimpleGeos(tulipParts);

      // Species 4: Compact Ice Lotus (crisp pointed multi-whorl water bloom)
      const lotusParts = [];
      const lPetal = createCuppedPetalGeo(0.48, 1.02, 0.16, 0.22, 0.0, true);
      [
        { n: 5, sc: 0.68, closed: 0.14, open: 0.44, tier: 0.6 },
        { n: 8, sc: 0.94, closed: 0.30, open: 1.00, tier: 0.25 },
        { n: 10, sc: 1.08, closed: 0.44, open: 1.38, tier: 0.0 }
      ].forEach((tr) => {
        for (let i = 0; i < tr.n; i++) {
          const g = lPetal.clone();
          g.scale(tr.sc, tr.sc, tr.sc);
          lotusParts.push(tagBloom(g, (i / tr.n) * Math.PI * 2 + tr.tier, tr.closed, tr.open, tr.tier));
        }
      });
      const iceLotusGeo = mergeSimpleGeos(lotusParts);

      function makeSpeciesMat(baseHex, tipHex, coreHex) {
        return new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, side: THREE.DoubleSide,
          uniforms: {
            uTime: uniforms.uTime,
            uLocalTime: uniforms.uLocalTime,
            uBase: { value: new THREE.Color(baseHex) },
            uTip: { value: new THREE.Color(tipHex) },
            uCore: { value: new THREE.Color(coreHex) }
          },
          vertexShader: `
            attribute vec4 aBloom;
            attribute vec4 aInst; // x, bloomStartSec, z, scale
            uniform float uTime;
            uniform float uLocalTime;
            varying vec2 vUv;
            varying float vDist;
            varying float vStem;
            varying float vOpen;
            void main() {
              vUv = uv;
              vStem = aBloom.w < -0.5 ? 1.0 : 0.0;
              // Staggered organic opening per flower (outer sepals relax FIRST!)
              float myStart = aInst.y + max(0.0, aBloom.w) * 1.6;
              float progress = clamp((uLocalTime - myStart) / 4.2, 0.0, 1.0);
              // Gentle natural overshoot settle curve
              float ease = progress * progress * (3.0 - 2.0 * progress) + sin(progress * 3.14159) * 0.08 * progress;
              vOpen = clamp(ease, 0.0, 1.0);

              vec3 p = position;
              vec3 posRot;
              if (vStem > 0.5) {
                posRot = p;
              } else {
                float flutter = sin(uTime * 2.1 + aInst.x * 0.8 + aBloom.x * 2.0) * (0.032 + 0.048 * vOpen);
                float openAng = mix(aBloom.y, aBloom.z, clamp(ease, 0.0, 1.08)) + flutter;
                float cO = cos(openAng), sO = sin(openAng);
                // Tulip petals pivot from top of stem (y=0.88), others near lake surface
                float pivotY = position.y > 0.84 ? 0.88 : 0.04;
                vec3 loc = vec3(p.x, p.y - pivotY, p.z);
                vec3 tilted = vec3(loc.x, loc.y * cO - loc.z * sO + pivotY, loc.y * sO + loc.z * cO + 0.11);
                float cy = cos(aBloom.x), sy = sin(aBloom.x);
                posRot = vec3(tilted.x * cy - tilted.z * sy, tilted.y, tilted.x * sy + tilted.z * cy);
              }

              // Travelling sweeping breeze wave ruffling across the lake
              float gust = sin(uTime * 0.92 + aInst.x * 0.18 + aInst.z * 0.14);
              posRot.x += gust * 0.12 * max(0.0, posRot.y);
              posRot.z += cos(uTime * 0.78 + aInst.x * 0.15) * 0.06 * max(0.0, posRot.y);

              vec3 wp = posRot * aInst.w + vec3(aInst.x, 0.035, aInst.z);
              vDist = length(vec2(aInst.x, aInst.z));
              gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
            }
          `,
          fragmentShader: `
            uniform vec3 uBase;
            uniform vec3 uTip;
            uniform vec3 uCore;
            varying vec2 vUv;
            varying float vDist;
            varying float vStem;
            varying float vOpen;
            void main() {
              if (vStem > 0.5) {
                gl_FragColor = vec4(0.10, 0.34, 0.32, 0.82);
                return;
              }
              float ribs = 0.5 + 0.5 * sin((vUv.x - 0.5) * 26.0);
              float tip = smoothstep(0.45, 1.0, vUv.y);
              vec3 col = mix(uBase, uTip, tip * 0.82 + 0.12) + vec3(0.08, 0.12, 0.18) * ribs;
              // Warm heart intensifies gracefully as each flower opens
              col += uCore * exp(-vUv.y * 4.4) * (0.25 + 0.55 * vOpen);
              float fade = 1.0 - smoothstep(26.0, 58.0, vDist) * 0.65;
              gl_FragColor = vec4(col, (0.58 + tip * 0.30) * fade);
            }
          `
        });
      }

      const speciesDefs = [
        { geo: starLilyGeo, mat: makeSpeciesMat('#3a3c8c', '#c6f6ff', '#ffd6a8'), count: IS_MOBILE ? 24 : 46, poolHex: 'rgba(138, 198, 255, 0.34)' },
        { geo: peonyGeo,    mat: makeSpeciesMat('#8c2856', '#ffd2ea', '#ffe29c'), count: IS_MOBILE ? 22 : 42, poolHex: 'rgba(255, 132, 192, 0.32)' },
        { geo: tulipGeo,    mat: makeSpeciesMat('#126c78', '#b8fff0', '#ffdc9e'), count: IS_MOBILE ? 22 : 40, poolHex: 'rgba(92, 240, 212, 0.30)' },
        { geo: iceLotusGeo, mat: makeSpeciesMat('#1b589e', '#dff6ff', '#ffc48a'), count: IS_MOBILE ? 20 : 38, poolHex: 'rgba(128, 206, 255, 0.32)' }
      ];

      const rngL = createRng(6161);
      const poolTexCache = {};
      speciesDefs.forEach((sp, si) => {
        const instData = new Float32Array(sp.count * 4);
        const poolTex = poolTexCache[si] || makeGlowTexture(sp.poolHex, 'rgba(30, 80, 140, 0.08)');
        poolTexCache[si] = poolTex;
        const poolMat = new THREE.MeshBasicMaterial({
          map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
        });

        for (let i = 0; i < sp.count; i++) {
          const z = -3.8 - Math.pow(rngL(), 0.72) * 38.0;
          const spreadX = 11.5 + (-z) * 0.85;
          let x = (rngL() - 0.5) * spreadX * 2;
          if (Math.hypot(x, z) < 3.9) x += x >= 0 ? 4.4 : -4.4;

          // Distinct natural staggered opening times (0.2s .. 11.5s)!
          const bloomStart = 0.25 + rngL() * 10.6;
          const sc = 0.56 + rngL() * 0.76;
          instData[i * 4 + 0] = x;
          instData[i * 4 + 1] = bloomStart;
          instData[i * 4 + 2] = z;
          instData[i * 4 + 3] = sc;

          // Subtle colored ice-light reflection pool right under each flower
          const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.6 * sc, 3.2 * sc), poolMat);
          pool.rotation.x = -Math.PI / 2;
          pool.position.set(x, 0.015, z);
          scene.add(pool);
        }

        sp.geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(instData, 4));
        const mesh = new THREE.InstancedMesh(sp.geo, sp.mat, sp.count);
        mesh.frustumCulled = false;
        for (let i = 0; i < sp.count; i++) mesh.setMatrixAt(i, ident);
        mesh.instanceMatrix.needsUpdate = true;
        scene.add(mesh);
      });

      /* 8. Rising Dendritic Snowflakes */
      const snowTex = makeSnowflakeTexture();
      const snowCount = IS_MOBILE ? 220 : 380;
      const sGeo = new THREE.BufferGeometry();
      const sPos = new Float32Array(snowCount * 3);
      const sSeed = new Float32Array(snowCount * 4);
      const rngSn = createRng(2828);
      for (let i = 0; i < snowCount; i++) {
        const isHeroFlake = i < snowCount * 0.35;
        sPos[i * 3 + 0] = isHeroFlake ? (rngSn() - 0.5) * 4.8 : (rngSn() - 0.5) * 38.0;
        sPos[i * 3 + 1] = rngSn() * 14.0;
        sPos[i * 3 + 2] = isHeroFlake ? (rngSn() - 0.5) * 4.0 : -34.0 + rngSn() * 42.0;
        sSeed[i * 4 + 0] = rngSn();
        sSeed[i * 4 + 1] = 0.4 + rngSn() * 1.1;
        sSeed[i * 4 + 2] = 0.6 + rngSn() * 1.6;
        sSeed[i * 4 + 3] = isHeroFlake ? 1.0 : 0.0;
      }
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 4));
      const snowMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTex: { value: snowTex }, uTime: uniforms.uTime, uLift: uniforms.uLift, uRise: uniforms.uRise, uDpr: uniforms.uDpr },
        vertexShader: `
          attribute vec4 aSeed;
          uniform float uTime; uniform float uLift; uniform float uRise; uniform float uDpr;
          varying float vAlpha; varying float vWarm;
          void main() {
            vec3 p = position;
            p.y = mod(p.y + uRise * aSeed.y * mix(0.65, 1.35, aSeed.w), 15.0) - 0.2;
            p.x += sin(uTime * 0.8 + aSeed.x * 20.0) * (0.75 + uLift * 0.55);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp((12.0 + aSeed.z * 16.0) * uDpr * (6.5 / max(1.5, -mv.z)), 3.0, 38.0);
            vAlpha = smoothstep(0.0, 1.2, p.y) * (1.0 - smoothstep(10.5, 14.8, p.y)) * (0.48 + 0.52 * uLift * aSeed.w);
            vWarm = aSeed.w * smoothstep(0.2, 0.9, uLift) * (aSeed.x > 0.75 ? 1.0 : 0.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uTex; varying float vAlpha; varying float vWarm;
          void main() {
            vec4 t = texture2D(uTex, gl_PointCoord);
            if (t.a < 0.04) discard;
            gl_FragColor = vec4(mix(vec3(0.76, 0.94, 1.0), vec3(1.0, 0.80, 0.68), vWarm) * 1.15, t.a * vAlpha);
          }
        `
      });
      const snowPoints = new THREE.Points(sGeo, snowMat);
      snowPoints.frustumCulled = false;
      scene.add(snowPoints);

      function update(t, dt, visTime) {
        uniforms.uTime.value = visTime;
        uniforms.uLocalTime.value = t;
        const heroBloom = smoothstep(0.35, 5.4, t);
        const lift = smoothstep(11.5, 17.5, t);
        uniforms.uLift.value = lift;
        risePos += dt * lerp(0.42, 1.45, lift);
        uniforms.uRise.value = risePos;

        const breezeGust = Math.sin(visTime * 0.92) * 0.055;
        heroPetalPivots.forEach((hp) => {
          const tp = smoothstep(hp.tier * 0.14, 1.0, heroBloom);
          hp.p.rotation.x = lerp(hp.closed, hp.open, tp) + Math.sin(visTime * 1.8 + hp.phase) * 0.032 + breezeGust;
        });
        reflPetalPivots.forEach((hp) => {
          const tp = smoothstep(hp.tier * 0.14, 1.0, heroBloom);
          hp.p.rotation.x = lerp(hp.closed, hp.open, tp) + Math.sin(visTime * 1.8 + hp.phase) * 0.032 + breezeGust;
        });

        smokePuffs.forEach((p) => {
          const u = (visTime * 0.11 + p.phase) % 1.0;
          p.sp.position.set(0.82 + u * 2.4 + Math.sin(visTime * 0.8 + p.phase * 6.0) * 0.35, 3.8 + u * 5.6, -0.45);
          const sc = 0.9 + u * 4.2;
          p.sp.scale.set(sc, sc, 1);
          p.sp.material.opacity = Math.sin(u * Math.PI) * 0.24;
        });

        const pullBack = smoothstep(2.6, 9.8, t);
        const isNarrow = W / H < 0.78;
        const dist = lerp(isNarrow ? 6.2 : 4.9, isNarrow ? 10.6 : 9.2, pullBack);
        const camY = lerp(2.05, isNarrow ? 2.65 : 2.45, pullBack) - state.lookY * 0.48;
        const lookY = lerp(0.55, isNarrow ? 2.1 : 1.95, pullBack);
        const ang = state.lookX * 0.34 + Math.sin(t * 0.14) * 0.14;

        camera.position.set(Math.sin(ang) * dist, camY, Math.cos(ang) * dist);
        camera.lookAt(-0.4, lookY, -38.0);
      }

      return { scene, camera, uniforms, update };
    }
    /* =====================================================================
       Initialize Engines & Resize Handling
       ===================================================================== */
    let gardenWorld = null;
    let lakeWorld = null;
    if (renderer) {
      try {
        gardenWorld = buildGardenWorld();
        lakeWorld = buildFrozenLakeWorld();
      } catch (err) {
        reportError('3D SCENE ERROR — SEE CONSOLE', err);
      }
    }
    const fwEngine = buildFireworksEngine();

    function onResize() {
      W = Math.max(1, window.innerWidth);
      H = Math.max(1, window.innerHeight);
      DPR = Math.min(window.devicePixelRatio || 1, 2);

      if (renderer) {
        renderer.setPixelRatio(DPR);
        renderer.setSize(W, H, false);
      }
      if (gardenWorld) {
        gardenWorld.camera.aspect = W / H;
        gardenWorld.camera.updateProjectionMatrix();
        gardenWorld.uniforms.uDpr.value = DPR;
        gardenWorld.refreshForUTargets();
      }
      if (lakeWorld) {
        lakeWorld.camera.aspect = W / H;
        lakeWorld.camera.updateProjectionMatrix();
        lakeWorld.uniforms.uDpr.value = DPR;
      }

      fwEngine.resize();
      resizeWaves();
      syncTrackScroll();
    }

    window.addEventListener('resize', onResize);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        syncTrackScroll();
        fwEngine.refreshText();
      });
    }

    applyWorldTheme(0);
    if (veil) veil.style.opacity = '0';
    onResize();
    syncAudioUI();

    /* =====================================================================
       Main Animation Loop
       ===================================================================== */
    let lastPerf = performance.now() * 0.001;
    let visTime = 0;
    let renderFailed = false;

    function animate() {
      if (renderFailed) return;
      requestAnimationFrame(animate);

      try {
        const now = performance.now() * 0.001;
        const rawDt = Math.min(now - lastPerf, 0.05);
        lastPerf = now;

        state.lookX += (state.targetLookX - state.lookX) * (1 - Math.exp(-rawDt * 4.5));
        state.lookY += (state.targetLookY - state.lookY) * (1 - Math.exp(-rawDt * 4.5));

        const targetEnergy = state.audioPlaying && !state.audioMuted ? 1 : 0;
        waveEnergy += (targetEnergy - waveEnergy) * (1 - Math.exp(-rawDt * 6.5));
        if (player && player.classList.contains('is-collapsed')) {
          drawWave(miniWaveCtx, miniWaveSize.w, miniWaveSize.h, now, waveEnergy, true);
        } else {
          drawWave(waveCtx, waveSize.w, waveSize.h, now, waveEnergy, false);
        }

        const dt = state.paused ? 0 : rawDt;
        visTime += dt;

        if (state.pendingWorld !== null) {
          state.veilAlpha = Math.min(1, state.veilAlpha + rawDt * 2.1);
          if (state.veilAlpha >= 1) {
            state.world = state.pendingWorld;
            state.pendingWorld = null;
            state.worldTime = 0;
            applyWorldTheme(state.world);
            if (state.world === 1) fwEngine.reset();
          }
        } else {
          state.veilAlpha = Math.max(0, state.veilAlpha - rawDt * 1.6);
          if (!state.paused) {
            state.worldTime += dt;
            const curDur = WORLDS[state.world].duration;
            if (tourFill) {
              tourFill.style.width = `${clamp((state.worldTime / curDur) * 100, 0, 100)}%`;
            }
            if (state.autoTour && state.worldTime >= curDur) {
              switchWorld((state.world + 1) % WORLDS.length);
            }
          }
        }
        if (veil) veil.style.opacity = state.veilAlpha.toFixed(3);

        if (state.world === 0 && gardenWorld && renderer) {
          gardenWorld.update(state.worldTime, visTime);
          renderer.render(gardenWorld.scene, gardenWorld.camera);
        } else if (state.world === 1) {
          fwEngine.draw(state.worldTime, dt, visTime);
        } else if (state.world === 2 && lakeWorld && renderer) {
          lakeWorld.update(state.worldTime, dt, visTime);
          renderer.render(lakeWorld.scene, lakeWorld.camera);
        }
      } catch (err) {
        renderFailed = true;
        reportError('RENDER ERROR — SEE CONSOLE', err);
      }
    }

    animate();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
