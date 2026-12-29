(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const tensionValueEl = document.getElementById("tensionValue");
  const distanceValueEl = document.getElementById("distanceValue");
  const victoryBannerEl = document.getElementById("victoryBanner");
  const resetBtn = document.getElementById("resetBtn");
  const replayBtn = document.getElementById("replayBtn");

  const LOGICAL_W = 1280;
  const LOGICAL_H = 720;

  const CAPSTAN = {
    x: 252,
    y: 468,
    drumRadius: 42,
    armRadius: 68,
    nodeRadius: 15,
    teethCount: 12,
  };

  const BERTH = {
    x: 455,
    y: 382,
    radius: 44,
  };

  const BARGE_START = { x: 990, y: 318 };

  // Dormant later hazards (kept completely inactive in Step 03)
  const INACTIVE_EDDIES = [
    { x: 1090, y: 155, r: 58, label: "Moon-Tide Eddy (Inactive)" },
    { x: 1125, y: 545, r: 68, label: "Moon-Tide Eddy (Inactive)" },
  ];

  // Static tidepool & rock geometry for the sheltered cove background
  const TIDEPOOLS = [
    { x: 185, y: 175, rx: 95, ry: 52, rot: -0.2 },
    { x: 520, y: 135, rx: 120, ry: 46, rot: 0.14 },
    { x: 865, y: 590, rx: 135, ry: 58, rot: -0.1 },
    { x: 585, y: 615, rx: 88, ry: 40, rot: 0.25 },
  ];

  const COVE_ROCKS = [
    { x: 85, y: 110, pts: [[-90, -80], [95, -95], [140, -25], [85, 45], [-25, 65], [-95, 15]] },
    { x: 430, y: 65, pts: [[-130, -70], [115, -75], [170, -10], [70, 35], [-85, 25]] },
    { x: 1190, y: 95, pts: [[-105, -95], [100, -95], [110, 75], [15, 95], [-85, 35]] },
    { x: 1185, y: 645, pts: [[-115, -20], [35, -70], [110, -45], [115, 90], [-125, 90]] },
    { x: 145, y: 660, pts: [[-150, -55], [75, -45], [145, 25], [135, 80], [-150, 80]] },
  ];

  const state = {
    time: 0,
    capstanAngle: -0.4,
    ratchetToothIndex: 0,
    pawlKick: 0,
    chainWound: 0, // 0..1 progress of chain hauled
    barge: {
      x: BARGE_START.x,
      y: BARGE_START.y,
      vx: 0,
      vy: 0,
      angle: -0.12,
      bobPhase: 0,
    },
    current: {
      angle: 0.15,
      strength: 18,
    },
    tension: 0,
    firstSuccess: false,
    hintOpacity: 1,
    moored: false,
    drag: {
      active: false,
      nodeIndex: -1,
      lastPointerAngle: 0,
      accumulatedDelta: 0,
      pointerDownPos: null,
    },
    hoverNode: -1,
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
    state.tension = 0;
    state.moored = false;
    state.drag.active = false;
    state.drag.nodeIndex = -1;
    state.ripples = [];
    // Keep hint dismissed if the user already learned it, or reset on full reset?
    // Resetting puts the scene back to initial state; if they click Reset/Haul Again after victory,
    // keep firstSuccess if already learned so it doesn't nag.
    victoryBannerEl.classList.add("hidden");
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
    const localX = -68;
    const localY = 4;
    return {
      x: state.barge.x + localX * cos - localY * sin,
      y: state.barge.y + localX * sin + localY * cos,
    };
  }

  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  }

  function normalizeAngleDelta(delta) {
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return delta;
  }

  function advanceRatchet(radians) {
    if (radians <= 0 || state.moored) return;
    state.capstanAngle += radians;

    const toothStep = (Math.PI * 2) / CAPSTAN.teethCount;
    const newToothIndex = Math.floor((state.capstanAngle + 0.4) / toothStep);

    if (newToothIndex > state.ratchetToothIndex) {
      const teethGained = newToothIndex - state.ratchetToothIndex;
      state.ratchetToothIndex = newToothIndex;
      state.pawlKick = 1;

      // Each tooth hauls a steady amount of chain
      state.chainWound = Math.min(1, state.chainWound + teethGained * 0.042);

      // Mark first interaction complete and remove hint
      if (!state.firstSuccess) {
        state.firstSuccess = true;
      }

      // Add a subtle water ripple around the barge bow
      const cleat = getBargeCleatPos();
      state.ripples.push({ x: cleat.x, y: cleat.y, r: 8, alpha: 0.55 });
    }
  }

  function findHitNode(pt) {
    const nodes = getNodePositions();
    for (const n of nodes) {
      const dx = pt.x - n.x;
      const dy = pt.y - n.y;
      if (Math.hypot(dx, dy) <= CAPSTAN.nodeRadius + 14) {
        return n.index;
      }
    }
    return -1;
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (state.moored) return;
    const pt = toCanvasCoords(e.clientX, e.clientY);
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
    if (!state.drag.active) {
      state.hoverNode = findHitNode(pt);
      canvas.style.cursor = state.hoverNode !== -1 ? "grab" : "default";
      return;
    }

    const angle = Math.atan2(pt.y - CAPSTAN.y, pt.x - CAPSTAN.x);
    const delta = normalizeAngleDelta(angle - state.drag.lastPointerAngle);
    state.drag.lastPointerAngle = angle;

    // Only allow clockwise winding; ratchet pawl blocks reverse unwinding
    if (delta > 0) {
      state.drag.accumulatedDelta += delta;
      advanceRatchet(delta);
    }
  });

  function endDrag(e) {
    if (!state.drag.active) return;

    // Support simple click/tap on a node to ratchet one tooth forward
    if (state.drag.accumulatedDelta < 0.12 && state.drag.pointerDownPos) {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      const dist = Math.hypot(pt.x - state.drag.pointerDownPos.x, pt.y - state.drag.pointerDownPos.y);
      if (dist < 14) {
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

  resetBtn.addEventListener("click", resetScene);
  replayBtn.addEventListener("click", resetScene);

  function update(dt) {
    state.time += dt;

    // Smoothly fade out hint after first successful ratchet
    if (state.firstSuccess && state.hintOpacity > 0) {
      state.hintOpacity = Math.max(0, state.hintOpacity - dt * 2.8);
    }

    if (state.pawlKick > 0) {
      state.pawlKick = Math.max(0, state.pawlKick - dt * 6);
    }

    // Gentle shifting currents in the sheltered cove (no active eddies)
    state.current.angle = 0.25 + Math.sin(state.time * 0.45) * 0.35;
    state.current.strength = 16 + Math.sin(state.time * 0.7) * 5;

    const curVx = Math.cos(state.current.angle) * state.current.strength;
    const curVy = Math.sin(state.current.angle) * state.current.strength;

    // Target barge position along the haul path based on chainWound
    const pathX = BARGE_START.x + (BERTH.x - BARGE_START.x) * state.chainWound;
    const pathY = BARGE_START.y + (BERTH.y - BARGE_START.y) * state.chainWound;

    // Subtle current drift offset restrained by chain tension
    const driftScale = 0.45 + (1 - state.chainWound) * 0.55;
    const targetX = pathX + curVx * 0.65 * driftScale;
    const targetY = pathY + curVy * 0.85 * driftScale;

    const dx = targetX - state.barge.x;
    const dy = targetY - state.barge.y;

    // Heavy barge inertia
    state.barge.vx += dx * 2.2 * dt;
    state.barge.vy += dy * 2.2 * dt;
    state.barge.vx *= Math.pow(0.18, dt);
    state.barge.vy *= Math.pow(0.18, dt);

    state.barge.x += state.barge.vx * dt;
    state.barge.y += state.barge.vy * dt;

    // Orient barge gently toward the capstan + subtle water sway
    const aimAngle = Math.atan2(CAPSTAN.y - state.barge.y, CAPSTAN.x - state.barge.x) + Math.PI;
    const sway = Math.sin(state.time * 1.4) * 0.025;
    state.barge.angle += normalizeAngleDelta(aimAngle + sway - state.barge.angle) * Math.min(1, dt * 2.5);

    // Compute chain tension for visual feedback & HUD
    const distToBerth = Math.hypot(state.barge.x - BERTH.x, state.barge.y - BERTH.y);
    const pullFactor = Math.min(1, Math.hypot(dx, dy) / 28);
    state.tension = Math.min(100, Math.round((state.chainWound * 55 + pullFactor * 45)));

    if (!state.moored && state.chainWound >= 0.98 && distToBerth < BERTH.radius + 14) {
      state.moored = true;
      victoryBannerEl.classList.remove("hidden");
    }

    // Update water ripples
    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const r = state.ripples[i];
      r.r += dt * 36;
      r.alpha -= dt * 0.55;
      if (r.alpha <= 0) state.ripples.splice(i, 1);
    }

    updateHud();
  }

  function updateHud() {
    tensionValueEl.textContent = `${state.tension}%`;
    distanceValueEl.textContent = `${Math.round(state.chainWound * 100)}%`;
  }

  // ==================== RENDERING ====================
  // Visual hierarchy:
  // 1. Background (muted, low-contrast cool slate/teal cove & tidepools)
  // 2. Inactive later hazards (faint, dormant moon-tide eddy rings)
  // 3. Usable foreground objects (high-contrast warm brass capstan, iron chain, timber barge)

  function drawBackground() {
    // Deep sheltered cove water gradient
    const waterGrad = ctx.createLinearGradient(0, 0, LOGICAL_W, LOGICAL_H);
    waterGrad.addColorStop(0, "#15262e");
    waterGrad.addColorStop(0.55, "#1b333d");
    waterGrad.addColorStop(1, "#13232a");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Soft submerged tidepool shelves (low contrast)
    for (const tp of TIDEPOOLS) {
      ctx.save();
      ctx.translate(tp.x, tp.y);
      ctx.rotate(tp.rot);
      ctx.fillStyle = "rgba(44, 77, 88, 0.35)";
      ctx.beginPath();
      ctx.ellipse(0, 0, tp.rx, tp.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(92, 134, 146, 0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, tp.rx * 0.76, tp.ry * 0.74, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Gentle shifting current ribbons (readable but low-contrast)
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const baseY = 180 + i * 68;
      const offset = ((state.time * 28 + i * 190) % (LOGICAL_W + 240)) - 120;
      const curSlope = Math.sin(state.current.angle) * 26;

      ctx.strokeStyle = "rgba(130, 178, 188, 0.12)";
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(offset, baseY);
      ctx.bezierCurveTo(
        offset + 55,
        baseY + curSlope * 0.5 + Math.sin(state.time + i) * 6,
        offset + 115,
        baseY + curSlope * 0.9 - Math.cos(state.time + i) * 6,
        offset + 175,
        baseY + curSlope
      );
      ctx.stroke();
    }
    ctx.restore();

    // Sheltered cove rock headlands (muted charcoal-slate)
    for (const rock of COVE_ROCKS) {
      ctx.save();
      ctx.translate(rock.x, rock.y);
      ctx.fillStyle = "#1c272c";
      ctx.strokeStyle = "#29383f";
      ctx.lineWidth = 2;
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
    // Receding moon-tide eddies are kept INACTIVE in Step 03
    for (const eddy of INACTIVE_EDDIES) {
      ctx.save();
      ctx.translate(eddy.x, eddy.y);
      ctx.setLineDash([6, 8]);
      ctx.strokeStyle = "rgba(116, 152, 164, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, eddy.r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, eddy.r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(138, 165, 173, 0.42)";
      ctx.font = "600 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("DORMANT EDDY", 0, eddy.r + 16);
      ctx.restore();
    }
  }

  function drawBerthZone() {
    ctx.save();
    ctx.translate(BERTH.x, BERTH.y);

    // Subtle mooring ring in water
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = state.moored ? "rgba(232, 179, 84, 0.8)" : "rgba(232, 179, 84, 0.38)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, BERTH.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(232, 179, 84, 0.72)";
    ctx.font = "600 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MOORING BERTH", 0, BERTH.radius + 18);
    ctx.restore();
  }

  function drawQuayPier() {
    ctx.save();
    // Stone & timber quay at bottom-left supporting the capstan
    const quayGrad = ctx.createLinearGradient(80, 390, 360, 580);
    quayGrad.addColorStop(0, "#4e4438");
    quayGrad.addColorStop(1, "#322b23");

    ctx.fillStyle = quayGrad;
    ctx.strokeStyle = "#191510";
    ctx.lineWidth = 3;

    ctx.beginPath();
    ctx.moveTo(60, 410);
    ctx.lineTo(318, 398);
    ctx.lineTo(342, 430);
    ctx.lineTo(328, 560);
    ctx.lineTo(60, 595);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Timber plank lines for high-contrast foreground texture
    ctx.strokeStyle = "rgba(25, 20, 15, 0.45)";
    ctx.lineWidth = 2;
    for (let y = 425; y <= 555; y += 26) {
      ctx.beginPath();
      ctx.moveTo(75, y);
      ctx.lineTo(322, y - 6);
      ctx.stroke();
    }

    // Quay mooring bollards
    for (const [bx, by] of [[305, 422], [300, 535]]) {
      ctx.fillStyle = "#26201c";
      ctx.strokeStyle = "#8d7962";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawAnchorChain() {
    const cleat = getBargeCleatPos();
    const startX = CAPSTAN.x + 28;
    const startY = CAPSTAN.y - 12;

    const dx = cleat.x - startX;
    const dy = cleat.y - startY;
    const dist = Math.hypot(dx, dy);
    const linkSpacing = 16;
    const links = Math.max(4, Math.floor(dist / linkSpacing));

    // Catenary sag decreases as chain is wound
    const sag = (1 - state.chainWound) * 34;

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

      // High-contrast forged chain link
      ctx.fillStyle = i % 2 === 0 ? "#241d18" : "#382f28";
      ctx.strokeStyle = i % 2 === 0 ? "#d9a44a" : "#b88a44";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 4.5, 0, 0, Math.PI * 2);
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

    // Water shadow / hull wake
    ctx.fillStyle = "rgba(8, 16, 20, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 8, 86, 36, 0, 0, Math.PI * 2);
    ctx.fill();

    // Heavy timber barge hull (high-contrast warm wood & dark iron trim)
    const hullGrad = ctx.createLinearGradient(-80, -30, 80, 30);
    hullGrad.addColorStop(0, "#b86b35");
    hullGrad.addColorStop(0.5, "#945125");
    hullGrad.addColorStop(1, "#6b3818");

    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = "#1c130d";
    ctx.lineWidth = 3.5;

    ctx.beginPath();
    ctx.moveTo(-78, -22);
    ctx.lineTo(54, -28);
    ctx.quadraticCurveTo(86, 0, 54, 28);
    ctx.lineTo(-78, 22);
    ctx.quadraticCurveTo(-88, 0, -78, -22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Deck planking
    ctx.fillStyle = "#7a4420";
    ctx.strokeStyle = "#2b1c12";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-62, -18, 108, 36, 6);
    ctx.fill();
    ctx.stroke();

    // Cargo crates & strapped barrel
    ctx.fillStyle = "#c98c4b";
    ctx.strokeStyle = "#23170f";
    ctx.lineWidth = 2;
    ctx.fillRect(-38, -12, 26, 24);
    ctx.strokeRect(-38, -12, 26, 24);

    ctx.fillStyle = "#b0743a";
    ctx.fillRect(-6, -13, 30, 26);
    ctx.strokeRect(-6, -13, 30, 26);

    // Bow mooring cleat (chain attachment point)
    ctx.fillStyle = "#e8b354";
    ctx.strokeStyle = "#1c140d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-68, 4, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Warm bow lantern glow
    const lanternGrad = ctx.createRadialGradient(54, 0, 2, 54, 0, 22);
    lanternGrad.addColorStop(0, "rgba(255, 220, 128, 0.95)");
    lanternGrad.addColorStop(1, "rgba(255, 190, 70, 0)");
    ctx.fillStyle = lanternGrad;
    ctx.beginPath();
    ctx.arc(54, 0, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffe394";
    ctx.beginPath();
    ctx.arc(54, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawCapstan() {
    ctx.save();
    ctx.translate(CAPSTAN.x, CAPSTAN.y);

    // Base shadow
    ctx.fillStyle = "rgba(10, 14, 16, 0.55)";
    ctx.beginPath();
    ctx.arc(4, 6, CAPSTAN.drumRadius + 16, 0, Math.PI * 2);
    ctx.fill();

    // Ratchet gear base ring
    ctx.save();
    ctx.rotate(state.capstanAngle);
    ctx.fillStyle = "#2b231d";
    ctx.strokeStyle = "#140f0c";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < CAPSTAN.teethCount; i++) {
      const a1 = (i / CAPSTAN.teethCount) * Math.PI * 2;
      const a2 = ((i + 0.55) / CAPSTAN.teethCount) * Math.PI * 2;
      const rOuter = CAPSTAN.drumRadius + 12;
      const rInner = CAPSTAN.drumRadius + 3;
      if (i === 0) ctx.moveTo(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter);
      else ctx.lineTo(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter);
      ctx.lineTo(Math.cos(a2) * rInner, Math.sin(a2) * rInner);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Capstan brass drum
    const drumGrad = ctx.createRadialGradient(-10, -10, 6, 0, 0, CAPSTAN.drumRadius);
    drumGrad.addColorStop(0, "#f5cc74");
    drumGrad.addColorStop(0.6, "#c78b33");
    drumGrad.addColorStop(1, "#6b4818");
    ctx.fillStyle = drumGrad;
    ctx.strokeStyle = "#1c130b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, CAPSTAN.drumRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crossbar connecting the two capstan nodes
    ctx.strokeStyle = "#261d16";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-CAPSTAN.armRadius, 0);
    ctx.lineTo(CAPSTAN.armRadius, 0);
    ctx.stroke();

    ctx.strokeStyle = "#d49a42";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-CAPSTAN.armRadius, 0);
    ctx.lineTo(CAPSTAN.armRadius, 0);
    ctx.stroke();

    // Center hub bolt
    ctx.fillStyle = "#261d16";
    ctx.strokeStyle = "#f2c567";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Spring-loaded ratchet pawl on the top-left of the gear
    ctx.save();
    ctx.translate(-CAPSTAN.drumRadius - 10, -CAPSTAN.drumRadius + 6);
    ctx.rotate(-0.35 + state.pawlKick * 0.25);
    ctx.fillStyle = "#e8b354";
    ctx.strokeStyle = "#1a130d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, -5);
    ctx.lineTo(14, 0);
    ctx.lineTo(-10, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // Draw the two interactive capstan nodes
    const nodes = getNodePositions();
    for (const n of nodes) {
      const isHovered = state.hoverNode === n.index || state.drag.nodeIndex === n.index;
      ctx.save();
      ctx.translate(n.x, n.y);

      if (isHovered) {
        ctx.fillStyle = "rgba(255, 222, 130, 0.28)";
        ctx.beginPath();
        ctx.arc(0, 0, CAPSTAN.nodeRadius + 9, 0, Math.PI * 2);
        ctx.fill();
      }

      const nodeGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, CAPSTAN.nodeRadius);
      nodeGrad.addColorStop(0, "#fff2c8");
      nodeGrad.addColorStop(0.55, "#ebb34c");
      nodeGrad.addColorStop(1, "#85581b");

      ctx.fillStyle = nodeGrad;
      ctx.strokeStyle = "#1a120b";
      ctx.lineWidth = 3;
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

    // Pulsing ring around Node 1
    ctx.strokeStyle = "#ffe08a";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(targetNode.x, targetNode.y, (CAPSTAN.nodeRadius + 10) * pulse, 0, Math.PI * 2);
    ctx.stroke();

    // Short hint callout box
    const boxX = targetNode.x + 28;
    const boxY = targetNode.y - 52;
    const boxW = 228;
    const boxH = 36;

    ctx.fillStyle = "rgba(18, 30, 36, 0.94)";
    ctx.strokeStyle = "#e8b354";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f7efe0";
    ctx.font = "600 13px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Drag or click node to ratchet", boxX + boxW / 2, boxY + boxH / 2);

    ctx.restore();
  }

  function drawRipples() {
    for (const r of state.ripples) {
      ctx.save();
      ctx.strokeStyle = `rgba(195, 226, 234, ${r.alpha})`;
      ctx.lineWidth = 1.8;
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
