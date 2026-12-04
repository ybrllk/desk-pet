(async function () {
  const canvas = document.getElementById("pet-canvas");
  const ctx = canvas.getContext("2d");
  const pill = document.getElementById("status-pill");
  const statusBox = document.getElementById("status-box");
  const statusIcon = document.getElementById("status-icon");
  const statusIconCtx = statusIcon.getContext("2d");
  const statusTail = document.getElementById("status-tail");
  const statusTailCtx = statusTail.getContext("2d");
  const statusText = document.getElementById("status-text");

  const boot = await window.collarAPI.getBootstrap();
  let prefs = boot.prefs;
  let theme = boot.theme;
  let snapshot = boot.snapshot;
  let workArea = boot.workArea || { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };

  const PAD_TOP = 60;
  const PAD_BOTTOM = 60;
  const spriteCache = new Map();
  let lastIgnore = true;
  let dragStartScreen = null;
  let dragMoved = false;
  let dragStartedOnEdge = false;
  let lastScreen = null;
  let lastWinBounds = { x: null, y: null, width: null, height: null };
  let lastPillDrawKey = "";
  let lastReportedSleeping = false;
  let clickStreak = 0;
  let lastClickAt = 0;
  let activeBanner = null; // { text, icon, style, until }
  let lastTime = performance.now();
  let animTime = 0;
  let particles = [];

  const STATUS_ICONS = {
    gemini: {
      pal: { ".": null, B: "#4f86f7", C: "#38bdf8", P: "#a855f7", W: "#e0f2fe" },
      grid: [
        ".......BB.......", ".......BB.......", "......BCCB......", "......BWWB......",
        ".....BCCPPB.....", "....BBCPPPPB....", "..BBBCCPPPPBBB..", "BBCCWWWWWWWWPPBB",
        "BBCCWWWWWWWWPPBB", "..BBBCCPPPPBBB..", "....BBCPPPPB....", ".....BCCPPB.....",
        "......BWWB......", "......BPPB......", ".......PP.......", ".......PP.......",
      ],
    },
    claude: {
      pal: { ".": null, C: "#d97757", L: "#f3a688" },
      grid: [
        "......CC..CC....", "..CC..CC..CC....", "..CCC.CC..CC.CC.", "...CC.CC..CC.CC.",
        "....CCCCCCCCCC..", ".CCCCCCCCCLLCC..", "CCCCCCCLLLLLCCCC", "...CCCCLLLLCC...",
        "...CCCCLLLLCC...", "CCCCCCCLLLLLCCCC", "..CCLLCCCCCCCCC.", "..CCCCCCCCCC....",
        ".CC.CC..CC.CC...", ".CC.CC..CC..CCC.", "....CC..CC..CC..", "....CC..CC......",
      ],
    },
    silent: {
      pal: { ".": null, M: "#94a3b8", L: "#cbd5e1", K: "#64748b", R: "#f87171" },
      grid: [
        ".......MM.....RR", "......MMMM...RRR", ".....MMLLMM.RRR.", "....MMLLMM.RRR..",
        "....MMLLMMRRR...", "....MMMMMRRR....", "...MMMMMRRR.....", "...MMMMRRRMM....",
        "..MMMRRRMMMMM...", "..MMRRRMMMMMMM..", "..RRRRKKKKKKKK..", ".RRR....MMMM....",
        "RRR......MM.....", "RR..............", "................", "................",
      ],
    },
    sun: {
      pal: { ".": null, Y: "#facc15", O: "#fb923c", W: "#fef08a" },
      grid: [
        ".......YY.......", ".......YY.......", "..O....YY....O..", "...O..YYYY..O...",
        ".....YYYYYY.....", "....YYWWWWYY....", "....YWWWWWWY....", "YYYYYWWWWWWYYYYY",
        "YYYYYWWWWWWYYYYY", "....YWWWWWWY....", "....YYWWWWYY....", ".....YYYYYY.....",
        "...O..YYYY..O...", "..O....YY....O..", ".......YY.......", ".......YY.......",
      ],
    },
    water: {
      pal: { ".": null, B: "#0284c7", C: "#38bdf8", W: "#e0f2fe" },
      grid: [
        ".......BB.......", "......BBBB......", "......BCCB......", ".....BCCCCB.....",
        ".....BCWWCB.....", "....BCCWWCCB....", "...BCCCWWCCCB...", "...BCCCCCCCCB...",
        "..BCCCCCCCCCCB..", "..BCCCCCCCCCCB..", "..BCCCCCCCCCCB..", "...BCCCCCCCCB...",
        "....BCCCCCCB....", ".....BBBBBB.....", "................", "................",
      ],
    },
    heart: {
      pal: { ".": null, P: "#f472b6", L: "#fbcfe8", R: "#db2777" },
      grid: [
        "................", "................", "...RRR....RRR...", "..RPPPR..RPPPR..",
        ".RPLLPPRRPPPPPR.", ".RPLPPPPPPPPPPR.", ".RPPPPPPPPPPPPR.", "..RPPPPPPPPPPPR.",
        "...RPPPPPPPPPR..", "....RPPPPPPPR...", ".....RPPPPPR....", "......RPPPR.....",
        ".......RPR......", "........R.......", "................", "................",
      ],
    },
    spark: {
      pal: { ".": null, L: "#ccf735", Y: "#e8ff80" },
      grid: [
        ".......LL.......", ".......LL.......", "......LYYL......", ".....LLYYLL.....",
        "....LLYYYYLL....", "...LLYYYYYYLL...", "LLLLYYYYYYYYLLLL", "LLLLYYYYYYYYLLLL",
        "...LLYYYYYYLL...", "....LLYYYYLL....", ".....LLYYLL.....", "......LYYL......",
        ".......LL.......", ".......LL.......", "................", "................",
      ],
    },
    custom: {
      pal: { ".": null, L: "#ccf735", Y: "#e8ff80" },
      grid: [
        "................", "................", "..LL............", "..LLL...........",
        "...LLL..........", "....LLL.........", ".....LLL........", "....LLL.........",
        "...LLL..........", "..LLL...........", "..LL............", ".......YYYYYY...",
        ".......LLLLLL...", "................", "................", "................",
      ],
    },
  };

  function drawPixelStatusGraphics(iconKey, borderColor) {
    const key = `${iconKey}:${borderColor}`;
    if (key === lastPillDrawKey) return;
    lastPillDrawKey = key;

    const spec = STATUS_ICONS[iconKey] || STATUS_ICONS.custom;
    statusIconCtx.clearRect(0, 0, 16, 16);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const col = spec.pal[spec.grid[y][x]];
        if (!col) continue;
        statusIconCtx.fillStyle = col;
        statusIconCtx.fillRect(x, y, 1, 1);
      }
    }

    statusTailCtx.clearRect(0, 0, 12, 6);
    statusTailCtx.fillStyle = borderColor;
    statusTailCtx.fillRect(0, 0, 12, 2);
    statusTailCtx.fillRect(2, 2, 8, 2);
    statusTailCtx.fillRect(4, 4, 4, 2);
    statusTailCtx.fillStyle = "#14161f";
    statusTailCtx.fillRect(2, 0, 8, 2);
    statusTailCtx.fillRect(4, 2, 4, 2);
  }

  function showBanner(text, icon = "spark", style = "", durationMs = 4200) {
    if (!text) return;
    activeBanner = {
      text,
      icon,
      style,
      until: performance.now() + durationMs,
    };
  }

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
    borderClingEnabled: prefs.borderClingEnabled !== false,
    x: prefs.lastPosition ? prefs.lastPosition.x : workArea.width - initSize - 80,
    y: prefs.lastPosition ? prefs.lastPosition.y : workArea.height - initSize + (prefs.bottomOffset ?? 6),
  });

  function syncWindowPosition(physX, physY) {
    const size = canvas.width;
    const winW = Math.max(300, size + 124);
    const winH = size + PAD_TOP + PAD_BOTTOM;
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
    for (let i = 0; i < 5; i++) {
      particles.push({
        x: size * (0.28 + Math.random() * 0.44),
        y: size * 0.28,
        vy: -0.9 - Math.random() * 0.55,
        vx: (Math.random() - 0.5) * 0.8,
        life: 1.0,
        color: i % 2 === 0 ? "#ccf735" : "#f48fb1",
      });
    }
  }

  function resolveVisualState(physState) {
    if (physState.dragging) return "drag";
    if (physState.clingingEdge) return physState.clingingEdge === "top" ? "hang-top" : "hang-side";
    if (!physState.onFloor) return "falling";
    if (snapshot.isManualPreview) return snapshot.state;
    if (snapshot.dnd) return snapshot.miniMode ? "mini" : "sleep";
    if (snapshot.isAgentBusy) return snapshot.state;
    if (snapshot.miniMode) return "mini";
    if (snapshot.state === "happy") return "happy";
    return physState.locomotion || "idle";
  }

  function updateStatusPill(visualState, physState, now) {
    if (activeBanner && now >= activeBanner.until) {
      activeBanner = null;
    }

    const showAgent =
      prefs.statusPillEnabled &&
      ((snapshot.activeAgent && snapshot.state !== "idle") || snapshot.isManualPreview || snapshot.dnd);

    const showBannerNow = prefs.statusPillEnabled && Boolean(activeBanner) && !snapshot.dnd;

    if (!showAgent && !showBannerNow) {
      pill.classList.remove("visible");
      return;
    }

    // Place chat box below Collar when hanging from top screen border so it never clips
    const isTopHang = physState.clingingEdge === "top" || visualState === "hang-top";
    pill.classList.toggle("below", isTopHang);

    statusBox.className = "";
    let iconKey = "custom";
    let borderColor = "#ccf735";

    if (showAgent && (snapshot.dnd || snapshot.isAgentBusy || snapshot.isManualPreview)) {
      const agentLabel = snapshot.dnd
        ? prefs.petName
        : snapshot.activeAgent === "claude-code"
          ? "Claude"
          : snapshot.activeAgent === "antigravity"
            ? "Antigravity"
            : snapshot.activeAgent === "preview"
              ? prefs.petName
              : snapshot.activeAgent || prefs.petName;

      statusText.textContent = snapshot.detail
        ? `${agentLabel} · ${snapshot.detail}`
        : `${agentLabel} · ${visualState}`;

      if (snapshot.dnd) {
        iconKey = "silent";
        statusBox.classList.add("dnd");
        borderColor = "#64748b";
      } else if (snapshot.activeAgent === "antigravity" || snapshot.activeAgent === "gemini") {
        iconKey = "gemini";
      } else if (snapshot.activeAgent === "claude-code" || snapshot.activeAgent === "claude") {
        iconKey = "claude";
      }

      if (!snapshot.dnd && visualState === "error") {
        statusBox.classList.add("error");
        borderColor = "#f87171";
      } else if (!snapshot.dnd && visualState === "alert") {
        statusBox.classList.add("alert");
        borderColor = "#facc15";
      }
    } else if (showBannerNow) {
      statusText.textContent = activeBanner.text;
      iconKey = activeBanner.icon || "spark";
      if (activeBanner.style === "water") {
        statusBox.classList.add("water");
        borderColor = "#38bdf8";
      } else if (activeBanner.style === "warm") {
        statusBox.classList.add("warm");
        borderColor = "#facc15";
      } else if (activeBanner.style === "dnd") {
        statusBox.classList.add("dnd");
        borderColor = "#64748b";
      }
    } else {
      // Agent happy completion pill fallback
      statusText.textContent = `${prefs.petName} · ${snapshot.detail || "Good job!"}`;
      iconKey = "heart";
    }

    drawPixelStatusGraphics(iconKey, borderColor);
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
      const flipRetro =
        (state === "walk" && physState.facing < 0) ||
        (state === "hang-side" && physState.clingingEdge === "left");
      ctx.save();
      if (flipRetro) {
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
      case "hang-sway":
        rot = Math.sin(tSec * 2.6) * 0.045;
        break;
      case "wobble":
        rot = Math.sin(tSec * 16) * 0.08;
        break;
      case "hop-hearts":
        dy = -Math.abs(Math.sin(tSec * 7.5)) * 7;
        break;
      case "eat-crunch":
        dy = Math.sin(tSec * 14) * 1.6;
        sy = 1 + Math.sin(tSec * 14) * 0.016;
        break;
      case "stretch-arch":
        sx = 1 + 0.025 * Math.sin(tSec * 2.4);
        sy = 1 - 0.015 * Math.sin(tSec * 2.4);
        break;
      case "belly-wiggle":
        rot = Math.sin(tSec * 9) * 0.06;
        dy = -Math.abs(Math.sin(tSec * 6)) * 3;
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

    const flipX =
      (state === "walk" && spec.facesRight && physState.facing < 0) ||
      (state === "hang-side" && physState.clingingEdge === "left");

    ctx.save();
    ctx.imageSmoothingEnabled = !(theme?.pixelated !== false);
    if (state === "hang-top") {
      ctx.translate(size / 2 + dx, dy);
      if (rot) ctx.rotate(rot);
      ctx.scale(flipX ? -sx : sx, sy);
      ctx.drawImage(img, -size / 2, 0, size, size);
    } else {
      ctx.translate(size / 2 + dx, size + dy);
      if (rot) ctx.rotate(rot);
      ctx.scale(flipX ? -sx : sx, sy);
      ctx.drawImage(img, -size / 2, -size, size, size);
    }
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
    dragStartedOnEdge = Boolean(physics.clingingEdge);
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
      if (dragStartedOnEdge) {
        // Clicking Collar while hanging on a border gently drops it back to the taskbar
        physics.dropFromTop();
      } else {
        const now = performance.now();
        clickStreak = now - lastClickAt < 1200 ? clickStreak + 1 : 1;
        lastClickAt = now;
        if (clickStreak >= 3) {
          clickStreak = 0;
          physics.triggerPose("belly-rub", 3400);
          spawnHearts();
          showBanner("Purrrr~ belly rubs!", "heart", "", 3200);
        } else {
          physics.triggerPetReaction(2400);
          spawnHearts();
        }
      }
    } else if (physics.clingingEdge) {
      const edgeMsg =
        physics.clingingEdge === "top"
          ? "Hanging out up here!"
          : `Peeking from the ${physics.clingingEdge} edge!`;
      showBanner(edgeMsg, "spark", "", 2800);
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

  function handleDockAction(action, targetCenterX) {
    const size = currentPetSize();
    const targetX = Math.round(targetCenterX - size / 2);

    if (action === "toggle-sleep") {
      if (physics.sleepingInBed) {
        physics.wakeFromBed(3200);
        showBanner("Yaaawn~ Good morning!", "sun", "warm", 3600);
      } else {
        showBanner("Heading to my bed...", "spark", "", 2200);
        physics.walkTo(targetX, () => {
          physics.sleepInBed();
          showBanner("Cozy nap time... zZz", "silent", "dnd", 3500);
        });
      }
    } else if (action === "feed") {
      physics.walkTo(targetX, () => {
        physics.triggerPose("eat", 4000);
        spawnHearts();
        showBanner("Nom nom! Best kibble ever!", "heart", "", 4000);
      });
    } else if (action === "water") {
      physics.walkTo(targetX, () => {
        physics.triggerPose("drink", 4000);
        showBanner("Refreshing! Stay hydrated too!", "water", "water", 4000);
      });
    }
  }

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
    physics.setBorderClingEnabled(prefs.borderClingEnabled !== false);
    syncCanvasSize();
  });

  window.collarAPI.onDisplayMetrics((wa) => {
    workArea = wa;
    physics.updateBounds({ x: 0, y: 0, width: wa.width, height: wa.height });
  });

  window.collarAPI.onPetCommand((cmd) => {
    if (!cmd) return;
    if (cmd.type === "drop") {
      physics.dropFromTop();
    } else if (cmd.type === "pet") {
      physics.triggerPetReaction(2600);
      spawnHearts();
    } else if (cmd.type === "hang" && cmd.edge) {
      physics.snapToEdge(cmd.edge);
      showBanner(
        cmd.edge === "top" ? "Hanging out up here!" : `Peeking from the ${cmd.edge} edge!`,
        "spark",
        "",
        3000
      );
    } else if (cmd.type === "pose" && cmd.pose) {
      physics.triggerPose(cmd.pose, cmd.durationMs || 3600);
      if (cmd.pose === "belly-rub" || cmd.pose === "happy") spawnHearts();
      if (cmd.text) showBanner(cmd.text, cmd.icon || "spark", cmd.style || "", cmd.durationMs || 3600);
    } else if (cmd.type === "dock-action") {
      handleDockAction(cmd.action, cmd.targetCenterX ?? 60);
    }
  });

  window.collarAPI.onGreeting((g) => {
    if (!g) return;
    showBanner(g.text, g.icon || "spark", g.style || "", g.durationMs || 4800);
    if (g.pose && !snapshot.isAgentBusy && !snapshot.dnd && !physics.sleepingInBed && !physics.clingingEdge) {
      physics.triggerPose(g.pose, 2800);
      if (g.pose === "happy") spawnHearts();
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

    if (physState.sleepingInBed !== lastReportedSleeping) {
      lastReportedSleeping = physState.sleepingInBed;
      window.collarAPI.reportSleepingInBed(lastReportedSleeping);
    }

    const visualState = resolveVisualState(physState);
    syncWindowPosition(physState.x, physState.y);

    renderSpriteFrame(visualState, physState, animTime);
    updateStatusPill(visualState, physState, now);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
