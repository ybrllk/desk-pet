/**
 * 32x32 pixel-exact procedural renderer for the pluggable "retro-pixel" bonus theme.
 * Supports all 12 states + mini mode using Draft 1's exact sampled palette.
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
    };

    ctx.save();
    ctx.scale(size / 32, size / 32);

    const drawHead = (ox, oy, opts = {}) => {
      const { blink = false, blep = false, closed = false, squint = false, flatEars = false } = opts;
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
      px(ctx, ox + 6, oy + 10, 4, 1, C.K);
      if (blep) px(ctx, ox + 7, oy + 11, 2, 2, C.P);
    };

    const drawCollar = (ox, oy) => {
      px(ctx, ox + 3, oy, 10, 3, C.K);
      px(ctx, ox + 4, oy + 1, 8, 1, C.S);
      px(ctx, ox + 4, oy, 8, 1, C.L);
      px(ctx, ox + 7, oy, 2, 3, C.L);
      px(ctx, ox + 7, oy, 2, 1, C.Y);
    };

    if (state === "mini") {
      const peek = tick % 10 < 5 ? 0 : 1;
      drawHead(8, 20 + peek);
      px(ctx, 7, 29, 4, 3, C.K);
      px(ctx, 8, 30, 2, 2, C.B);
      px(ctx, 21, 29, 4, 3, C.K);
      px(ctx, 22, 30, 2, 2, C.B);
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

    // Paws & state props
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
