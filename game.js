(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const pressureValueEl = document.getElementById("pressureValue");
  const pressureFillEl = document.getElementById("pressureFill");
  const distanceValueEl = document.getElementById("distanceValue");
  const pointerCoordsEl = document.getElementById("pointerCoords");
  const victoryBannerEl = document.getElementById("victoryBanner");
  const redlineBannerEl = document.getElementById("redlineBanner");
  const retryBtn = document.getElementById("retryBtn");
  const replayBtn = document.getElementById("replayBtn");
  const retryDangerBtn = document.getElementById("retryDangerBtn");

  // 960 x 540 logical canvas dimensions
  const LOGICAL_W = 960;
  const LOGICAL_H = 540;
  const CRITICAL_REDLINE = 82;

  const CAPSTAN = {
    x: 189,
    y: 351,
    drumRadius: 32,
    armRadius: 51,
    nodeRadius: 12,
    teethCount: 12,
  };

  const BERTH = {
    x: 342,
    y: 286,
    radius: 34,
  };

  const BARGE_START = { x: 742, y: 238 };

  // Receding moon-tide eddy route markers (inactive in introductory layout)
  const INACTIVE_EDDIES = [
    { x: 818, y: 116, r: 44 },
    { x: 844, y: 408, r: 52 },
  ];

  const TIDEPOOLS = [
    { x: 138, y: 132, rx: 72, ry: 39, rot: -0.2 },
    { x: 390, y: 102, rx: 90, ry: 35, rot: 0.14 },
    { x: 648, y: 442, rx: 102, ry: 44, rot: -0.1 },
    { x: 438, y: 462, rx: 66, ry: 30, rot: 0.25 },
  ];

  const COVE_ROCKS = [
    { x: 64, y: 82, pts: [[-68, -60], [72, -72], [105, -18], [64, 34], [-18, 48], [-72, 12]] },
    { x: 322, y: 48, pts: [[-98, -52], [86, -56], [128, -8], [52, 26], [-64, 18]] },
    { x: 892, y: 72, pts: [[-78, -72], [75, -72], [82, 56], [12, 72], [-64, 26]] },
    { x: 888, y: 484, pts: [[-86, -15], [26, -52], [82, -34], [86, 68], [-94, 68]] },
    { x: 108, y: 495, pts: [[-112, -42], [56, -34], [108, 18], [102, 60], [-112, 60]] },
  ];

  const state = {
    time: 0,
    capstanAngle: -0.4,
    ratchetToothIndex: 0,
    pawlKick: 0,
    chainWound: 0,
    barge: {
      x: BARGE_START.x,
      y: BARGE_START.y,
      vx: 0,
      vy: 0,
      angle: -0.12,
    },
    current: {
      angle: 0.15,
      strength: 14,
    },
    pressure: 0,
    firstSuccess: false,
    hintOpacity: 1,
    moored: false,
    overpressured: false,
    drag: {
      active: false,
      nodeIndex: -1,
      lastPointerAngle: 0,
      accumulatedDelta: 0,
      pointerDownPos: null,
    },
    hoverNode: -1,
    pointer: { x: 0, y: 0, inside: false },
    ripples: [],
  };

  function resetScene() {
    state.capstanAngle = -0.4;
    state.ratchetToothIndex = 0;
    state.pawlKick = 0;
    state.chainWound = 0;
    state.barge.x = BARGE_START.x;
    state.barge.y = BARGE_START.y;
    state.barge.vx = 0;
    state.barge.vy = 0;
    state.barge.angle = -0.12;
    state.pressure = 0;
    state.moored = false;
    state.overpressured = false;
    state.drag.active = false;
    state.drag.nodeIndex = -1;
    state.ripples = [];
    victoryBannerEl.classList.add("hidden");
    redlineBannerEl.classList.add("hidden");
    updateHud();
  }

  function getNodePositions() {
    const nodes = [];
    for (let i = 0; i < 2; i++) {
      const a = state.capstanAngle + i * Math.PI;
      nodes.push({
        index: i,
        angle: a,
        x: CAPSTAN.x + Math.cos(a) * CAPSTAN.armRadius,
        y: CAPSTAN.y + Math.sin(a) * CAPSTAN.armRadius,
      });
    }
    return nodes;
  }

  function getBargeCleatPos() {
    const cos = Math.cos(state.barge.angle);
    const sin = Math.sin(state.barge.angle);
    const localX = -52;
    const localY = 3;
    return {
      x: state.barge.x + localX * cos - localY * sin,
      y: state.barge.y + localX * sin + localY * cos,
    };
  }

  // Map client pointer coordinates to 960 x 540 logical canvas space
  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = LOGICAL_W / rect.width;
    const scaleY = LOGICAL_H / rect.height;
    return {
      x: Math.max(0, Math.min(LOGICAL_W, (clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(LOGICAL_H, (clientY - rect.top) * scaleY)),
    };
  }

  function normalizeAngleDelta(delta) {
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return delta;
  }

  function advanceRatchet(radians) {
    if (radians <= 0 || state.moored || state.overpressured) return;
    state.capstanAngle += radians;

    const toothStep = (Math.PI * 2) / CAPSTAN.teethCount;
    const newToothIndex = Math.floor((state.capstanAngle + 0.4) / toothStep);

    if (newToothIndex > state.ratchetToothIndex) {
      const teethGained = newToothIndex - state.ratchetToothIndex;
      state.ratchetToothIndex = newToothIndex;
      state.pawlKick = 1;
      state.chainWound = Math.min(1, state.chainWound + teethGained * 0.042);

      // Each ratchet adds temporary strain to the central pressure gauge
      state.pressure = Math.min(100, state.pressure + teethGained * 11);

      if (!state.firstSuccess) {
        state.firstSuccess = true;
      }

      const cleat = getBargeCleatPos();
      state.ripples.push({ x: cleat.x, y: cleat.y, r: 6, alpha: 0.55 });
    }
  }

  function findHitNode(pt) {
    const nodes = getNodePositions();
    for (const n of nodes) {
      const dx = pt.x - n.x;
      const dy = pt.y - n.y;
      if (Math.hypot(dx, dy) <= CAPSTAN.nodeRadius + 12) {
        return n.index;
      }
    }
    return -1;
  }

  canvas.addEventListener("pointerdown", (e) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    state.pointer = { x: pt.x, y: pt.y, inside: true };
    if (state.moored || state.overpressured) return;

    const hit = findHitNode(pt);
    if (hit !== -1) {
      state.drag.active = true;
      state.drag.nodeIndex = hit;
      state.drag.lastPointerAngle = Math.atan2(pt.y - CAPSTAN.y, pt.x - CAPSTAN.x);
      state.drag.accumulatedDelta = 0;
      state.drag.pointerDownPos = pt;
      canvas.classList.add("dragging");
      canvas.setPointerCapture(e.pointerId);
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    state.pointer = { x: pt.x, y: pt.y, inside: true };

    if (!state.drag.active) {
      state.hoverNode = findHitNode(pt);
      canvas.style.cursor = state.hoverNode !== -1 ? "grab" : "default";
      return;
    }

    const angle = Math.atan2(pt.y - CAPSTAN.y, pt.x - CAPSTAN.x);
    const delta = normalizeAngleDelta(angle - state.drag.lastPointerAngle);
    state.drag.lastPointerAngle = angle;

    if (delta > 0) {
      state.drag.accumulatedDelta += delta;
      advanceRatchet(delta);
    }
  });

  canvas.addEventListener("pointerleave", () => {
    state.pointer.inside = false;
  });

  function endDrag(e) {
    if (!state.drag.active) return;

    if (state.drag.accumulatedDelta < 0.12 && state.drag.pointerDownPos) {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      const dist = Math.hypot(pt.x - state.drag.pointerDownPos.x, pt.y - state.drag.pointerDownPos.y);
      if (dist < 12) {
        const oneTooth = (Math.PI * 2) / CAPSTAN.teethCount + 0.02;
        advanceRatchet(oneTooth);
      }
    }

    state.drag.active = false;
    state.drag.nodeIndex = -1;
    canvas.classList.remove("dragging");
  }

  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  retryBtn.addEventListener("click", resetScene);
  replayBtn.addEventListener("click", resetScene);
  retryDangerBtn.addEventListener("click", resetScene);

  function update(dt) {
    state.time += dt;

    if (state.firstSuccess && state.hintOpacity > 0) {
      state.hintOpacity = Math.max(0, state.hintOpacity - dt * 2.8);
    }

    if (state.pawlKick > 0) {
      state.pawlKick = Math.max(0, state.pawlKick - dt * 6);
    }

    // Pressure naturally bleeds down when not over-ratcheting
    if (!state.overpressured && !state.moored) {
      const baseline = state.chainWound * 18;
      if (state.pressure > baseline) {
        state.pressure = Math.max(baseline, state.pressure - dt * 24);
      }
      if (state.pressure >= CRITICAL_REDLINE) {
        state.overpressured = true;
        redlineBannerEl.classList.remove("hidden");
      }
    }

    // Gentle shifting currents in the sheltered cove
    state.current.angle = 0.25 + Math.sin(state.time * 0.45) * 0.35;
    state.current.strength = 12 + Math.sin(state.time * 0.7) * 4;

    const curVx = Math.cos(state.current.angle) * state.current.strength;
    const curVy = Math.sin(state.current.angle) * state.current.strength;

    const pathX = BARGE_START.x + (BERTH.x - BARGE_START.x) * state.chainWound;
    const pathY = BARGE_START.y + (BERTH.y - BARGE_START.y) * state.chainWound;

    const driftScale = 0.45 + (1 - state.chainWound) * 0.55;
    const targetX = pathX + curVx * 0.65 * driftScale;
    const targetY = pathY + curVy * 0.85 * driftScale;

    const dx = targetX - state.barge.x;
    const dy = targetY - state.barge.y;

    state.barge.vx += dx * 2.2 * dt;
    state.barge.vy += dy * 2.2 * dt;
    state.barge.vx *= Math.pow(0.18, dt);
    state.barge.vy *= Math.pow(0.18, dt);

    state.barge.x += state.barge.vx * dt;
    state.barge.y += state.barge.vy * dt;

    const aimAngle = Math.atan2(CAPSTAN.y - state.barge.y, CAPSTAN.x - state.barge.x) + Math.PI;
    const sway = Math.sin(state.time * 1.4) * 0.025;
    state.barge.angle += normalizeAngleDelta(aimAngle + sway - state.barge.angle) * Math.min(1, dt * 2.5);

    const distToBerth = Math.hypot(state.barge.x - BERTH.x, state.barge.y - BERTH.y);
    if (!state.moored && !state.overpressured && state.chainWound >= 0.98 && distToBerth < BERTH.radius + 12) {
      state.moored = true;
      victoryBannerEl.classList.remove("hidden");
    }

    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const r = state.ripples[i];
      r.r += dt * 28;
      r.alpha -= dt * 0.55;
      if (r.alpha <= 0) state.ripples.splice(i, 1);
    }

    updateHud();
  }

  function updateHud() {
    const pct = Math.round(state.pressure);
    pressureValueEl.textContent = `${pct}%`;
    pressureFillEl.style.width = `${Math.min(100, pct)}%`;
    distanceValueEl.textContent = `${Math.round(state.chainWound * 100)}%`;

    if (state.pointer.inside) {
      pointerCoordsEl.textContent = `Pointer: ${Math.round(state.pointer.x)}, ${Math.round(state.pointer.y)} / 960×540`;
    } else {
      pointerCoordsEl.textContent = "Pointer: — / 960×540";
    }
  }

  function drawBackground() {
    const waterGrad = ctx.createLinearGradient(0, 0, LOGICAL_W, LOGICAL_H);
    waterGrad.addColorStop(0, "#122128");
    waterGrad.addColorStop(0.55, "#182e37");
    waterGrad.addColorStop(1, "#101e24");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Low-contrast submerged tidepool shelves & pebbles
    for (const tp of TIDEPOOLS) {
      ctx.save();
      ctx.translate(tp.x, tp.y);
      ctx.rotate(tp.rot);
      ctx.fillStyle = "rgba(38, 68, 78, 0.38)";
      ctx.beginPath();
      ctx.ellipse(0, 0, tp.rx, tp.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(86, 126, 138, 0.16)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, tp.rx * 0.76, tp.ry * 0.74, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle submerged tidepool stones (muted)
      ctx.fillStyle = "rgba(30, 52, 60, 0.45)";
      ctx.beginPath();
      ctx.ellipse(-tp.rx * 0.35, tp.ry * 0.15, 10, 6, 0.2, 0, Math.PI * 2);
      ctx.ellipse(tp.rx * 0.28, -tp.ry * 0.2, 7, 5, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle animated water caustics shimmer (low contrast)
    ctx.save();
    ctx.strokeStyle = "rgba(110, 156, 168, 0.06)";
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) {
      const cx = 220 + i * 145 + Math.sin(state.time * 0.5 + i) * 14;
      const cy = 190 + (i % 2) * 135 + Math.cos(state.time * 0.4 + i) * 10;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 44, 18, 0.2 * i, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Gentle shifting current ribbons
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const baseY = 135 + i * 52;
      const offset = ((state.time * 22 + i * 155) % (LOGICAL_W + 180)) - 90;
      const curSlope = Math.sin(state.current.angle) * 20;

      ctx.strokeStyle = "rgba(130, 178, 188, 0.12)";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(offset, baseY);
      ctx.bezierCurveTo(
        offset + 42,
        baseY + curSlope * 0.5 + Math.sin(state.time + i) * 5,
        offset + 88,
        baseY + curSlope * 0.9 - Math.cos(state.time + i) * 5,
        offset + 134,
        baseY + curSlope
      );
      ctx.stroke();
    }
    ctx.restore();

    // Sheltered cove rock headlands (muted charcoal-slate)
    for (const rock of COVE_ROCKS) {
      ctx.save();
      ctx.translate(rock.x, rock.y);
      ctx.fillStyle = "#192328";
      ctx.strokeStyle = "#253339";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      rock.pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawInactiveHazards() {
    for (const eddy of INACTIVE_EDDIES) {
      ctx.save();
      ctx.translate(eddy.x, eddy.y);
      ctx.setLineDash([5, 7]);
      ctx.strokeStyle = "rgba(116, 152, 164, 0.24)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, eddy.r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, eddy.r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(138, 165, 173, 0.45)";
      ctx.font = "600 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("DORMANT EDDY", 0, eddy.r + 14);
      ctx.restore();
    }
  }

  function drawBerthZone() {
    ctx.save();
    ctx.translate(BERTH.x, BERTH.y);

    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = state.moored ? "rgba(232, 179, 84, 0.85)" : "rgba(232, 179, 84, 0.42)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, BERTH.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(232, 179, 84, 0.78)";
    ctx.font = "600 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MOORING BERTH", 0, BERTH.radius + 14);
    ctx.restore();
  }

  function drawQuayPier() {
    ctx.save();
    const quayGrad = ctx.createLinearGradient(60, 292, 270, 435);
    quayGrad.addColorStop(0, "#4e4438");
    quayGrad.addColorStop(1, "#322b23");

    ctx.fillStyle = quayGrad;
    ctx.strokeStyle = "#191510";
    ctx.lineWidth = 2.5;

    ctx.beginPath();
    ctx.moveTo(45, 308);
    ctx.lineTo(238, 298);
    ctx.lineTo(256, 322);
    ctx.lineTo(246, 420);
    ctx.lineTo(45, 446);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(25, 20, 15, 0.45)";
    ctx.lineWidth = 1.5;
    for (let y = 320; y <= 415; y += 20) {
      ctx.beginPath();
      ctx.moveTo(56, y);
      ctx.lineTo(242, y - 5);
      ctx.stroke();
    }

    for (const [bx, by] of [[228, 316], [225, 402]]) {
      ctx.fillStyle = "#26201c";
      ctx.strokeStyle = "#8d7962";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawAnchorChain() {
    const cleat = getBargeCleatPos();
    const startX = CAPSTAN.x + 21;
    const startY = CAPSTAN.y - 9;

    const dx = cleat.x - startX;
    const dy = cleat.y - startY;
    const dist = Math.hypot(dx, dy);
    const linkSpacing = 12;
    const links = Math.max(4, Math.floor(dist / linkSpacing));
    const sag = (1 - state.chainWound) * 26;

    ctx.save();
    for (let i = 0; i <= links; i++) {
      const t = i / links;
      const lx = startX + dx * t;
      const ly = startY + dy * t + Math.sin(t * Math.PI) * sag;
      const nextT = Math.min(1, (i + 0.5) / links);
      const nx = startX + dx * nextT;
      const ny = startY + dy * nextT + Math.sin(nextT * Math.PI) * sag;
      const angle = Math.atan2(ny - ly, nx - lx);

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(angle);

      ctx.fillStyle = i % 2 === 0 ? "#241d18" : "#382f28";
      ctx.strokeStyle = i % 2 === 0 ? "#d9a44a" : "#b88a44";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBarge() {
    ctx.save();
    ctx.translate(state.barge.x, state.barge.y);
    ctx.rotate(state.barge.angle);

    ctx.fillStyle = "rgba(8, 16, 20, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 6, 65, 27, 0, 0, Math.PI * 2);
    ctx.fill();

    const hullGrad = ctx.createLinearGradient(-60, -22, 60, 22);
    hullGrad.addColorStop(0, "#b86b35");
    hullGrad.addColorStop(0.5, "#945125");
    hullGrad.addColorStop(1, "#6b3818");

    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = "#1c130d";
    ctx.lineWidth = 2.8;

    ctx.beginPath();
    ctx.moveTo(-58, -17);
    ctx.lineTo(40, -21);
    ctx.quadraticCurveTo(64, 0, 40, 21);
    ctx.lineTo(-58, 17);
    ctx.quadraticCurveTo(-66, 0, -58, -17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#7a4420";
    ctx.strokeStyle = "#2b1c12";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-46, -13, 80, 26, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#c98c4b";
    ctx.strokeStyle = "#23170f";
    ctx.lineWidth = 1.5;
    ctx.fillRect(-28, -9, 20, 18);
    ctx.strokeRect(-28, -9, 20, 18);

    ctx.fillStyle = "#b0743a";
    ctx.fillRect(-4, -10, 22, 20);
    ctx.strokeRect(-4, -10, 22, 20);

    ctx.fillStyle = "#e8b354";
    ctx.strokeStyle = "#1c140d";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(-52, 3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const lanternGrad = ctx.createRadialGradient(40, 0, 2, 40, 0, 17);
    lanternGrad.addColorStop(0, "rgba(255, 220, 128, 0.95)");
    lanternGrad.addColorStop(1, "rgba(255, 190, 70, 0)");
    ctx.fillStyle = lanternGrad;
    ctx.beginPath();
    ctx.arc(40, 0, 17, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffe394";
    ctx.beginPath();
    ctx.arc(40, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawCapstan() {
    ctx.save();
    ctx.translate(CAPSTAN.x, CAPSTAN.y);

    ctx.fillStyle = "rgba(10, 14, 16, 0.55)";
    ctx.beginPath();
    ctx.arc(3, 5, CAPSTAN.drumRadius + 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(state.capstanAngle);
    ctx.fillStyle = "#2b231d";
    ctx.strokeStyle = "#140f0c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < CAPSTAN.teethCount; i++) {
      const a1 = (i / CAPSTAN.teethCount) * Math.PI * 2;
      const a2 = ((i + 0.55) / CAPSTAN.teethCount) * Math.PI * 2;
      const rOuter = CAPSTAN.drumRadius + 9;
      const rInner = CAPSTAN.drumRadius + 2;
      if (i === 0) ctx.moveTo(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter);
      else ctx.lineTo(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter);
      ctx.lineTo(Math.cos(a2) * rInner, Math.sin(a2) * rInner);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const drumGrad = ctx.createRadialGradient(-8, -8, 4, 0, 0, CAPSTAN.drumRadius);
    drumGrad.addColorStop(0, "#f5cc74");
    drumGrad.addColorStop(0.6, "#c78b33");
    drumGrad.addColorStop(1, "#6b4818");
    ctx.fillStyle = drumGrad;
    ctx.strokeStyle = "#1c130b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, CAPSTAN.drumRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#261d16";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-CAPSTAN.armRadius, 0);
    ctx.lineTo(CAPSTAN.armRadius, 0);
    ctx.stroke();

    ctx.strokeStyle = "#d49a42";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-CAPSTAN.armRadius, 0);
    ctx.lineTo(CAPSTAN.armRadius, 0);
    ctx.stroke();

    ctx.fillStyle = "#261d16";
    ctx.strokeStyle = "#f2c567";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(-CAPSTAN.drumRadius - 8, -CAPSTAN.drumRadius + 5);
    ctx.rotate(-0.35 + state.pawlKick * 0.25);
    ctx.fillStyle = "#e8b354";
    ctx.strokeStyle = "#1a130d";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-9, -4);
    ctx.lineTo(11, 0);
    ctx.lineTo(-8, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    const nodes = getNodePositions();
    for (const n of nodes) {
      const isHovered = state.hoverNode === n.index || state.drag.nodeIndex === n.index;
      ctx.save();
      ctx.translate(n.x, n.y);

      if (isHovered) {
        ctx.fillStyle = "rgba(255, 222, 130, 0.28)";
        ctx.beginPath();
        ctx.arc(0, 0, CAPSTAN.nodeRadius + 7, 0, Math.PI * 2);
        ctx.fill();
      }

      const nodeGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, CAPSTAN.nodeRadius);
      nodeGrad.addColorStop(0, "#fff2c8");
      nodeGrad.addColorStop(0.55, "#ebb34c");
      nodeGrad.addColorStop(1, "#85581b");

      ctx.fillStyle = nodeGrad;
      ctx.strokeStyle = "#1a120b";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, CAPSTAN.nodeRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFirstInteractionHint() {
    if (state.hintOpacity <= 0.01) return;

    const nodes = getNodePositions();
    const targetNode = nodes[0];
    const pulse = 1 + Math.sin(state.time * 4.5) * 0.14;

    ctx.save();
    ctx.globalAlpha = state.hintOpacity;

    ctx.strokeStyle = "#ffe08a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(targetNode.x, targetNode.y, (CAPSTAN.nodeRadius + 8) * pulse, 0, Math.PI * 2);
    ctx.stroke();

    const boxX = targetNode.x + 22;
    const boxY = targetNode.y - 40;
    const boxW = 196;
    const boxH = 30;

    ctx.fillStyle = "rgba(18, 30, 36, 0.94)";
    ctx.strokeStyle = "#e8b354";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f7efe0";
    ctx.font = "600 11.5px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Drag or click node to ratchet", boxX + boxW / 2, boxY + boxH / 2);

    ctx.restore();
  }

  function drawRipples() {
    for (const r of state.ripples) {
      ctx.save();
      ctx.strokeStyle = `rgba(195, 226, 234, ${r.alpha})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function render() {
    ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
    drawBackground();
    drawInactiveHazards();
    drawBerthZone();
    drawRipples();
    drawQuayPier();
    drawAnchorChain();
    drawBarge();
    drawCapstan();
    drawFirstInteractionHint();
  }

  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  updateHud();
  requestAnimationFrame(frame);
})();
