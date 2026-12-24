/* =================================================================
   CONFIG
   ================================================================= */
const WORLD_DURATION = 14.0; // seconds per world during Auto Tour
const WORLDS = [
  {
    id: 0,
    label: '01 GARDEN',
    // Golden hour -> twilight warm amber glass
    grad1: 'rgba(255, 186, 102, 0.20)',
    grad2: 'rgba(186, 86, 56, 0.14)',
    border: 'rgba(255, 206, 138, 0.28)',
    accent: '#ffd394',
    glow: 'rgba(255, 211, 148, 0.6)'
  },
  {
    id: 1,
    label: '02 FIREWORKS',
    // Pitch-black city night -> crimson & gold ember glass
    grad1: 'rgba(255, 120, 104, 0.20)',
    grad2: 'rgba(245, 186, 78, 0.14)',
    border: 'rgba(255, 178, 120, 0.28)',
    accent: '#ffcf7d',
    glow: 'rgba(255, 207, 125, 0.65)'
  },
  {
    id: 2,
    label: '03 FROZEN LAKE',
    // Aurora borealis -> crisp teal & frost glass
    grad1: 'rgba(72, 232, 198, 0.18)',
    grad2: 'rgba(104, 142, 255, 0.14)',
    border: 'rgba(116, 238, 220, 0.28)',
    accent: '#7ef5dc',
    glow: 'rgba(126, 245, 220, 0.6)'
  }
];

/* =================================================================
   DOM & State
   ================================================================= */
const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');
const worldLabel = document.getElementById('world-label');
const tapHint = document.getElementById('tap-hint');
const worldBtns = Array.from(document.querySelectorAll('.hud-btn[data-world]'));
const btnTour = document.getElementById('btn-tour');

const player = document.getElementById('player');
const btnPlayAudio = document.getElementById('btn-play-audio');
const btnMute = document.getElementById('btn-mute');
const btnCollapse = document.getElementById('btn-collapse');
const btnExpand = document.getElementById('btn-expand');
const waveCanvas = document.getElementById('wave-canvas');
const miniWaveCanvas = document.getElementById('mini-wave-canvas');
const waveCtx = waveCanvas.getContext('2d');
const miniWaveCtx = miniWaveCanvas.getContext('2d');
const timeReadout = document.getElementById('time-readout');
const progressHit = document.getElementById('progress-hit');
const progressFill = document.getElementById('progress-fill');
const audio = document.getElementById('bg-audio');

const state = {
  currentWorld: 0,
  worldTime: 0,
  autoTour: true,
  transitionAlpha: 0,
  pendingWorld: null,
  audioPlaying: false,
  audioMuted: false,
  audioError: false,
  isScrubbing: false,
  hintDismissed: false,
  accentColor: WORLDS[0].accent,
  accentGlow: WORLDS[0].glow
};

let W = window.innerWidth;
let H = window.innerHeight;
let DPR = Math.min(window.devicePixelRatio || 1, 2);
let initialized = false;

function applyWorldTheme(idx) {
  const w = WORLDS[idx];
  const root = document.documentElement.style;
  root.setProperty('--p-grad-1', w.grad1);
  root.setProperty('--p-grad-2', w.grad2);
  root.setProperty('--p-border', w.border);
  root.setProperty('--p-accent', w.accent);
  root.setProperty('--p-accent-glow', w.glow);
  state.accentColor = w.accent;
  state.accentGlow = w.glow;
  worldLabel.textContent = w.label;
  worldBtns.forEach((b) => {
    b.classList.toggle('is-active', Number(b.dataset.world) === idx);
  });
}

function switchWorld(idx) {
  if (idx === state.currentWorld && state.pendingWorld === null) return;
  state.pendingWorld = idx;
}

worldBtns.forEach((b) => {
  b.addEventListener('click', () => {
    switchWorld(Number(b.dataset.world));
  });
});

btnTour.addEventListener('click', () => {
  state.autoTour = !state.autoTour;
  btnTour.classList.toggle('is-active', state.autoTour);
  btnTour.setAttribute('aria-pressed', String(state.autoTour));
});

/* =================================================================
   Audio Player + Auto-Scrolling Credits + Adaptive Oscilloscope
   ================================================================= */
function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function syncAudioUI() {
  player.classList.toggle('is-playing', state.audioPlaying);
  player.classList.toggle('is-muted', state.audioMuted);
  if (state.audioError) {
    timeReadout.textContent = 'NO AUDIO';
    return;
  }
  const cur = audio.currentTime || 0;
  const dur = audio.duration;
  const ok = Number.isFinite(dur) && dur > 0;
  timeReadout.textContent = `${formatTime(cur)} / ${ok ? formatTime(dur) : '--:--'}`;
  if (ok && !state.isScrubbing) {
    const pct = Math.min(100, (cur / dur) * 100);
    progressFill.style.width = `${pct}%`;
    progressHit.setAttribute('aria-valuenow', String(Math.round(pct)));
  }
}

function syncTrackScroll() {
  if (player.classList.contains('is-collapsed')) return;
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
      el.style.setProperty('--scroll-dist', `${overflow + 6}px`);
      el.style.setProperty('--scroll-dur', `${Math.max(8, overflow * 0.08 + 4).toFixed(1)}s`);
      el.classList.add('is-scrolling');
    }
  });
}

async function tryPlayAudio() {
  if (state.audioError) return;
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

function dismissHint() {
  if (!state.hintDismissed) {
    state.hintDismissed = true;
    tapHint.classList.remove('is-visible');
  }
}

btnPlayAudio.addEventListener('click', () => {
  if (state.audioPlaying) {
    audio.pause();
    state.audioPlaying = false;
    syncAudioUI();
  } else {
    tryPlayAudio();
  }
});

btnMute.addEventListener('click', () => {
  state.audioMuted = !state.audioMuted;
  audio.muted = state.audioMuted;
  syncAudioUI();
});

btnCollapse.addEventListener('click', () => {
  player.classList.add('is-collapsed');
  setTimeout(resizeWaves, 320);
});

btnExpand.addEventListener('click', () => {
  player.classList.remove('is-collapsed');
  requestAnimationFrame(() => {
    resizeWaves();
    syncTrackScroll();
  });
  setTimeout(() => {
    resizeWaves();
    syncTrackScroll();
  }, 320);
});

audio.addEventListener('play', () => {
  state.audioPlaying = true;
  dismissHint();
  syncAudioUI();
});
audio.addEventListener('pause', () => {
  state.audioPlaying = false;
  syncAudioUI();
});
audio.addEventListener('loadedmetadata', syncAudioUI);
audio.addEventListener('timeupdate', syncAudioUI);
audio.addEventListener('error', () => {
  state.audioError = true;
  syncAudioUI();
});

progressHit.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  state.isScrubbing = true;
  seekFromEvent(e);
});
window.addEventListener('pointermove', (e) => {
  if (state.isScrubbing) seekFromEvent(e);
});
window.addEventListener('pointerup', () => {
  state.isScrubbing = false;
});
window.addEventListener('pointercancel', () => {
  state.isScrubbing = false;
});

function seekFromEvent(e) {
  const dur = audio.duration;
  if (!Number.isFinite(dur) || dur <= 0) return;
  const r = progressHit.getBoundingClientRect();
  const pct = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  audio.currentTime = pct * dur;
  progressFill.style.width = `${pct * 100}%`;
  progressHit.setAttribute('aria-valuenow', String(Math.round(pct * 100)));
  syncAudioUI();
}

canvas.addEventListener('pointerdown', () => {
  if (!state.audioPlaying && !state.hintDismissed) {
    tryPlayAudio();
  }
});

let waveSize = { w: 180, h: 26 };
let miniWaveSize = { w: 28, h: 20 };
let waveEnergy = 0;

function resizeWaves() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const r1 = waveCanvas.getBoundingClientRect();
  if (r1.width > 0) {
    waveSize = { w: Math.round(r1.width), h: Math.round(r1.height) };
    waveCanvas.width = waveSize.w * dpr;
    waveCanvas.height = waveSize.h * dpr;
    waveCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const r2 = miniWaveCanvas.getBoundingClientRect();
  if (r2.width > 0) {
    miniWaveSize = { w: Math.round(r2.width), h: Math.round(r2.height) };
    miniWaveCanvas.width = miniWaveSize.w * dpr;
    miniWaveCanvas.height = miniWaveSize.h * dpr;
    miniWaveCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}

function drawWave(wCtx, w, h, t, energy, isMini) {
  wCtx.clearRect(0, 0, w, h);
  const mid = h * 0.5;
  const amp = h * (isMini ? 0.35 : 0.42) * energy;
  wCtx.beginPath();
  for (let x = 0; x <= w; x += 1.5) {
    const n = x / w;
    const env = Math.pow(Math.sin(n * Math.PI), 2);
    const y =
      mid +
      (Math.sin(n * Math.PI * (isMini ? 5 : 12) - t * 4.2) * 0.65 +
        Math.sin(n * Math.PI * (isMini ? 9 : 21) + t * 6.0) * 0.3) *
        amp *
        env;
    if (x === 0) wCtx.moveTo(x, y);
    else wCtx.lineTo(x, y);
  }
  wCtx.strokeStyle = energy > 0.05 ? state.accentColor : 'rgba(255,255,255,0.32)';
  wCtx.lineWidth = isMini ? 1.3 : 1.25;
  wCtx.shadowColor = energy > 0.05 ? state.accentGlow : 'transparent';
  wCtx.shadowBlur = energy > 0.05 ? 6 : 0;
  wCtx.stroke();
  wCtx.shadowBlur = 0;
}

/* =================================================================
   Offscreen Text Point Sampler (for "for u" & "i wanna be urs")
   ================================================================= */
function sampleTextPoints(text, maxWidth, fontSize, step) {
  const off = document.createElement('canvas');
  off.width = Math.max(320, Math.round(maxWidth));
  off.height = Math.round(fontSize * 2.2);
  const oCtx = off.getContext('2d');
  oCtx.clearRect(0, 0, off.width, off.height);
  oCtx.fillStyle = '#fff';
  oCtx.textAlign = 'center';
  oCtx.textBaseline = 'middle';
  oCtx.font = `500 ${fontSize}px Inter, -apple-system, sans-serif`;
  oCtx.fillText(text, off.width / 2, off.height / 2);

  const data = oCtx.getImageData(0, 0, off.width, off.height).data;
  const pts = [];
  for (let y = 0; y < off.height; y += step) {
    for (let x = 0; x < off.width; x += step) {
      if (data[(y * off.width + x) * 4 + 3] > 140) {
        pts.push({
          x: x - off.width / 2,
          y: y - off.height / 2
        });
      }
    }
  }
  return pts;
}

let forUPoints = [];
let wannaPoints = [];

function rebuildTextPoints() {
  const scale = Math.min(1, W / 900);
  forUPoints = sampleTextPoints('for u', W * 0.7, Math.round(78 * Math.max(0.58, scale)), 5);
  wannaPoints = sampleTextPoints('i wanna be urs', W * 0.88, Math.round(58 * Math.max(0.46, scale)), 4);
  initGarden();
  initFireworks();
  initFrozenLake();
}

/* =================================================================
   World 1 — THE GARDEN (Golden hour -> Night + Fireflies "for u")
   ================================================================= */
let gardenFlowers = [];
let gardenFireflies = [];

function initGarden() {
  gardenFlowers = [];
  const count = 42;
  for (let i = 0; i < count; i++) {
    gardenFlowers.push({
      x: Math.random() * W,
      depth: 0.35 + Math.random() * 0.65,
      height: 55 + Math.random() * 140,
      swaySpeed: 0.7 + Math.random() * 1.1,
      phase: Math.random() * Math.PI * 2,
      hue: 28 + Math.random() * 24,
      size: 7 + Math.random() * 10
    });
  }
  gardenFlowers.sort((a, b) => a.depth - b.depth);

  gardenFireflies = [];
  const fCount = Math.max(110, forUPoints.length);
  for (let i = 0; i < fCount; i++) {
    const target = forUPoints.length ? forUPoints[i % forUPoints.length] : { x: 0, y: 0 };
    gardenFireflies.push({
      x: Math.random() * W,
      y: H * (0.25 + Math.random() * 0.65),
      baseX: Math.random() * W,
      baseY: H * (0.3 + Math.random() * 0.6),
      tx: W * 0.5 + target.x,
      ty: H * 0.34 + target.y,
      phase: Math.random() * Math.PI * 2,
      r: 1.2 + Math.random() * 1.9,
      isText: i < forUPoints.length
    });
  }
}

function drawGarden(t, now) {
  const p = Math.min(1, t / WORLD_DURATION); // 0 -> golden hour, 1 -> moonlit night
  const horizonY = H * 0.72;

  // Sky crossfade: golden sunset -> twilight -> deep night
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  if (p < 0.5) {
    const k = p / 0.5;
    sky.addColorStop(0, lerpColor('#1d182b', '#0a0d1d', k));
    sky.addColorStop(0.55, lerpColor('#5a3040', '#1e2038', k));
    sky.addColorStop(1, lerpColor('#e08b4f', '#3a2c4a', k));
  } else {
    const k = (p - 0.5) / 0.5;
    sky.addColorStop(0, lerpColor('#0a0d1d', '#04060d', k));
    sky.addColorStop(0.55, lerpColor('#1e2038', '#0a1020', k));
    sky.addColorStop(1, lerpColor('#3a2c4a', '#161b2e', k));
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizonY + 2);

  // Subtle moon rising as dusk turns to night
  const moonAlpha = smoothstep(0.35, 0.75, p);
  if (moonAlpha > 0.01) {
    const mx = W * 0.74;
    const my = H * 0.22;
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 85);
    mg.addColorStop(0, `rgba(255, 246, 224, ${0.85 * moonAlpha})`);
    mg.addColorStop(0.25, `rgba(235, 220, 195, ${0.32 * moonAlpha})`);
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, 85, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rolling hill silhouettes
  ctx.fillStyle = '#07090e';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, horizonY);
  for (let x = 0; x <= W; x += 24) {
    const hy = horizonY + Math.sin(x * 0.004 + 0.8) * 18 + Math.cos(x * 0.009) * 8;
    ctx.lineTo(x, hy);
  }
  ctx.lineTo(W, horizonY + Math.sin(W * 0.004 + 0.8) * 18 + Math.cos(W * 0.009) * 8);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Swaying foreground flowers
  for (let i = 0; i < gardenFlowers.length; i++) {
    const f = gardenFlowers[i];
    const baseY = H + 12;
    const sway = Math.sin(now * f.swaySpeed + f.phase) * (10 * f.depth);
    const topX = f.x + sway;
    const topY = baseY - f.height * (0.75 + 0.35 * f.depth);

    ctx.strokeStyle = `rgba(38, 62, 46, ${0.45 + 0.45 * f.depth})`;
    ctx.lineWidth = 1.4 + f.depth * 1.2;
    ctx.beginPath();
    ctx.moveTo(f.x, baseY);
    ctx.quadraticCurveTo(f.x + sway * 0.35, (baseY + topY) * 0.5, topX, topY);
    ctx.stroke();

    const glow = 0.45 + 0.45 * (1 - p * 0.45);
    ctx.fillStyle = `hsla(${f.hue}, 78%, 68%, ${glow * f.depth})`;
    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2 + now * 0.15 + f.phase;
      ctx.beginPath();
      ctx.ellipse(
        topX + Math.cos(ang) * f.size * 0.52,
        topY + Math.sin(ang) * f.size * 0.38,
        f.size * 0.45,
        f.size * 0.28,
        ang,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.fillStyle = '#fff2c2';
    ctx.beginPath();
    ctx.arc(topX, topY, f.size * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fireflies gather into "for u" during the second half
  const gather = smoothstep(0.32, 0.62, p);
  ctx.save();
  for (let i = 0; i < gardenFireflies.length; i++) {
    const ff = gardenFireflies[i];
    const driftX = ff.baseX + Math.sin(now * 0.8 + ff.phase) * 32;
    const driftY = ff.baseY + Math.cos(now * 0.65 + ff.phase) * 26;
    const x = ff.isText ? lerp(driftX, ff.tx + Math.sin(now * 1.4 + ff.phase) * 1.8, gather) : driftX;
    const y = ff.isText ? lerp(driftY, ff.ty + Math.cos(now * 1.2 + ff.phase) * 1.8, gather) : driftY;
    const twinkle = 0.55 + 0.45 * Math.sin(now * 3.1 + ff.phase);

    const radius = ff.isText && gather > 0.3 ? ff.r * 3.6 : ff.r * 2.8;
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(255, 236, 170, ${twinkle})`);
    g.addColorStop(0.4, `rgba(255, 198, 92, ${0.42 * twinkle})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/* =================================================================
   World 2 — THE FIREWORKS ("i wanna be urs" lingers in the sky)
   ================================================================= */
let fwRockets = [];
let fwSparks = [];
let fwTextSparks = [];
let fwReflections = [];
let fwTextTriggered = false;

function initFireworks() {
  fwRockets = [];
  fwSparks = [];
  fwTextSparks = [];
  fwTextTriggered = false;
  fwReflections = Array.from({ length: 42 }, (_, i) => ({
    rxRatio: 0.08 + ((i * 37) % 84) / 100,
    ryRatio: 0.06 + ((i * 53) % 88) / 100,
    w: 18 + (i % 5) * 9,
    phase: i * 0.9,
    speed: 1.2 + (i % 4) * 0.4
  }));
}

function spawnRocket(x, targetY, color, isHero = false) {
  fwRockets.push({
    x,
    y: H * 0.72,
    vy: -(targetY ? (H * 0.72 - targetY) * 1.85 : 320 + Math.random() * 140),
    targetY: targetY || H * (0.18 + Math.random() * 0.22),
    color,
    isHero
  });
}

function burstFirework(x, y, hue, isHeroText) {
  if (isHeroText) {
    fwTextSparks = wannaPoints.map((pt) => {
      const ang = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 190;
      return {
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        tx: W * 0.5 + pt.x,
        ty: H * 0.32 + pt.y,
        born: state.worldTime,
        fallRate: 14 + Math.random() * 26,
        phase: Math.random() * Math.PI * 2,
        color: Math.random() > 0.25 ? '#ffd68a' : '#ffffff'
      };
    });
  }
  const count = isHeroText ? 90 : 68;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
    const speed = 75 + Math.random() * 195;
    fwSparks.push({
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      alpha: 1,
      decay: 0.38 + Math.random() * 0.3,
      hue: hue + (Math.random() - 0.5) * 28,
      size: 1.4 + Math.random() * 1.6
    });
  }
}

function drawFireworks(t, dt, now) {
  const horizonY = H * 0.72;

  // Pitch-black city night sky
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, '#020308');
  sky.addColorStop(0.7, '#090714');
  sky.addColorStop(1, '#1a1020');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizonY);

  // Periodic ambient rockets + hero text rocket
  if (t > 1.2 && !fwTextTriggered) {
    fwTextTriggered = true;
    spawnRocket(W * 0.5, H * 0.32, '#ffd68a', true);
  }
  if (Math.random() < dt * 1.05 && t < WORLD_DURATION - 1.5) {
    spawnRocket(W * (0.18 + Math.random() * 0.64), null, '#ffaf78', false);
  }

  // Update rockets
  for (let i = fwRockets.length - 1; i >= 0; i--) {
    const r = fwRockets[i];
    r.y += r.vy * dt;
    r.vy += 120 * dt;
    ctx.fillStyle = r.color;
    ctx.fillRect(r.x - 1, r.y, 2, 10);

    if (r.y <= r.targetY || r.vy >= -20) {
      burstFirework(r.x, r.y, r.isHero ? 38 : Math.random() * 50 + 8, r.isHero);
      fwRockets.splice(i, 1);
    }
  }

  // Update cascading golden willow sparks
  for (let i = fwSparks.length - 1; i >= 0; i--) {
    const s = fwSparks[i];
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= Math.pow(0.28, dt);
    s.vy += 95 * dt;
    s.alpha -= s.decay * dt;
    if (s.alpha <= 0) {
      fwSparks.splice(i, 1);
      continue;
    }
    ctx.fillStyle = `hsla(${s.hue}, 96%, 72%, ${s.alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hero firework bursts outward, then lingering sparks coalesce into "i wanna be urs"
  const fadeOutStart = WORLD_DURATION - 2.2;
  for (let i = 0; i < fwTextSparks.length; i++) {
    const p = fwTextSparks[i];
    const age = t - p.born;
    const gatherAmt = smoothstep(0.25, 1.45, age);
    const drag = Math.pow(0.16, dt);
    p.vx *= drag;
    p.vy *= drag;
    p.x += p.vx * dt;
    p.y += p.vy * dt + (age < 0.7 ? 24 * dt : 0);

    const driftY = t > fadeOutStart ? (t - fadeOutStart) * p.fallRate : 0;
    if (gatherAmt > 0) {
      const pull = 1 - Math.exp(-dt * (1.8 + gatherAmt * 4.4));
      p.x += (p.tx - p.x) * pull;
      p.y += (p.ty + driftY - p.y) * pull;
    }

    const fade = t > fadeOutStart ? Math.max(0, 1 - (t - fadeOutStart) / 2.2) : 1;
    const flicker = 0.72 + 0.28 * Math.sin(now * 5.2 + p.phase);

    ctx.fillStyle = p.color;
    ctx.globalAlpha = fade * flicker;
    ctx.shadowColor = '#ffd485';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.65, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;

  // Dark city skyline silhouette & twin suspension bridges
  ctx.fillStyle = '#04050a';
  ctx.fillRect(0, horizonY - 26, W, 28);
  for (let x = 0; x < W; x += 28) {
    const bh = 18 + Math.sin(x * 0.13) * 26 + (x % 84 === 0 ? 34 : 0);
    ctx.fillRect(x, horizonY - Math.max(12, bh), 22, Math.max(12, bh));
  }

  [0.24, 0.76].forEach((ratio) => {
    const bx = W * ratio;
    ctx.fillRect(bx - 6, horizonY - 82, 12, 82);
    ctx.strokeStyle = 'rgba(255, 200, 130, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, horizonY - 12);
    ctx.quadraticCurveTo(bx, horizonY - 96, W * 0.5, horizonY - 12);
    ctx.stroke();
  });

  // Reflective dark water below horizon
  const water = ctx.createLinearGradient(0, horizonY, 0, H);
  water.addColorStop(0, '#0a0b16');
  water.addColorStop(1, '#020307');
  ctx.fillStyle = water;
  ctx.fillRect(0, horizonY, W, H - horizonY);

  // Calm shimmering water reflections
  for (let i = 0; i < fwReflections.length; i++) {
    const rf = fwReflections[i];
    const rx = W * rf.rxRatio + Math.sin(now * 0.55 + rf.phase) * 8;
    const ry = horizonY + 8 + rf.ryRatio * (H - horizonY - 16);
    const alpha = 0.05 + 0.07 * (0.5 + 0.5 * Math.sin(now * rf.speed + rf.phase));
    ctx.fillStyle = `rgba(255, 212, 145, ${alpha.toFixed(3)})`;
    ctx.fillRect(rx, ry, rf.w, 1.5);
  }
}

/* =================================================================
   World 3 — THE FROZEN LAKE (Aurora + Cabin + Icy Lotus + Snow)
   ================================================================= */
let snowFlakes = [];
let lotuses = [];

function initFrozenLake() {
  snowFlakes = [];
  for (let i = 0; i < 95; i++) {
    snowFlakes.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 0.9 + Math.random() * 2.1,
      speed: 14 + Math.random() * 26,
      drift: Math.random() * Math.PI * 2
    });
  }
  lotuses = [];
  for (let i = 0; i < 12; i++) {
    lotuses.push({
      x: W * (0.1 + (i / 11) * 0.8 + (Math.random() - 0.5) * 0.04),
      y: H * (0.76 + Math.random() * 0.16),
      size: 16 + Math.random() * 14,
      phase: Math.random() * Math.PI * 2
    });
  }
}

function drawFrozenLake(t, dt, now) {
  const horizonY = H * 0.68;

  // Deep arctic night sky
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, '#02060c');
  sky.addColorStop(0.55, '#071622');
  sky.addColorStop(1, '#0c2730');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizonY);

  // Aurora Borealis ribbons
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let b = 0; b < 3; b++) {
    const g = ctx.createLinearGradient(0, horizonY * 0.12, 0, horizonY * 0.72);
    g.addColorStop(0, 'rgba(64, 240, 200, 0)');
    g.addColorStop(0.45, b === 1 ? 'rgba(98, 165, 255, 0.24)' : 'rgba(66, 238, 198, 0.28)');
    g.addColorStop(1, 'rgba(64, 240, 200, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, horizonY * 0.75);
    for (let x = 0; x <= W; x += 28) {
      const y =
        horizonY * (0.28 + b * 0.08) +
        Math.sin(x * 0.0045 + now * 0.45 + b * 1.6) * 34 +
        Math.cos(x * 0.009 - now * 0.3) * 16;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, horizonY * 0.75);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Snowy mountain silhouettes
  ctx.fillStyle = '#071119';
  ctx.beginPath();
  ctx.moveTo(0, horizonY + 2);
  const peaks = [0, 0.14, 0.28, 0.46, 0.62, 0.78, 0.9, 1];
  const heights = [48, 92, 54, 108, 62, 98, 56, 42];
  peaks.forEach((p, idx) => {
    ctx.lineTo(W * p, horizonY - heights[idx]);
  });
  ctx.lineTo(W, horizonY + 2);
  ctx.closePath();
  ctx.fill();

  // Warm-lit distant cabin on shore
  const cx = W * 0.68;
  const cy = horizonY - 4;
  ctx.fillStyle = '#090e14';
  ctx.fillRect(cx - 12, cy - 12, 24, 14);
  ctx.beginPath();
  ctx.moveTo(cx - 15, cy - 12);
  ctx.lineTo(cx, cy - 23);
  ctx.lineTo(cx + 15, cy - 12);
  ctx.closePath();
  ctx.fill();

  const wg = ctx.createRadialGradient(cx, cy - 5, 1, cx, cy - 5, 28);
  wg.addColorStop(0, 'rgba(255, 206, 128, 0.95)');
  wg.addColorStop(0.35, 'rgba(255, 172, 86, 0.28)');
  wg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = wg;
  ctx.beginPath();
  ctx.arc(cx, cy - 5, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd694';
  ctx.fillRect(cx - 3, cy - 7, 6, 5);

  // Frozen dark cracked lake
  const ice = ctx.createLinearGradient(0, horizonY, 0, H);
  ice.addColorStop(0, '#0e2833');
  ice.addColorStop(0.55, '#071520');
  ice.addColorStop(1, '#03090f');
  ctx.fillStyle = ice;
  ctx.fillRect(0, horizonY, W, H - horizonY);

  ctx.strokeStyle = 'rgba(148, 242, 228, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(W * (0.1 + i * 0.16), horizonY + 8);
    ctx.lineTo(W * (0.18 + i * 0.12), H * 0.84);
    ctx.lineTo(W * (0.08 + i * 0.15), H);
    ctx.stroke();
  }

  // Translucent icy lotus blooms
  for (let i = 0; i < lotuses.length; i++) {
    const l = lotuses[i];
    const pulse = 0.85 + 0.15 * Math.sin(now * 1.4 + l.phase);
    const s = l.size * pulse;
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2 + 0.2;
      ctx.fillStyle = 'rgba(126, 245, 220, 0.24)';
      ctx.strokeStyle = 'rgba(210, 255, 246, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(
        l.x + Math.cos(ang) * s * 0.48,
        l.y + Math.sin(ang) * s * 0.22,
        s * 0.5,
        s * 0.2,
        ang,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(235, 255, 250, 0.82)';
    ctx.beginPath();
    ctx.arc(l.x, l.y, s * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Gently rising snowflakes toward the aurora
  for (let i = 0; i < snowFlakes.length; i++) {
    const sf = snowFlakes[i];
    sf.y -= sf.speed * dt;
    sf.x += Math.sin(now * 0.9 + sf.drift) * 14 * dt;
    if (sf.y < -6) {
      sf.y = H + 6;
      sf.x = Math.random() * W;
    }
    ctx.fillStyle = 'rgba(224, 252, 248, 0.72)';
    ctx.beginPath();
    ctx.arc(sf.x, sf.y, sf.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* =================================================================
   Math / Color Utilities
   ================================================================= */
function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const k = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return k * k * (3 - 2 * k);
}

function lerpColor(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return `rgb(${r},${g},${bl})`;
}

/* =================================================================
   Resize & Main Loop
   ================================================================= */
function onResize() {
  const nextW = window.innerWidth;
  const nextH = window.innerHeight;
  const sizeChanged = !initialized || Math.abs(nextW - W) > 2 || Math.abs(nextH - H) > 2;
  W = nextW;
  H = nextH;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  resizeWaves();
  syncTrackScroll();
  if (sizeChanged) {
    initialized = true;
    rebuildTextPoints();
  }
}
window.addEventListener('resize', onResize);

document.fonts?.ready.then(() => {
  syncTrackScroll();
  if (state.currentWorld === 0 && state.worldTime < 1.0) {
    rebuildTextPoints();
  }
});

applyWorldTheme(0);
onResize();

let lastTime = performance.now() * 0.001;
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now() * 0.001;
  const dt = Math.min(now - lastTime, 0.05);
  lastTime = now;

  // Update adaptive music player oscilloscope
  const targetEnergy = state.audioPlaying && !state.audioMuted ? 1 : 0;
  waveEnergy += (targetEnergy - waveEnergy) * (1 - Math.exp(-dt * 6));
  if (player.classList.contains('is-collapsed')) {
    drawWave(miniWaveCtx, miniWaveSize.w, miniWaveSize.h, now, waveEnergy, true);
  } else {
    drawWave(waveCtx, waveSize.w, waveSize.h, now, waveEnergy, false);
  }

  // Smooth crossfade between worlds
  if (state.pendingWorld !== null) {
    state.transitionAlpha = Math.min(1, state.transitionAlpha + dt * 1.9);
    if (state.transitionAlpha >= 1) {
      state.currentWorld = state.pendingWorld;
      state.pendingWorld = null;
      state.worldTime = 0;
      applyWorldTheme(state.currentWorld);
      if (state.currentWorld === 1) initFireworks();
    }
  } else {
    state.transitionAlpha = Math.max(0, state.transitionAlpha - dt * 1.6);
    state.worldTime += dt;
    if (state.autoTour && state.worldTime >= WORLD_DURATION) {
      switchWorld((state.currentWorld + 1) % WORLDS.length);
    }
  }

  // Draw active world
  if (state.currentWorld === 0) drawGarden(state.worldTime, now);
  else if (state.currentWorld === 1) drawFireworks(state.worldTime, dt, now);
  else drawFrozenLake(state.worldTime, dt, now);

  if (state.transitionAlpha > 0.005) {
    ctx.fillStyle = `rgba(4, 5, 8, ${state.transitionAlpha})`;
    ctx.fillRect(0, 0, W, H);
  }
}

frame();
