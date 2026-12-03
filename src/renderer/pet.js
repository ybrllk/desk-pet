(async function () {
  const anchor = document.getElementById("pet-anchor");
  const canvas = document.getElementById("pet-canvas");
  const ctx = canvas.getContext("2d");
  const pill = document.getElementById("status-pill");
  const statusDot = document.getElementById("status-dot");
  const statusText = document.getElementById("status-text");

  const boot = await window.collarAPI.getBootstrap();
  let prefs = boot.prefs;
  let theme = boot.theme;
  let snapshot = boot.snapshot;
  let workArea = boot.workArea || { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };

  const PAD_TOP = 52;
  const spriteCache = new Map();
  let lastIgnore = true;
  let dragStartScreen = null;
  let dragMoved = false;
  let lastScreen = null;
  let lastWinBounds = { x: null, y: null, width: null, height: null };
  let lastTime = performance.now();
  let animTime = 0;
  let particles = [];

  function currentPetSize() {
    const base = snapshot.miniMode && !snapshot.isAgentBusy
      ? (theme?.miniSize || 124)
      : (theme?.defaultSize || 168);
    return Math.round(base * (prefs.scale || 1.0));
  }

  const initSize = currentPetSize();
  const physics = new window.RoamerPhysics({
    bounds: { x: 0, y: 0, width: workArea.width, height: workArea.height },
    petSize: initSize,
    bottomOffset: prefs.bottomOffset ?? 6,
    sleepAfterMs: (prefs.sleepAfterMinutes ?? 5) * 60 * 1000,
    roamingEnabled: prefs.roamingEnabled !== false,
    x: prefs.lastPosition ? prefs.lastPosition.x : workArea.width - initSize - 80,
    y: prefs.lastPosition ? prefs.lastPosition.y : workArea.height - initSize + (prefs.bottomOffset ?? 6),
  });

  function syncWindowPosition(physX, physY) {
    const size = canvas.width;
    const winW = Math.max(264, size + 96);
    const winH = size + PAD_TOP;
    const winX = Math.round(workArea.x + physX - (winW - size) / 2);
    const winY = Math.round(workArea.y + physY - PAD_TOP);

    if (
      winX !== lastWinBounds.x ||
      winY !== lastWinBounds.y ||
      winW !== lastWinBounds.width ||
      winH !== lastWinBounds.height
    ) {
      lastWinBounds = { x: winX, y: winY, width: winW, height: winH };
      window.collarAPI.setPetBounds(lastWinBounds);
    }
  }

  function preloadThemeSprites(t) {
    if (!t || t.renderMode !== "sprites") return;
    for (const spec of Object.values(t.states || {})) {
      for (const frame of spec.frames || []) {
        if (!frame.url || spriteCache.has(frame.url)) continue;
        const img = new Image();
        img.src = frame.url;
        spriteCache.set(frame.url, img);
      }
    }
  }

  function syncCanvasSize() {
    const size = currentPetSize();
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size;
      canvas.height = size;
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
      physics.setPetSize(size);
    }
  }

  function spawnHearts() {
    const size = currentPetSize();
    for (let i = 0; i < 4; i++) {
      particles.push({
        x: size * (0.3 + Math.random() * 0.4),
        y: size * 0.28,
        vy: -0.9 - Math.random() * 0.5,
        vx: (Math.random() - 0.5) * 0.7,
        life: 1.0,
        color: i % 2 === 0 ? "#ccf735" : "#f48fb1",
        kind: "heart",
      });
    }
  }

  function resolveVisualState(physState) {
    // User dragging or mid-air falling always overrides visual pose immediately
    if (physState.dragging) return "drag";
    if (!physState.onFloor) return "falling";

    // Manual Settings preview overrides everything on floor
    if (snapshot.isManualPreview) return snapshot.state;

    // Do Not Disturb
    if (snapshot.dnd) return snapshot.miniMode ? "mini" : "sleep";

    // Active AI agent state takes priority over idle roaming
    if (snapshot.isAgentBusy) return snapshot.state;

    // Mini edge-peek mode when idle
    if (snapshot.miniMode) return "mini";

    // Agent completion celebration ("happy")
    if (snapshot.state === "happy") return "happy";

    // Otherwise, Smart Taskbar Roamer controls idle / walk / grooming / sleep / pet-happy
    return physState.locomotion || "idle";
  }

  function updateStatusPill(visualState) {
    const show =
      prefs.statusPillEnabled &&
      ((snapshot.activeAgent && snapshot.state !== "idle") || snapshot.isManualPreview || snapshot.dnd);

    if (!show) {
      pill.classList.remove("visible");
      return;
    }

    const agentLabel =
      snapshot.activeAgent === "claude-code"
        ? "Claude Code"
        : snapshot.activeAgent === "antigravity"
          ? "Antigravity"
          : snapshot.activeAgent === "preview"
            ? prefs.petName
            : snapshot.activeAgent || prefs.petName;

    statusText.textContent = snapshot.detail
      ? `${agentLabel} · ${snapshot.detail}`
      : `${agentLabel} · ${visualState}`;

    statusDot.className = "";
    if (visualState === "error") statusDot.classList.add("error");
    else if (visualState === "alert") statusDot.classList.add("alert");

    pill.classList.add("visible");
  }

  function drawMicroEffects(state, size, tSec) {
    particles = particles.filter((p) => p.life > 0);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.022;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      const s = Math.max(2, Math.round(size / 56));
      const hx = Math.round(p.x);
      const hy = Math.round(p.y);
      ctx.fillRect(hx - 2 * s, hy, s, s);
      ctx.fillRect(hx + s, hy, s, s);
      ctx.fillRect(hx - 2 * s, hy + s, 4 * s, s);
      ctx.fillRect(hx - s, hy + 2 * s, 2 * s, s);
      ctx.restore();
    }

    if (state === "typing") {
      const glow = 0.08 + 0.06 * Math.sin(tSec * 9);
      ctx.save();
      ctx.fillStyle = `rgba(125, 211, 252, ${glow})`;
      ctx.beginPath();
      ctx.arc(size * 0.65, size * 0.68, size * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function renderSpriteFrame(state, physState, tSec) {
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);

    if (theme && theme.renderMode === "procedural-32" && window.drawRetroCat) {
      const tick = Math.floor(tSec * (theme.states?.[state]?.fps || 5));
      ctx.save();
      if (state === "walk" && physState.facing < 0) {
        ctx.translate(size, 0);
        ctx.scale(-1, 1);
      }
      window.drawRetroCat(ctx, size, state, tick, theme.palette);
      ctx.restore();
      drawMicroEffects(state, size, tSec);
      return;
    }

    const spec = theme?.states?.[state] || theme?.states?.idle;
    const frames = spec?.frames || [];
    if (frames.length === 0) return;

    const fps = spec.fps || 4;
    const frameIdx = Math.floor(tSec * fps) % frames.length;
    const img = spriteCache.get(frames[frameIdx].url);
    if (!img || !img.complete || img.naturalWidth === 0) return;

    let sx = 1;
    let sy = 1;
    let dx = 0;
    let dy = 0;
    let rot = 0;

    switch (spec.microAnim) {
      case "breathe":
      case "peek-breathe":
        sy = 1 + 0.018 * Math.sin(tSec * 2.8);
        sx = 1 - 0.01 * Math.sin(tSec * 2.8);
        break;
      case "sleep-breathe":
        sy = 1 + 0.025 * Math.sin(tSec * 1.6);
        sx = 1 - 0.012 * Math.sin(tSec * 1.6);
        break;
      case "stride":
        dy = -Math.abs(Math.sin(tSec * 10)) * 3.5;
        break;
      case "sway":
        rot = Math.max(-0.18, Math.min(0.18, -physState.vx * 0.018)) + Math.sin(tSec * 5) * 0.04;
        break;
      case "wobble":
        rot = Math.sin(tSec * 16) * 0.08;
        break;
      case "hop-hearts":
        dy = -Math.abs(Math.sin(tSec * 7.5)) * 7;
        break;
      case "type-tap":
        dy = Math.sin(tSec * 22) * 1.2;
        sy = 1 + Math.sin(tSec * 22) * 0.012;
        break;
      case "juggle-pulse":
        dy = Math.sin(tSec * 6) * 2.5;
        break;
      case "alert-bounce":
        dy = -Math.abs(Math.sin(tSec * 8)) * 6;
        break;
      case "shake":
        dx = Math.sin(tSec * 36) * 2.5;
        break;
      case "gentle-bob":
      case "think-dots":
        sy = 1 + 0.015 * Math.sin(tSec * 3.2);
        break;
    }

    const flipX = state === "walk" && spec.facesRight && physState.facing < 0;

    ctx.save();
    ctx.imageSmoothingEnabled = !(theme?.pixelated !== false);
    ctx.translate(size / 2 + dx, size + dy);
    if (rot) ctx.rotate(rot);
    ctx.scale(flipX ? -sx : sx, sy);
    ctx.drawImage(img, -size / 2, -size, size, size);
    ctx.restore();

    drawMicroEffects(state, size, tSec);
  }

  function setClickThrough(ignore) {
    if (ignore === lastIgnore) return;
    lastIgnore = ignore;
    window.collarAPI.setIgnoreMouseEvents(ignore, true);
  }

  // Hit-test mouse position against pet canvas alpha channel for crisp click-through
  window.addEventListener("mousemove", (e) => {
    if (physics.dragging) return;

    const rect = canvas.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;

    if (!inside) {
      setClickThrough(true);
      return;
    }

    const lx = Math.floor(e.clientX - rect.left);
    const ly = Math.floor(e.clientY - rect.top);
    try {
      const sample = ctx.getImageData(Math.max(0, lx - 3), Math.max(0, ly - 3), 7, 7).data;
      let hit = false;
      for (let i = 3; i < sample.length; i += 4) {
        if (sample[i] > 18) {
          hit = true;
          break;
        }
      }
      setClickThrough(!hit);
    } catch {
      setClickThrough(false);
    }
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    dragStartScreen = { x: e.screenX, y: e.screenY };
    lastScreen = { x: e.screenX, y: e.screenY };
    dragMoved = false;
    physics.startDrag();
    canvas.classList.add("dragging");
    setClickThrough(false);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!physics.dragging || !lastScreen) return;
    const dx = e.screenX - lastScreen.x;
    const dy = e.screenY - lastScreen.y;
    if (Math.hypot(e.screenX - dragStartScreen.x, e.screenY - dragStartScreen.y) > 4) {
      dragMoved = true;
    }
    physics.moveDrag(physics.x + dx, physics.y + dy, dx, dy);
    lastScreen = { x: e.screenX, y: e.screenY };
  });

  function finishDrag(e) {
    if (!physics.dragging) return;
    if (e && e.pointerId !== undefined && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    physics.endDrag();
    canvas.classList.remove("dragging");
    if (!dragMoved) {
      physics.triggerPetReaction(2400);
      spawnHearts();
    }
    window.collarAPI.savePosition({ x: physics.x, y: physics.y });
  }

  canvas.addEventListener("pointerup", finishDrag);
  canvas.addEventListener("pointercancel", finishDrag);

  canvas.addEventListener("dblclick", () => {
    window.collarAPI.toggleMiniMode();
  });

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    window.collarAPI.openContextMenu();
  });

  // Subscribe to live IPC updates from main process
  window.collarAPI.onSnapshot((next) => {
    const prev = snapshot;
    snapshot = next;
    syncCanvasSize();
    if (prev.state !== "happy" && next.state === "happy") {
      spawnHearts();
    }
  });

  window.collarAPI.onPrefsChanged((payload) => {
    prefs = payload.prefs;
    theme = payload.theme;
    preloadThemeSprites(theme);
    physics.bottomOffset = prefs.bottomOffset ?? 6;
    physics.sleepAfterMs = (prefs.sleepAfterMinutes ?? 5) * 60 * 1000;
    physics.setRoamingEnabled(prefs.roamingEnabled !== false);
    syncCanvasSize();
  });

  window.collarAPI.onDisplayMetrics((wa) => {
    workArea = wa;
    physics.updateBounds({ x: 0, y: 0, width: wa.width, height: wa.height });
  });

  window.collarAPI.onPetCommand((cmd) => {
    if (cmd.type === "drop") physics.dropFromTop();
    if (cmd.type === "pet") {
      physics.triggerPetReaction(2600);
      spawnHearts();
    }
  });

  preloadThemeSprites(theme);
  syncCanvasSize();

  function frame(now) {
    const dt = now - lastTime;
    lastTime = now;
    animTime += dt / 1000;

    const physState = physics.step(dt, {
      isAgentBusy: snapshot.isAgentBusy || snapshot.isManualPreview,
      miniMode: snapshot.miniMode,
      dnd: snapshot.dnd,
    });

    const visualState = resolveVisualState(physState);
    syncWindowPosition(physState.x, physState.y);

    renderSpriteFrame(visualState, physState, animTime);
    updateStatusPill(visualState);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
