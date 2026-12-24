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
       WORLD 2: THE FIREWORKS (1-Point 5-Angle Fan, Organic TASM2 Web Bridges)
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
      let fanTraces = [];
      let sparks = [];
      let willows = [];
      let textStars = [];
      let fallout = [];
      let textPts = [];
      let skyFlash = 0;
      let textWaveFired = [];
      let surroundFired = [];

      // 5 fireworks from ONE ground point at exact angles 135, 120, 90, 60, 45 deg
      const TEXT_WAVE = [
        { t: 0.42, deg: 135, xFrac: -0.35, yFrac: 0.30, isHero: false, color: '#ffe09b' },
        { t: 0.38, deg: 120, xFrac: -0.175, yFrac: 0.24, isHero: false, color: '#fff3cf' },
        { t: 0.34, deg: 90,  xFrac: 0.0,   yFrac: 0.21, isHero: true,  color: '#ffe29c' },
        { t: 0.39, deg: 60,  xFrac: 0.175, yFrac: 0.24, isHero: false, color: '#fff3cf' },
        { t: 0.43, deg: 45,  xFrac: 0.35,  yFrac: 0.30, isHero: false, color: '#ffe09b' }
      ];

      const SURROUND_WAVE = [
        { t: 2.35, xf: 0.10, yf: 0.35, color: '#ff4f86', sec: '#ffd98c', kind: 'peony' },
        { t: 2.55, xf: 0.90, yf: 0.34, color: '#4cb8ff', sec: '#dcf7ff', kind: 'chrysanthemum' },
        { t: 2.95, xf: 0.24, yf: 0.16, color: '#48ff9c', sec: '#fff4ad', kind: 'peony' },
        { t: 3.18, xf: 0.76, yf: 0.17, color: '#ffba44', sec: '#fff4cc', kind: 'willow' },
        { t: 3.70, xf: 0.38, yf: 0.41, color: '#cb75ff', sec: '#82f6ff', kind: 'peony' },
        { t: 3.98, xf: 0.62, yf: 0.40, color: '#ff7340', sec: '#ffe9a3', kind: 'chrysanthemum' },
        { t: 7.10, xf: 0.16, yf: 0.27, color: '#ffcf7a', sec: '#fff8db', kind: 'willow' },
        { t: 9.80, xf: 0.84, yf: 0.26, color: '#ff96a8', sec: '#fff2ce', kind: 'chrysanthemum' },
        { t: 12.6, xf: 0.28, yf: 0.30, color: '#6ee2ff', sec: '#ffffff', kind: 'peony' }
      ];

      // Hand-drawn polyline glyph skeletons (normalized x:0..1, y:0..1 top-to-bottom)
      const WEB_GLYPHS = {
        'I': { w: 0.46, s: [[[0.50,0.02],[0.50,0.98]], [[0.18,0.04],[0.82,0.02]], [[0.16,0.96],[0.84,0.98]]] },
        'L': { w: 0.74, s: [[[0.18,0.02],[0.20,0.96],[0.88,0.94]]] },
        'O': { w: 0.88, s: [[[0.50,0.02],[0.22,0.14],[0.10,0.50],[0.22,0.86],[0.50,0.98],[0.78,0.86],[0.90,0.50],[0.78,0.14],[0.50,0.02]]] },
        'V': { w: 0.86, s: [[[0.08,0.03],[0.48,0.97],[0.92,0.02]]] },
        'E': { w: 0.74, s: [[[0.84,0.03],[0.18,0.03],[0.18,0.96],[0.86,0.95]], [[0.18,0.48],[0.72,0.46]]] },
        'U': { w: 0.86, s: [[[0.14,0.02],[0.15,0.68],[0.30,0.92],[0.50,0.98],[0.72,0.90],[0.85,0.66],[0.86,0.03]]] },
        'P': { w: 0.80, s: [[[0.18,0.98],[0.18,0.03],[0.64,0.03],[0.86,0.16],[0.84,0.38],[0.62,0.50],[0.18,0.50]]] },
        'R': { w: 0.84, s: [[[0.18,0.98],[0.18,0.03],[0.64,0.03],[0.86,0.16],[0.82,0.38],[0.60,0.49],[0.18,0.50]], [[0.50,0.49],[0.88,0.97]]] },
        'S': { w: 0.80, s: [[[0.82,0.14],[0.60,0.02],[0.28,0.06],[0.14,0.24],[0.24,0.42],[0.68,0.56],[0.86,0.74],[0.70,0.93],[0.34,0.97],[0.12,0.84]]] },
        'H': { w: 0.84, s: [[[0.18,0.02],[0.18,0.98]], [[0.82,0.03],[0.82,0.97]], [[0.18,0.49],[0.82,0.47]]] },
        'A': { w: 0.88, s: [[[0.08,0.98],[0.48,0.03],[0.92,0.97]], [[0.24,0.64],[0.76,0.62]]] },
        ' ': { w: 0.34, s: [] }
      };

      function resize() {
        if (!fwCanvas || !fwCtx) return;
        horizonY = Math.round(H * 0.72);
        const isNarrow = W / H < 0.78;
        bridgeTowerH = Math.round(clamp(H * (isNarrow ? 0.145 : 0.22), isNarrow ? 102 : 138, 198));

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
        const maxW = isNarrow ? W * 0.90 : Math.min(1040, W * 0.80);
        const maxH = isNarrow ? 84 : 130;
        textPts = sampleScriptPoints('i wanna be urs', maxW, maxH, 3).pts;
      }

      // Authentic hand-slung, irregular, braided spider-web lettering suspended inside cables
      function weaveOrganicWebText(baseCtx, litCtx, text, xStart, xEnd, cableYAtX, deckY, seed) {
        const rng = createRng(seed);
        const chars = text.split('');
        const totalUnits = chars.reduce((acc, ch) => acc + ((WEB_GLYPHS[ch] && WEB_GLYPHS[ch].w) || 0.5) + 0.08, -0.08);
        const spanW = Math.max(40, xEnd - xStart);
        const unitPx = (spanW * 0.94) / Math.max(1, totalUnits);

        // Precompute irregular organic placement per letter (varied height, tilt, baseline, stretch!)
        let cursor = xStart + spanW * 0.03;
        const letterNodes = [];
        const allStrokePolys = [];

        chars.forEach((ch) => {
          const def = WEB_GLYPHS[ch] || WEB_GLYPHS[' '];
          const lw = def.w * unitPx * (0.90 + rng() * 0.22);
          const midX = cursor + lw * 0.5;
          const topBound = cableYAtX(midX) + 7;
          const availH = Math.max(30, deckY - topBound - 8);
          const scaleH = availH * (0.78 + rng() * 0.20);
          const baseShift = (rng() - 0.5) * availH * 0.14;
          const tilt = (rng() - 0.5) * 0.13; // authentic slight hand-slung lean

          const mapPt = (nx, ny) => {
            const px = (nx - 0.5) * lw;
            const py = (ny - 0.5) * scaleH;
            const rx = px * Math.cos(tilt) - py * Math.sin(tilt);
            const ry = px * Math.sin(tilt) + py * Math.cos(tilt);
            const x = midX + rx + (rng() - 0.5) * 2.2;
            const localTop = cableYAtX(x) + 6;
            const localAvail = Math.max(24, deckY - localTop - 6);
            const centerLineY = localTop + localAvail * 0.52 + baseShift;
            // Subtle sagging toward bottom of cable span just like hung ropes
            const y = clamp(centerLineY + ry + (rng() - 0.5) * 2.2, localTop + 1, deckY - 3);
            return { x, y, nx, ny };
          };

          const charKnots = [];
          def.s.forEach((poly) => {
            const mapped = poly.map(([nx, ny]) => mapPt(nx, ny));
            allStrokePolys.push(mapped);
            mapped.forEach((p) => {
              charKnots.push(p);
              letterNodes.push(p);
            });
          });

          // Store corner pairs for concave web-hammock gussets
          if (ch === 'L' || ch === 'E' || ch === 'H' || ch === 'A' || ch === 'P' || ch === 'R' || ch === 'V') {
            charKnots._isCornerChar = ch;
          }
          cursor += lw + unitPx * (0.04 + rng() * 0.10);
        });

        // Helper to draw braided multi-strand irregular silk ropes onto a target canvas context
        function renderSilkLayer(ctx, shadowMode, strandRgba, heavyRgba, wispRgba, alphaScale) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          // 1. Chaotic guy-lines anchoring letters up to the main suspension cable, sideways, & down to deck
          ctx.strokeStyle = wispRgba;
          ctx.lineWidth = shadowMode ? 1.5 : 0.72;
          ctx.beginPath();
          for (let i = 0; i < letterNodes.length; i++) {
            const p = letterNodes[i];
            if (p.ny < 0.25 && rng() < 0.85) {
              const tx = p.x + (rng() - 0.5) * 26;
              const ty = cableYAtX(tx) + 1;
              ctx.moveTo(p.x, p.y);
              ctx.quadraticCurveTo(lerp(p.x, tx, 0.5) + (rng() - 0.5) * 8, lerp(p.y, ty, 0.5) + 4, tx, ty);
            }
            if (p.ny > 0.72 && rng() < 0.72) {
              const bx = p.x + (rng() - 0.5) * 24;
              ctx.moveTo(p.x, p.y);
              ctx.quadraticCurveTo(lerp(p.x, bx, 0.5) + (rng() - 0.5) * 7, lerp(p.y, deckY, 0.5), bx, deckY - 1);
            }
          }
          // Messy horizontal/diagonal drag strands linking adjacent letters unevenly
          for (let i = 0; i < letterNodes.length; i++) {
            const p1 = letterNodes[i];
            for (let k = 0; k < 2; k++) {
              const j = i + 1 + Math.floor(rng() * 5);
              if (j >= letterNodes.length) continue;
              const p2 = letterNodes[j];
              const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
              if (d > 10 && d < 58 && rng() < 0.55) {
                ctx.moveTo(p1.x, p1.y);
                ctx.quadraticCurveTo(
                  (p1.x + p2.x) * 0.5 + (rng() - 0.5) * 10,
                  (p1.y + p2.y) * 0.5 + (rng() - 0.5) * 12 + 3,
                  p2.x, p2.y
                );
              }
            }
          }
          ctx.stroke();

          // 2. Main organic braided web ropes along each stroke polyline (non-uniform width & bow!)
          allStrokePolys.forEach((poly) => {
            for (let i = 0; i < poly.length - 1; i++) {
              const a = poly[i];
              const b = poly[i + 1];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const len = Math.max(4, Math.hypot(dx, dy));
              const nx = -dy / len;
              const ny = dx / len;
              const segBundles = shadowMode ? 3 : 8;
              const ropeHalfThick = clamp(unitPx * 0.085, 2.2, 5.4) * (0.76 + rng() * 0.56);

              for (let s = 0; s < segBundles; s++) {
                const spreadA = (rng() - 0.5) * ropeHalfThick * 1.4;
                const spreadB = (rng() - 0.5) * ropeHalfThick * 1.4;
                // Middle flares slightly wider like tangled woven strands between anchor knots
                const bowMid = (rng() - 0.5) * ropeHalfThick * 2.9;
                const mX = (a.x + b.x) * 0.5 + nx * bowMid;
                const mY = (a.y + b.y) * 0.5 + ny * bowMid;

                ctx.strokeStyle = s < 3 ? heavyRgba : strandRgba;
                ctx.lineWidth = (shadowMode ? 2.8 : 0.75 + rng() * (s < 3 ? 1.55 : 0.85)) * alphaScale;
                ctx.beginPath();
                ctx.moveTo(a.x + nx * spreadA, a.y + ny * spreadA);
                ctx.quadraticCurveTo(mX, mY, b.x + nx * spreadB, b.y + ny * spreadB);
                ctx.stroke();
              }

              // Criss-crossing wrapped diagonal web webbing inside each rope body
              if (!shadowMode) {
                const wraps = Math.max(4, Math.round(len / 5.5));
                ctx.strokeStyle = wispRgba;
                ctx.lineWidth = 0.65 * alphaScale;
                ctx.beginPath();
                for (let w = 0; w < wraps; w++) {
                  const t1 = w / wraps;
                  const t2 = Math.min(1, t1 + 0.18 + rng() * 0.18);
                  const side1 = (w % 2 === 0 ? 1 : -1) * ropeHalfThick * (0.75 + rng() * 0.85);
                  const side2 = -side1 * (0.7 + rng() * 0.9);
                  ctx.moveTo(lerp(a.x, b.x, t1) + nx * side1, lerp(a.y, b.y, t1) + ny * side1);
                  ctx.lineTo(lerp(a.x, b.x, t2) + nx * side2, lerp(a.y, b.y, t2) + ny * side2);
                }
                ctx.stroke();
              }
            }

            // Concave spider-web hammock gussets at corners/junctions!
            if (!shadowMode && poly.length >= 3) {
              ctx.strokeStyle = strandRgba;
              ctx.lineWidth = 0.7 * alphaScale;
              for (let i = 1; i < poly.length - 1; i++) {
                const prev = poly[i - 1], cur = poly[i], next = poly[i + 1];
                for (let g = 1; g <= 3; g++) {
                  const f = g * 0.16;
                  const p1x = lerp(cur.x, prev.x, f), p1y = lerp(cur.y, prev.y, f);
                  const p2x = lerp(cur.x, next.x, f), p2y = lerp(cur.y, next.y, f);
                  ctx.beginPath();
                  ctx.moveTo(p1x, p1y);
                  ctx.quadraticCurveTo(cur.x + (rng() - 0.5) * 4, cur.y + (rng() - 0.5) * 4, p2x, p2y);
                  ctx.stroke();
                }
              }
            }
          });

          // 3. Thick messy irregular matted knots at corners where silk bunches up
          ctx.fillStyle = heavyRgba;
          letterNodes.forEach((p) => {
            if (!shadowMode) {
              const knotR = 1.4 + rng() * 2.1;
              ctx.beginPath();
              ctx.arc(p.x, p.y, knotR, 0, Math.PI * 2);
              ctx.fill();
            }
          });
          ctx.restore();
        }

        // Subtle dark matted backing shadow so woven strands pop authentically against night sky
        renderSilkLayer(baseCtx, true, 'rgba(8,10,16,0.45)', 'rgba(8,10,16,0.52)', 'rgba(8,10,16,0.22)', 1.0);
        // Base weathered matte off-white/silver spider silk
        renderSilkLayer(baseCtx, false, 'rgba(202,208,214,0.52)', 'rgba(228,230,234,0.74)', 'rgba(186,194,204,0.34)', 1.0);
        // Dynamic warm fireworks-lit silk pass
        renderSilkLayer(litCtx, false, 'rgba(255,222,168,0.55)', 'rgba(255,240,204,0.86)', 'rgba(255,212,148,0.38)', 1.05);
      }

      function bakeCityAndBridges() {
        const c = cityCtx;
        c.clearRect(0, 0, W, H);
        webGlowCtx.clearRect(0, 0, W, H);
        const rng = createRng(3030);
        const isNarrow = W / H < 0.78;
        const deckY = horizonY - 26;

// 1. Distant city skyline (2 depth layers scaled relative to bridgeTowerH)
        const midL = isNarrow ? W * 0.30 : W * 0.32;
        const midR = isNarrow ? W * 0.70 : W * 0.68;
        const baseScale = bridgeTowerH;

        function drawSkylineLayer(layerSeed, isBack) {
          const lRng = createRng(layerSeed);
          const stepMin = isNarrow ? (isBack ? 14 : 12) : (isBack ? 24 : 20);
          const stepVar = isNarrow ? 14 : 24;
          const bwMin = isNarrow ? 14 : 24;
          const bwVar = isNarrow ? 18 : 34;

          for (let x = -16; x < W + 24; x += stepMin + lRng() * stepVar) {
            const bw = bwMin + lRng() * bwVar;
            const cx = x + bw * 0.5;
            const inCenter = cx > midL && cx < midR;
            const centerPeak = inCenter
              ? Math.max(0, 1 - Math.abs((cx - W * 0.5) / (W * 0.21)))
              : 0;

            let bh;
            if (inCenter) {
              // Downtown cluster rises taller than the bridge towers, still clear of "i wanna be urs"
              const frac = (isBack ? 0.62 : 0.44) + centerPeak * (isBack ? 0.42 : 0.34) + lRng() * 0.16;
              bh = baseScale * Math.min(1.22, frac);
            } else {
              // Much taller side skyline framing the bridges without swallowing the main cables
              const edgeBoost = Math.pow(Math.abs((cx - W * 0.5) / (W * 0.5)), 1.6);
              const frac = (isBack ? 0.38 : 0.26) + lRng() * (isBack ? 0.28 : 0.24) + edgeBoost * (isBack ? 0.18 : 0.14);
              bh = baseScale * frac;
            }
            const topY = horizonY - bh;

            c.fillStyle = isBack
              ? (inCenter ? '#090f1d' : '#080d1a')
              : (inCenter ? '#04070f' : '#050812');
            c.fillRect(x, topY, bw, bh + 4);

            // Architectural crowns, stepped Art-Deco setbacks & rooftop spires
            const crownRoll = lRng();
            let spireTopY = topY;
            if (inCenter || crownRoll < 0.38) {
              if (crownRoll < 0.42) {
                const sw = bw * (0.56 + lRng() * 0.18);
                const sh = baseScale * (0.05 + lRng() * 0.07);
                c.fillRect(cx - sw * 0.5, topY - sh, sw, sh + 1);
                spireTopY = topY - sh;
                if (inCenter && lRng() < 0.60) {
                  const sw2 = sw * 0.52;
                  const sh2 = sh * 0.60;
                  c.fillRect(cx - sw2 * 0.5, topY - sh - sh2, sw2, sh2 + 1);
                  spireTopY = topY - sh - sh2;
                }
                if (inCenter && isBack && lRng() < 0.45) {
                  const spireH = baseScale * (0.09 + lRng() * 0.08);
                  c.fillRect(cx - 1, spireTopY - spireH, 2, spireH + 2);
                  c.fillStyle = 'rgba(255, 78, 68, 0.90)';
                  c.beginPath();
                  c.arc(cx, spireTopY - spireH, 1.5, 0, Math.PI * 2);
                  c.fill();
                  c.fillStyle = '#090f1d';
                }
              } else if (crownRoll < 0.68) {
                const slopeH = Math.min(26, bw * 0.36);
                c.beginPath();
                c.moveTo(x, topY);
                c.lineTo(x + bw, topY - slopeH);
                c.lineTo(x + bw, topY + 1);
                c.closePath();
                c.fill();
              } else {
                const phW = bw * 0.46;
                const phH = 5 + lRng() * 7;
                c.fillRect(cx - phW * 0.5, topY - phH, phW, phH + 1);
              }
            }

            // Rich windows in the center gap; dimmer/sparser behind the spider-web lettering so webs stay crisp
            const wStepX = isNarrow ? 4.5 : 5.6;
            const wStepY = isNarrow ? 5.2 : 6.4;
            const winW = isNarrow ? 1.7 : 2.3;
            const winH = isNarrow ? 2.1 : 2.7;
            const prob = inCenter ? (isBack ? 0.30 : 0.42) : (isBack ? 0.12 : 0.19);
            const alphaMult = inCenter ? (isBack ? 0.58 : 0.95) : (isBack ? 0.28 : 0.38);

            for (let wy = topY + 7; wy < horizonY - 5; wy += wStepY) {
              if (lRng() >= 0.85) continue;
              for (let wx = x + 3.5; wx < x + bw - 4; wx += wStepX) {
                if (lRng() < prob) {
                  const a = (0.28 + lRng() * 0.48) * alphaMult;
                  c.fillStyle = lRng() < 0.74
                    ? `rgba(255, 208, 128, ${a.toFixed(2)})`
                    : `rgba(186, 222, 255, ${(a * 0.82).toFixed(2)})`;
                  c.fillRect(wx, wy, winW, winH);
                }
              }
            }

            // Subtle roofline rim highlight (skip on sloped tops)
            if (crownRoll < 0.42 || crownRoll >= 0.68) {
              c.strokeStyle = isBack ? 'rgba(130, 162, 210, 0.08)' : 'rgba(155, 186, 230, 0.11)';
              c.lineWidth = 1;
              c.beginPath();
              c.moveTo(x + 0.5, topY + 0.5);
              c.lineTo(x + bw - 0.5, topY + 0.5);
              c.stroke();
            }
          }
        }

        drawSkylineLayer(3031, true);
        drawSkylineLayer(3030, false);

        // Shoreline lights glittering along horizon
        for (let x = 0; x < W; x += 3 + rng() * 4) {
          c.fillStyle = rng() < 0.75
            ? `rgba(255, 200, 112, ${0.46 + rng() * 0.46})`
            : `rgba(255, 245, 224, ${0.62 + rng() * 0.34})`;
          c.fillRect(x, horizonY - 2 - rng() * 2.5, 2.0, 1.8);
        }
        // 2. Gothic Twin-Arch Suspension Bridges with Authentic Hand-Slung Webs
        function drawBridge(tx, sideDir, outerEdge, innerEnd, labelText, seed) {
          const topY = horizonY - bridgeTowerH;
          const tw = isNarrow ? 24 : 38;
          const saddleX = tx;
          const saddleY = topY + 12;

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

          const webLeft = sideDir < 0 ? Math.max(4, W * 0.015) : tx + tw * 0.65 + (isNarrow ? 4 : 10);
          const webRight = sideDir < 0 ? tx - tw * 0.65 - (isNarrow ? 4 : 10) : Math.min(W - 4, W * 0.985);
          const minOut = Math.min(outerEdge, tx), maxOut = Math.max(outerEdge, tx);
          const minIn = Math.min(innerEnd, tx), maxIn = Math.max(innerEnd, tx);
          const suspStep = isNarrow ? 5 : 6;

          // Back diagonal stay cables
          c.strokeStyle = 'rgba(182, 198, 218, 0.14)';
          c.lineWidth = 0.65;
          c.beginPath();
          for (let k = 1; k <= 7; k++) {
            const targetX = tx + sideDir * (tw * 0.8 + k * ((maxOut - minOut) / 9));
            c.moveTo(saddleX, saddleY + 2);
            c.lineTo(targetX, deckY);
          }
          c.stroke();

          // Back suspender cables
          c.strokeStyle = 'rgba(186, 200, 218, 0.20)';
          c.lineWidth = 0.65;
          c.beginPath();
          for (let x = minOut; x <= maxOut; x += suspStep) {
            if (Math.abs(x - tx) < tw * 0.45) continue;
            c.moveTo(x, cableY(x));
            c.lineTo(x, deckY);
          }
          for (let x = minIn; x <= maxIn; x += suspStep + 1) {
            if (Math.abs(x - tx) < tw * 0.45) continue;
            c.moveTo(x, innerCableY(x));
            c.lineTo(x, deckY);
          }
          c.stroke();

          // Organic non-uniform braided spider-web lettering suspended between cables!
          weaveOrganicWebText(c, webGlowCtx, labelText, webLeft, webRight, cableY, deckY, seed);

          // Foreground suspender lines crossing subtly IN FRONT of the webs (Brooklyn Bridge depth!)
          c.strokeStyle = 'rgba(20, 24, 34, 0.52)';
          c.lineWidth = 0.72;
          c.beginPath();
          for (let x = minOut; x <= maxOut; x += suspStep * 2) {
            if (Math.abs(x - tx) < tw * 0.45) continue;
            c.moveTo(x, cableY(x));
            c.lineTo(x, deckY);
          }
          c.stroke();

          // Twin sweeping main suspension cables
          [0, 4.5].forEach((off, idx) => {
            c.strokeStyle = idx === 0 ? 'rgba(218, 226, 238, 0.78)' : 'rgba(162, 178, 200, 0.42)';
            c.lineWidth = idx === 0 ? 2.2 : 1.3;
            c.beginPath();
            for (let x = minOut; x <= maxOut; x += 6) {
              const y = cableY(x) + off;
              if (x === minOut) c.moveTo(x, y); else c.lineTo(x, y);
            }
            c.stroke();
            c.beginPath();
            for (let x = minIn; x <= maxIn; x += 6) {
              const y = innerCableY(x) + off * 0.8;
              if (x === minIn) c.moveTo(x, y); else c.lineTo(x, y);
            }
            c.stroke();
          });

          // Horizontal bridge deck & warm roadway lamps
          const deckMin = Math.min(outerEdge, innerEnd), deckMax = Math.max(outerEdge, innerEnd);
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

          // Twin gothic pointed-arch masonry tower
          const pierW = tw * 0.24;
          const archTop = topY + bridgeTowerH * 0.14;
          const archH = Math.max(20, (deckY - 4) - archTop);
          c.fillStyle = '#0e131e';
          c.fillRect(tx - tw * 0.5, topY + 8, pierW, horizonY - topY - 8);
          c.fillRect(tx + tw * 0.5 - pierW, topY + 8, pierW, horizonY - topY - 8);
          c.fillRect(tx - pierW * 0.42, topY + 8, pierW * 0.84, horizonY - topY - 8);
          c.fillRect(tx - tw * 0.54, deckY - 2, tw * 1.08, horizonY - deckY + 4);
          c.fillRect(tx - tw * 0.52, topY + 6, tw * 1.04, bridgeTowerH * 0.14);
          c.fillRect(tx - tw * 0.58, topY + 2, tw * 1.16, 6);
          c.fillRect(tx - tw * 0.5, topY - 2, tw, 4);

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
          c.strokeStyle = 'rgba(186, 202, 224, 0.24)';
          c.lineWidth = 1.0;
          c.strokeRect(tx - tw * 0.5, topY + 8, tw, deckY - topY - 10);

          // Flagpole + waving flag + red beacon
          c.strokeStyle = 'rgba(185, 198, 214, 0.65)';
          c.lineWidth = 1.1;
          c.beginPath(); c.moveTo(tx, topY - 2); c.lineTo(tx, topY - 17); c.stroke();
          c.fillStyle = 'rgba(195, 58, 66, 0.85)';
          c.beginPath();
          c.moveTo(tx, topY - 16); c.lineTo(tx + 8, topY - 14); c.lineTo(tx + 6, topY - 10); c.lineTo(tx, topY - 11);
          c.closePath(); c.fill();
          c.fillStyle = 'rgba(255, 76, 68, 0.96)';
          c.beginPath(); c.arc(tx, topY - 17, 1.7, 0, Math.PI * 2); c.fill();
        }

        const txL = isNarrow ? W * 0.44 : W * 0.375;
        const txR = isNarrow ? W * 0.56 : W * 0.625;
        drawBridge(txL, -1, -10, isNarrow ? W * 0.50 : W * 0.485, 'I LOVE U', 4109);
        drawBridge(txR, 1, W + 10, isNarrow ? W * 0.50 : W * 0.515, 'PRISHA', 7312);
      }

      function reset() {
        rockets = [];
        fanTraces = [];
        sparks = [];
        willows = [];
        textStars = [];
        fallout = [];
        skyFlash = 0;
        textWaveFired = TEXT_WAVE.map(() => false);
        surroundFired = SURROUND_WAVE.map(() => false);
        trailCtx.clearRect(0, 0, W, H);
      }

      function pushTrail(p, maxLen) {
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > maxLen) p.trail.shift();
      }

      // Launch one of the 5 fanned shells from ONE ground point at exact angle (135, 120, 90, 60, 45 deg)
      function launchAngleShell(spec, idx) {
        const launchX = W * 0.5;
        const launchY = horizonY - 8;
        const isNarrow = W / H < 0.78;
        const rad = (spec.deg * Math.PI) / 180;
        const dxTarget = W * (isNarrow ? spec.xFrac * 1.18 : spec.xFrac);
        const targetX = clamp(launchX + dxTarget, W * 0.06, W * 0.94);
        const dxSigned = targetX - launchX;
        const dxAbs = Math.abs(dxSigned);
        const desiredY = H * (isNarrow ? spec.yFrac * 1.05 : spec.yFrac);
        let dyUp = launchY - desiredY;

        let flightTime = 1.28;
        let gShell = 180;
        let vx = 0;
        let vy = 0;

        if (spec.deg === 90) {
          flightTime = 1.32;
          gShell = (2 * dyUp) / (flightTime * flightTime);
          vx = 0;
          vy = -gShell * flightTime;
        } else {
          const tanAbs = Math.abs(Math.tan(rad));
          // True ballistic equation with exact launch angle `spec.deg`
          const maxDyUp = dxAbs * tanAbs - 34;
          dyUp = Math.min(dyUp, Math.max(70, maxDyUp));
          const drop = Math.max(34, dxAbs * tanAbs - dyUp);
          gShell = clamp((2 * drop) / (1.26 * 1.26), 95, 310);
          flightTime = Math.sqrt((2 * drop) / gShell);
          const v0 = dxAbs / (flightTime * Math.abs(Math.cos(rad)));
          vx = Math.cos(rad) * v0;
          vy = -Math.sin(rad) * v0;
        }

        rockets.push({
          x: launchX, y: launchY,
          vx, vy, g: gShell,
          age: 0, fuse: flightTime,
          spec: { type: 'text', idx, ...spec },
          trail: [{ x: launchX, y: launchY }]
        });
      }

      function launchAccentRocket(x, targetY, spec) {
        const dist = Math.max(110, horizonY - targetY);
        rockets.push({
          x, y: horizonY - 8,
          vx: (Math.random() - 0.5) * 10,
          vy: -Math.sqrt(2 * 168 * dist) * 0.98,
          g: 168, age: 0, fuse: 9.0,
          targetY,
          spec: { type: 'accent', ...spec },
          trail: [{ x, y: horizonY - 8 }]
        });
      }

      // Ignite the slice of "i wanna be urs" directly inside each of the 5 burst flashes!
      function igniteTextSlice(cx, cy, waveIdx, burstTime) {
        const isNarrow = W / H < 0.78;
        const textCenterY = clamp(H * (isNarrow ? 0.27 : 0.24), 84, Math.max(98, horizonY - bridgeTowerH - 58));
        const burstTargetsX = TEXT_WAVE.map((tw) => W * 0.5 + W * (isNarrow ? tw.xFrac * 1.18 : tw.xFrac));

        const targetCap = IS_MOBILE ? 780 : 1240;
        const step = textPts.length > targetCap ? Math.ceil(textPts.length / targetCap) : 1;

        for (let i = 0; i < textPts.length; i += step) {
          const pt = textPts[i];
          const tx = W * 0.5 + pt.x;
          let bestIdx = 0, bestD = Infinity;
          for (let b = 0; b < burstTargetsX.length; b++) {
            const d = Math.abs(tx - burstTargetsX[b]);
            if (d < bestD) { bestD = d; bestIdx = b; }
          }
          if (bestIdx !== waveIdx) continue;

          // Subtle bloom outward from the burst cloud over ~0.35s (NO unnatural sideways magnet drag!)
          const dFromCenter = Math.hypot(tx - cx, textCenterY + pt.y - cy);
          const delay = 0.08 + clamp(dFromCenter / (W * 0.34), 0, 0.42) + Math.random() * 0.14;
          textStars.push({
            tx, ty: textCenterY + pt.y,
            x: tx + (Math.random() - 0.5) * 4,
            y: textCenterY + pt.y + (Math.random() - 0.5) * 4,
            igniteAt: burstTime + delay,
            phase: Math.random() * Math.PI * 2,
            driftVx: (Math.random() - 0.5) * 5.5,
            fallSpeed: 10 + Math.random() * 20,
            color: Math.random() > 0.28 ? '#ffe29c' : '#fff7e6',
            size: 1.45 + Math.random() * 0.9,
            shedTimer: 0.4 + Math.random() * 1.6
          });
        }
      }

      function triggerTextBurst(cx, cy, spec, waveIdx) {
        const isHero = !!spec.isHero;
        skyFlash = Math.max(skyFlash, isHero ? 0.92 : 0.48);

        const ringCount = isHero ? (IS_MOBILE ? 120 : 175) : (IS_MOBILE ? 52 : 84);
        const speedScale = isHero ? (IS_MOBILE ? 235 : 335) : (IS_MOBILE ? 140 : 210);
        for (let i = 0; i < ringCount; i++) {
          const phi = Math.acos(1 - 2 * ((i + 0.5) / ringCount));
          const theta = Math.PI * (1 + Math.sqrt(5)) * i;
          const spd = speedScale * (0.80 + Math.random() * 0.34);
          sparks.push({
            x: cx, y: cy,
            vx: Math.sin(phi) * Math.cos(theta) * spd,
            vy: Math.cos(phi) * spd * 0.86 - 14,
            life: 0, maxLife: (isHero ? 2.4 : 1.75) + Math.random() * 0.72,
            drag: 0.952, gravity: 50,
            color: Math.random() > 0.26 ? spec.color : '#ffffff',
            size: (isHero ? 2.0 : 1.65) + Math.random() * 0.95,
            strobe: Math.random() < 0.40,
            trail: [{ x: cx, y: cy }]
          });
        }

        if (isHero) {
          const jewelColors = ['#46ff9a', '#4ea8ff', '#ff527a', '#ffb838', '#c870ff', '#48f5ff', '#ff6438', '#e6ff64', '#ff70c8'];
          for (let s = 0; s < 9; s++) {
            const ang = (s / 9) * Math.PI * 2 + 0.25;
            const r = (IS_MOBILE ? 52 : 98) * (0.65 + Math.random() * 0.65);
            const sx = cx + Math.cos(ang) * r;
            const sy = cy + Math.sin(ang) * r * 0.74;
            const col = jewelColors[s];
            const subN = IS_MOBILE ? 32 : 48;
            for (let k = 0; k < subN; k++) {
              const ka = (k / subN) * Math.PI * 2 + Math.random() * 0.12;
              const ks = (IS_MOBILE ? 64 : 96) + Math.random() * 88;
              sparks.push({
                x: sx, y: sy, vx: Math.cos(ka) * ks, vy: Math.sin(ka) * ks,
                life: -(0.06 + s * 0.03), maxLife: 1.7 + Math.random() * 0.7,
                drag: 0.935, gravity: 40, color: col, size: 1.7 + Math.random() * 0.9,
                strobe: true, trail: [{ x: sx, y: sy }]
              });
            }
          }

          const wCount = IS_MOBILE ? 90 : 145;
          const wideSpread = Math.min(W * 0.44, IS_MOBILE ? 250 : 455);
          for (let i = 0; i < wCount; i++) {
            const ang = Math.PI * 0.05 + (i / (wCount - 1)) * Math.PI * 0.90;
            willows.push({
              x: cx, y: cy,
              vx: Math.cos(ang) * wideSpread * (0.72 + Math.random() * 0.46),
              vy: -Math.sin(ang) * (IS_MOBILE ? 128 : 208) * (0.70 + Math.random() * 0.40),
              life: -0.22, maxLife: 6.0 + Math.random() * 2.5,
              gravity: 56 + Math.random() * 18, drag: 0.955,
              twinkle: Math.random() * 6.28, trail: [{ x: cx, y: cy }]
            });
          }
        }

        igniteTextSlice(cx, cy, waveIdx, state.worldTime);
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
              x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd * 0.85,
              life: 0, maxLife: 4.5 + Math.random() * 1.8,
              gravity: 52 + Math.random() * 16, drag: 0.954,
              twinkle: Math.random() * 6.28, trail: [{ x: cx, y: cy }]
            });
          }
          return;
        }

        const n = IS_MOBILE ? 58 : 96;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
          const spd = (kind === 'chrysanthemum' ? (IS_MOBILE ? 120 : 175) : (IS_MOBILE ? 95 : 145)) + Math.random() * 125;
          sparks.push({
            x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            life: 0, maxLife: (kind === 'chrysanthemum' ? 2.5 : 2.1) + Math.random() * 0.75,
            drag: kind === 'chrysanthemum' ? 0.958 : 0.948, gravity: 46,
            color: i % 3 === 0 ? col2 : col1, size: 1.7 + Math.random() * 0.95,
            strobe: Math.random() < 0.44, trail: [{ x: cx, y: cy }]
          });
        }
        if (kind === 'chrysanthemum') {
          for (let i = 0; i < 32; i++) {
            const a = (i / 32) * Math.PI * 2;
            const spd = 48 + Math.random() * 48;
            sparks.push({
              x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
              life: -0.05, maxLife: 1.5, drag: 0.935, gravity: 28,
              color: col2, size: 1.55, strobe: true, trail: [{ x: cx, y: cy }]
            });
          }
        }
      }

      function draw(t, dt, visTime) {
        if (!fwCanvas || !fwCtx) return;

        for (let i = 0; i < TEXT_WAVE.length; i++) {
          if (t > TEXT_WAVE[i].t && !textWaveFired[i]) {
            textWaveFired[i] = true;
            launchAngleShell(TEXT_WAVE[i], i);
          }
        }
        for (let i = 0; i < SURROUND_WAVE.length; i++) {
          const sw = SURROUND_WAVE[i];
          if (t > sw.t && !surroundFired[i]) {
            surroundFired[i] = true;
            launchAccentRocket(W * sw.xf, H * sw.yf, sw);
          }
        }

        if (dt > 0) {
          for (let i = rockets.length - 1; i >= 0; i--) {
            const r = rockets[i];
            r.age += dt;
            r.x += r.vx * dt;
            r.y += r.vy * dt;
            r.vy += r.g * dt;
            pushTrail(r, r.spec.type === 'text' ? 24 : 15);
            const hit = r.spec.type === 'text' ? (r.age >= r.fuse) : (r.y <= r.targetY || r.vy >= -12);
            if (hit) {
              if (r.spec.type === 'text') {
                // Keep clean fading golden arc showing all 5 rays originating from 1 point!
                fanTraces.push({ pts: r.trail.slice(), life: 0, maxLife: 1.15 });
                triggerTextBurst(r.x, r.y, r.spec, r.spec.idx);
              } else {
                triggerAccentBurst(r.x, r.y, r.spec);
              }
              rockets.splice(i, 1);
            }
          }

          for (let i = fanTraces.length - 1; i >= 0; i--) {
            fanTraces[i].life += dt;
            if (fanTraces[i].life >= fanTraces[i].maxLife) fanTraces.splice(i, 1);
          }

          for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i];
            s.life += dt;
            if (s.life < 0) continue;
            if (s.life >= s.maxLife) { sparks.splice(i, 1); continue; }
            const damp = Math.pow(s.drag, dt * 60);
            s.vx *= damp; s.vy *= damp; s.vy += s.gravity * dt;
            s.x += s.vx * dt; s.y += s.vy * dt;
            pushTrail(s, 9);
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

          for (let i = fallout.length - 1; i >= 0; i--) {
            const fo = fallout[i];
            fo.life += dt;
            if (fo.life >= fo.maxLife) { fallout.splice(i, 1); continue; }
            fo.x += fo.vx * dt;
            fo.y += fo.vy * dt;
            fo.vy += 42 * dt;
          }
        }

        // Complete clean clear every frame -> ZERO grey residue!
        trailCtx.clearRect(0, 0, W, H);
        trailCtx.save();
        trailCtx.globalCompositeOperation = 'lighter';
        trailCtx.lineCap = 'round';
        trailCtx.lineJoin = 'round';

        // Crisp fading fan-arc traces confirming the single launch origin & 45/60/90/120/135 spread
        for (let i = 0; i < fanTraces.length; i++) {
          const ft = fanTraces[i];
          const u = 1 - ft.life / ft.maxLife;
          trailCtx.strokeStyle = '#ffcf86';
          trailCtx.lineWidth = 1.6 * u;
          trailCtx.globalAlpha = u * u * 0.42;
          trailCtx.beginPath();
          for (let k = 0; k < ft.pts.length; k++) {
            if (k === 0) trailCtx.moveTo(ft.pts[k].x, ft.pts[k].y);
            else trailCtx.lineTo(ft.pts[k].x, ft.pts[k].y);
          }
          trailCtx.stroke();
        }

        for (let i = 0; i < rockets.length; i++) {
          const r = rockets[i];
          const tr = r.trail;
          for (let k = 1; k < tr.length; k++) {
            const frac = k / tr.length;
            trailCtx.globalAlpha = frac * 0.96;
            trailCtx.strokeStyle = frac > 0.65 ? '#fff6dc' : '#ffc978';
            trailCtx.lineWidth = (r.spec.isHero ? 2.7 : 2.15) * frac;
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

        // Sparkling magnesium stars forming "i wanna be urs" natively in the burst clouds!
        const driftStart = 12.8;
        const fadeOutEnd = 17.8;
        for (let i = 0; i < textStars.length; i++) {
          const p = textStars[i];
          const age = t - p.igniteAt;
          if (age < 0) continue;

          if (dt > 0) {
            if (t >= driftStart) {
              const dp = (t - driftStart) / (fadeOutEnd - driftStart);
              p.x += (p.driftVx + Math.sin(visTime * 1.9 + p.phase) * 7.5) * dt;
              p.y += p.fallSpeed * dp * dt * 1.6;
            }
            p.shedTimer -= dt;
            if (p.shedTimer <= 0 && t < fadeOutEnd - 1.2 && fallout.length < (IS_MOBILE ? 140 : 280)) {
              p.shedTimer = 0.65 + Math.random() * 1.8;
              fallout.push({
                x: p.x, y: p.y,
                vx: (Math.random() - 0.5) * 14,
                vy: 14 + Math.random() * 20,
                life: 0, maxLife: 0.75 + Math.random() * 0.85,
                size: 0.85 + Math.random() * 0.65
              });
            }
          }

          const ignite = smoothstep(0.0, 0.24, age);
          const flashPop = 1 + 0.9 * (1 - smoothstep(0.0, 0.35, age));
          const fade = t >= driftStart ? clamp(1 - (t - driftStart) / (fadeOutEnd - driftStart), 0, 1) : 1;
          const flick = 0.62 + 0.38 * Math.sin(visTime * 9.5 + p.phase);
          const alpha = ignite * fade * flick;
          if (alpha < 0.02) continue;

          f.fillStyle = p.color;
          f.globalAlpha = clamp(alpha, 0, 1);
          f.beginPath();
          f.arc(p.x, p.y, p.size * flashPop, 0, Math.PI * 2);
          f.fill();
          if (i % 3 === 0) {
            f.globalAlpha = clamp(alpha * 0.24, 0, 1);
            f.beginPath();
            f.arc(p.x, p.y, p.size * 3.8 * flashPop, 0, Math.PI * 2);
            f.fill();
          }
        }

        // Tiny dying falling amber embers shedding from the script stars
        for (let i = 0; i < fallout.length; i++) {
          const fo = fallout[i];
          const u = 1 - fo.life / fo.maxLife;
          f.fillStyle = '#ffbe70';
          f.globalAlpha = u * u * 0.75;
          f.beginPath();
          f.arc(fo.x, fo.y, fo.size * u, 0, Math.PI * 2);
          f.fill();
        }

        f.globalAlpha = 1;
        f.restore();

        // City skyline, gothic bridges & organic woven spider-web text
        const panX = state.lookX * 10;
        f.drawImage(cityC, panX, 0, W, H);
        f.save();
        f.globalCompositeOperation = 'lighter';
        f.globalAlpha = 0.14 + skyFlash * 0.56;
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
       WORLD 3: FROZEN LAKE -> UNDERWATER PHYSICS -> NIGHT GARDEN PROPOSAL
       ===================================================================== */
    function buildFrozenLakeWorld() {
      const bgScene = new THREE.Scene();
      const fgBoxScene = new THREE.Scene();
      const ringFocusScene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, W / H, 0.08, 460);

      // Post-process scenes/targets for real underwater refraction + true foreground-sharp bokeh DOF
      const ppCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      let rtA = new THREE.WebGLRenderTarget(Math.max(2, Math.round(W * 0.65)), Math.max(2, Math.round(H * 0.65)), {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat
      });
      let rtB = new THREE.WebGLRenderTarget(Math.max(2, Math.round(W * 0.65)), Math.max(2, Math.round(H * 0.65)), {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat
      });

      const ppMat = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false,
        uniforms: {
          uTex: { value: rtA.texture },
          uDir: { value: new THREE.Vector2(1, 0) },
          uRes: { value: new THREE.Vector2(W, H) },
          uBlur: { value: 0 },
          uWaterWobble: { value: 0 },
          uBreachFlash: { value: 0 },
          uTime: { value: 0 },
          uDim: { value: 0 }
        },
        vertexShader: `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
        `,
        fragmentShader: `
          uniform sampler2D uTex;
          uniform vec2 uDir;
          uniform vec2 uRes;
          uniform float uBlur;
          uniform float uWaterWobble;
          uniform float uBreachFlash;
          uniform float uTime;
          uniform float uDim;
          varying vec2 vUv;
          void main() {
            vec2 uv = vUv;
            if (uWaterWobble > 0.001) {
              uv.x += sin(uv.y * 26.0 + uTime * 3.1) * 0.0038 * uWaterWobble;
              uv.y += cos(uv.x * 20.0 - uTime * 2.4) * 0.0032 * uWaterWobble;
              uv = clamp(uv, vec2(0.001), vec2(0.999));
            }
            vec2 stepUv = (uDir / max(vec2(64.0), uRes)) * (uBlur * 11.5);
            vec3 col;
            if (uBlur < 0.005) {
              col = texture2D(uTex, uv).rgb;
            } else {
              col = texture2D(uTex, uv).rgb * 0.19;
              col += (texture2D(uTex, uv + stepUv * 1.0).rgb + texture2D(uTex, uv - stepUv * 1.0).rgb) * 0.16;
              col += (texture2D(uTex, uv + stepUv * 2.1).rgb + texture2D(uTex, uv - stepUv * 2.1).rgb) * 0.12;
              col += (texture2D(uTex, uv + stepUv * 3.3).rgb + texture2D(uTex, uv - stepUv * 3.3).rgb) * 0.08;
              col += (texture2D(uTex, uv + stepUv * 4.6).rgb + texture2D(uTex, uv - stepUv * 4.6).rgb) * 0.045;
            }
            if (uBreachFlash > 0.001) {
              col = mix(col, vec3(0.42, 0.78, 0.90), uBreachFlash * 0.45);
            }
            if (uDim > 0.001) {
              float v = smoothstep(0.28, 1.02, length((vUv - vec2(0.5, 0.52)) * vec2(1.15, 1.05)));
              col *= mix(1.0, 0.62, uDim * (0.42 + 0.58 * v));
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
      const ppScene = new THREE.Scene();
      ppScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ppMat));

      // Create romantic bottom proposal caption directly from JS (zero HTML/CSS edits!)
      let proposalEl = document.getElementById('proposal-caption-overlay');
      if (!proposalEl) {
        proposalEl = document.createElement('div');
        proposalEl.id = 'proposal-caption-overlay';
        proposalEl.textContent = 'will u be mine ?';
        Object.assign(proposalEl.style, {
          position: 'fixed',
          left: '50%',
          bottom: 'clamp(28px, 8vh, 72px)',
          transform: 'translate(-50%, 14px)',
          fontFamily: '"Cormorant Garamond", "Playfair Display", Georgia, serif',
          fontStyle: 'italic',
          fontWeight: '400',
          fontSize: 'clamp(1.65rem, 4.4vw, 2.85rem)',
          letterSpacing: '0.10em',
          color: 'rgba(255, 246, 230, 0.96)',
          textShadow: '0 2px 18px rgba(0, 0, 0, 0.78), 0 0 28px rgba(255, 214, 158, 0.42)',
          pointerEvents: 'none',
          zIndex: '45',
          opacity: '0',
          whiteSpace: 'nowrap',
          transition: 'none'
        });
        document.body.appendChild(proposalEl);
      }

      let risePos = 0;
      const BOX_GROUND_Y = -7.0;
      const BOX_Z = -1.8;
      const uniforms = {
        uTime: { value: 0 },
        uLocalTime: { value: 0 },
        uLift: { value: 0 },
        uRise: { value: 0 },
        uDpr: { value: DPR },
        uWaterFade: { value: 1.0 },
        uGardenMix: { value: 0.0 },
        uBoxGlow: { value: 0.0 },
        uTransitionWave: { value: 0.0 }
      };

      const lakeGroup = new THREE.Group();
      const underwaterGroup = new THREE.Group();
      const nightGardenGroup = new THREE.Group();
      nightGardenGroup.visible = false;
      bgScene.add(lakeGroup);
      bgScene.add(underwaterGroup);
      bgScene.add(nightGardenGroup);

      /* ==================== PART A: ABOVE-ICE ARCTIC LAKE (0..5s) ==================== */
      const auroraMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, transparent: true,
        uniforms: { uTime: uniforms.uTime, uFade: uniforms.uWaterFade },
        vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `
          uniform float uTime; uniform float uFade; varying vec3 vDir;
          float hash21(vec2 p){ p=fract(p*vec2(127.1,311.7)); p+=dot(p,p+34.5); return fract(p.x*p.y); }
          float ribbon(vec2 p,float f,float sp,float sh,float yB){
            float w=sin(p.x*f+uTime*sp+sh)*0.078+sin(p.x*f*2.1-uTime*sp*0.65+sh*1.4)*0.032;
            float dy=p.y-(yB+w);
            return smoothstep(-0.022,0.032,dy)*exp(-max(0.0,dy)*4.2)*(0.5+0.5*sin(p.x*28.0+uTime*0.8+sin(p.x*7.5+sh)*2.6))*(0.64+0.36*sin(p.x*62.0-uTime*1.25));
          }
          void main(){
            vec3 d=normalize(vDir); float h=clamp(d.y,0.0,1.0);
            vec3 sky=mix(vec3(0.055,0.132,0.22),vec3(0.008,0.022,0.058),smoothstep(0.0,0.68,h));
            vec2 suv=vec2(atan(d.x,d.z+0.00001)*48.0,asin(clamp(d.y,-1.0,1.0))*56.0);
            float sr=hash21(floor(suv));
            if(sr>0.966 && h>0.06){ sky+=vec3(0.88,0.96,1.0)*(1.0-smoothstep(0.0,0.22,length(fract(suv)-0.5)))*(0.55+0.45*sin(uTime*2.4+sr*55.0)); }
            vec2 ap=vec2(atan(d.x,-d.z+0.00001),h);
            vec3 aur=vec3(0.14,0.95,0.64)*ribbon(ap,2.3,0.24,0.2,0.18)*0.78
                    +vec3(0.18,0.78,0.96)*ribbon(ap,3.2,-0.18,2.1,0.27)*0.58
                    +mix(vec3(0.14,0.92,0.66),vec3(0.58,0.30,0.92),smoothstep(0.24,0.58,h))*ribbon(ap,1.7,0.14,4.3,0.22)*0.68;
            aur*=smoothstep(0.04,0.15,h)*(1.0-smoothstep(0.70,0.92,h));
            gl_FragColor=vec4(sky+aur, uFade);
          }
        `
      });
      lakeGroup.add(new THREE.Mesh(new THREE.SphereGeometry(320, 48, 32), auroraMat));

      // Frozen Lake with real open meltwater portal at (0, 0, 1.8) + Gerstner animated ripples!
      const deepCrackTex = makeIceCracksTexture(true); deepCrackTex.repeat.set(12, 12);
      const surfCrackTex = makeIceCracksTexture(false); surfCrackTex.repeat.set(8, 8);
      const iceMat = new THREE.ShaderMaterial({
        transparent: true, side: THREE.DoubleSide,
        uniforms: { uDeepCrack: { value: deepCrackTex }, uSurfCrack: { value: surfCrackTex }, uTime: uniforms.uTime, uFade: uniforms.uWaterFade },
        vertexShader: `
          varying vec3 vW; varying vec3 vV;
          void main(){
            vec4 wp=modelMatrix*vec4(position,1.0); vW=wp.xyz; vV=normalize(cameraPosition-wp.xyz);
            gl_Position=projectionMatrix*viewMatrix*wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uDeepCrack; uniform sampler2D uSurfCrack; uniform float uTime; uniform float uFade;
          varying vec3 vW; varying vec3 vV;
          float hash(vec2 p){ p=fract(p*vec2(127.1,311.7)); p+=dot(p,p+41.2); return fract(p.x*p.y); }
          float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
          float bubbles(vec2 p){ vec2 c=floor(p),lc=fract(p)-0.5; float r=hash(c); if(r<0.70) return 0.0; return 1.0-smoothstep(0.02,0.085+r*0.065,length(lc-vec2(hash(c+3.1)-0.5,hash(c+7.7)-0.5)*0.46)); }
          void main(){
            vec3 V=normalize(vV);
            // Open meltwater pool in front of the lotus so we plunge straight into liquid water!
            float holeD = length((vW.xz - vec2(0.0, 1.85)) * vec2(0.92, 1.15));
            float waterMask = 1.0 - smoothstep(1.35, 2.25, holeD);
            vec2 pOff = V.xz/(abs(V.y)+0.24);
            vec2 wuv = vW.xz*0.044;
            vec4 deepCk = texture2D(uDeepCrack, wuv*0.82 - pOff*0.082);
            vec4 surfCk = texture2D(uSurfCrack, wuv*1.48);
            float bub = bubbles(vW.xz*1.5-pOff*0.18)*0.55 + bubbles(vW.xz*2.3-pOff*0.36+7.3)*0.42;
            float dist = length(vW.xz);
            float fres = pow(max(0.0001, 1.0 - max(0.0, abs(V.y))), 3.0);
            vec3 col = mix(vec3(0.008,0.026,0.056),vec3(0.028,0.072,0.128),clamp(dist/100.0,0.0,1.0))
                     + vec3(0.16,0.46,0.70)*deepCk.a*0.65 + vec3(0.68,0.86,0.96)*bub*0.34;
            float aurB = 0.5+0.5*sin(-V.x*4.5+uTime*0.26);
            vec3 aurRefl = mix(vec3(0.06,0.34,0.32),vec3(0.12,0.22,0.38),aurB);
            col = mix(col, aurRefl, fres*0.72);
            col += vec3(0.84,0.95,1.0)*surfCk.a*(1.0-smoothstep(26.0,108.0,dist)*0.72)*0.88;
            float snow = smoothstep(0.60,0.86,noise(vW.xz*0.13)*0.65+noise(vW.xz*0.42)*0.35)*(0.10+0.44*smoothstep(26.0,96.0,dist));
            col = mix(col, vec3(0.46,0.62,0.76), clamp(snow,0.0,0.82));
            float gx=(vW.x+3.0)/(1.55+(-vW.z)*0.032);
            col += vec3(1.0,0.72,0.38)*exp(-(gx*gx))*(1.0-smoothstep(-32.0,-6.0,vW.z))*smoothstep(-118.0,-90.0,vW.z)*(0.34+0.16*sin(vW.z*0.85+uTime*1.4));
            col += vec3(0.46,0.80,1.0)*exp(-dot(vW.xz,vW.xz)*0.16)*0.28;
            col = mix(col, vec3(0.052,0.112,0.195), smoothstep(66.0,175.0,dist)*0.82);
            // Smooth frosted ice rim framing the open rippling meltwater hole
            float rim = smoothstep(1.30, 1.55, holeD) * (1.0 - smoothstep(1.75, 2.25, holeD));
            col = mix(col, vec3(0.76,0.90,0.98), rim * 0.52);
            float alpha = mix(1.0, 0.0, waterMask) * uFade;
            if (alpha < 0.02) discard;
            gl_FragColor = vec4(col, alpha);
          }
        `
      });
      const lakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(380, 380), iceMat);
      lakeMesh.rotation.x = -Math.PI / 2;
      lakeGroup.add(lakeMesh);

      // Liquid Rippling Water Surface Plane (Real Gerstner-style wave normals + Snell's window underside!)
      const liquidGeo = new THREE.PlaneGeometry(14, 14, 48, 48);
      liquidGeo.rotateX(-Math.PI / 2);
      const liquidMat = new THREE.ShaderMaterial({
        transparent: true, side: THREE.DoubleSide, depthWrite: false,
        uniforms: { uTime: uniforms.uTime, uFade: uniforms.uWaterFade },
        vertexShader: `
          uniform float uTime; varying vec3 vW; varying vec3 vN;
          float waveH(vec2 p){
            float d = length(p - vec2(0.0, 1.85));
            return sin(p.x*3.1 + uTime*2.1)*0.035 + cos(p.y*2.8 - uTime*1.85)*0.032 + sin(d*7.5 - uTime*3.6)*0.038*exp(-d*0.42);
          }
          void main(){
            vec3 p = position + vec3(0.0, -0.02, 1.85);
            float h = waveH(p.xz);
            float hx = waveH(p.xz + vec2(0.08, 0.0));
            float hz = waveH(p.xz + vec2(0.0, 0.08));
            vN = normalize(vec3(h - hx, 0.08, h - hz));
            p.y += h;
            vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime; uniform float uFade; varying vec3 vW; varying vec3 vN;
          void main(){
            float d = length(vW.xz - vec2(0.0, 1.85));
            if (d > 5.8) discard;
            vec3 V = normalize(cameraPosition - vW);
            vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
            float fres = pow(max(0.0001, 1.0 - max(0.0, dot(N, V))), 2.6);
            vec3 refl = mix(vec3(0.02,0.12,0.22), vec3(0.16,0.72,0.68), fres * 0.8 + 0.2 * sin(vW.x*1.5 + uTime*0.8));
            vec3 underCol = vec3(0.12, 0.56, 0.72) * (0.65 + 0.35 * sin(d*6.0 - uTime*3.2));
            // Looking up from underwater shows glowing Snell's window!
            vec3 col = gl_FrontFacing ? mix(vec3(0.015,0.06,0.12), refl, 0.52 + fres*0.42) : mix(vec3(0.02,0.10,0.18), underCol, smoothstep(0.18, 0.85, max(0.0, dot(N, -V))));
            float edge = 1.0 - smoothstep(4.2, 5.8, d);
            gl_FragColor = vec4(col, (gl_FrontFacing ? (0.48 + fres*0.36) : 0.72) * edge * uFade);
          }
        `
      });
      bgScene.add(new THREE.Mesh(liquidGeo, liquidMat));

      // 3D Sculpted Ridged fBm Alpine Mountains
      function hash2(x, y, s) { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }
      function valNoise(x, y, s) {
        const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
        const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
        return lerp(lerp(hash2(ix, iy, s), hash2(ix + 1, iy, s), ux), lerp(hash2(ix, iy + 1, s), hash2(ix + 1, iy + 1, s), ux), uy);
      }
      function ridgedFbm(x, y, s) {
        let sum = 0, amp = 0.55, freq = 1.0;
        for (let o = 0; o < 4; o++) {
          const n = 1.0 - Math.abs(valNoise(x * freq, y * freq, s + o * 19.3) * 2.0 - 1.0);
          sum += n * n * amp; freq *= 2.12; amp *= 0.48;
        }
        return sum;
      }
      const mountainMat = new THREE.ShaderMaterial({
        transparent: true, uniforms: { uTime: uniforms.uTime, uFade: uniforms.uWaterFade },
        vertexShader: `varying vec3 vW; varying vec3 vN; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vW=wp.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*wp; }`,
        fragmentShader: `
          uniform float uTime; uniform float uFade; varying vec3 vW; varying vec3 vN;
          void main(){
            vec3 N=normalize(vN); float dist=length(vW.xz); float h=clamp(vW.y/68.0,0.0,1.0);
            float snowM=smoothstep(0.32,0.72,clamp(N.y,0.0,1.0)+h*0.48+sin(vW.x*0.09+vW.z*0.07)*0.08);
            vec3 base=mix(vec3(0.055,0.092,0.148)*(0.75+0.25*sin(vW.y*0.65+vW.x*0.05)),vec3(0.46,0.62,0.76),snowM);
            float diff=0.26+0.74*max(0.0,dot(N,normalize(vec3(0.42,0.56,0.71))));
            float aurL=max(0.0,dot(N,normalize(vec3(-0.2,0.85,0.25))))*(0.28+0.12*sin(uTime*0.45+vW.x*0.02));
            vec3 col=mix(base*diff+vec3(0.08,0.46,0.36)*aurL*snowM*0.85,vec3(0.052,0.118,0.205),smoothstep(102.0,235.0,dist)*0.78);
            gl_FragColor=vec4(col,uFade);
          }
        `
      });
      function buildRange(rZ, spX, dZ, maxH, vDip, seed) {
        const sx = 120, sz = 12, pos = [], idx = [];
        for (let iz = 0; iz <= sz; iz++) {
          const vz = iz / sz;
          for (let ix = 0; ix <= sx; ix++) {
            const ux = ix / sx, wx = (ux - 0.5) * spX;
            const wz = rZ - vz * dZ + wx * wx * 0.0014;
            const valley = 1.0 - vDip * Math.exp(-Math.pow((ux - 0.48) * 4.1, 2));
            pos.push(wx, Math.max(-0.5, ridgedFbm(ux * 6.8, vz * 2.4, seed) * maxH * Math.sin(vz * Math.PI) * valley - (vz === 0 || vz === 1 ? 0.6 : 0)), wz);
          }
        }
        const st = sx + 1;
        for (let iz = 0; iz < sz; iz++) for (let ix = 0; ix < sx; ix++) { const a = iz * st + ix; idx.push(a, a + st, a + 1, a + 1, a + st, a + st + 1); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        return new THREE.Mesh(g, mountainMat);
      }
      lakeGroup.add(buildRange(-162, 430, 56, 78, 0.42, 19));
      lakeGroup.add(buildRange(-132, 360, 34, 42, 0.56, 47));
      lakeGroup.add(buildRange(-106, 310, 22, 12, 0.72, 83));

      // Panoramic Snow-Laden Boreal Pine Forest
      const pineParts = [];
      const setT = (g, tv) => { const b = new Float32Array(g.attributes.position.count * 4); for (let i = 0; i < g.attributes.position.count; i++) b[i * 4 + 3] = tv; g.setAttribute('aBloom', new THREE.BufferAttribute(b, 4)); return g; };
      const trk = new THREE.CylinderGeometry(0.11, 0.18, 1.35, 5); trk.translate(0, 0.65, 0); pineParts.push(setT(trk, -1));
      [[1.52,2.15,2.05],[1.24,1.95,3.15],[0.96,1.75,4.18],[0.68,1.55,5.05],[0.42,1.3,5.82]].forEach(([r, h, y], ti) => { const c = new THREE.ConeGeometry(r, h, 7); c.rotateY(ti * 0.52); c.translate(0, y, 0); pineParts.push(setT(c, ti / 4)); });
      const pineGeo = mergeSimpleGeos(pineParts);
      const pineCount = IS_MOBILE ? 200 : 380;
      const pineInst = new Float32Array(pineCount * 4);
      const rngP = createRng(9042);
      for (let i = 0; i < pineCount; i++) {
        const ang = (i / pineCount - 0.5) * Math.PI * 1.12 + (rngP() - 0.5) * 0.08;
        const db = 104 + rngP() * 28;
        let px = Math.sin(ang) * db * 1.22, pz = -Math.cos(ang) * db;
        if (Math.abs(px + 3.0) < 6.8 && pz > -114.5) pz -= 9.5 + rngP() * 8.0;
        pineInst[i * 4 + 0] = px; pineInst[i * 4 + 1] = Math.max(0, (-pz - 106) * 0.14); pineInst[i * 4 + 2] = pz; pineInst[i * 4 + 3] = 0.85 + rngP() * 0.95;
      }
      pineGeo.setAttribute('aInst', new THREE.InstancedBufferAttribute(pineInst, 4));
      const pineMat = new THREE.ShaderMaterial({
        transparent: true, uniforms: { uTime: uniforms.uTime, uFade: uniforms.uWaterFade },
        vertexShader: `attribute vec4 aBloom; attribute vec4 aInst; uniform float uTime; varying vec3 vN; varying float vTier; varying float vDist; varying float vY; void main(){ vTier=aBloom.w; vec3 p=position*aInst.w; p.x+=sin(uTime*0.9+aInst.x*0.25+aInst.z*0.18)*0.065*max(0.0,position.y); vec3 wp=p+vec3(aInst.x,aInst.y,aInst.z); vN=normalize(normal); vY=position.y/6.5; vDist=length(wp.xz); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.0); }`,
        fragmentShader: `uniform float uFade; varying vec3 vN; varying float vTier; varying float vDist; varying float vY; void main(){ if(vTier<-0.5){ gl_FragColor=vec4(0.032,0.042,0.058,uFade); return; } float up=max(0.0,vN.y); vec3 col=mix(vec3(0.024,0.062,0.072),vec3(0.42,0.58,0.72),smoothstep(0.28,0.62,up+vY*0.18)*0.76)+vec3(0.05,0.28,0.24)*up*0.48; gl_FragColor=vec4(mix(col,vec3(0.052,0.112,0.195),smoothstep(78.0,178.0,vDist)*0.74),uFade); }`
      });
      const pineMesh = new THREE.InstancedMesh(pineGeo, pineMat, pineCount); pineMesh.frustumCulled = false;
      const ident = new THREE.Matrix4(); for (let i = 0; i < pineCount; i++) pineMesh.setMatrixAt(i, ident); pineMesh.instanceMatrix.needsUpdate = true;
      lakeGroup.add(pineMesh);

      // Distant Lakeside Cabin + Dock
      const cabin = new THREE.Group(); cabin.position.set(-3.0, 0.0, -108.0); cabin.scale.setScalar(0.95);
      const darkT = new THREE.MeshBasicMaterial({ color: 0x0d131d });
      const dock = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 4.4), darkT); dock.position.set(0, 0.16, 3.6); cabin.add(dock);
      const baseD = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 3.2), darkT); baseD.position.y = 0.24; cabin.add(baseD);
      const cabB = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.55, 2.5), darkT); cabB.position.y = 1.06; cabin.add(cabB);
      const rf = new THREE.Mesh(new THREE.ConeGeometry(2.85, 2.55, 4), darkT); rf.position.y = 2.95; rf.rotation.y = Math.PI * 0.25; cabin.add(rf);
      const rfS = new THREE.Mesh(new THREE.ConeGeometry(2.94, 2.58, 4), new THREE.MeshBasicMaterial({ color: 0x5c7c96 })); rfS.position.set(0, 3.05, -0.05); rfS.rotation.y = Math.PI * 0.25; rfS.scale.set(1.03, 0.85, 1.03); cabin.add(rfS);
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.5, 0.36), darkT); chim.position.set(0.82, 3.15, -0.45); cabin.add(chim);
      const wMat = new THREE.MeshBasicMaterial({ color: 0xffd592 });
      const lw = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.82), wMat); lw.position.set(0, 1.05, 1.27); cabin.add(lw);
      const uf = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.56), wMat); uf.position.set(0, 2.22, 1.02); cabin.add(uf);
      const hearthHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('rgba(255,216,148,0.88)', 'rgba(255,142,68,0.28)'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); hearthHalo.position.set(0, 1.15, 1.65); hearthHalo.scale.set(16, 12.5, 1); cabin.add(hearthHalo);
      const smokeTex = makeSmokeTexture(), smokePuffs = [];
      for (let i = 0; i < 6; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.24 })); cabin.add(sp); smokePuffs.push({ sp, phase: i / 6 }); }
      lakeGroup.add(cabin);

      // Hero Opalescent Lotus + 4 Staggered Species
      const heroPetalGeo = createCuppedPetalGeo(0.76, 1.56, 0.22, 0.28, 0.0, true);
      const heroPetalMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uTime: uniforms.uTime, uFade: uniforms.uWaterFade },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.0); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-wp.xyz); gl_Position=projectionMatrix*viewMatrix*wp; }`,
        fragmentShader: `uniform float uFade; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; float f=pow(max(0.0001,1.0-max(0.0,dot(N,normalize(vV)))),1.85); float tG=smoothstep(0.56,1.0,vUv.y); vec3 col=mix(vec3(0.11,0.28,0.58),vec3(0.56,0.84,0.98),vUv.y*0.85)+vec3(0.95,0.68,0.78)*(1.0-vUv.y)*0.26+vec3(0.94,0.98,1.0)*(f+tG*0.36)+vec3(1.0,0.64,0.42)*exp(-vUv.y*4.8)*0.52; gl_FragColor=vec4(col,clamp(0.38+f*0.56+tG*0.22,0.0,0.94)*uFade); }`
      });
      const heroLotus = new THREE.Group(); heroLotus.position.set(0, 0.04, -0.35);
      const heroPetalPivots = [];
      [{n:6,rad:0.12,sc:0.66,cl:0.15,op:0.42},{n:9,rad:0.21,sc:0.92,cl:0.28,op:0.86},{n:12,rad:0.30,sc:1.12,cl:0.42,op:1.26}].forEach((tr, ti) => {
        for (let i = 0; i < tr.n; i++) {
          const h = new THREE.Group(); h.rotation.y = (i / tr.n) * Math.PI * 2 + ti * 0.34;
          const p = new THREE.Group(); p.position.set(0, 0.04, tr.rad);
          const m = new THREE.Mesh(heroPetalGeo, heroPetalMat); m.scale.setScalar(tr.sc); p.add(m); h.add(p); heroLotus.add(h);
          heroPetalPivots.push({ p, closed: tr.cl, open: tr.op, tier: ti, phase: i * 0.48 + ti });
        }
      });
      const coreHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('rgba(255,240,210,0.95)', 'rgba(255,158,92,0.48)'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.8 }));
      coreHalo.position.y = 0.42; coreHalo.scale.setScalar(2.6); heroLotus.add(coreHalo);
      lakeGroup.add(heroLotus);

      function tagBloom(g, ang, cl, op, tier) {
        const b = new Float32Array(g.attributes.position.count * 4);
        for (let v = 0; v < g.attributes.position.count; v++) { b[v * 4] = ang; b[v * 4 + 1] = cl; b[v * 4 + 2] = op; b[v * 4 + 3] = tier; }
        g.setAttribute('aBloom', new THREE.BufferAttribute(b, 4)); return g;
      }
      const mkStar = () => { const p = [], o = createCuppedPetalGeo(0.28, 1.38, 0.08, 0.42, 0, true), n = createCuppedPetalGeo(0.36, 1.22, 0.14, 0.32, 0, true); for (let i = 0; i < 3; i++) { p.push(tagBloom(o.clone(), i * Math.PI * 2 / 3, 0.16, 1.24, 0)); p.push(tagBloom(n.clone(), (i + 0.5) * Math.PI * 2 / 3, 0.1, 0.88, 0.35)); } return mergeSimpleGeos(p); };
      const mkPeony = () => { const p = [], rp = createCuppedPetalGeo(0.56, 0.78, 0.22, 0.20, 0.02, false); for (let i = 0; i < 18; i++) { const f = i / 17, g = rp.clone(); g.scale(0.58 + f * 0.62, 0.64 + f * 0.52, 0.6 + f * 0.5); p.push(tagBloom(g, i * 2.39996, 0.14 + f * 0.22, 0.36 + f * 0.96, 0.6 - f * 0.6)); } return mergeSimpleGeos(p); };
      const mkTulip = () => { const p = [], st = new THREE.CylinderGeometry(0.024, 0.036, 0.95, 5); st.translate(0, 0.47, 0); p.push(tagBloom(st, 0, 0, 0, -1)); const tp = createCuppedPetalGeo(0.46, 0.98, 0.22, -0.06, 0, true); for (let i = 0; i < 6; i++) { const g = tp.clone(); g.translate(0, 0.88, 0.02); p.push(tagBloom(g, i * Math.PI / 3 + (i % 2) * 0.08, 0.08, 0.38 + (i % 2) * 0.14, (i % 2) * 0.22)); } return mergeSimpleGeos(p); };
      const mkLotus = () => { const p = [], lp = createCuppedPetalGeo(0.48, 1.02, 0.16, 0.22, 0, true); [[5,0.68,0.14,0.44,0.6],[8,0.94,0.3,1.0,0.25],[10,1.08,0.44,1.38,0]].forEach(([n,sc,cl,op,tr]) => { for (let i = 0; i < n; i++) { const g = lp.clone(); g.scale(sc, sc, sc); p.push(tagBloom(g, i * Math.PI * 2 / n + tr, cl, op, tr)); } }); return mergeSimpleGeos(p); };

      const lakeSpeciesDefs = [
        { geo: mkStar(),  b: '#3a3c8c', t: '#c6f6ff', c: '#ffd6a8', n: IS_MOBILE ? 22 : 42 },
        { geo: mkPeony(), b: '#8c2856', t: '#ffd2ea', c: '#ffe29c', n: IS_MOBILE ? 20 : 38 },
        { geo: mkTulip(), b: '#126c78', t: '#b8fff0', c: '#ffdc9e', n: IS_MOBILE ? 20 : 36 },
        { geo: mkLotus(), b: '#1b589e', t: '#dff6ff', c: '#ffc48a', n: IS_MOBILE ? 18 : 34 }
      ];
      const rngL = createRng(6161);
      lakeSpeciesDefs.forEach((sp) => {
        const inst = new Float32Array(sp.n * 4);
        for (let i = 0; i < sp.n; i++) {
          const z = -4.2 - Math.pow(rngL(), 0.72) * 36.0;
          let x = (rngL() - 0.5) * (12 + (-z) * 0.85) * 2;
          if (Math.hypot(x, z) < 4.2) x += x >= 0 ? 4.8 : -4.8;
          inst[i * 4] = x; inst[i * 4 + 1] = 0.2 + rngL() * 4.2; inst[i * 4 + 2] = z; inst[i * 4 + 3] = 0.55 + rngL() * 0.75;
        }
        sp.geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4));
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, side: THREE.DoubleSide,
          uniforms: { uTime: uniforms.uTime, uLocalTime: uniforms.uLocalTime, uFade: uniforms.uWaterFade, uBase: { value: new THREE.Color(sp.b) }, uTip: { value: new THREE.Color(sp.t) }, uCore: { value: new THREE.Color(sp.c) } },
          vertexShader: `attribute vec4 aBloom; attribute vec4 aInst; uniform float uTime; uniform float uLocalTime; varying vec2 vUv; varying float vDist; varying float vStem; varying float vOpen; void main(){ vUv=uv; vStem=aBloom.w<-0.5?1.0:0.0; float prog=clamp((uLocalTime-(aInst.y+max(0.0,aBloom.w)*1.1))/3.6,0.0,1.0); float ease=prog*prog*(3.0-2.0*prog); vOpen=ease; vec3 p=position; if(vStem<0.5){ float oA=mix(aBloom.y,aBloom.z,ease)+sin(uTime*2.1+aInst.x*0.8+aBloom.x*2.0)*(0.03+0.045*ease); float pY=position.y>0.84?0.88:0.04; vec3 loc=vec3(p.x,p.y-pY,p.z); vec3 tilt=vec3(loc.x,loc.y*cos(oA)-loc.z*sin(oA)+pY,loc.y*sin(oA)+loc.z*cos(oA)+0.11); p=vec3(tilt.x*cos(aBloom.x)-tilt.z*sin(aBloom.x),tilt.y,tilt.x*sin(aBloom.x)+tilt.z*cos(aBloom.x)); } p.x+=sin(uTime*0.9+aInst.x*0.18)*0.11*max(0.0,p.y); vec3 wp=p*aInst.w+vec3(aInst.x,0.035,aInst.z); vDist=length(vec2(aInst.x,aInst.z)); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.0); }`,
          fragmentShader: `uniform vec3 uBase; uniform vec3 uTip; uniform vec3 uCore; uniform float uFade; varying vec2 vUv; varying float vDist; varying float vStem; varying float vOpen; void main(){ if(vStem>0.5){ gl_FragColor=vec4(0.10,0.34,0.32,0.82*uFade); return; } float tip=smoothstep(0.45,1.0,vUv.y); vec3 col=mix(uBase,uTip,tip*0.82+0.12)+uCore*exp(-vUv.y*4.4)*(0.25+0.55*vOpen); gl_FragColor=vec4(col,(0.58+tip*0.30)*(1.0-smoothstep(26.0,58.0,vDist)*0.65)*uFade); }`
        });
        const im = new THREE.InstancedMesh(sp.geo, mat, sp.n); im.frustumCulled = false; for (let i = 0; i < sp.n; i++) im.setMatrixAt(i, ident); im.instanceMatrix.needsUpdate = true; lakeGroup.add(im);
      });

      const snowTex = makeSnowflakeTexture(), snowN = IS_MOBILE ? 180 : 320;
      const sGeo = new THREE.BufferGeometry(), sPos = new Float32Array(snowN * 3), sSeed = new Float32Array(snowN * 4), rngSn = createRng(2828);
      for (let i = 0; i < snowN; i++) {
        const hF = i < snowN * 0.35; sPos[i * 3] = (rngSn() - 0.5) * (hF ? 4.8 : 38); sPos[i * 3 + 1] = rngSn() * 14; sPos[i * 3 + 2] = hF ? (rngSn() - 0.5) * 4 : -34 + rngSn() * 42;
        sSeed[i * 4] = rngSn(); sSeed[i * 4 + 1] = 0.4 + rngSn() * 1.1; sSeed[i * 4 + 2] = 0.6 + rngSn() * 1.6; sSeed[i * 4 + 3] = hF ? 1 : 0;
      }
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3)); sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 4));
      lakeGroup.add(new THREE.Points(sGeo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTex: { value: snowTex }, uTime: uniforms.uTime, uRise: uniforms.uRise, uDpr: uniforms.uDpr, uFade: uniforms.uWaterFade },
        vertexShader: `attribute vec4 aSeed; uniform float uTime; uniform float uRise; uniform float uDpr; varying float vA; void main(){ vec3 p=position; p.y=mod(p.y+uRise*aSeed.y,15.0)-0.2; p.x+=sin(uTime*0.8+aSeed.x*20.0)*0.75; vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp((12.0+aSeed.z*14.0)*uDpr*(6.5/max(1.5,-mv.z)),3.0,32.0); vA=smoothstep(0.0,1.2,p.y)*(1.0-smoothstep(10.5,14.8,p.y))*0.55; }`,
        fragmentShader: `uniform sampler2D uTex; uniform float uFade; varying float vA; void main(){ vec4 t=texture2D(uTex,gl_PointCoord); if(t.a<0.04) discard; gl_FragColor=vec4(vec3(0.76,0.94,1.0),t.a*vA*uFade); }`
      })));

      /* ==================== PART B: UNDERWATER PHYSICS & LAKEBED ==================== */
      // Underwater volumetric dome so background fades smoothly into deep arctic abyss
      const underSkyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, transparent: true,
        uniforms: { uFade: uniforms.uWaterFade },
        vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform float uFade; varying vec3 vDir; void main(){ float h=clamp(vDir.y*0.5+0.5,0.0,1.0); vec3 col=mix(vec3(0.008,0.042,0.088),vec3(0.04,0.22,0.34),pow(max(0.0001,h),1.6)); gl_FragColor=vec4(col,uFade); }`
      });
      const underDome = new THREE.Mesh(new THREE.SphereGeometry(52, 24, 16), underSkyMat);
      underDome.position.set(0, -4.0, 0);
      underwaterGroup.add(underDome);

      // Undulating Lakebed Floor with Animated Real-Time Underwater Caustics!
      const bedGeo = new THREE.PlaneGeometry(36, 36, 48, 48);
      bedGeo.rotateX(-Math.PI / 2);
      const bPosAttr = bedGeo.attributes.position;
      for (let i = 0; i < bPosAttr.count; i++) {
        const bx = bPosAttr.getX(i), bz = bPosAttr.getZ(i);
        const flatCenter = smoothstep(0.9, 3.6, Math.hypot(bx, bz + 1.8));
        bPosAttr.setY(i, (Math.sin(bx * 0.55) * 0.16 + Math.cos(bz * 0.48) * 0.18 + Math.sin((bx + bz) * 1.1) * 0.06) * flatCenter);
      }
      bedGeo.computeVertexNormals();
      const bedMat = new THREE.ShaderMaterial({
        transparent: true,
        uniforms: { uTime: uniforms.uTime, uFade: uniforms.uWaterFade, uBoxGlow: uniforms.uBoxGlow },
        vertexShader: `varying vec3 vW; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
        fragmentShader: `
          uniform float uTime; uniform float uFade; uniform float uBoxGlow; varying vec3 vW;
          float caust(vec2 p){
            float a = sin(p.x*2.4 + uTime*1.3 + sin(p.y*1.9 - uTime*0.9));
            float b = cos(p.y*2.7 - uTime*1.1 + cos(p.x*2.1 + uTime*1.4));
            return pow(max(0.0, 0.5 + 0.5*(a*b)), 3.2);
          }
          void main(){
            float dist = length(vW.xz - vec2(0.0, -1.8));
            vec3 silt = vec3(0.025, 0.082, 0.125) + vec3(0.015, 0.032, 0.04) * sin(vW.x*3.5)*cos(vW.z*3.2);
            float c = caust(vW.xz*0.78) + caust(vW.xz*1.22 + vec2(3.1, 1.7))*0.65;
            vec3 col = silt + vec3(0.16, 0.62, 0.78) * c * 0.42 * (1.0 - smoothstep(4.5, 13.5, dist));
            // Subtle warm spill radiating from the cracking velvet ring box!
            col += vec3(1.0, 0.74, 0.36) * exp(-dist * dist * 1.1) * uBoxGlow * 0.85;
            col = mix(col, vec3(0.008, 0.045, 0.095), smoothstep(4.2, 14.5, dist));
            gl_FragColor = vec4(col, uFade);
          }
        `
      });
      const lakebedMesh = new THREE.Mesh(bedGeo, bedMat);
      lakebedMesh.position.y = BOX_GROUND_Y;
      underwaterGroup.add(lakebedMesh);

      // Volumetric Light God-Rays Streaming Down from Water Surface Opening
      const rayMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uTime: uniforms.uTime, uFade: uniforms.uWaterFade },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform float uTime; uniform float uFade; varying vec2 vUv; void main(){ float beam=pow(max(0.0,sin(vUv.x*18.8495+uTime*0.6)),3.0)*0.45+0.15; float fade=smoothstep(0.0,0.22,vUv.y)*(1.0-smoothstep(0.65,1.0,vUv.y)); gl_FragColor=vec4(vec3(0.18,0.68,0.82)*beam*fade*0.28*uFade,1.0); }`
      });
      const rayCone = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 5.2, 7.6, 20, 1, true), rayMat);
      rayCone.position.set(0, -3.5, -0.4);
      underwaterGroup.add(rayCone);

      // Glacial Lakebed Rocks & Swaying Underwater Kelp (clear radius around box!)
      const rockMat = new THREE.MeshBasicMaterial({ color: 0x0c2436, transparent: true, opacity: 1.0 });
      const rngUw = createRng(5151);
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + rngUw() * 0.25;
        const rad = 2.6 + rngUw() * 5.8;
        const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + rngUw() * 0.55, 0), rockMat);
        rk.position.set(Math.cos(ang) * rad, BOX_GROUND_Y + 0.08, BOX_Z + Math.sin(ang) * rad);
        rk.scale.set(1.2, 0.55 + rngUw() * 0.4, 1.0);
        rk.rotation.set(rngUw(), rngUw(), rngUw());
        underwaterGroup.add(rk);
      }

      const kelpMat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide, transparent: true,
        uniforms: { uTime: uniforms.uTime, uFade: uniforms.uWaterFade },
        vertexShader: `uniform float uTime; varying vec2 vUv; void main(){ vUv=uv; vec3 p=position; p.x+=sin(uTime*1.4+uv.y*3.2+modelMatrix[3][0])*0.22*uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
        fragmentShader: `uniform float uFade; varying vec2 vUv; void main(){ gl_FragColor=vec4(mix(vec3(0.02,0.12,0.14),vec3(0.08,0.36,0.34),vUv.y),0.88*uFade); }`
      });
      for (let i = 0; i < 26; i++) {
        const ang = rngUw() * Math.PI * 2;
        const rad = 2.1 + rngUw() * 6.5;
        const kh = 1.1 + rngUw() * 2.2;
        const kb = new THREE.Mesh(new THREE.PlaneGeometry(0.16, kh, 1, 8), kelpMat);
        kb.position.set(Math.cos(ang) * rad, BOX_GROUND_Y + kh * 0.5, BOX_Z + Math.sin(ang) * rad);
        kb.rotation.y = rngUw() * Math.PI;
        underwaterGroup.add(kb);
      }

      // Buoyant Rising Air Bubbles & Underwater Marine Snow
      const bubN = IS_MOBILE ? 160 : 280;
      const bubGeo = new THREE.BufferGeometry(), bubPos = new Float32Array(bubN * 3), bubSeed = new Float32Array(bubN * 4);
      for (let i = 0; i < bubN; i++) {
        bubPos[i * 3] = (rngUw() - 0.5) * 12; bubPos[i * 3 + 1] = BOX_GROUND_Y + rngUw() * 7.2; bubPos[i * 3 + 2] = BOX_Z + (rngUw() - 0.5) * 11;
        bubSeed[i * 4] = rngUw(); bubSeed[i * 4 + 1] = 0.45 + rngUw() * 1.15; bubSeed[i * 4 + 2] = 0.6 + rngUw() * 1.5; bubSeed[i * 4 + 3] = rngUw() * 6.28;
      }
      bubGeo.setAttribute('position', new THREE.BufferAttribute(bubPos, 3));
      bubGeo.setAttribute('aSeed', new THREE.BufferAttribute(bubSeed, 4));
      underwaterGroup.add(new THREE.Points(bubGeo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime: uniforms.uTime, uDpr: uniforms.uDpr, uFade: uniforms.uWaterFade },
        vertexShader: `attribute vec4 aSeed; uniform float uTime; uniform float uDpr; varying float vA; void main(){ vec3 p=position; p.y=-7.0+mod(p.y+7.0+uTime*aSeed.y,7.2); p.x+=sin(uTime*1.8+aSeed.w)*0.18; p.z+=cos(uTime*1.5+aSeed.w)*0.14; vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp((4.5+aSeed.z*6.0)*uDpr*(4.0/max(1.0,-mv.z)),2.0,22.0); vA=smoothstep(-7.0,-6.2,p.y)*(1.0-smoothstep(-0.6,0.1,p.y))*0.65; }`,
        fragmentShader: `uniform float uFade; varying float vA; void main(){ vec2 c=gl_PointCoord-0.5; float d=length(c); if(d>0.5) discard; float rim=smoothstep(0.28,0.48,d); float spec=1.0-smoothstep(0.0,0.18,length(c-vec2(-0.15,0.15))); gl_FragColor=vec4(vec3(0.62,0.92,1.0),(rim*0.72+spec*0.95)*vA*uFade); }`
      })));

      /* ==================== PART C: WORLD 1 AT NIGHT (FLOWER MEADOW) ==================== */
      // Velvety Night Sky Dome with crisp stars + luminous Moon!
      const nightSkyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, transparent: true,
        uniforms: { uTime: uniforms.uTime, uMix: uniforms.uGardenMix },
        vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `
          uniform float uTime; uniform float uMix; varying vec3 vDir;
          float h21(vec2 p){ p=fract(p*vec2(127.1,311.7)); p+=dot(p,p+34.5); return fract(p.x*p.y); }
          void main(){
            vec3 d = normalize(vDir); float h = clamp(d.y, 0.0, 1.0);
            vec3 sky = mix(vec3(0.032, 0.048, 0.115), vec3(0.008, 0.012, 0.036), smoothstep(0.0, 0.72, h));
            vec2 suv = vec2(atan(d.x, d.z+0.00001)*52.0, asin(clamp(d.y,-1.0,1.0))*60.0);
            float sr = h21(floor(suv));
            if (sr > 0.962 && h > 0.05) {
              sky += vec3(0.90, 0.94, 1.0) * (1.0 - smoothstep(0.0, 0.22, length(fract(suv)-0.5))) * (0.55 + 0.45*sin(uTime*2.1+sr*60.0));
            }
            // Luminous silver full moon straight ahead above the night flower meadow horizon
            vec3 moonDir = normalize(vec3(0.16, 0.24, -0.95));
            float mDot = max(0.0, dot(d, moonDir));
            sky += vec3(0.92, 0.95, 1.0) * smoothstep(0.9965, 0.9985, mDot) * 1.15;
            sky += vec3(0.38, 0.50, 0.78) * pow(max(0.0001, mDot), 28.0) * 0.55;
            gl_FragColor = vec4(sky, uMix);
          }
        `
      });
      const nightSky = new THREE.Mesh(new THREE.SphereGeometry(95, 36, 24), nightSkyMat);
      nightSky.position.set(0, BOX_GROUND_Y, BOX_Z);
      nightGardenGroup.add(nightSky);

      // Moonlit Meadow Ground + subtle distant pathway off to the side (sitting BETWEEN flowers!)
      const meadowMat = new THREE.ShaderMaterial({
        transparent: true,
        uniforms: { uMix: uniforms.uGardenMix, uBoxGlow: uniforms.uBoxGlow, uWave: uniforms.uTransitionWave },
        vertexShader: `varying vec3 vW; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
        fragmentShader: `
          uniform float uMix; uniform float uBoxGlow; uniform float uWave; varying vec3 vW;
          float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
          void main(){
            float d = length(vW.xz - vec2(0.0, -1.8));
            float grain = 0.8 + 0.2*sin(vW.x*4.2)*cos(vW.z*3.8);
            vec3 grass = vec3(0.022, 0.056, 0.045) * grain;
            // Winding stone pathway curves off gently to the right/background -> we sit BETWEEN the flowers!
            float pathX = 2.6 + sin(vW.z * 0.22) * 0.8;
            float onPath = 1.0 - smoothstep(0.45, 1.05, abs(vW.x - pathX));
            vec3 col = mix(grass, vec3(0.095, 0.088, 0.115), onPath * 0.55);
            col += vec3(1.0, 0.74, 0.36) * exp(-d * d * 0.9) * uBoxGlow * 0.75;
            // Subtle golden-silver radial reality shift ring wave
            float ring = exp(-pow((d - uWave * 14.0) * 1.4, 2.0)) * (1.0 - smoothstep(0.82, 1.0, uWave));
            col += vec3(0.96, 0.84, 0.58) * ring * 0.85;
            col = mix(col, vec3(0.032, 0.048, 0.115), smoothstep(10.0, 34.0, d));
            gl_FragColor = vec4(col, uMix);
          }
        `
      });
      const meadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(76, 76), meadowMat);
      meadowFloor.rotation.x = -Math.PI / 2;
      meadowFloor.position.y = BOX_GROUND_Y;
      nightGardenGroup.add(meadowFloor);

      // Moonlit Garden Flowers Surrounding Us (roses, lavender, moon-daisies, tall swaying grass!)
      const gRng = createRng(7744);
      const gardenSpecies = [
        { geo: mkPeony(), b: '#521536', t: '#e8a2c8', c: '#ffd996', n: IS_MOBILE ? 36 : 70 }, // Night Rose / Peony
        { geo: mkStar(),  b: '#222868', t: '#b8dcff', c: '#fff0c8', n: IS_MOBILE ? 32 : 64 }, // Moonflower Star
        { geo: mkTulip(), b: '#1e4268', t: '#d8e8ff', c: '#ffdfaa', n: IS_MOBILE ? 38 : 74 }  // Night Tulip / Stalk
      ];
      gardenSpecies.forEach((sp) => {
        const inst = new Float32Array(sp.n * 4);
        for (let i = 0; i < sp.n; i++) {
          // Dense wrapping amphitheater hugging left, right, foreground-sides & behind the velvet box!
          let x = (gRng() - 0.5) * 16.0;
          let z = BOX_Z + 1.8 - gRng() * 14.5;
          // Keep clean clear circle directly around the velvet box & camera sightline!
          const dBox = Math.hypot(x, z - BOX_Z);
          if (dBox < 0.92 || (Math.abs(x) < 0.72 && z > BOX_Z - 0.2)) {
            x += (x >= 0 ? 1 : -1) * (0.95 + gRng() * 0.9);
          }
          // Leave subtle winding path lane open off to the right
          if (Math.abs(x - (2.6 + Math.sin(z * 0.22) * 0.8)) < 0.75) x -= 1.5;
          inst[i * 4] = x; inst[i * 4 + 1] = gRng() * 6.28; inst[i * 4 + 2] = z; inst[i * 4 + 3] = 0.34 + gRng() * 0.42;
        }
        sp.geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4));
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, side: THREE.DoubleSide,
          uniforms: { uTime: uniforms.uTime, uMix: uniforms.uGardenMix, uBase: { value: new THREE.Color(sp.b) }, uTip: { value: new THREE.Color(sp.t) }, uCore: { value: new THREE.Color(sp.c) } },
          vertexShader: `attribute vec4 aBloom; attribute vec4 aInst; uniform float uTime; varying vec2 vUv; varying float vStem; varying float vDist; void main(){ vUv=uv; vStem=aBloom.w<-0.5?1.0:0.0; vec3 p=position; if(vStem<0.5){ float oA=mix(aBloom.y,aBloom.z,0.88)+sin(uTime*1.8+aInst.y+aBloom.x)*0.04; float pY=position.y>0.84?0.88:0.04; vec3 loc=vec3(p.x,p.y-pY,p.z); vec3 tilt=vec3(loc.x,loc.y*cos(oA)-loc.z*sin(oA)+pY,loc.y*sin(oA)+loc.z*cos(oA)+0.10); p=vec3(tilt.x*cos(aBloom.x)-tilt.z*sin(aBloom.x),tilt.y,tilt.x*sin(aBloom.x)+tilt.z*cos(aBloom.x)); } p.x+=sin(uTime*1.05+aInst.x*0.3+aInst.y)*0.08*max(0.0,p.y); vec3 wp=p*aInst.w+vec3(aInst.x,-7.0,aInst.z); vDist=length(wp.xz-vec2(0.0,-1.8)); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.0); }`,
          fragmentShader: `uniform vec3 uBase; uniform vec3 uTip; uniform vec3 uCore; uniform float uMix; varying vec2 vUv; varying float vStem; varying float vDist; void main(){ if(vStem>0.5){ gl_FragColor=vec4(0.06,0.18,0.14,0.88*uMix); return; } float tip=smoothstep(0.45,1.0,vUv.y); vec3 col=mix(uBase,uTip,tip*0.84+0.12)+uCore*exp(-vUv.y*4.4)*0.36; float f=(1.0-smoothstep(9.0,19.0,vDist)*0.6); gl_FragColor=vec4(col,0.92*f*uMix); }`
        });
        const im = new THREE.InstancedMesh(sp.geo, mat, sp.n); im.frustumCulled = false; for (let i = 0; i < sp.n; i++) im.setMatrixAt(i, ident); im.instanceMatrix.needsUpdate = true; nightGardenGroup.add(im);
      });

      // Soft Silhouette Garden Trees Hugging the Distant Night Horizon
      const gTreeMat = new THREE.MeshBasicMaterial({ color: 0x060b14, transparent: true, opacity: 0.0 });
      for (let i = 0; i < 16; i++) {
        const ang = (i / 15 - 0.5) * Math.PI * 1.15;
        const rad = 18 + gRng() * 9;
        const tc = new THREE.Mesh(new THREE.ConeGeometry(1.8 + gRng() * 1.2, 6.2 + gRng() * 4.5, 6), gTreeMat);
        tc.position.set(Math.sin(ang) * rad, BOX_GROUND_Y + 3.0, BOX_Z - Math.cos(ang) * rad);
        nightGardenGroup.add(tc);
      }

      // Drifting Warm Golden Fireflies Through the Night Flower Garden!
      const ffN = IS_MOBILE ? 60 : 120;
      const ffGeo = new THREE.BufferGeometry(), ffPos = new Float32Array(ffN * 3), ffSeed = new Float32Array(ffN * 4);
      for (let i = 0; i < ffN; i++) {
        ffPos[i * 3] = (gRng() - 0.5) * 14.0;
        ffPos[i * 3 + 1] = BOX_GROUND_Y + 0.28 + gRng() * 2.8;
        ffPos[i * 3 + 2] = BOX_Z + 1.5 - gRng() * 12.0;
        ffSeed[i * 4] = gRng() * 6.28; ffSeed[i * 4 + 1] = 0.6 + gRng() * 1.2; ffSeed[i * 4 + 2] = 0.8 + gRng() * 1.4; ffSeed[i * 4 + 3] = gRng();
      }
      ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
      ffGeo.setAttribute('aSeed', new THREE.BufferAttribute(ffSeed, 4));
      nightGardenGroup.add(new THREE.Points(ffGeo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime: uniforms.uTime, uDpr: uniforms.uDpr, uMix: uniforms.uGardenMix },
        vertexShader: `attribute vec4 aSeed; uniform float uTime; uniform float uDpr; varying float vGlow; void main(){ vec3 p=position; p.x+=sin(uTime*aSeed.y*0.6+aSeed.x)*0.45; p.y+=cos(uTime*aSeed.y*0.8+aSeed.x)*0.22; vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp((9.0+aSeed.z*8.0)*uDpr*(4.5/max(1.2,-mv.z)),3.0,26.0); vGlow=0.35+0.65*pow(max(0.0,0.5+0.5*sin(uTime*aSeed.y*1.9+aSeed.w*20.0)),2.0); }`,
        fragmentShader: `uniform float uMix; varying float vGlow; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; float g=pow(max(0.0,1.0-d*2.0),2.4); gl_FragColor=vec4(vec3(1.0,0.88,0.48)*g*vGlow*1.2*uMix,g*uMix); }`
      })));

      /* ==================== PART D: VELVET RING BOX (UNMOVED, UNSHAKEN!) ==================== */
      const boxGroup = new THREE.Group();
      boxGroup.position.set(0, BOX_GROUND_Y, BOX_Z);
      boxGroup.visible = false;

      // Subtle tactile micro-velvet Fresnel shader material (deep burgundy/plum velvet)
      const velvetMat = new THREE.ShaderMaterial({
        uniforms: { uGlow: uniforms.uBoxGlow, uGarden: uniforms.uGardenMix },
        vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-wp.xyz); gl_Position=projectionMatrix*viewMatrix*wp; }`,
        fragmentShader: `uniform float uGlow; uniform float uGarden; varying vec3 vN; varying vec3 vV; void main(){ float f=pow(max(0.0001,1.0-max(0.0,dot(normalize(vN),normalize(vV)))),2.1); vec3 base=vec3(0.16,0.032,0.072); vec3 lightCol=mix(vec3(0.24,0.62,0.78),vec3(0.76,0.52,0.64),uGarden); vec3 col=base*(0.65+0.35*max(0.0,normalize(vN).y))+lightCol*f*0.42+vec3(1.0,0.72,0.34)*uGlow*0.22; gl_FragColor=vec4(col,1.0); }`
      });
      const velvetInnerMat = new THREE.MeshBasicMaterial({ color: 0x16040a });
      const goldTrimMat = new THREE.MeshBasicMaterial({ color: 0xe6bf74 });

      // Lower Base Box Shell + Recessed dark inner well + slit cushion
      const baseShell = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.68), velvetMat);
      baseShell.position.y = 0.12;
      boxGroup.add(baseShell);
      const innerCushion = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.58), velvetInnerMat);
      innerCushion.position.y = 0.235;
      boxGroup.add(innerCushion);
      const goldLip = new THREE.Mesh(new THREE.BoxGeometry(0.695, 0.014, 0.695), goldTrimMat);
      goldLip.position.y = 0.235;
      boxGroup.add(goldLip);
      // Small brass front push-clasp button
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.052, 0.03), goldTrimMat);
      clasp.position.set(0, 0.21, 0.345);
      boxGroup.add(clasp);

      // Warm golden inner aura glowing gently as the lid cracks open!
      const boxAura = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeGlowTexture('rgba(255,232,175,0.92)', 'rgba(255,172,78,0.0)'),
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.0
      }));
      boxAura.position.set(0, 0.34, 0.02);
      boxAura.scale.set(1.35, 1.0, 1);
      boxGroup.add(boxAura);

      // Hinged Top Lid (`lidPivot` placed precisely at back rim!)
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.24, -0.34);
      const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.68), velvetMat);
      lidMesh.position.set(0, 0.09, 0.34);
      lidPivot.add(lidMesh);
      const lidLiner = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.58), new THREE.MeshBasicMaterial({ color: 0x260814, side: THREE.DoubleSide }));
      lidLiner.rotation.x = Math.PI / 2;
      lidLiner.position.set(0, 0.005, 0.34);
      lidPivot.add(lidLiner);
      const lidGold = new THREE.Mesh(new THREE.BoxGeometry(0.695, 0.012, 0.695), goldTrimMat);
      lidGold.position.set(0, 0.008, 0.34);
      lidPivot.add(lidGold);
      boxGroup.add(lidPivot);
      fgBoxScene.add(boxGroup);

      /* ==================== PART E: HERO DIAMOND ENGAGEMENT RING (RAZOR-SHARP FOCUS!) ==================== */
      const ringRoot = new THREE.Group();
      ringRoot.visible = false;

      // Custom Metallic Band Shader (Real polished platinum/white-gold specular reflections without external HDR!)
      const metalMat = new THREE.ShaderMaterial({
        uniforms: { uTime: uniforms.uTime },
        vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-wp.xyz); gl_Position=projectionMatrix*viewMatrix*wp; }`,
        fragmentShader: `
          uniform float uTime; varying vec3 vN; varying vec3 vV;
          void main(){
            vec3 N=normalize(vN); vec3 V=normalize(vV); vec3 R=reflect(-V,N);
            float fres=pow(max(0.0001,1.0-max(0.0,dot(N,V))),2.8);
            // Studio-softbox + moonlight specular environment bands
            float spec1=pow(max(0.0,dot(R,normalize(vec3(0.45,0.82,0.58)))),18.0);
            float spec2=pow(max(0.0,dot(R,normalize(vec3(-0.72,0.34,0.62)))),10.0);
            float horizonBand=smoothstep(-0.18,0.18,R.y)*(1.0-smoothstep(0.18,0.52,R.y));
            vec3 base=mix(vec3(0.46,0.44,0.48),vec3(0.96,0.92,0.84),0.38+0.42*horizonBand);
            vec3 col=base+vec3(1.0,0.96,0.88)*spec1*1.45+vec3(0.76,0.88,1.0)*spec2*0.85+vec3(1.0,0.98,0.94)*fres*0.58;
            gl_FragColor=vec4(col,1.0);
          }
        `
      });

      const bandMesh = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.0155, 24, 64), metalMat);
      ringRoot.add(bandMesh);

      // Tapered 6-Prong Tiffany Crown Basket sitting squarely atop the band
      const basketCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.014, 0.026, 12), metalMat);
      basketCollar.position.set(0, 0.112, 0);
      ringRoot.add(basketCollar);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0052, 0.058, 6), metalMat);
        prong.position.set(Math.cos(a) * 0.026, 0.136, Math.sin(a) * 0.026);
        prong.rotation.z = -Math.cos(a) * 0.34;
        prong.rotation.x = Math.sin(a) * 0.34;
        ringRoot.add(prong);
      }

      // Brilliant-Cut Faceted Diamond Geometry (flat non-indexed normals for crisp real fire!)
      function createDiamondGeo(rad) {
        const segs = 12;
        const tY = rad * 0.42, tR = rad * 0.56, gY = rad * 0.04, pY = -rad * 0.88;
        const verts = [];
        const tri = (a, b, c) => verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
          const t0 = [Math.cos(a0) * tR, tY, Math.sin(a0) * tR];
          const t1 = [Math.cos(a1) * tR, tY, Math.sin(a1) * tR];
          const g0 = [Math.cos(a0) * rad, gY, Math.sin(a0) * rad];
          const g1 = [Math.cos(a1) * rad, gY, Math.sin(a1) * rad];
          tri([0, tY, 0], t1, t0);       // Flat crown table
          tri(t0, t1, g0);               // Crown bezel facet A
          tri(t1, g1, g0);               // Crown bezel facet B
          tri(g0, g1, [0, pY, 0]);       // Pavilion culet facet
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        g.computeVertexNormals();
        return g;
      }

      const diamondMat = new THREE.ShaderMaterial({
        uniforms: { uTime: uniforms.uTime },
        vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-wp.xyz); gl_Position=projectionMatrix*viewMatrix*wp; }`,
        fragmentShader: `
          uniform float uTime; varying vec3 vN; varying vec3 vV;
          void main(){
            vec3 N=normalize(vN); vec3 V=normalize(vV); vec3 R=reflect(-V,N);
            float fres=pow(max(0.0001,1.0-max(0.0,dot(N,V))),2.0);
            float sW=pow(max(0.0,dot(R,normalize(vec3(0.4,0.85,0.62)))),10.0);
            float sB=pow(max(0.0,dot(R,normalize(vec3(-0.65,0.35,0.65)))),7.0);
            float sG=pow(max(0.0,dot(R,normalize(vec3(0.18,-0.55,0.8)))),8.0);
            float sparkle=0.5+0.5*sin(R.x*26.0+uTime*2.6)*cos(R.y*24.0-uTime*1.9);
            vec3 col=vec3(0.76,0.86,0.96)*0.65
                    +vec3(1.0,1.0,1.0)*(sW*1.65+fres*0.95)
                    +vec3(0.42,0.78,1.0)*sB*1.05
                    +vec3(1.0,0.68,0.86)*sG*0.62
                    +vec3(1.0,0.96,0.86)*pow(max(0.0,sparkle),5.0)*0.75;
            gl_FragColor=vec4(col,1.0);
          }
        `
      });
      const diamondMesh = new THREE.Mesh(createDiamondGeo(0.044), diamondMat);
      diamondMesh.position.set(0, 0.155, 0);
      ringRoot.add(diamondMesh);

      // Subtle diamond star-glint sprite texture
      function makeStarGlintTex() {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const x = c.getContext('2d');
        const g = x.createRadialGradient(64, 64, 0, 64, 64, 52);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.22, 'rgba(220,242,255,0.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g; x.fillRect(0, 0, 128, 128);
        x.strokeStyle = 'rgba(255,255,255,0.92)'; x.lineWidth = 2.6;
        x.beginPath(); x.moveTo(64, 4); x.lineTo(64, 124); x.moveTo(4, 64); x.lineTo(124, 64); x.stroke();
        return new THREE.CanvasTexture(c);
      }
      const glintTex = makeStarGlintTex();
      const glint1 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
      glint1.position.set(0.025, 0.175, 0.028); glint1.scale.setScalar(0.11); ringRoot.add(glint1);
      const glint2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
      glint2.position.set(-0.022, 0.165, 0.024); glint2.scale.setScalar(0.085); ringRoot.add(glint2);
      ringFocusScene.add(ringRoot);

      function setActive(isActive) {
        if (!isActive && proposalEl) {
          proposalEl.style.opacity = '0';
          proposalEl.style.transform = 'translate(-50%, 14px)';
        }
      }

      function onResize() {
        const bw = Math.max(2, Math.round(W * 0.65));
        const bh = Math.max(2, Math.round(H * 0.65));
        rtA.setSize(bw, bh);
        rtB.setSize(bw, bh);
        ppMat.uniforms.uRes.value.set(bw, bh);
      }

      function update(t, dt, visTime) {
        uniforms.uTime.value = visTime;
        uniforms.uLocalTime.value = t;
        risePos += dt * 0.45;
        uniforms.uRise.value = risePos;

        // Animate hero lotus & smoke during opening 5s
        const heroBloom = smoothstep(0.35, 4.6, t);
        const breeze = Math.sin(visTime * 0.92) * 0.045;
        heroPetalPivots.forEach((hp) => {
          hp.p.rotation.x = lerp(hp.closed, hp.open, smoothstep(hp.tier * 0.14, 1.0, heroBloom)) + Math.sin(visTime * 1.8 + hp.phase) * 0.03 + breeze;
        });
        smokePuffs.forEach((p) => {
          const u = (visTime * 0.11 + p.phase) % 1.0;
          p.sp.position.set(0.82 + u * 2.4 + Math.sin(visTime * 0.8 + p.phase * 6.0) * 0.35, 3.8 + u * 5.6, -0.45);
          p.sp.scale.set(0.9 + u * 4.2, 0.9 + u * 4.2, 1);
          p.sp.material.opacity = Math.sin(u * Math.PI) * 0.24 * uniforms.uWaterFade.value;
        });

        /* ==================== TIMELINE CHOREOGRAPHY ==================== */
        // 0..5.0s: Above frozen lake | 5.0..6.2s: Plunge into meltwater | 6.2..11.4s: Descend to lakebed box
        // 11.4..14.0s: Sit before box, crack open | 14.0..17.6s: World dissolves to World 1 Night (UNMOVED!)
        // 17.6..20.6s: Box fully opens revealing ring | 20.6..24.2s: Ring floats to focus + BG blurs + caption!
        const isNarrow = W / H < 0.78;
        const diveU = smoothstep(4.8, 11.2, t);
        const breach = Math.exp(-Math.pow((t - 5.95) / 0.42, 2));
        const gardenMix = smoothstep(14.0, 17.5, t);
        const waveProg = clamp((t - 13.8) / 3.8, 0, 1);
        const waterFade = 1.0 - gardenMix;

        uniforms.uGardenMix.value = gardenMix;
        uniforms.uWaterFade.value = waterFade;
        uniforms.uTransitionWave.value = waveProg;
        lakeGroup.visible = t < 17.6;
        underwaterGroup.visible = t >= 4.2 && waterFade > 0.005;
        nightGardenGroup.visible = gardenMix > 0.005;
        rockMat.opacity = waterFade;
        gTreeMat.opacity = gardenMix;

        // Smooth camera flight! Note: COMPLETELY UNMOVED & UNSHAKEN during t = 12.2 .. 25+!
        const sitPos = new THREE.Vector3(0, BOX_GROUND_Y + 1.15, BOX_Z + (isNarrow ? 2.65 : 2.15));
        const sitLook = new THREE.Vector3(0, BOX_GROUND_Y + 0.34, BOX_Z);

        if (t < 4.8) {
          const drift = state.lookX * 0.28 + Math.sin(t * 0.16) * 0.12;
          const dist = lerp(isNarrow ? 6.0 : 4.9, isNarrow ? 7.4 : 6.4, smoothstep(0.0, 4.4, t));
          camera.position.set(Math.sin(drift) * dist, lerp(2.05, 2.35, smoothstep(0.0, 4.4, t)) - state.lookY * 0.35, Math.cos(drift) * dist);
          camera.lookAt(-0.3, 1.35, -34.0);
        } else if (t < 12.2) {
          // Smooth plunge straight into open meltwater hole (0, 0, 1.85), down through liquid water to box!
          const p1 = smoothstep(4.8, 6.2, t); // glide over & breach waterline
          const p2 = smoothstep(6.0, 12.0, t); // descend smoothly through underwater world to sit before box
          const midX = lerp(0, 0, p1);
          const midY = lerp(2.25, -1.65, p1);
          const midZ = lerp(4.6, 1.85, p1);
          camera.position.set(lerp(midX, sitPos.x, p2), lerp(midY, sitPos.y, p2), lerp(midZ, sitPos.z, p2));
          camera.lookAt(lerp(0, sitLook.x, p2), lerp(-2.8, sitLook.y, p2), lerp(1.0, sitLook.z, p2));
        } else {
          // LOCKED, UNMOVED, UNSHAKEN while the entire world transforms around the box!
          camera.position.copy(sitPos);
          camera.lookAt(sitLook);
        }

        // Velvet ring box stays rock-solid in place once submerged
        boxGroup.visible = t >= 6.0;
        const crackOpen = smoothstep(12.6, 14.1, t) * 0.30;
        const fullOpen = smoothstep(17.4, 20.1, t) * 1.62;
        lidPivot.rotation.x = -(crackOpen + fullOpen);

        const glowAmt = smoothstep(12.6, 14.6, t) * 0.95 * (1.0 - smoothstep(20.6, 23.0, t) * 0.55);
        uniforms.uBoxGlow.value = glowAmt;
        boxAura.material.opacity = glowAmt * 0.78;

        // Diamond Ring rises gracefully from the open velvet cushion into sharp center screen focus!
        const liftU = smoothstep(19.6, 23.4, t);
        ringRoot.visible = t >= 17.5;
        const startPos = new THREE.Vector3(0, BOX_GROUND_Y + 0.34, BOX_Z + 0.02);
        const focusDist = isNarrow ? 1.02 : 0.78;
        const focusDir = new THREE.Vector3().subVectors(sitLook, sitPos).normalize();
        const endPos = new THREE.Vector3().copy(sitPos).addScaledVector(focusDir, focusDist);
        endPos.y += isNarrow ? 0.04 : 0.025;

        ringRoot.position.lerpVectors(startPos, endPos, liftU);
        ringRoot.scale.setScalar(lerp(0.86, 1.0, liftU));
        // Gentle heroic presentation tilt & slow captivating sparkle spin once in focus
        ringRoot.rotation.set(
          lerp(0.08, -0.34, liftU),
          lerp(0.0, 0.42, liftU) + Math.sin(visTime * 0.75) * 0.22 * liftU,
          Math.sin(visTime * 0.5) * 0.05 * liftU
        );

        const gPulse1 = liftU * (0.45 + 0.55 * Math.pow(maxZero(Math.sin(visTime * 2.8)), 3.0));
        const gPulse2 = liftU * (0.35 + 0.65 * Math.pow(maxZero(Math.cos(visTime * 2.2 + 1.1)), 3.0));
        glint1.material.opacity = gPulse1 * 0.95;
        glint2.material.opacity = gPulse2 * 0.85;

        // Post-process controls (underwater ripple wobble + creamy bokeh DOF blur behind sharp ring!)
        ppMat.uniforms.uTime.value = visTime;
        ppMat.uniforms.uWaterWobble.value = smoothstep(5.6, 6.4, t) * (1.0 - smoothstep(13.6, 15.6, t));
        ppMat.uniforms.uBreachFlash.value = breach;
        const blurAmt = smoothstep(20.6, 23.8, t);
        ppMat.uniforms.uBlur.value = blurAmt;
        ppMat.uniforms.uDim.value = blurAmt;

        // Reveal just the single bottom caption: "will u be mine ?"
        if (proposalEl && state.world === 2) {
          const capIn = smoothstep(22.6, 25.0, t);
          proposalEl.style.opacity = capIn.toFixed(3);
          proposalEl.style.transform = `translate(-50%, ${(1 - capIn) * 14}px)`;
        }
      }

      function maxZero(x) { return x > 0 ? x : 0; }

      function render(r) {
        const prevAuto = r.autoClear;
        r.autoClear = false;
        const blurVal = ppMat.uniforms.uBlur.value;
        const wobbleVal = ppMat.uniforms.uWaterWobble.value;
        const flashVal = ppMat.uniforms.uBreachFlash.value;
        const usePP = blurVal > 0.004 || wobbleVal > 0.004 || flashVal > 0.004;

        if (!usePP) {
          r.setRenderTarget(null);
          r.clear(true, true, false);
          r.render(bgScene, camera);
          if (boxGroup.visible) { r.clearDepth(); r.render(fgBoxScene, camera); }
          if (ringRoot.visible) { r.render(ringFocusScene, camera); }
        } else {
          // Pass 1: Render world (+ resting velvet box when blurring!) into rtA
          r.setRenderTarget(rtA);
          r.clear(true, true, false);
          r.render(bgScene, camera);
          if (boxGroup.visible && blurVal > 0.004) { r.clearDepth(); r.render(fgBoxScene, camera); }

          // Pass 2: Horizontal blur -> rtB
          ppMat.uniforms.uTex.value = rtA.texture;
          ppMat.uniforms.uDir.value.set(1, 0);
          r.setRenderTarget(rtB);
          r.clear(true, true, false);
          r.render(ppScene, ppCam);

          // Pass 3: Vertical blur -> screen
          ppMat.uniforms.uTex.value = rtB.texture;
          ppMat.uniforms.uDir.value.set(0, 1);
          r.setRenderTarget(null);
          r.clear(true, true, false);
          r.render(ppScene, ppCam);

          // Pass 4: Keep box sharp before ring floats forward, then ONLY the ring stays razor sharp!
          r.clearDepth();
          if (boxGroup.visible && blurVal <= 0.004) r.render(fgBoxScene, camera);
          if (ringRoot.visible) r.render(ringFocusScene, camera);
        }

        r.autoClear = prevAuto;
      }

      return { scene: bgScene, camera, uniforms, onResize, setActive, update, render };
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
        lakeWorld.onResize();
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
    if (typeof WORLDS !== 'undefined' && WORLDS[2]) WORLDS[2].duration = 28;
    if (lakeWorld) lakeWorld.setActive(false);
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
            if (lakeWorld) lakeWorld.setActive(state.world === 2);
          }
        } else {
          state.veilAlpha = Math.max(0, state.veilAlpha - rawDt * 1.6);
          if (!state.paused) {
            state.worldTime += dt;
            const curDur = WORLDS[state.world].duration;
            if (tourFill) {
              tourFill.style.width = `${clamp((state.worldTime / curDur) * 100, 0, 100)}%`;
            }
            if (state.autoTour && state.world !== 2 && state.worldTime >= curDur) {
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
          lakeWorld.render(renderer);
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
