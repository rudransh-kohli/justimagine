(() => {
  /* =====================================================================
     CONFIG — Durations, Theme Gradients & Quality Scaling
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
      duration: 19.5,
      grad1: 'rgba(62, 232, 198, 0.20)',
      grad2: 'rgba(92, 142, 255, 0.16)',
      border: 'rgba(124, 240, 224, 0.30)',
      accent: '#82f6e2',
      glow: 'rgba(130, 246, 226, 0.64)'
    }
  ];

  const GARDEN_NIGHT_THEME = {
    grad1: 'rgba(226, 86, 148, 0.22)',
    grad2: 'rgba(72, 138, 255, 0.16)',
    border: 'rgba(242, 148, 196, 0.30)',
    accent: '#ff9ec8',
    glow: 'rgba(255, 158, 200, 0.62)'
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
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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

    /* Ensure the WebGL canvas has usable layout even if CSS misses it */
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
      if (!state.audioPlaying && !state.hintDismissed) {
        tryPlayAudio();
      }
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
        const y =
          mid +
          (Math.sin(n * Math.PI * (isMini ? 5 : 12) - t * 4.2) * 0.64 +
            Math.sin(n * Math.PI * (isMini ? 9 : 21) + t * 6.0) * 0.30) *
            amp * env;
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
       Cursive Text Point Sampler (Great Vibes Script)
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

    /* =====================================================================
       Shared High-Res Procedural Canvas Textures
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

        pCtx.lineWidth = isNight ? 1.5 : 1.1;
        pCtx.strokeStyle = isNight ? 'rgba(255,255,255,0.22)' : veinColor;
        for (let i = -11; i <= 11; i++) {
          pCtx.beginPath();
          pCtx.moveTo(128 + i * 3, 256);
          pCtx.bezierCurveTo(
            128 + i * 7, 175,
            128 + i * 13 + (rng() - 0.5) * 6, 85,
            128 + i * 16, 4
          );
          pCtx.stroke();
        }

        if (isNight) {
          const edge = pCtx.createLinearGradient(0, 0, 0, 90);
          edge.addColorStop(0, 'rgba(255,255,255,0.58)');
          edge.addColorStop(1, 'rgba(255,255,255,0)');
          pCtx.fillStyle = edge;
          pCtx.fillRect(0, 0, 256, 90);
        }

        for (let i = 0; i < 1100; i++) {
          const x = rng() * 256;
          const y = rng() * 256;
          pCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.035)';
          pCtx.fillRect(x, y, 1.5, 2.2);
        }
        return new THREE.CanvasTexture(c);
      }
      return {
        day: paint(dayStops, false),
        night: paint(nightStops, true)
      };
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
        { rings: 4, count: [6, 9, 12, 14], day: ['#d15578', '#f59eb6', '#ffe0ea'], night: ['#4f0a28', '#ff2f80', '#ffd6f0'], core: '#f6d06b', nightCore: '#fff1a8' },
        { rings: 5, count: [6, 8, 11, 13, 15], day: ['#be452a', '#f2784b', '#ffbe9c'], night: ['#3b0d14', '#ff5245', '#ffd89e'], core: '#ffdf88', nightCore: '#fff6c9' },
        { rings: 1, count: [9], day: ['#780929', '#cf1d50', '#f7638a'], night: ['#2b021a', '#ff1d6f', '#ffb3d6'], core: '#e9ad2d', nightCore: '#ffe66d', cosmos: true },
        { rings: 5, count: [7, 10, 14, 16, 18], day: ['#b63b06', '#f2740c', '#ffbc36'], night: ['#401200', '#ff6d00', '#fff08a'], core: '#ffd447', nightCore: '#fff7c2', ruffle: true },
        { rings: 4, count: [5, 7, 10, 12], day: ['#3d040f', '#9c0d29', '#df3d5b'], night: ['#26000e', '#ff1249', '#ff9db8'], core: '#630519', nightCore: '#ff8ea9' },
        { rings: 4, count: [5, 8, 10, 12], day: ['#b59887', '#e6d6c8', '#fffaf2'], night: ['#192d57', '#6da8ff', '#dcf7ff'], core: '#e3c08d', nightCore: '#ffffff' },
        { rings: 2, count: [10, 14], day: ['#3c368f', '#6d77d9', '#b8c4ff'], night: ['#0c1c45', '#2196ff', '#a8f8ff'], core: '#ebe8ff', nightCore: '#ffffff', cosmos: true },
        { rings: 4, count: [8, 11, 14, 16], day: ['#5b2f7d', '#9f63c7', '#e6b8ff'], night: ['#1e073d', '#a23dff', '#f1c2ff'], core: '#f2ca63', nightCore: '#fff2ab' }
      ];

      specs.forEach((sp, idx) => {
        const cx = (idx % cols) * cell + cell * 0.5;
        const cy = Math.floor(idx / cols) * cell + cell * 0.5;
        const rng = createRng(900 + idx * 71);

        function drawOne(gCtx, palette, coreCol, isNight) {
          gCtx.save();
          gCtx.translate(cx, cy);

          if (isNight) {
            const halo = gCtx.createRadialGradient(0, 0, 12, 0, 0, 118);
            halo.addColorStop(0, hexToRGBA(palette[1], 0.67));
            halo.addColorStop(0.55, hexToRGBA(palette[1], 0.2));
            halo.addColorStop(1, 'rgba(0,0,0,0)');
            gCtx.fillStyle = halo;
            gCtx.beginPath();
            gCtx.arc(0, 0, 118, 0, Math.PI * 2);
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

          for (let d = 0; d < 22; d++) {
            const a = rng() * Math.PI * 2;
            const rad = rng() * (coreR * 0.85);
            gCtx.fillStyle = isNight ? 'rgba(255,255,255,0.85)' : 'rgba(255,235,165,0.75)';
            gCtx.beginPath();
            gCtx.arc(Math.cos(a) * rad, Math.sin(a) * rad, 1.5 + rng() * 1.4, 0, Math.PI * 2);
            gCtx.fill();
          }
          gCtx.restore();
        }

        drawOne(dCtx, sp.day, sp.core, false);
        drawOne(nCtx, sp.night, sp.nightCore, true);
      });

      return {
        day: new THREE.CanvasTexture(dayC),
        night: new THREE.CanvasTexture(nightC)
      };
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
        const steps = Math.max(3, Math.round(len / 20));
        let cx = x;
        let cy = y;
        let curAng = ang;

        iCtx.beginPath();
        iCtx.moveTo(cx, cy);
        for (let s = 0; s < steps; s++) {
          curAng += (rng() - 0.5) * 0.34;
          cx += Math.cos(curAng) * (len / steps);
          cy += Math.sin(curAng) * (len / steps);
          iCtx.lineTo(cx, cy);

          if (depth > 1 && rng() < 0.28) {
            const forkDir = rng() > 0.5 ? 1 : -1;
            branch(
              cx, cy,
              curAng + forkDir * (0.55 + rng() * 0.55),
              len * (0.42 + rng() * 0.24),
              depth - 1,
              width * 0.62
            );
          }
        }
        iCtx.strokeStyle = isDeepLayer
          ? `rgba(82, 162, 232, ${clamp(0.18 + width * 0.08, 0.12, 0.42)})`
          : `rgba(218, 246, 255, ${clamp(0.28 + width * 0.18, 0.18, 0.85)})`;
        iCtx.lineWidth = width;
        iCtx.lineCap = 'round';
        iCtx.stroke();
      }

      iCtx.shadowColor = isDeepLayer ? 'rgba(64,150,235,0.65)' : 'rgba(148,228,255,0.9)';
      iCtx.shadowBlur = isDeepLayer ? 14 : 6;

      const origins = isDeepLayer ? 14 : 18;
      for (let i = 0; i < origins; i++) {
        const ox = rng() * size;
        const oy = rng() * size;
        const rays = 2 + Math.floor(rng() * 3);
        for (let r = 0; r < rays; r++) {
          branch(ox, oy, rng() * Math.PI * 2, 140 + rng() * 240, 3, isDeepLayer ? 3.2 : 1.7);
        }
      }

      if (!isDeepLayer) {
        for (let r = 0; r < 9; r++) {
          branch(size * 0.5, size * 0.5, (r / 9) * Math.PI * 2 + (rng() - 0.5) * 0.25, 220 + rng() * 140, 3, 2.0);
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
      glow.addColorStop(0, 'rgba(235, 252, 255, 0.9)');
      glow.addColorStop(0.25, 'rgba(155, 228, 255, 0.35)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      fCtx.fillStyle = glow;
      fCtx.beginPath();
      fCtx.arc(0, 0, 58, 0, Math.PI * 2);
      fCtx.fill();

      fCtx.strokeStyle = 'rgba(240, 252, 255, 0.95)';
      fCtx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        fCtx.save();
        fCtx.rotate((i / 6) * Math.PI * 2);
        fCtx.lineWidth = 2.6;
        fCtx.beginPath();
        fCtx.moveTo(0, 0);
        fCtx.lineTo(0, -48);
        fCtx.stroke();

        [18, 30, 40].forEach((y, idx) => {
          const len = 18 - idx * 4.5;
          fCtx.lineWidth = 1.9 - idx * 0.3;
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

    function makeIceLotusSpriteTex() {
      const s = 192;
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const lCtx = c.getContext('2d');
      lCtx.translate(s * 0.5, s * 0.56);

      const halo = lCtx.createRadialGradient(0, -4, 4, 0, -4, 82);
      halo.addColorStop(0, 'rgba(255, 224, 196, 0.62)');
      halo.addColorStop(0.28, 'rgba(130, 220, 255, 0.42)');
      halo.addColorStop(0.68, 'rgba(62, 132, 220, 0.14)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      lCtx.fillStyle = halo;
      lCtx.beginPath();
      lCtx.arc(0, -4, 82, 0, Math.PI * 2);
      lCtx.fill();

      const angles = [-1.18, -0.78, -0.38, 0, 0.38, 0.78, 1.18];
      angles.forEach((a, idx) => {
        const outer = Math.abs(a) > 0.6;
        lCtx.save();
        lCtx.rotate(a);
        const g = lCtx.createLinearGradient(0, 0, 0, -56);
        g.addColorStop(0, 'rgba(24, 72, 138, 0.48)');
        g.addColorStop(0.65, 'rgba(138, 212, 255, 0.72)');
        g.addColorStop(1, 'rgba(242, 253, 255, 0.96)');
        lCtx.fillStyle = g;
        lCtx.strokeStyle = 'rgba(220, 248, 255, 0.85)';
        lCtx.lineWidth = 1.0;
        const h = outer ? 44 : (idx === 3 ? 52 : 48);
        const w = outer ? 15 : 13;
        lCtx.beginPath();
        lCtx.moveTo(0, 0);
        lCtx.bezierCurveTo(-w, -h * 0.38, -w * 0.8, -h * 0.82, 0, -h);
        lCtx.bezierCurveTo(w * 0.8, -h * 0.82, w, -h * 0.38, 0, 0);
        lCtx.fill();
        lCtx.stroke();
        lCtx.restore();
      });

      const cg = lCtx.createRadialGradient(0, -10, 0, 0, -10, 15);
      cg.addColorStop(0, 'rgba(255, 245, 224, 1)');
      cg.addColorStop(0.55, 'rgba(255, 182, 128, 0.78)');
      cg.addColorStop(1, 'rgba(255, 150, 92, 0)');
      lCtx.fillStyle = cg;
      lCtx.beginPath();
      lCtx.arc(0, -10, 15, 0, Math.PI * 2);
      lCtx.fill();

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
       WORLD 1: THE GARDEN (Three.js + Custom GLSL Day→Night Glass Morph)
       ===================================================================== */
    function createCuppedPetalGeo(width, height, cup, curl, notch) {
      const uSeg = 8;
      const vSeg = 10;
      const pos = [];
      const uvs = [];
      const idx = [];
      for (let iy = 0; iy <= vSeg; iy++) {
        const v = iy / vSeg;
        const widthProfile =
          Math.pow(Math.max(0, Math.sin(Math.pow(v, 0.7) * Math.PI)), 0.65) * 0.96 +
          0.04 * (1 - v);
        for (let ix = 0; ix <= uSeg; ix++) {
          const s = ix / uSeg;
          const u = s * 2 - 1;
          const x = u * (width * 0.5) * widthProfile;
          const topDip = notch * Math.pow(Math.abs(u), 2.0) * Math.pow(v, 3.0);
          const flute = Math.sin(u * 4.5) * 0.012 * v * v;
          let y = v * height - topDip;
          const cupZ = -cup * u * u * Math.sin(v * Math.PI * 0.9);
          const rt = Math.max(0, (v - 0.52) / 0.48);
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

    function buildGardenWorld() {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 220);
      const uniforms = {
        uTime: { value: 0 },
        uNight: { value: 0 },
        uGather: { value: 0 },
        uDpr: { value: DPR }
      };

      /* 1. Sky Dome */
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: uniforms.uTime,
          uNight: uniforms.uNight
        },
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

          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y * 1.15, 0.0, 1.0);

            vec3 gZen = vec3(0.42, 0.36, 0.34);
            vec3 gMid = vec3(0.76, 0.56, 0.41);
            vec3 gHor = vec3(0.95, 0.72, 0.44);
            vec3 cGold = mix(gHor, mix(gMid, gZen, smoothstep(0.18, 0.85, h)), smoothstep(0.0, 0.48, h));

            vec3 sZen = vec3(0.18, 0.12, 0.25);
            vec3 sMid = vec3(0.74, 0.25, 0.24);
            vec3 sHor = vec3(1.00, 0.46, 0.18);
            vec3 cSun = mix(sHor, mix(sMid, sZen, smoothstep(0.15, 0.78, h)), smoothstep(0.0, 0.44, h));

            vec3 tZen = vec3(0.04, 0.06, 0.16);
            vec3 tMid = vec3(0.16, 0.14, 0.30);
            vec3 tHor = vec3(0.46, 0.24, 0.36);
            vec3 cTwi = mix(tHor, mix(tMid, tZen, smoothstep(0.15, 0.8, h)), smoothstep(0.0, 0.45, h));

            vec3 nZen = vec3(0.01, 0.02, 0.05);
            vec3 nMid = vec3(0.03, 0.05, 0.11);
            vec3 nHor = vec3(0.08, 0.11, 0.21);
            vec3 cNig = mix(nHor, mix(nMid, nZen, smoothstep(0.15, 0.85, h)), smoothstep(0.0, 0.42, h));

            vec3 sky = mix(cGold, cSun, smoothstep(0.0, 0.34, uNight));
            sky = mix(sky, cTwi, smoothstep(0.32, 0.62, uNight));
            sky = mix(sky, cNig, smoothstep(0.58, 0.88, uNight));

            float sunGlow = pow(max(0.0001, dot(d, normalize(vec3(0.1, 0.12, -1.0)))), 5.0);
            sky += vec3(1.0, 0.56, 0.26) * sunGlow * (1.0 - smoothstep(0.35, 0.72, uNight)) * 0.45;

            float starMask = smoothstep(0.45, 0.82, uNight) * smoothstep(0.03, 0.24, d.y);
            if (starMask > 0.01) {
              vec2 suv = vec2(atan(d.x, d.z + 0.00001) * 42.0, asin(clamp(d.y, -1.0, 1.0)) * 52.0);
              vec2 cell = floor(suv);
              vec2 local = fract(suv) - 0.5;
              float rnd = hash21(cell);
              if (rnd > 0.968) {
                float tw = 0.55 + 0.45 * sin(uTime * (2.2 + rnd * 4.0) + rnd * 62.8);
                float dist = length(local);
                float spark = smoothstep(0.22, 0.0, dist);
                sky += vec3(0.95, 0.96, 1.0) * spark * tw * starMask * 1.45;
              }
              vec2 cell2 = floor(suv * 2.1 + 19.3);
              float rnd2 = hash21(cell2);
              if (rnd2 > 0.975) {
                float dist2 = length(fract(suv * 2.1 + 19.3) - 0.5);
                sky += vec3(0.84, 0.9, 1.0) * smoothstep(0.26, 0.0, dist2) * starMask * 0.65;
              }
            }

            float moonFade = smoothstep(0.50, 0.80, uNight);
            vec3 moonDir = normalize(vec3(0.34, 0.35, -0.87));
            float mDot = dot(d, moonDir);
            float moonDisc = smoothstep(0.052, 0.044, length(d - moonDir));
            float moonHalo = pow(max(0.0001, mDot), 48.0) * 0.85 + pow(max(0.0001, mDot), 8.0) * 0.16;
            sky += vec3(0.96, 0.95, 0.90) * moonHalo * moonFade;
            sky = mix(sky, vec3(1.0, 0.99, 0.94) * 1.15, moonDisc * moonFade);

            gl_FragColor = vec4(sky, 1.0);
          }
        `
      });
      scene.add(new THREE.Mesh(new THREE.SphereGeometry(140, 32, 24), skyMat));

      /* 2. Ground Meadow Slope */
      const groundMat = new THREE.ShaderMaterial({
        uniforms: { uNight: uniforms.uNight },
        vertexShader: `
          varying vec3 vW;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vW = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uNight;
          varying vec3 vW;
          void main() {
            float dist = clamp(length(vW.xz) / 44.0, 0.0, 1.0);
            vec3 dayCol = mix(vec3(0.11, 0.21, 0.07), vec3(0.24, 0.31, 0.14), dist);
            vec3 duskCol = mix(vec3(0.09, 0.12, 0.05), vec3(0.28, 0.15, 0.12), dist);
            vec3 nightCol = mix(vec3(0.015, 0.032, 0.025), vec3(0.04, 0.055, 0.11), dist);
            vec3 col = mix(dayCol, duskCol, smoothstep(0.15, 0.50, uNight));
            col = mix(col, nightCol, smoothstep(0.48, 0.85, uNight));
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
      const groundGeo = new THREE.PlaneGeometry(110, 110, 32, 32);
      groundGeo.rotateX(-Math.PI / 2);
      const gPos = groundGeo.attributes.position.array;
      for (let i = 0; i < gPos.length; i += 3) {
        const gx = gPos[i];
        const gz = gPos[i + 2];
        gPos[i + 1] = Math.sin(gx * 0.08) * 0.28 + Math.cos(gz * 0.07) * 0.32 - (gz < -10 ? (-gz - 10) * 0.025 : 0);
      }
      groundGeo.attributes.position.needsUpdate = true;
      groundGeo.computeVertexNormals();
      scene.add(new THREE.Mesh(groundGeo, groundMat));

      function groundHeight(x, z) {
        return Math.sin(x * 0.08) * 0.28 + Math.cos(z * 0.07) * 0.32 - (z < -10 ? (-z - 10) * 0.025 : 0);
      }

      /* 3. Curved Wind-Swaying Grass Blades */
      const bladeSegs = 5;
      const bPos = [];
      const bUv = [];
      const bIdx = [];
      for (let i = 0; i <= bladeSegs; i++) {
        const v = i / bladeSegs;
        const hw = 0.032 * (1 - Math.pow(v, 1.35));
        bPos.push(-hw, v * 1.15, 0, hw, v * 1.15, 0);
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

      const grassCount = IS_MOBILE ? 2400 : 4800;
      const bladeSeed = new Float32Array(grassCount * 4);
      const grassMat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uTime: uniforms.uTime,
          uNight: uniforms.uNight
        },
        vertexShader: `
          attribute vec4 aSeed;
          uniform float uTime;
          varying float vH;
          varying float vTint;
          varying float vDist;
          void main() {
            vec3 p = position;
            float h = uv.y;
            vH = h;
            vTint = aSeed.y;
            float lean = aSeed.w * h * h * 0.55;
            float wind = sin(uTime * 1.35 + aSeed.x * 6.283 + instanceMatrix[3].x * 0.45 + instanceMatrix[3].z * 0.35) * 0.16 * h * h;
            p.z += lean + wind;
            p.x += wind * 0.35;
            p.y *= aSeed.z;
            vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
            vDist = length(wp.xz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uNight;
          varying float vH;
          varying float vTint;
          varying float vDist;
          void main() {
            vec3 rootD = vec3(0.06, 0.14, 0.04);
            vec3 freshTip = vec3(0.29, 0.56, 0.16);
            vec3 ygTip = vec3(0.49, 0.63, 0.18);
            vec3 strawTip = vec3(0.76, 0.65, 0.32);
            vec3 dayTip = vTint < 0.5 ? mix(freshTip, ygTip, vTint * 2.0) : mix(ygTip, strawTip, (vTint - 0.5) * 2.0);
            vec3 dayCol = mix(rootD, dayTip, smoothstep(0.08, 0.92, vH));

            vec3 sunsetCol = dayCol * vec3(1.18, 0.72, 0.52);
            vec3 nightRoot = vec3(0.02, 0.05, 0.05);
            vec3 nightTip = mix(vec3(0.16, 0.38, 0.30), vec3(0.22, 0.42, 0.52), vTint);
            vec3 nightCol = mix(nightRoot, nightTip, smoothstep(0.2, 1.0, vH));

            vec3 col = mix(dayCol, sunsetCol, smoothstep(0.18, 0.48, uNight) * (1.0 - smoothstep(0.48, 0.78, uNight)));
            col = mix(col, nightCol, smoothstep(0.46, 0.85, uNight));

            float fogF = smoothstep(14.0, 42.0, vDist);
            vec3 fogCol = mix(vec3(0.86, 0.62, 0.40), vec3(0.06, 0.08, 0.16), smoothstep(0.25, 0.8, uNight));
            col = mix(col, fogCol, fogF * 0.65);

            gl_FragColor = vec4(col, 1.0);
          }
        `
      });

      const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
      grassMesh.frustumCulled = false;
      const dummy = new THREE.Object3D();
      const rngG = createRng(1337);
      for (let i = 0; i < grassCount; i++) {
        const r = Math.pow(rngG(), 0.72) * 19.0;
        const ang = (rngG() - 0.5) * Math.PI * 1.45 - Math.PI * 0.5;
        const x = Math.cos(ang) * r + (rngG() - 0.5) * 4.5;
        const z = Math.sin(ang) * r + 6.5;
        const y = groundHeight(x, z) - 0.04;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, rngG() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.75 + rngG() * 0.7);
        dummy.updateMatrix();
        grassMesh.setMatrixAt(i, dummy.matrix);

        bladeSeed[i * 4 + 0] = rngG();
        bladeSeed[i * 4 + 1] = rngG();
        bladeSeed[i * 4 + 2] = 0.62 + rngG() * 1.08;
        bladeSeed[i * 4 + 3] = 0.2 + rngG() * 0.95;
      }
      bladeGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(bladeSeed, 4));
      grassMesh.instanceMatrix.needsUpdate = true;
      scene.add(grassMesh);

      /* 4. Patched Meadow Flower Sprites (Day/Night Twin Atlas) */
      const atlasPair = makeFlowerAtlasPair();
      const meadowCount = IS_MOBILE ? 260 : 520;
      const fPlaneGeo = new THREE.PlaneGeometry(1, 1);
      const fTileAttr = new Float32Array(meadowCount * 4);
      const meadowMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        side: THREE.DoubleSide,
        uniforms: {
          uDayAtlas: { value: atlasPair.day },
          uNightAtlas: { value: atlasPair.night },
          uNight: uniforms.uNight,
          uTime: uniforms.uTime
        },
        vertexShader: `
          attribute vec4 aTile;
          uniform float uTime;
          varying vec2 vUv;
          varying float vSeed;
          varying float vDist;
          void main() {
            vUv = vec2(aTile.x + uv.x * 0.25, aTile.y + uv.y * 0.5);
            vSeed = aTile.z;
            vec3 p = position;
            float sway = sin(uTime * 1.15 + aTile.z * 25.0) * 0.08 * uv.y;
            p.x += sway;
            vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
            vDist = length(wp.xz);
            gl_Position = projectionMatrix * viewMatrix * wp;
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

            float k = smoothstep(0.0, 1.0, (uNight - 0.36 - vSeed * 0.28) / 0.26);
            vec3 golden = d.rgb * vec3(1.16, 0.78, 0.56);
            vec3 dayC = mix(d.rgb, golden, smoothstep(0.08, 0.45, uNight));
            vec3 col = mix(dayC, n.rgb * 1.25, k);

            float fogF = smoothstep(18.0, 48.0, vDist);
            vec3 fogCol = mix(vec3(0.84, 0.56, 0.38), vec3(0.05, 0.07, 0.14), smoothstep(0.28, 0.8, uNight));
            col = mix(col, fogCol, fogF * 0.55);

            gl_FragColor = vec4(col, d.a);
          }
        `
      });

      const meadowMesh = new THREE.InstancedMesh(fPlaneGeo, meadowMat, meadowCount);
      meadowMesh.frustumCulled = false;
      const rngM = createRng(7211);
      const patches = [
        { x: -7, z: -12, tile: 0 }, { x: 4, z: -10, tile: 3 }, { x: -2, z: -18, tile: 2 },
        { x: 9, z: -16, tile: 6 }, { x: -11, z: -18, tile: 7 }, { x: 1, z: -6, tile: 1 },
        { x: -5, z: -7, tile: 5 }, { x: 6, z: -5, tile: 4 }
      ];
      for (let i = 0; i < meadowCount; i++) {
        const patch = patches[Math.floor(rngM() * patches.length)];
        const x = patch.x + (rngM() - 0.5) * 14.5;
        const z = patch.z + (rngM() - 0.5) * 12.0;
        const y = groundHeight(x, z) + 0.65 + rngM() * 0.7;
        const sc = 0.62 + rngM() * 0.88;
        dummy.position.set(x, y, z);
        dummy.rotation.set(-0.55 + (rngM() - 0.5) * 0.45, (rngM() - 0.5) * 0.85, (rngM() - 0.5) * 0.25);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        meadowMesh.setMatrixAt(i, dummy.matrix);

        const tileIdx = rngM() < 0.72 ? patch.tile : Math.floor(rngM() * 8);
        fTileAttr[i * 4 + 0] = (tileIdx % 4) * 0.25;
        fTileAttr[i * 4 + 1] = Math.floor(tileIdx / 4) === 0 ? 0.5 : 0.0;
        fTileAttr[i * 4 + 2] = rngM();
        fTileAttr[i * 4 + 3] = 0;
      }
      fPlaneGeo.setAttribute('aTile', new THREE.InstancedBufferAttribute(fTileAttr, 4));
      meadowMesh.instanceMatrix.needsUpdate = true;
      scene.add(meadowMesh);

      /* 5. Foreground 3D Multi-Petal Hero Flowers */
      const petalPalettes = {
        peony: makePetalTexPair(
          [[0.0, '#b53d60'], [0.55, '#ed8eaa'], [1.0, '#ffdeeb']],
          [[0.0, '#36041b'], [0.48, '#ff267c'], [1.0, '#ffddf4']],
          'rgba(255,210,225,0.2)', 101
        ),
        ranunculus: makePetalTexPair(
          [[0.0, '#b83c24'], [0.55, '#f2784b'], [1.0, '#ffc7a3']],
          [[0.0, '#3b0a0c'], [0.45, '#ff4d45'], [1.0, '#ffe2ad']],
          'rgba(180,60,30,0.18)', 202
        ),
        cosmos: makePetalTexPair(
          [[0.0, '#5a041f'], [0.58, '#c71247'], [1.0, '#f7638c']],
          [[0.0, '#2a0014'], [0.5, '#ff126b'], [1.0, '#ffc4e1']],
          'rgba(255,140,175,0.2)', 303
        ),
        marigold: makePetalTexPair(
          [[0.0, '#a32f00'], [0.55, '#f06e08'], [1.0, '#ffc23d']],
          [[0.0, '#3d1000'], [0.52, '#ff6d00'], [1.0, '#fff299']],
          'rgba(255,215,100,0.2)', 404
        ),
        redRose: makePetalTexPair(
          [[0.0, '#2e0209'], [0.55, '#8c0c24'], [1.0, '#e33b5c']],
          [[0.0, '#1e0009'], [0.48, '#ff0d46'], [1.0, '#ffb3c8']],
          'rgba(255,120,145,0.15)', 505
        ),
        iceBlue: makePetalTexPair(
          [[0.0, '#363b8c'], [0.58, '#6e82e0'], [1.0, '#c8d6ff']],
          [[0.0, '#071b40'], [0.52, '#1ea8ff'], [1.0, '#d9fbff']],
          'rgba(220,235,255,0.25)', 606
        )
      };

      function makeHeroPetalShader(pair, seed, rimColor) {
        return new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          uniforms: {
            uDayMap: { value: pair.day },
            uNightMap: { value: pair.night },
            uNight: uniforms.uNight,
            uSeed: { value: seed },
            uRimCol: { value: new THREE.Color(rimColor) }
          },
          vertexShader: `
            varying vec2 vUv;
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              vUv = uv;
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vN = normalize(mat3(modelMatrix) * normal);
              vV = normalize(cameraPosition - wp.xyz);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: `
            uniform sampler2D uDayMap;
            uniform sampler2D uNightMap;
            uniform float uNight;
            uniform float uSeed;
            uniform vec3 uRimCol;
            varying vec2 vUv;
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              vec3 N = normalize(vN);
              vec3 V = normalize(vV);
              if (!gl_FrontFacing) N = -N;
              vec3 L = normalize(vec3(0.35, 0.72, 0.6));
              float diff = 0.52 + 0.48 * max(0.0, dot(N, L));
              float fres = pow(max(0.0001, 1.0 - max(0.0, dot(N, V))), 2.2);

              vec3 dayTex = texture2D(uDayMap, vUv).rgb;
              vec3 nightTex = texture2D(uNightMap, vUv).rgb;

              vec3 dayCol = dayTex * diff + vec3(1.0, 0.78, 0.52) * fres * 0.24;
              vec3 sunCol = dayTex * vec3(1.22, 0.78, 0.55) * diff + vec3(1.0, 0.5, 0.25) * fres * 0.42;
              vec3 dMix = mix(dayCol, sunCol, smoothstep(0.12, 0.48, uNight));

              float k = smoothstep(0.0, 1.0, (uNight - 0.38 - uSeed * 0.22) / 0.26);
              vec3 nightCol = nightTex * (0.85 + 0.4 * vUv.y) + uRimCol * fres * 1.15;
              vec3 col = mix(dMix, nightCol, k);
              gl_FragColor = vec4(col, 1.0);
            }
          `
        });
      }

      const petalGeoWide = createCuppedPetalGeo(0.62, 0.72, 0.16, 0.22, 0.03);
      const petalGeoCup = createCuppedPetalGeo(0.46, 0.56, 0.18, 0.14, 0.02);
      const petalGeoCosmos = createCuppedPetalGeo(0.44, 0.88, 0.06, 0.26, 0.08);
      const petalGeoMarigold = createCuppedPetalGeo(0.32, 0.52, 0.14, 0.18, 0.04);
      const stemMat = new THREE.MeshBasicMaterial({ color: 0x162d14 });
      const glowHalos = [];
      const heroBlooms = [];

      function spawnHeroFlower(cfg, idx) {
        const g = new THREE.Group();
        const gy = groundHeight(cfg.x, cfg.z);
        g.position.set(cfg.x, gy + cfg.h, cfg.z);
        g.rotation.set(cfg.rx, cfg.ry, cfg.rz);
        g.scale.setScalar(cfg.s);
        const seed = ((idx * 37) % 100) / 100;

        let pal = petalPalettes.peony;
        let rim = '#ff88c2';
        let geo = petalGeoWide;
        let count = 26;
        if (cfg.kind === 'ranunculus') { pal = petalPalettes.ranunculus; rim = '#ffb380'; geo = petalGeoCup; count = 34; }
        else if (cfg.kind === 'cosmos') { pal = petalPalettes.cosmos; rim = '#ff5ca8'; geo = petalGeoCosmos; count = 9; }
        else if (cfg.kind === 'marigold') { pal = petalPalettes.marigold; rim = '#ffd85c'; geo = petalGeoMarigold; count = 38; }
        else if (cfg.kind === 'redRose') { pal = petalPalettes.redRose; rim = '#ff5e8a'; geo = petalGeoWide; count = 26; }
        else if (cfg.kind === 'iceBlue') { pal = petalPalettes.iceBlue; rim = '#70e8ff'; geo = petalGeoWide; count = 24; }

        const mat = makeHeroPetalShader(pal, seed, rim);
        const golden = 2.39996323;

        if (cfg.kind === 'cosmos') {
          for (let i = 0; i < count; i++) {
            const h = new THREE.Group();
            h.rotation.y = (i / count) * Math.PI * 2;
            const m = new THREE.Mesh(geo, mat);
            m.position.set(0, 0, 0.14);
            m.rotation.x = 1.24 + (i % 2) * 0.14;
            h.add(m);
            g.add(h);
          }
          const center = new THREE.Mesh(
            new THREE.SphereGeometry(0.18, 12, 10),
            new THREE.MeshBasicMaterial({ color: 0xffd058 })
          );
          center.scale.set(1, 0.55, 1);
          g.add(center);
        } else {
          for (let i = 0; i < count; i++) {
            const f = i / (count - 1);
            const h = new THREE.Group();
            h.rotation.y = i * golden;
            const m = new THREE.Mesh(f < 0.35 ? petalGeoCup : geo, mat);
            const rad = 0.04 + Math.pow(f, 1.05) * (cfg.kind === 'ranunculus' ? 0.24 : 0.28);
            m.position.set(0, 0.12 - f * 0.14, rad);
            m.rotation.x = 0.22 + Math.pow(f, 0.95) * (cfg.kind === 'marigold' ? 1.38 : 1.18);
            m.scale.setScalar(0.68 + f * 0.55);
            h.add(m);
            g.add(h);
          }
        }

        const stemLen = cfg.h / cfg.s + 0.3;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, stemLen, 6), stemMat);
        stem.position.y = -stemLen * 0.5;
        g.add(stem);

        const haloMat = new THREE.SpriteMaterial({
          map: makeGlowTexture(hexToRGBA(rim, 0.8), hexToRGBA(rim, 0.22)),
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: 0
        });
        const halo = new THREE.Sprite(haloMat);
        halo.position.set(0, 0.18, 0.08);
        halo.scale.setScalar(2.4);
        g.add(halo);
        glowHalos.push({ mat: haloMat, seed });

        scene.add(g);
        heroBlooms.push({ obj: g, rx: cfg.rx, rz: cfg.rz, phase: idx * 0.9 });
      }

      const heroLayout = [
        { kind: 'ranunculus', x: -0.25, z: 3.1, h: 1.05, s: 1.15, rx: 0.95, ry: 0.1, rz: -0.05 },
        { kind: 'marigold', x: 1.18, z: 2.95, h: 1.08, s: 1.12, rx: 0.85, ry: -0.35, rz: -0.18 },
        { kind: 'cosmos', x: -1.45, z: 2.7, h: 1.48, s: 0.95, rx: 0.92, ry: 0.32, rz: 0.18 },
        { kind: 'peony', x: 0.88, z: 1.8, h: 1.72, s: 1.18, rx: 0.88, ry: -0.2, rz: -0.1 },
        { kind: 'peony', x: -2.05, z: 3.35, h: 1.05, s: 1.25, rx: 0.98, ry: 0.48, rz: 0.2 },
        { kind: 'redRose', x: 2.02, z: 2.3, h: 1.45, s: 1.08, rx: 0.84, ry: -0.45, rz: -0.24 },
        { kind: 'redRose', x: -0.78, z: 1.9, h: 1.62, s: 1.05, rx: 0.85, ry: 0.18, rz: 0.12 },
        { kind: 'iceBlue', x: 2.25, z: 0.85, h: 1.38, s: 1.15, rx: 0.78, ry: -0.5, rz: -0.12 },
        { kind: 'cosmos', x: 0.22, z: 2.0, h: 1.55, s: 0.86, rx: 0.90, ry: -0.12, rz: 0.08 },
        { kind: 'ranunculus', x: -1.65, z: 1.2, h: 1.52, s: 1.08, rx: 0.82, ry: 0.28, rz: 0.14 },
        { kind: 'marigold', x: 1.65, z: 1.1, h: 1.65, s: 0.96, rx: 0.76, ry: -0.3, rz: -0.14 },
        { kind: 'peony', x: -0.15, z: 0.55, h: 1.68, s: 1.05, rx: 0.72, ry: 0.05, rz: 0.0 },
        { kind: 'iceBlue', x: -2.45, z: 1.6, h: 1.28, s: 1.05, rx: 0.84, ry: 0.42, rz: 0.18 },
        { kind: 'redRose', x: 0.62, z: 3.65, h: 0.82, s: 0.98, rx: 0.98, ry: -0.15, rz: -0.08 },
        { kind: 'cosmos', x: -0.95, z: 3.8, h: 0.92, s: 0.9, rx: 1.05, ry: 0.2, rz: 0.1 },
        { kind: 'ranunculus', x: 1.55, z: 3.7, h: 0.85, s: 0.95, rx: 1.02, ry: -0.3, rz: -0.15 }
      ];
      heroLayout.forEach(spawnHeroFlower);

      /* 6. Fireflies -> Cursive "for u" */
      const ffCount = IS_MOBILE ? 720 : 1200;
      const ffGeo = new THREE.BufferGeometry();
      const ffPos = new Float32Array(ffCount * 3);
      const ffTarget = new Float32Array(ffCount * 3);
      const ffSeed = new Float32Array(ffCount * 4);
      const rngF = createRng(9912);

      for (let i = 0; i < ffCount; i++) {
        ffPos[i * 3 + 0] = (rngF() - 0.5) * 18.0;
        ffPos[i * 3 + 1] = 0.6 + rngF() * 6.5;
        ffPos[i * 3 + 2] = -2.0 + rngF() * 8.5;
        ffSeed[i * 4 + 0] = rngF();
        ffSeed[i * 4 + 1] = 0.4 + rngF() * 1.1;
        ffSeed[i * 4 + 2] = 0.5 + rngF() * 1.1;
        ffSeed[i * 4 + 3] = rngF();
      }

      function refreshForUTargets() {
        const isNarrow = W / H < 0.78;
        const sampled = sampleScriptPoints('for u', isNarrow ? 520 : 720, isNarrow ? 210 : 230, 4);
        const pts = sampled.pts;
        const spanX = isNarrow ? 5.6 : 8.2;
        const spanY = isNarrow ? 2.5 : 3.2;

        for (let i = 0; i < ffCount; i++) {
          if (i < ffCount * 0.78 && pts.length > 0) {
            const pt = pts[i % pts.length];
            ffTarget[i * 3 + 0] = pt.nx * spanX * 0.52;
            ffTarget[i * 3 + 1] = (isNarrow ? 4.35 : 4.25) + pt.ny * spanY * 0.55;
            ffTarget[i * 3 + 2] = -0.8 + (rngF() - 0.5) * 0.45;
          } else {
            ffTarget[i * 3 + 0] = (rngF() - 0.5) * 14.0;
            ffTarget[i * 3 + 1] = 1.6 + rngF() * 5.8;
            ffTarget[i * 3 + 2] = -3.0 + rngF() * 7.0;
          }
        }
        if (ffGeo.attributes.aTarget) {
          ffGeo.attributes.aTarget.needsUpdate = true;
        }
      }
      ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
      ffGeo.setAttribute('aTarget', new THREE.BufferAttribute(ffTarget, 3));
      ffGeo.setAttribute('aSeed', new THREE.BufferAttribute(ffSeed, 4));
      refreshForUTargets();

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
            float gDelay = clamp((uGather - aSeed.x * 0.25) / 0.75, 0.0, 1.0);
            float k = gDelay * gDelay * (3.0 - 2.0 * gDelay);

            vec3 wander = position + vec3(
              sin(uTime * aSeed.y + aSeed.x * 18.0) * 1.15,
              cos(uTime * aSeed.y * 0.75 + aSeed.z * 14.0) * 0.65,
              sin(uTime * 0.55 + aSeed.w * 20.0) * 0.85
            );
            float arc = sin(k * 3.14159) * 1.8;
            vec3 curPos = mix(wander, aTarget, k);
            curPos.x += cos(aSeed.w * 6.283 + uTime) * arc * 0.5;
            curPos.y += arc * 0.35 + sin(uTime * 1.5 + aSeed.x * 12.0) * 0.03 * k;

            vec4 mv = modelViewMatrix * vec4(curPos, 1.0);
            gl_Position = projectionMatrix * mv;

            float baseSize = mix(11.0, 22.0, aSeed.z * 0.5) * uDpr * (6.2 / max(1.0, -mv.z));
            float textBoost = mix(1.0, 1.45, k);
            gl_PointSize = clamp(baseSize * textBoost, 2.0, 28.0);

            vTwinkle = 0.55 + 0.45 * sin(uTime * (2.8 + aSeed.y * 2.5) + aSeed.x * 40.0);
            vColorMix = aSeed.w;
            vAlpha = smoothstep(0.05, 0.55, uNight + 0.22);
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
            float core = exp(-d * d * 28.0);
            float halo = exp(-d * d * 8.5) * 0.55;
            vec3 warm = vec3(1.0, 0.86, 0.56);
            vec3 roseWhite = vec3(1.0, 0.86, 0.94);
            vec3 col = mix(warm, roseWhite, vColorMix * 0.55);
            float a = (core + halo) * vTwinkle * vAlpha;
            gl_FragColor = vec4(col * 1.35, a);
          }
        `
      });
      const ffPoints = new THREE.Points(ffGeo, ffMat);
      ffPoints.frustumCulled = false;
      scene.add(ffPoints);

      function update(t, visTime) {
        uniforms.uTime.value = visTime;
        const uNight = smoothstep(1.8, 13.5, t);
        uniforms.uNight.value = uNight;
        const uGather = smoothstep(12.2, 16.5, t);
        uniforms.uGather.value = uGather;

        if (uNight > 0.62 && !state.gardenNightThemeApplied && state.world === 0) {
          state.gardenNightThemeApplied = true;
          setThemeVars(GARDEN_NIGHT_THEME);
        } else if (uNight <= 0.62 && state.gardenNightThemeApplied && state.world === 0) {
          state.gardenNightThemeApplied = false;
          setThemeVars(WORLDS[0]);
        }

        for (let i = 0; i < glowHalos.length; i++) {
          const gh = glowHalos[i];
          const glowOn = smoothstep(0.42 + gh.seed * 0.18, 0.82, uNight);
          gh.mat.opacity = glowOn * (0.52 + 0.12 * Math.sin(visTime * 2.1 + gh.seed * 14.0));
        }

        for (let i = 0; i < heroBlooms.length; i++) {
          const b = heroBlooms[i];
          b.obj.rotation.x = b.rx + Math.sin(visTime * 1.05 + b.phase) * 0.03;
          b.obj.rotation.z = b.rz + Math.cos(visTime * 0.85 + b.phase) * 0.035;
        }

        const drop = 1 - Math.pow(1 - clamp(t / 4.2, 0, 1), 3);
        const orbitAng = Math.sin(t * 0.18) * 0.28 + state.lookX * 0.35;
        const isNarrow = W / H < 0.78;
        const baseDist = isNarrow ? 7.8 : 6.4;
        const camDist = lerp(12.2, baseDist, drop);
        const camY = lerp(5.4, 2.05, drop) - state.lookY * 0.45;
        const lookY = lerp(0.8, isNarrow ? 2.55 : 2.35, drop);

        camera.position.set(
          Math.sin(orbitAng) * camDist,
          camY,
          Math.cos(orbitAng) * camDist * 0.82 + 1.4
        );
        camera.lookAt(0, lookY, -1.6);
      }

      return { scene, camera, uniforms, update, refreshForUTargets };
    }

    /* =====================================================================
       WORLD 2: THE FIREWORKS (High-DPI Trail + Optical Bloom + Reflections)
       ===================================================================== */
    function buildFireworksEngine() {
      const trailC = document.createElement('canvas');
      const trailCtx = trailC.getContext('2d');
      const glowC = document.createElement('canvas');
      const glowCtx = glowC.getContext('2d');
      const cityC = document.createElement('canvas');
      const cityCtx = cityC.getContext('2d');
      const frameC = document.createElement('canvas');
      const frameCtx = frameC.getContext('2d');

      let horizonY = H * 0.73;
      let rockets = [];
      let sparks = [];
      let willows = [];
      let textSparks = [];
      let textPts = [];
      let skyFlash = 0;
      let heroFired = false;
      let flankA = false;
      let flankB = false;

      function resize() {
        if (!fwCanvas || !fwCtx) return;
        horizonY = Math.round(H * 0.73);
        fwCanvas.width = trailC.width = cityC.width = frameC.width = Math.max(1, Math.round(W * DPR));
        fwCanvas.height = trailC.height = cityC.height = frameC.height = Math.max(1, Math.round(H * DPR));
        fwCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
        trailCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
        cityCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
        frameCtx.setTransform(DPR, 0, 0, DPR, 0, 0);

        glowC.width = Math.max(64, Math.round(W * 0.25));
        glowC.height = Math.max(64, Math.round(H * 0.25));

        bakeCityAndBridges();
        refreshText();
      }

      function refreshText() {
        const isNarrow = W / H < 0.78;
        const maxW = isNarrow ? W * 0.88 : Math.min(820, W * 0.72);
        const maxH = isNarrow ? 98 : 138;
        const sampled = sampleScriptPoints('i wanna be urs', maxW, maxH, 3);
        textPts = sampled.pts;
      }

      function bakeCityAndBridges() {
        const c = cityCtx;
        c.clearRect(0, 0, W, H);
        const rng = createRng(3030);

        for (let x = -10; x < W + 20; x += 18 + rng() * 14) {
          const bw = 16 + rng() * 26;
          const bh = 22 + rng() * 58;
          c.fillStyle = '#070b14';
          c.fillRect(x, horizonY - bh, bw, bh + 2);
          for (let wy = horizonY - bh + 5; wy < horizonY - 4; wy += 6) {
            for (let wx = x + 3; wx < x + bw - 3; wx += 5) {
              if (rng() < 0.34) {
                c.fillStyle = rng() < 0.72
                  ? `rgba(255, 206, 128, ${0.28 + rng() * 0.42})`
                  : `rgba(190, 224, 255, ${0.22 + rng() * 0.3})`;
                c.fillRect(wx, wy, 2, 2.5);
              }
            }
          }
        }

        const midL = W * 0.28;
        const midR = W * 0.72;
        for (let x = midL; x < midR; x += 11 + rng() * 14) {
          const distCenter = 1 - Math.abs((x - W * 0.5) / (W * 0.28));
          const bw = 12 + rng() * 22;
          const bh = 26 + distCenter * (38 + rng() * 48) + (rng() < 0.14 ? 32 : 0);
          c.fillStyle = '#04060b';
          c.fillRect(x, horizonY - bh, bw, bh + 2);
          if (rng() < 0.35) {
            c.fillRect(x + bw * 0.22, horizonY - bh - 12, bw * 0.56, 12);
            c.fillRect(x + bw * 0.46, horizonY - bh - 26, 2, 16);
          }
          for (let wy = horizonY - bh + 4; wy < horizonY - 5; wy += 5) {
            for (let wx = x + 2; wx < x + bw - 2; wx += 4) {
              if (rng() < 0.45) {
                const warm = rng();
                c.fillStyle = warm < 0.76
                  ? `rgba(255, 212, 132, ${0.42 + rng() * 0.52})`
                  : `rgba(218, 238, 255, ${0.32 + rng() * 0.45})`;
                c.fillRect(wx, wy, 1.8, 2.2);
              }
            }
          }
        }

        for (let x = 0; x < W; x += 3 + rng() * 4) {
          const bright = rng();
          c.fillStyle = bright < 0.75
            ? `rgba(255, 200, 112, ${0.5 + rng() * 0.48})`
            : `rgba(255, 245, 224, ${0.65 + rng() * 0.35})`;
          const h = 1.5 + (rng() < 0.18 ? 2 : 0);
          c.fillRect(x, horizonY - h - rng() * 2.5, 2.2, h);
        }

        function drawBridge(tx, spanStart, spanEnd) {
          const towerH = Math.min(110, Math.max(76, H * 0.14));
          const deckY = horizonY - 22;
          const topY = horizonY - towerH;

          c.strokeStyle = 'rgba(205, 220, 242, 0.45)';
          c.lineWidth = 1.25;

          c.beginPath();
          c.moveTo(spanStart, deckY + 6);
          c.quadraticCurveTo((spanStart + tx) * 0.5, deckY - 12, tx, topY + 6);
          c.quadraticCurveTo((tx + spanEnd) * 0.5, deckY - 8, spanEnd, deckY + 6);
          c.stroke();

          c.strokeStyle = 'rgba(255, 226, 175, 0.32)';
          c.beginPath();
          c.moveTo(spanStart, deckY + 8);
          c.quadraticCurveTo((spanStart + tx) * 0.5, deckY - 8, tx + 6, topY + 8);
          c.quadraticCurveTo((tx + spanEnd) * 0.5, deckY - 5, spanEnd, deckY + 8);
          c.stroke();

          c.strokeStyle = 'rgba(195, 212, 236, 0.22)';
          c.lineWidth = 0.7;
          for (let x = spanStart + 6; x < spanEnd - 4; x += 6) {
            let cy;
            if (x < tx) {
              const u = (x - spanStart) / (tx - spanStart);
              cy = lerp(deckY + 6, topY + 6, Math.pow(u, 1.9));
            } else {
              const u = (x - tx) / (spanEnd - tx);
              cy = lerp(topY + 6, deckY + 6, Math.pow(u, 0.58));
            }
            c.beginPath();
            c.moveTo(x, cy);
            c.lineTo(x, deckY);
            c.stroke();
          }

          c.fillStyle = '#070a12';
          c.fillRect(spanStart, deckY, spanEnd - spanStart, 4);
          for (let x = spanStart; x < spanEnd; x += 7) {
            const lg = c.createRadialGradient(x, deckY, 0, x, deckY, 5);
            lg.addColorStop(0, 'rgba(255, 240, 198, 0.95)');
            lg.addColorStop(0.45, 'rgba(255, 190, 96, 0.38)');
            lg.addColorStop(1, 'rgba(0,0,0,0)');
            c.fillStyle = lg;
            c.beginPath();
            c.arc(x, deckY, 5, 0, Math.PI * 2);
            c.fill();
          }

          c.fillStyle = '#0a0f1a';
          c.fillRect(tx - 7, topY, 3.8, towerH);
          c.fillRect(tx + 3.2, topY, 3.8, towerH);
          [0.12, 0.32, 0.56, 0.78].forEach((f) => {
            c.fillRect(tx - 7, topY + towerH * f, 14, 2.5);
          });
          c.fillStyle = 'rgba(255, 70, 62, 0.95)';
          c.beginPath();
          c.arc(tx - 5, topY - 1, 1.8, 0, Math.PI * 2);
          c.arc(tx + 5, topY - 1, 1.8, 0, Math.PI * 2);
          c.fill();
        }

        drawBridge(W * 0.21, -10, W * 0.45);
        drawBridge(W * 0.79, W * 0.55, W + 10);
      }

      function reset() {
        rockets = [];
        sparks = [];
        willows = [];
        textSparks = [];
        skyFlash = 0;
        heroFired = false;
        flankA = false;
        flankB = false;
        trailCtx.clearRect(0, 0, W, H);
      }

      function launchRocket(x, targetY, isHero) {
        const dist = Math.max(120, horizonY - targetY);
        rockets.push({
          x,
          y: horizonY - 10,
          vx: (Math.random() - 0.5) * 14,
          vy: -Math.sqrt(2 * 165 * dist) * 0.96,
          targetY,
          isHero
        });
      }

      function triggerHeroBurst(cx, cy) {
        skyFlash = 0.85;

        const ringCount = IS_MOBILE ? 120 : 190;
        for (let i = 0; i < ringCount; i++) {
          const phi = Math.acos(1 - 2 * ((i + 0.5) / ringCount));
          const theta = Math.PI * (1 + Math.sqrt(5)) * i;
          const spd = (IS_MOBILE ? 175 : 230) * (0.86 + Math.random() * 0.26);
          sparks.push({
            x: cx, y: cy,
            vx: Math.sin(phi) * Math.cos(theta) * spd,
            vy: Math.cos(phi) * spd * 0.88 - 18,
            life: 0, maxLife: 2.3 + Math.random() * 0.8,
            drag: 0.935, gravity: 55,
            color: Math.random() > 0.25 ? '#ffe1a1' : '#ffffff',
            size: 1.8 + Math.random() * 1.1,
            strobe: Math.random() < 0.35
          });
        }

        const jewelColors = [
          '#46ff9a', '#4ea8ff', '#ff527a', '#ffb838',
          '#c870ff', '#48f5ff', '#ff6438', '#e6ff64', '#ff70c8'
        ];
        for (let s = 0; s < 9; s++) {
          const ang = (s / 9) * Math.PI * 2 + 0.25;
          const r = (IS_MOBILE ? 36 : 56) * (0.55 + Math.random() * 0.65);
          const sx = cx + Math.cos(ang) * r;
          const sy = cy + Math.sin(ang) * r * 0.78;
          const col = jewelColors[s];
          const subN = IS_MOBILE ? 36 : 52;
          for (let k = 0; k < subN; k++) {
            const ka = (k / subN) * Math.PI * 2 + Math.random() * 0.1;
            const ks = 48 + Math.random() * 72;
            sparks.push({
              x: sx, y: sy,
              vx: Math.cos(ka) * ks,
              vy: Math.sin(ka) * ks,
              life: -(0.06 + s * 0.03),
              maxLife: 1.6 + Math.random() * 0.65,
              drag: 0.92, gravity: 38,
              color: col,
              size: 1.65 + Math.random() * 0.9,
              strobe: true
            });
          }
        }

        const wCount = IS_MOBILE ? 95 : 145;
        for (let i = 0; i < wCount; i++) {
          const ang = Math.PI * 0.06 + (i / (wCount - 1)) * Math.PI * 0.88;
          const spreadX = Math.cos(ang) * (IS_MOBILE ? 185 : 275) * (0.7 + Math.random() * 0.45);
          const spreadY = -Math.sin(ang) * (IS_MOBILE ? 110 : 155) * (0.72 + Math.random() * 0.35);
          willows.push({
            x: cx, y: cy,
            vx: spreadX,
            vy: spreadY,
            life: -0.25,
            maxLife: 9.5 + Math.random() * 3.8,
            gravity: 56 + Math.random() * 18,
            drag: 0.946,
            twinkle: Math.random() * 6.28
          });
        }

        const step = textPts.length > 900 ? Math.ceil(textPts.length / (IS_MOBILE ? 640 : 980)) : 1;
        const textCenterY = Math.min(cy + 14, horizonY - 140);
        textSparks = [];
        for (let i = 0; i < textPts.length; i += step) {
          const pt = textPts[i];
          const ang = Math.random() * Math.PI * 2;
          const spd = 85 + Math.random() * 195;
          textSparks.push({
            x: cx, y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 20,
            tx: W * 0.5 + pt.x,
            ty: Math.max(IS_MOBILE ? 118 : 92, textCenterY) + pt.y,
            born: state.worldTime,
            fallRate: 18 + Math.random() * 34,
            phase: Math.random() * Math.PI * 2,
            color: Math.random() > 0.32 ? '#ffe099' : '#ffffff',
            size: 1.4 + Math.random() * 0.95
          });
        }
      }

      function triggerAccentBurst(cx, cy, color) {
        skyFlash = Math.max(skyFlash, 0.32);
        const n = IS_MOBILE ? 48 : 74;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
          const spd = 65 + Math.random() * 115;
          sparks.push({
            x: cx, y: cy,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0, maxLife: 2.0 + Math.random() * 0.8,
            drag: 0.942, gravity: 48,
            color,
            size: 1.6 + Math.random() * 0.9,
            strobe: Math.random() < 0.4
          });
        }
      }

      function draw(t, dt, visTime) {
        if (!fwCanvas || !fwCtx) return;

        if (t > 0.45 && !heroFired) {
          heroFired = true;
          launchRocket(W * 0.5, H * (IS_MOBILE ? 0.32 : 0.30), true);
        }
        if (t > 5.8 && !flankA) {
          flankA = true;
          launchRocket(W * 0.24, H * 0.28, false);
        }
        if (t > 10.6 && !flankB) {
          flankB = true;
          launchRocket(W * 0.76, H * 0.29, false);
        }

        if (dt > 0) {
          trailCtx.save();
          trailCtx.globalCompositeOperation = 'destination-out';
          const fadeAmt = clamp(dt * 3.8, 0.042, 0.22);
          trailCtx.fillStyle = `rgba(0,0,0,${fadeAmt})`;
          trailCtx.fillRect(0, 0, W, H);
          trailCtx.restore();

          trailCtx.save();
          trailCtx.globalCompositeOperation = 'lighter';

          for (let i = rockets.length - 1; i >= 0; i--) {
            const r = rockets[i];
            const prevX = r.x;
            const prevY = r.y;
            r.x += r.vx * dt;
            r.y += r.vy * dt;
            r.vy += 165 * dt;

            trailCtx.strokeStyle = 'rgba(255, 240, 198, 0.95)';
            trailCtx.lineWidth = 2.6;
            trailCtx.beginPath();
            trailCtx.moveTo(prevX, prevY);
            trailCtx.lineTo(r.x, r.y);
            trailCtx.stroke();

            for (let e = 0; e < 2; e++) {
              trailCtx.fillStyle = 'rgba(255, 206, 128, 0.9)';
              trailCtx.beginPath();
              trailCtx.arc(r.x + (Math.random() - 0.5) * 4, r.y + Math.random() * 8, 1.3, 0, Math.PI * 2);
              trailCtx.fill();
            }

            if (r.y <= r.targetY || r.vy >= -12) {
              if (r.isHero) triggerHeroBurst(r.x, r.y);
              else triggerAccentBurst(r.x, r.y, r.x < W * 0.5 ? '#ffca78' : '#ffb8a0');
              rockets.splice(i, 1);
            }
          }

          for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i];
            s.life += dt;
            if (s.life < 0) continue;
            if (s.life >= s.maxLife) { sparks.splice(i, 1); continue; }
            const px = s.x;
            const py = s.y;
            const damp = Math.pow(s.drag, dt * 60);
            s.vx *= damp;
            s.vy *= damp;
            s.vy += s.gravity * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;

            const u = 1 - s.life / s.maxLife;
            const twinkle = s.strobe && Math.sin(visTime * 28 + i) > 0.35 ? 1.4 : 1.0;
            trailCtx.globalAlpha = clamp(u * twinkle, 0, 1);
            trailCtx.strokeStyle = s.color;
            trailCtx.lineWidth = s.size * (0.45 + 0.55 * u);
            trailCtx.beginPath();
            trailCtx.moveTo(px, py);
            trailCtx.lineTo(s.x, s.y);
            trailCtx.stroke();

            if (twinkle > 1.2) {
              trailCtx.fillStyle = '#ffffff';
              trailCtx.beginPath();
              trailCtx.arc(s.x, s.y, s.size * 0.9, 0, Math.PI * 2);
              trailCtx.fill();
            }
          }

          for (let i = willows.length - 1; i >= 0; i--) {
            const w = willows[i];
            w.life += dt;
            if (w.life < 0) continue;
            if (w.life >= w.maxLife || w.y > horizonY + 12) { willows.splice(i, 1); continue; }
            const px = w.x;
            const py = w.y;
            const damp = Math.pow(w.drag, dt * 60);
            w.vx *= damp;
            w.vy *= damp;
            w.vy += w.gravity * dt;
            w.x += w.vx * dt;
            w.y += w.vy * dt;

            const u = 1 - w.life / w.maxLife;
            const hot = Math.sin(visTime * 19 + w.twinkle) > 0.4;
            trailCtx.globalAlpha = clamp(u * 1.15, 0, 1);
            trailCtx.strokeStyle = hot ? '#fff2c4' : '#f5b553';
            trailCtx.lineWidth = hot ? 2.1 : 1.35;
            trailCtx.beginPath();
            trailCtx.moveTo(px, py);
            trailCtx.lineTo(w.x, w.y);
            trailCtx.stroke();

            if (hot && Math.random() < 0.65) {
              trailCtx.fillStyle = '#fff9df';
              trailCtx.beginPath();
              trailCtx.arc(w.x + (Math.random() - 0.5) * 4, w.y + (Math.random() - 0.5) * 4, 1.35, 0, Math.PI * 2);
              trailCtx.fill();
            }
          }
          trailCtx.globalAlpha = 1;
          trailCtx.restore();
        }

        const f = frameCtx;
        const sky = f.createLinearGradient(0, 0, 0, horizonY);
        sky.addColorStop(0, '#010206');
        sky.addColorStop(0.6, '#050610');
        sky.addColorStop(1, '#101222');
        f.fillStyle = sky;
        f.fillRect(0, 0, W, H);

        const rngS = createRng(55);
        for (let i = 0; i < 65; i++) {
          const sx = rngS() * W;
          const sy = rngS() * (horizonY - 40);
          const a = 0.25 + 0.35 * Math.sin(visTime * (1.2 + rngS() * 2.5) + i);
          f.fillStyle = `rgba(225,235,255,${a.toFixed(2)})`;
          f.fillRect(sx, sy, 1.4, 1.4);
        }

        if (skyFlash > 0.01) {
          if (dt > 0) skyFlash = Math.max(0, skyFlash - dt * 1.15);
          const fg = f.createRadialGradient(W * 0.5, H * 0.3, 10, W * 0.5, H * 0.3, W * 0.55);
          fg.addColorStop(0, `rgba(255, 224, 165, ${skyFlash * 0.28})`);
          fg.addColorStop(0.45, `rgba(255, 148, 86, ${skyFlash * 0.14})`);
          fg.addColorStop(1, 'rgba(0,0,0,0)');
          f.fillStyle = fg;
          f.fillRect(0, 0, W, horizonY);
        }

        glowCtx.clearRect(0, 0, glowC.width, glowC.height);
        if ('filter' in glowCtx) glowCtx.filter = 'blur(6px)';
        glowCtx.drawImage(trailC, 0, 0, glowC.width, glowC.height);
        if ('filter' in glowCtx) glowCtx.filter = 'none';

        f.save();
        f.globalCompositeOperation = 'lighter';
        f.globalAlpha = 0.9;
        f.drawImage(glowC, 0, 0, W, H);
        f.globalAlpha = 1.0;
        f.drawImage(trailC, 0, 0, W, H);

        const fallStart = 15.2;
        for (let i = 0; i < textSparks.length; i++) {
          const p = textSparks[i];
          const age = t - p.born;
          if (dt > 0) {
            const gAmt = smoothstep(0.65, 2.2, age);
            const damp = Math.pow(0.92, dt * 60);
            p.vx *= damp;
            p.vy *= damp;
            p.x += p.vx * dt;
            p.y += p.vy * dt;

            if (gAmt > 0 && t < fallStart) {
              const pull = 1 - Math.exp(-dt * (1.2 + gAmt * 5.2));
              p.x += (p.tx - p.x) * pull;
              p.y += (p.ty - p.y) * pull;
            } else if (t >= fallStart) {
              p.y += p.fallRate * (t - fallStart) * dt * 1.4;
              p.x += Math.sin(visTime * 1.8 + p.phase) * 10 * dt;
            }
          }

          const fade = t >= fallStart ? clamp(1 - (t - fallStart) / 3.4, 0, 1) : 1;
          const flick = 0.65 + 0.35 * Math.sin(visTime * 7.5 + p.phase);
          const alpha = fade * flick * smoothstep(0.0, 0.35, age);
          if (alpha < 0.02) continue;

          f.fillStyle = p.color;
          f.globalAlpha = alpha;
          f.beginPath();
          f.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          f.fill();

          if (i % 3 === 0) {
            f.globalAlpha = alpha * 0.25;
            f.beginPath();
            f.arc(p.x, p.y, p.size * 3.8, 0, Math.PI * 2);
            f.fill();
          }
        }
        f.globalAlpha = 1;
        f.restore();

        const panX = state.lookX * 10;
        f.drawImage(cityC, panX, 0, W, H);

        fwCtx.clearRect(0, 0, W, H);
        fwCtx.drawImage(frameC, 0, 0, W, H);

        const waterH = H - horizonY;
        const waterBase = fwCtx.createLinearGradient(0, horizonY, 0, H);
        waterBase.addColorStop(0, '#090d1a');
        waterBase.addColorStop(1, '#020308');
        fwCtx.fillStyle = waterBase;
        fwCtx.fillRect(0, horizonY, W, waterH);

        const sliceH = 3;
        fwCtx.save();
        fwCtx.globalAlpha = 0.52;
        for (let y = 0; y < waterH; y += sliceH) {
          const srcY = horizonY - y * 1.15 - sliceH;
          if (srcY < 0) break;
          if (srcY + sliceH > H) continue;
          const waveOff =
            Math.sin(y * 0.14 + visTime * 2.4) * (1.2 + y * 0.032) +
            Math.cos(y * 0.07 - visTime * 1.6) * 1.4;
          fwCtx.drawImage(
            frameC,
            0, srcY * DPR, W * DPR, sliceH * DPR,
            waveOff, horizonY + y, W, sliceH
          );
        }
        fwCtx.restore();

        const sheen = fwCtx.createLinearGradient(0, horizonY, 0, H);
        sheen.addColorStop(0, 'rgba(3, 5, 12, 0.20)');
        sheen.addColorStop(0.55, 'rgba(3, 5, 12, 0.52)');
        sheen.addColorStop(1, 'rgba(2, 3, 8, 0.85)');
        fwCtx.fillStyle = sheen;
        fwCtx.fillRect(0, horizonY, W, waterH);
      }

      return { resize, refreshText, reset, draw };
    }

    /* =====================================================================
       WORLD 3: THE FROZEN LAKE (Three.js + GLSL Aurora + Crystal Lotuses)
       ===================================================================== */
    function buildFrozenLakeWorld() {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 240);
      let risePos = 0;
      const uniforms = {
        uTime: { value: 0 },
        uBloom: { value: 0 },
        uLift: { value: 0 },
        uRise: { value: 0 },
        uDpr: { value: DPR }
      };

      /* 1. Arctic Night Sky + Multi-Curtain Aurora Shader */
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
            float wave = sin(p.x * freq + uTime * speed + shift) * 0.08
                       + sin(p.x * freq * 2.1 - uTime * speed * 0.7 + shift * 1.4) * 0.035;
            float dy = p.y - (yBase + wave);
            float band = smoothstep(-0.025, 0.035, dy) * exp(-max(0.0, dy) * 4.2);
            float rays = 0.52 + 0.48 * sin(p.x * 26.0 + uTime * 0.8 + sin(p.x * 7.5 + shift) * 2.4);
            rays *= 0.65 + 0.35 * sin(p.x * 58.0 - uTime * 1.3);
            return band * rays;
          }

          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y, 0.0, 1.0);
            vec3 sky = mix(vec3(0.05, 0.13, 0.21), vec3(0.01, 0.025, 0.06), smoothstep(0.0, 0.72, h));

            vec2 suv = vec2(atan(d.x, d.z + 0.00001) * 46.0, asin(clamp(d.y, -1.0, 1.0)) * 54.0);
            vec2 cell = floor(suv);
            float sr = hash21(cell);
            if (sr > 0.968 && h > 0.06) {
              float tw = 0.55 + 0.45 * sin(uTime * 2.4 + sr * 55.0);
              sky += vec3(0.88, 0.96, 1.0) * smoothstep(0.22, 0.0, length(fract(suv) - 0.5)) * tw;
            }

            vec2 ap = vec2(atan(d.x, -d.z + 0.00001), h);
            float r1 = ribbon(ap, 2.3, 0.24, 0.2, 0.17);
            float r2 = ribbon(ap, 3.1, -0.18, 2.1, 0.26);
            float r3 = ribbon(ap, 1.7, 0.14, 4.3, 0.21);

            vec3 emerald = vec3(0.14, 0.95, 0.64);
            vec3 cyan = vec3(0.18, 0.76, 0.95);
            vec3 violet = vec3(0.56, 0.34, 0.94);

            vec3 aur = emerald * r1 * 0.72 + cyan * r2 * 0.55 + mix(emerald, violet, smoothstep(0.24, 0.58, h)) * r3 * 0.62;
            aur *= smoothstep(0.04, 0.16, h) * (1.0 - smoothstep(0.68, 0.92, h));

            sky += aur;
            gl_FragColor = vec4(sky, 1.0);
          }
        `
      });
      scene.add(new THREE.Mesh(new THREE.SphereGeometry(160, 48, 32), auroraMat));

      /* 2. Dual-Layer Parallax Cracked Frozen Lake */
      const deepCrackTex = makeIceCracksTexture(true);
      deepCrackTex.repeat.set(6, 6);
      const surfCrackTex = makeIceCracksTexture(false);
      surfCrackTex.repeat.set(4, 4);

      const deepIce = new THREE.Mesh(
        new THREE.PlaneGeometry(140, 140),
        new THREE.MeshBasicMaterial({ color: 0x050e1d })
      );
      deepIce.rotation.x = -Math.PI / 2;
      deepIce.position.y = -0.35;
      scene.add(deepIce);

      const deepCrackPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(110, 110),
        new THREE.MeshBasicMaterial({
          map: deepCrackTex,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      deepCrackPlane.rotation.x = -Math.PI / 2;
      deepCrackPlane.position.y = -0.18;
      scene.add(deepCrackPlane);

      const surfCrackMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uCrackMap: { value: surfCrackTex },
          uTime: uniforms.uTime
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vW;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vW = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uCrackMap;
          uniform float uTime;
          varying vec2 vUv;
          varying vec3 vW;
          void main() {
            vec4 ck = texture2D(uCrackMap, vUv * 4.0 + vec2(0.5, 0.5));
            float dist = clamp(length(vW.xz) / 48.0, 0.0, 1.0);
            vec3 baseGlass = mix(vec3(0.03, 0.08, 0.16), vec3(0.05, 0.18, 0.24), dist * 0.85);
            float glint = 0.04 * sin(vW.x * 0.35 + uTime * 0.5) * cos(vW.z * 0.28 - uTime * 0.35);
            vec3 crackCol = vec3(0.76, 0.94, 1.0) * ck.a * 1.1;
            vec3 col = baseGlass + vec3(0.08, 0.35, 0.38) * max(0.0, glint) + crackCol;
            float a = clamp(0.28 + ck.a * 0.72 + dist * 0.32, 0.0, 0.95);
            gl_FragColor = vec4(col, a);
          }
        `
      });
      const topIce = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), surfCrackMat);
      topIce.rotation.x = -Math.PI / 2;
      topIce.position.y = 0.0;
      scene.add(topIce);

      /* 3. Jagged Snow-Capped Alpine Mountain Ranges */
      function buildMountainRing(zPos, width, maxH, seed, darkTint) {
        const segs = 90;
        const pos = [];
        const col = [];
        const idx = [];
        const rng = createRng(seed);
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const x = (u - 0.5) * width;
          const valley = 1.0 - 0.62 * Math.exp(-Math.pow((u - 0.5) * 4.5, 2));
          const ridge =
            Math.abs(Math.sin(u * 13.0 + seed)) * 0.55 +
            Math.abs(Math.cos(u * 29.0 + seed * 0.4)) * 0.32 +
            rng() * 0.14;
          const h = Math.max(1.2, ridge * maxH * valley);
          pos.push(x, -0.5, zPos, x, h, zPos - 4.0);
          col.push(darkTint[0], darkTint[1], darkTint[2], 0.46, 0.68, 0.80);
          if (i < segs) {
            const a = i * 2;
            idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      }
      scene.add(buildMountainRing(-54, 155, 25, 19, [0.03, 0.08, 0.16]));
      scene.add(buildMountainRing(-40, 128, 13.5, 47, [0.02, 0.055, 0.12]));

      /* 4. Distant A-Frame Cabin with Warm Hearth Glow */
      const cabin = new THREE.Group();
      cabin.position.set(-1.5, 0.0, -30.0);
      const cabinMat = new THREE.MeshBasicMaterial({ color: 0x0b0f18 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.45, 2.0), cabinMat);
      body.position.y = 0.72;
      cabin.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.25, 1.65, 4), cabinMat);
      roof.position.y = 2.22;
      roof.rotation.y = Math.PI * 0.25;
      cabin.add(roof);

      const windowGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.68, 0.56),
        new THREE.MeshBasicMaterial({ color: 0xffd596 })
      );
      windowGlow.position.set(0, 0.78, 1.02);
      cabin.add(windowGlow);

      const hearthHalo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeGlowTexture('rgba(255,212,135,0.95)', 'rgba(255,148,68,0.42)'),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false
      }));
      hearthHalo.position.set(0, 0.85, 1.25);
      hearthHalo.scale.set(11.5, 9.5, 1);
      cabin.add(hearthHalo);
      scene.add(cabin);

      const hearthRefl = new THREE.Sprite(new THREE.SpriteMaterial({
        map: makeGlowTexture('rgba(255,198,118,0.42)', 'rgba(255,142,68,0.16)'),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false
      }));
      hearthRefl.position.set(-1.5, 0.08, -21.0);
      hearthRefl.scale.set(5.2, 16.0, 1);
      hearthRefl.rotation.x = Math.PI / 2;
      scene.add(hearthRefl);

      /* 5. Hero 3D Crystal Ice Lotus + Mirrored Ice Reflection */
      const icePetalGeo = createCuppedPetalGeo(0.84, 1.62, 0.24, 0.28, 0.16);
      const crystalPetalMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: { uTime: uniforms.uTime, uDim: { value: 1.0 } },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelMatrix) * normal);
            vV = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uDim;
          varying vec2 vUv;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vec3 N = normalize(vN);
            vec3 V = normalize(vV);
            if (!gl_FrontFacing) N = -N;
            float fres = pow(max(0.0001, 1.0 - max(0.0, dot(N, V))), 1.9);

            float vein = 0.5 + 0.5 * sin((vUv.x - 0.5) * 32.0 + vUv.y * 5.0);
            float tipGlow = smoothstep(0.55, 1.0, vUv.y);
            vec3 coreBlue = vec3(0.11, 0.30, 0.56);
            vec3 midCyan = vec3(0.42, 0.78, 0.96);
            vec3 rimWhite = vec3(0.88, 0.97, 1.0);

            vec3 col = mix(coreBlue, midCyan, vUv.y * 0.85);
            col += vec3(0.32, 0.65, 0.92) * vein * 0.14;
            col += rimWhite * (fres * 0.95 + tipGlow * 0.35);
            col += vec3(0.95, 0.58, 0.36) * exp(-vUv.y * 4.5) * 0.42;

            float alpha = clamp((0.36 + fres * 0.56 + tipGlow * 0.22) * uDim, 0.0, 0.92);
            gl_FragColor = vec4(col * (0.85 + 0.22 * uDim), alpha);
          }
        `
      });

      const reflPetalMat = crystalPetalMat.clone();
      reflPetalMat.uniforms = { uTime: uniforms.uTime, uDim: { value: 0.44 } };

      const heroPetalPivots = [];
      const reflPetalPivots = [];

      function buildCrystalLotus(isReflection) {
        const group = new THREE.Group();
        const mat = isReflection ? reflPetalMat : crystalPetalMat;
        const pivots = isReflection ? reflPetalPivots : heroPetalPivots;
        const tiers = [
          { n: 6, rad: 0.12, sc: 0.72, closed: 0.18, open: 0.48 },
          { n: 9, rad: 0.22, sc: 0.94, closed: 0.32, open: 0.92 },
          { n: 12, rad: 0.30, sc: 1.12, closed: 0.46, open: 1.32 }
        ];
        tiers.forEach((tr, ti) => {
          for (let i = 0; i < tr.n; i++) {
            const holder = new THREE.Group();
            holder.rotation.y = (i / tr.n) * Math.PI * 2 + ti * 0.32;
            const p = new THREE.Group();
            p.position.set(0, 0.04, tr.rad);
            const mesh = new THREE.Mesh(icePetalGeo, mat);
            mesh.scale.setScalar(tr.sc);
            p.add(mesh);
            holder.add(p);
            group.add(holder);
            pivots.push({ p, closed: tr.closed, open: tr.open, tier: ti });
          }
        });

        const coreHalo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: makeGlowTexture('rgba(255, 240, 212, 1.0)', 'rgba(255, 162, 102, 0.65)'),
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: isReflection ? 0.35 : 0.92
        }));
        coreHalo.position.y = 0.46;
        coreHalo.scale.setScalar(isReflection ? 2.1 : 2.8);
        group.add(coreHalo);

        const coreOrb = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 12, 10),
          new THREE.MeshBasicMaterial({ color: 0xffd2a8, transparent: true, opacity: isReflection ? 0.35 : 0.92 })
        );
        coreOrb.position.y = 0.32;
        group.add(coreOrb);

        const ringHalo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: makeGlowTexture('rgba(165, 238, 255, 0.55)', 'rgba(72, 168, 245, 0.25)'),
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: isReflection ? 0.22 : 0.65
        }));
        ringHalo.position.y = 0.08;
        ringHalo.scale.set(5.4, 3.6, 1);
        group.add(ringHalo);

        return group;
      }

      const heroLotus = buildCrystalLotus(false);
      heroLotus.position.set(0, 0.03, 0);
      scene.add(heroLotus);

      const heroLotusRefl = buildCrystalLotus(true);
      heroLotusRefl.position.set(0, -0.05, 0);
      heroLotusRefl.scale.y = -1;
      scene.add(heroLotusRefl);

      /* 6. Distant Glowing Ice Lotuses + Ice Reflections */
      const distLotusCount = IS_MOBILE ? 72 : 124;
      const lotusSpriteTex = makeIceLotusSpriteTex();
      const lPlane = new THREE.PlaneGeometry(1.5, 1.5);
      const lMat = new THREE.MeshBasicMaterial({
        map: lotusSpriteTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        opacity: 0.9
      });
      const lReflMat = new THREE.MeshBasicMaterial({
        map: lotusSpriteTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        opacity: 0.28,
        color: 0x62a8e8
      });
      const distLotuses = new THREE.InstancedMesh(lPlane, lMat, distLotusCount);
      const distLotusesRefl = new THREE.InstancedMesh(lPlane, lReflMat, distLotusCount);
      distLotuses.frustumCulled = false;
      distLotusesRefl.frustumCulled = false;
      const rngL = createRng(6161);
      const dummy = new THREE.Object3D();

      for (let i = 0; i < distLotusCount; i++) {
        const z = -4.0 - Math.pow(rngL(), 0.72) * 24.5;
        const spreadX = 14 + (-z) * 0.75;
        const x = (rngL() - 0.5) * spreadX * 2;
        if (Math.hypot(x, z) < 3.6) {
          dummy.position.set(x + 4.8, 0.45, z - 2.0);
        } else {
          dummy.position.set(x, 0.42, z);
        }
        const sc = 0.65 + rngL() * 0.95;
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        distLotuses.setMatrixAt(i, dummy.matrix);

        dummy.position.y = -0.35;
        dummy.scale.set(sc, -sc, sc);
        dummy.updateMatrix();
        distLotusesRefl.setMatrixAt(i, dummy.matrix);
      }
      distLotuses.instanceMatrix.needsUpdate = true;
      distLotusesRefl.instanceMatrix.needsUpdate = true;
      scene.add(distLotuses);
      scene.add(distLotusesRefl);

      /* 7. Rising 6-Pointed Dendritic Snowflakes */
      const snowTex = makeSnowflakeTexture();
      const snowCount = IS_MOBILE ? 200 : 340;
      const sGeo = new THREE.BufferGeometry();
      const sPos = new Float32Array(snowCount * 3);
      const sSeed = new Float32Array(snowCount * 4);
      const rngSn = createRng(2828);

      for (let i = 0; i < snowCount; i++) {
        const isHeroFlake = i < snowCount * 0.35;
        sPos[i * 3 + 0] = isHeroFlake ? (rngSn() - 0.5) * 4.5 : (rngSn() - 0.5) * 34.0;
        sPos[i * 3 + 1] = rngSn() * 14.0;
        sPos[i * 3 + 2] = isHeroFlake ? (rngSn() - 0.5) * 3.8 : -24.0 + rngSn() * 32.0;
        sSeed[i * 4 + 0] = rngSn();
        sSeed[i * 4 + 1] = 0.4 + rngSn() * 1.1;
        sSeed[i * 4 + 2] = 0.6 + rngSn() * 1.6;
        sSeed[i * 4 + 3] = isHeroFlake ? 1.0 : 0.0;
      }
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 4));

      const snowMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTex: { value: snowTex },
          uTime: uniforms.uTime,
          uLift: uniforms.uLift,
          uRise: uniforms.uRise,
          uDpr: uniforms.uDpr
        },
        vertexShader: `
          attribute vec4 aSeed;
          uniform float uTime;
          uniform float uLift;
          uniform float uRise;
          uniform float uDpr;
          varying float vAlpha;
          varying float vWarm;
          void main() {
            vec3 p = position;
            p.y = mod(p.y + uRise * aSeed.y * mix(0.65, 1.35, aSeed.w), 15.0) - 0.2;
            p.x += sin(uTime * 0.75 + aSeed.x * 20.0) * (0.65 + uLift * 0.45);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float sz = (12.0 + aSeed.z * 16.0) * uDpr * (6.5 / max(1.5, -mv.z));
            gl_PointSize = clamp(sz, 3.0, 38.0);
            vAlpha = smoothstep(0.0, 1.2, p.y) * (1.0 - smoothstep(10.5, 14.8, p.y)) * (0.48 + 0.52 * uLift * aSeed.w);
            vWarm = aSeed.w * smoothstep(0.2, 0.9, uLift) * (aSeed.x > 0.75 ? 1.0 : 0.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uTex;
          varying float vAlpha;
          varying float vWarm;
          void main() {
            vec4 t = texture2D(uTex, gl_PointCoord);
            if (t.a < 0.04) discard;
            vec3 col = mix(vec3(0.76, 0.94, 1.0), vec3(1.0, 0.80, 0.68), vWarm);
            gl_FragColor = vec4(col * 1.15, t.a * vAlpha);
          }
        `
      });
      const snowPoints = new THREE.Points(sGeo, snowMat);
      snowPoints.frustumCulled = false;
      scene.add(snowPoints);

      function update(t, dt, visTime) {
        uniforms.uTime.value = visTime;
        const bloom = smoothstep(0.3, 4.6, t);
        uniforms.uBloom.value = bloom;
        const lift = smoothstep(11.5, 16.5, t);
        uniforms.uLift.value = lift;
        risePos += dt * lerp(0.45, 1.45, lift);
        uniforms.uRise.value = risePos;

        heroPetalPivots.forEach((hp) => {
          const tp = smoothstep(hp.tier * 0.14, 1.0, bloom);
          hp.p.rotation.x = lerp(hp.closed, hp.open, tp) + Math.sin(visTime * 0.8 + hp.tier) * 0.025;
        });
        reflPetalPivots.forEach((hp) => {
          const tp = smoothstep(hp.tier * 0.14, 1.0, bloom);
          hp.p.rotation.x = lerp(hp.closed, hp.open, tp) + Math.sin(visTime * 0.8 + hp.tier) * 0.025;
        });

        const pullBack = smoothstep(3.2, 8.8, t);
        const isNarrow = W / H < 0.78;
        const dist = lerp(isNarrow ? 6.2 : 4.8, isNarrow ? 9.4 : 8.2, pullBack);
        const camY = lerp(2.15, isNarrow ? 2.45 : 2.35, pullBack) - state.lookY * 0.5;
        const lookY = lerp(0.5, isNarrow ? 1.85 : 1.75, pullBack);
        const ang = state.lookX * 0.35 + Math.sin(t * 0.14) * 0.14;

        camera.position.set(Math.sin(ang) * dist, camY, Math.cos(ang) * dist);
        camera.lookAt(0, lookY, -10.0);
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
        if (gardenWorld) gardenWorld.refreshForUTargets();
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
