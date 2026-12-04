/**
 * 32x32 pixel-exact procedural renderer for the pluggable "retro-pixel" bonus theme.
 * Supports all 21 states (12 original + mini + 8 v2 states) using Draft 1's exact sampled palette.
 */
(function () {
  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function drawRetroCat(ctx, size, state, tick, palette) {
    const C = {
      K: palette?.outline || "#0a0a0d",
      B: palette?.fur || "#201f27",
      H: palette?.furHighlight || "#32313d",
      E: palette?.innerEar || "#483f48",
      G: palette?.eye || "#d1e094",
      W: "#ffffff",
      N: palette?.nose || "#545560",
      P: palette?.tongue || "#f48fb1",
      S: palette?.collarSage || "#98a570",
      L: palette?.collarLime || "#ccf735",
      Y: palette?.collarLimeHi || "#e8ff80",
      LAP: "#64748b",
      SCR: "#7dd3fc",
      Z: "#e2e8f0",
      RED: "#f87171",
      BOX: "#b8865b",
      BOX_HI: "#d4a373",
      KIB: "#7c4a21",
    };

    ctx.save();
    ctx.scale(size / 32, size / 32);

    const drawHead = (ox, oy, opts = {}) => {
      const { blink = false, blep = false, closed = false, squint = false, flatEars = false, yawn = false } = opts;
      if (flatEars) {
        px(ctx, ox, oy + 3, 4, 2, C.K);
        px(ctx, ox + 12, oy + 3, 4, 2, C.K);
        px(ctx, ox + 1, oy + 4, 2, 1, C.E);
        px(ctx, ox + 13, oy + 4, 2, 1, C.E);
      } else {
        px(ctx, ox + 2, oy, 2, 1, C.K);
        px(ctx, ox + 12, oy, 2, 1, C.K);
        px(ctx, ox + 1, oy + 1, 4, 4, C.K);
        px(ctx, ox + 11, oy + 1, 4, 4, C.K);
        px(ctx, ox + 2, oy + 1, 2, 3, C.E);
        px(ctx, ox + 12, oy + 1, 2, 3, C.E);
        px(ctx, ox + 3, oy + 2, 1, 2, C.B);
        px(ctx, ox + 12, oy + 2, 1, 2, C.B);
      }

      px(ctx, ox + 2, oy + 4, 12, 9, C.K);
      px(ctx, ox + 1, oy + 5, 14, 7, C.K);
      px(ctx, ox + 2, oy + 5, 12, 7, C.B);
      px(ctx, ox + 3, oy + 4, 10, 8, C.B);
      px(ctx, ox + 6, oy + 5, 4, 1, C.H);

      if (closed || blink) {
        px(ctx, ox + 3, oy + 8, 3, 1, C.K);
        px(ctx, ox + 10, oy + 8, 3, 1, C.K);
      } else if (squint) {
        px(ctx, ox + 3, oy + 8, 3, 1, C.G);
        px(ctx, ox + 4, oy + 8, 1, 1, C.K);
        px(ctx, ox + 10, oy + 8, 3, 1, C.G);
        px(ctx, ox + 11, oy + 8, 1, 1, C.K);
      } else {
        px(ctx, ox + 3, oy + 7, 3, 3, C.G);
        px(ctx, ox + 4, oy + 7, 2, 2, C.K);
        px(ctx, ox + 4, oy + 7, 1, 1, C.W);
        px(ctx, ox + 10, oy + 7, 3, 3, C.G);
        px(ctx, ox + 10, oy + 7, 2, 2, C.K);
        px(ctx, ox + 10, oy + 7, 1, 1, C.W);
      }

      px(ctx, ox + 7, oy + 9, 2, 1, C.N);
      if (yawn) {
        px(ctx, ox + 6, oy + 10, 4, 3, C.P);
      } else {
        px(ctx, ox + 6, oy + 10, 4, 1, C.K);
        if (blep) px(ctx, ox + 7, oy + 11, 2, 2, C.P);
      }
    };

    const drawCollar = (ox, oy) => {
      px(ctx, ox + 3, oy, 10, 3, C.K);
      px(ctx, ox + 4, oy + 1, 8, 1, C.S);
      px(ctx, ox + 4, oy, 8, 1, C.L);
      px(ctx, ox + 7, oy, 2, 3, C.L);
      px(ctx, ox + 7, oy, 2, 1, C.Y);
    };

    if (state === "hang-top") {
      // Gripping top edge with dangling paws & tail
      px(ctx, 8, 0, 4, 5, C.K); px(ctx, 9, 1, 2, 3, C.B);
      px(ctx, 20, 0, 4, 5, C.K); px(ctx, 21, 1, 2, 3, C.B);
      px(ctx, 10, 15, 12, 11, C.K); px(ctx, 11, 16, 10, 9, C.B);
      px(ctx, 15, 25, 3, 6, C.K); px(ctx, 16, 26, 1, 4, C.B);
      drawHead(8, 3);
      drawCollar(8, 15);
      ctx.restore();
      return;
    }

    if (state === "hang-side") {
      // Peeking from right border with paws hooked over right edge
      px(ctx, 20, 16, 12, 10, C.K); px(ctx, 21, 17, 10, 8, C.B);
      drawHead(15, 6);
      drawCollar(16, 18);
      px(ctx, 27, 13, 5, 4, C.K); px(ctx, 28, 14, 4, 2, C.B);
      px(ctx, 27, 20, 5, 4, C.K); px(ctx, 28, 21, 4, 2, C.B);
      ctx.restore();
      return;
    }

    if (state === "mini") {
      const peek = tick % 10 < 5 ? 0 : 1;
      drawHead(8, 20 + peek);
      px(ctx, 7, 29, 4, 3, C.K); px(ctx, 8, 30, 2, 2, C.B);
      px(ctx, 21, 29, 4, 3, C.K); px(ctx, 22, 30, 2, 2, C.B);
      ctx.restore();
      return;
    }

    if (state === "sleep") {
      const b = tick % 8 < 4 ? 0 : 1;
      px(ctx, 5, 19 + b, 22, 9 - b, C.K);
      px(ctx, 6, 20 + b, 20, 7 - b, C.B);
      px(ctx, 18, 25, 8, 3, C.K);
      px(ctx, 19, 26, 6, 1, C.B);
      drawHead(4, 13 + b, { closed: true });
      drawCollar(4, 25);
      const zy = tick % 6;
      px(ctx, 22, 10 - Math.floor(zy / 2), 3, 1, C.Z);
      px(ctx, 23, 11 - Math.floor(zy / 2), 1, 1, C.Z);
      px(ctx, 22, 12 - Math.floor(zy / 2), 3, 1, C.Z);
      ctx.restore();
      return;
    }

    if (state === "loaf") {
      const b = tick % 8 < 4 ? 0 : 1;
      px(ctx, 4, 17 + b, 22, 11 - b, C.K);
      px(ctx, 5, 18 + b, 20, 9 - b, C.B);
      drawHead(10, 9 + b, { squint: true });
      drawCollar(10, 21 + b);
      ctx.restore();
      return;
    }

    if (state === "box-sit") {
      drawHead(8, 5);
      drawCollar(8, 17);
      px(ctx, 5, 17, 22, 12, C.K);
      px(ctx, 6, 18, 20, 10, C.BOX);
      px(ctx, 4, 16, 24, 3, C.K);
      px(ctx, 5, 17, 22, 1, C.BOX_HI);
      px(ctx, 9, 15, 4, 3, C.K); px(ctx, 10, 16, 2, 1, C.B);
      px(ctx, 19, 15, 4, 3, C.K); px(ctx, 20, 16, 2, 1, C.B);
      ctx.restore();
      return;
    }

    if (state === "belly-rub") {
      const w = tick % 4 < 2 ? 0 : 1;
      px(ctx, 6, 18, 20, 10, C.K);
      px(ctx, 7, 19, 18, 8, C.B);
      // Four waving paws with pink pads
      px(ctx, 7, 14 + w, 4, 4, C.K); px(ctx, 8, 15 + w, 2, 2, C.P);
      px(ctx, 13, 15 - w, 4, 4, C.K); px(ctx, 14, 16 - w, 2, 2, C.P);
      drawHead(14, 10, { closed: true, blep: true });
      drawCollar(14, 21);
      ctx.restore();
      return;
    }

    if (state === "stretch") {
      px(ctx, 4, 15, 10, 12, C.K); px(ctx, 5, 16, 8, 10, C.B);
      px(ctx, 12, 20, 14, 7, C.K); px(ctx, 13, 21, 12, 5, C.B);
      px(ctx, 22, 25, 7, 3, C.K); // stretched front paws
      drawHead(14, 13, { closed: true, yawn: true });
      drawCollar(14, 24);
      ctx.restore();
      return;
    }

    const bob = tick % 6 < 3 ? 0 : 1;
    const blink = state === "idle" && tick % 24 === 22;

    // Tail
    const wag = tick % 6 < 3 ? 0 : 1;
    px(ctx, 22, 20 - wag, 4, 7 + wag, C.K);
    px(ctx, 23, 21 - wag, 2, 5 + wag, C.B);
    px(ctx, 24 + wag, 17 - wag, 3, 4, C.K);
    px(ctx, 25 + wag, 18 - wag, 1, 2, C.B);

    // Body
    px(ctx, 9, 17, 14, 11, C.K);
    px(ctx, 10, 18, 12, 9, C.B);

    if (state === "eat" || state === "drink") {
      px(ctx, 17, 24, 10, 5, C.K);
      px(ctx, 18, 25, 8, 3, C.Z);
      px(ctx, 19, 24, 6, 2, state === "eat" ? C.KIB : C.SCR);
      drawHead(10, 10 + (tick % 2), { closed: state === "eat", blep: state === "drink" });
      drawCollar(10, 21);
      ctx.restore();
      return;
    }

    if (state === "walk") {
      const step = tick % 4 < 2 ? 1 : -1;
      px(ctx, 9 + step, 26, 4, 3, C.K);
      px(ctx, 19 - step, 26, 4, 3, C.K);
    } else if (state === "typing") {
      px(ctx, 6, 22, 10, 6, C.K);
      px(ctx, 7, 23, 8, 4, C.LAP);
      px(ctx, 8, 24, 6, 2, C.SCR);
      const tap = tick % 2;
      px(ctx, 11, 21 + tap, 3, 3, C.K);
      px(ctx, 16, 22 - tap, 3, 3, C.K);
    } else if (state === "falling" || state === "drag") {
      px(ctx, 6, 22, 4, 4, C.K);
      px(ctx, 22, 22, 4, 4, C.K);
    } else {
      px(ctx, 10, 26, 4, 3, C.K);
      px(ctx, 18, 26, 4, 3, C.K);
    }

    drawHead(8, 5 + bob, {
      blink,
      blep: state === "happy" || state === "grooming",
      closed: state === "grooming",
      squint: state === "error",
      flatEars: state === "error" || state === "drag",
    });
    drawCollar(8, 17 + bob);

    if (state === "alert") {
      px(ctx, 15, 1, 2, 3, C.L);
      px(ctx, 15, 5, 2, 1, C.L);
    } else if (state === "error") {
      px(ctx, 23, 3, 3, 1, C.RED);
      px(ctx, 24, 2, 1, 3, C.RED);
    } else if (state === "thinking") {
      const d = tick % 3;
      px(ctx, 22, 3, 1, 1, d >= 0 ? C.Z : C.H);
      px(ctx, 24, 3, 1, 1, d >= 1 ? C.Z : C.H);
      px(ctx, 26, 3, 1, 1, d >= 2 ? C.Z : C.H);
    } else if (state === "juggling") {
      const a = (tick * 0.7) % (Math.PI * 2);
      const orbs = ["#38bdf8", "#f472b6", "#facc15"];
      orbs.forEach((col, idx) => {
        const ang = a + (idx * Math.PI * 2) / 3;
        px(ctx, 15 + Math.cos(ang) * 9, 4 + Math.sin(ang) * 2.5, 2, 2, col);
      });
    }

    ctx.restore();
  }

  window.drawRetroCat = drawRetroCat;
})();
