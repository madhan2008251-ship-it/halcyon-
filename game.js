(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const pressureValueEl = document.getElementById("pressureValue");
  const pressureFillEl = document.getElementById("pressureFill");
  const dataValueEl = document.getElementById("dataValue");
  const distanceValueEl = document.getElementById("distanceValue");
  const elapsedLabelEl = document.getElementById("elapsedLabel");
  const elapsedValueEl = document.getElementById("elapsedValue");
  const eddyStatusEl = document.getElementById("eddyStatus");
  const levelEyebrowEl = document.getElementById("levelEyebrow");
  const pointerCoordsEl = document.getElementById("pointerCoords");
  const victoryBannerEl = document.getElementById("victoryBanner");
  const redlineBannerEl = document.getElementById("redlineBanner");
  const victoryReasonEl = document.getElementById("victoryReason");
  const redlineReasonEl = document.getElementById("redlineReason");
  const nextLevelBtn = document.getElementById("nextLevelBtn");
  const retryBtn = document.getElementById("retryBtn");
  const replayBtn = document.getElementById("replayBtn");
  const retryDangerBtn = document.getElementById("retryDangerBtn");

  // 960 x 540 logical canvas dimensions
  const LOGICAL_W = 960;
  const LOGICAL_H = 540;

  // Separate Level 1 & Level 2 configurations
  const LEVELS = {
    1: {
      id: 1,
      eyebrow: "G1595 · LEVEL 1 · SHELTERED COVE",
      eddyStatus: "Route Clear",
      timeLimit: null, // Untimed training layout
      redline: 82,
      pressureDecay: 24,
      currentStrength: 12,
      collectibles: [
        { id: "data-1", label: "Current Sensor α", position: { x: 625, y: 252 }, radius: 20, collected: false, reset: { collected: false } },
        { id: "data-2", label: "Tidepool Core β", position: { x: 520, y: 265 }, radius: 20, collected: false, reset: { collected: false } },
        { id: "data-3", label: "Salinity Probe γ", position: { x: 425, y: 277 }, radius: 20, collected: false, reset: { collected: false } },
      ],
      movingBlockers: [],
    },
    2: {
      id: 2,
      eyebrow: "G1595 · LEVEL 2 · MOON-TIDE CHANNEL",
      eddyStatus: "Active Blockers",
      timeLimit: 45, // Tighter timing: 45s before moon-tide eddies seal the route
      redline: 76,
      pressureDecay: 38,
      currentStrength: 20,
      collectibles: [
        { id: "l2-data-1", label: "Eddy Buoy α", position: { x: 650, y: 249 }, radius: 19, collected: false, reset: { collected: false } },
        { id: "l2-data-2", label: "Tide Shear β", position: { x: 565, y: 259 }, radius: 19, collected: false, reset: { collected: false } },
        { id: "l2-data-3", label: "Reef Probe γ", position: { x: 485, y: 269 }, radius: 19, collected: false, reset: { collected: false } },
        { id: "l2-data-4", label: "Berth Beacon δ", position: { x: 410, y: 278 }, radius: 19, collected: false, reset: { collected: false } },
      ],
      movingBlockers: [
        { id: "blocker-1", x: 635, baseY: 251, ampY: 125, speed: 0.5, phase: 0, radius: 16, position: { x: 635, y: 251 } },
        { id: "blocker-2", x: 460, baseY: 271, ampY: 125, speed: 0.48, phase: Math.PI, radius: 16, position: { x: 460, y: 271 } },
      ],
    },
  };

  // Interactive objects registry: each part defines position, shape, state ("idle" | "selected" | "completed"), and reset
  const objects = {
    capstanDrum: {
      id: "capstanDrum",
      position: { x: 189, y: 351 },
      shape: { type: "circle", radius: 32, armRadius: 51, teethCount: 12 },
      angle: -0.4,
      toothIndex: 0,
      pawlKick: 0,
      state: "idle",
      reset: { x: 189, y: 351, angle: -0.4, toothIndex: 0, pawlKick: 0, state: "idle" },
    },
    capstanNodeA: {
      id: "capstanNodeA",
      index: 0,
      angleOffset: 0,
      position: { x: 189 + Math.cos(-0.4) * 51, y: 351 + Math.sin(-0.4) * 51 },
      shape: { type: "circle", radius: 12 },
      state: "idle",
      reset: { angleOffset: 0, state: "idle" },
    },
    capstanNodeB: {
      id: "capstanNodeB",
      index: 1,
      angleOffset: Math.PI,
      position: { x: 189 + Math.cos(-0.4 + Math.PI) * 51, y: 351 + Math.sin(-0.4 + Math.PI) * 51 },
      shape: { type: "circle", radius: 12 },
      state: "idle",
      reset: { angleOffset: Math.PI, state: "idle" },
    },
    anchorChain: {
      id: "anchorChain",
      position: { x: 440, y: 295 },
      shape: { type: "segment", linkSpacing: 12 },
      wound: 0,
      state: "idle",
      reset: { x: 440, y: 295, wound: 0, state: "idle" },
    },
    heavyBarge: {
      id: "heavyBarge",
      position: { x: 742, y: 238 },
      shape: { type: "hull", width: 130, height: 42 },
      vx: 0,
      vy: 0,
      angle: -0.12,
      state: "idle",
      reset: { x: 742, y: 238, vx: 0, vy: 0, angle: -0.12, state: "idle" },
    },
    mooringBerth: {
      id: "mooringBerth",
      position: { x: 342, y: 286 },
      shape: { type: "circle", radius: 34 },
      state: "idle",
      reset: { x: 342, y: 286, state: "idle" },
    },
  };

  const capstanNodes = [objects.capstanNodeA, objects.capstanNodeB];

  // Active level data (populated by loadLevel)
  let collectibles = [];
  let movingBlockers = [];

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
    currentLevel: 1,
    time: 0,
    elapsedTime: 0,
    timeRemaining: null,
    hudFrozen: false,
    current: { angle: 0.15, strength: 12 },
    pressure: 0,
    firstSuccess: false,
    hintOpacity: 1,
    moored: false,
    overpressured: false,
    blocked: false,
    drag: {
      active: false,
      nodeIndex: -1,
      lastPointerAngle: 0,
      accumulatedDelta: 0,
      pointerDownPos: null,
    },
    hoverNode: -1,
    heldKeys: new Set(),
    pointer: { x: 0, y: 0, inside: false },
    ripples: [],
  };

  const WIND_KEYS = new Set(["KeyD", "ArrowRight", "KeyW", "ArrowUp"]);
  const RELEASE_KEYS = new Set(["KeyA", "ArrowLeft", "KeyS", "ArrowDown"]);
  const KEY_RATCHET_SPEED = 3.0; // radians per second while key is held

  function syncNodePositions() {
    const drum = objects.capstanDrum;
    for (const node of capstanNodes) {
      const a = drum.angle + node.angleOffset;
      node.position.x = drum.position.x + Math.cos(a) * drum.shape.armRadius;
      node.position.y = drum.position.y + Math.sin(a) * drum.shape.armRadius;
    }
  }

  function loadLevel(levelNumber) {
    const cfg = LEVELS[levelNumber] || LEVELS[1];
    state.currentLevel = cfg.id;
    collectibles = cfg.collectibles.map((c) => ({
      ...c,
      position: { ...c.position },
      reset: { ...c.reset },
    }));
    movingBlockers = cfg.movingBlockers.map((b) => ({
      ...b,
      position: { x: b.x, y: b.baseY },
    }));
    levelEyebrowEl.textContent = cfg.eyebrow;
    eddyStatusEl.textContent = cfg.eddyStatus;
    resetScene();
  }

  function resetScene() {
    const cfg = LEVELS[state.currentLevel] || LEVELS[1];
    const d = objects.capstanDrum;
    d.position.x = d.reset.x;
    d.position.y = d.reset.y;
    d.angle = d.reset.angle;
    d.toothIndex = d.reset.toothIndex;
    d.pawlKick = d.reset.pawlKick;
    d.state = d.reset.state;

    for (const node of capstanNodes) {
      node.angleOffset = node.reset.angleOffset;
      node.state = node.reset.state;
    }
    syncNodePositions();

    const c = objects.anchorChain;
    c.position.x = c.reset.x;
    c.position.y = c.reset.y;
    c.wound = c.reset.wound;
    c.state = c.reset.state;

    const b = objects.heavyBarge;
    b.position.x = b.reset.x;
    b.position.y = b.reset.y;
    b.vx = b.reset.vx;
    b.vy = b.reset.vy;
    b.angle = b.reset.angle;
    b.state = b.reset.state;

    const m = objects.mooringBerth;
    m.position.x = m.reset.x;
    m.position.y = m.reset.y;
    m.state = m.reset.state;

    for (const item of collectibles) {
      item.collected = item.reset.collected;
    }
    for (const blocker of movingBlockers) {
      blocker.position.x = blocker.x;
      blocker.position.y = blocker.baseY;
    }

    // Clear all transient state on reset / level transition
    state.time = 0;
    state.elapsedTime = 0;
    state.timeRemaining = cfg.timeLimit;
    state.hudFrozen = false;
    state.pressure = 0;
    state.moored = false;
    state.overpressured = false;
    state.blocked = false;
    state.heldKeys.clear();
    state.drag.active = false;
    state.drag.nodeIndex = -1;
    state.drag.accumulatedDelta = 0;
    state.drag.pointerDownPos = null;
    state.hoverNode = -1;
    state.ripples = [];
    canvas.classList.remove("dragging");
    victoryBannerEl.classList.add("hidden");
    redlineBannerEl.classList.add("hidden");
    nextLevelBtn.classList.toggle("hidden", state.currentLevel !== 1);
    updateInteractiveStates();
    updateHud();
  }

  // Oriented sprite-bounds contact check (barge hull rect vs circle)
  function isBargeTouchingCircle(barge, circlePos, circleRadius) {
    const dx = circlePos.x - barge.position.x;
    const dy = circlePos.y - barge.position.y;
    const cos = Math.cos(-barge.angle);
    const sin = Math.sin(-barge.angle);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;

    const halfW = barge.shape.width * 0.5;
    const halfH = barge.shape.height * 0.5;
    const clampedX = Math.max(-halfW, Math.min(halfW, localX));
    const clampedY = Math.max(-halfH, Math.min(halfH, localY));

    const distX = localX - clampedX;
    const distY = localY - clampedY;
    return distX * distX + distY * distY <= circleRadius * circleRadius;
  }

  function getBargeCleatPos() {
    const b = objects.heavyBarge;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const localX = -52;
    const localY = 3;
    return {
      x: b.position.x + localX * cos - localY * sin,
      y: b.position.y + localX * sin + localY * cos,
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

  function updateInteractiveStates() {
    if (state.moored) {
      objects.capstanDrum.state = "completed";
      objects.capstanNodeA.state = "completed";
      objects.capstanNodeB.state = "completed";
      objects.anchorChain.state = "completed";
      objects.heavyBarge.state = "completed";
      objects.mooringBerth.state = "completed";
      return;
    }

    const isKeyboardControlling = isWindKeyHeld() || isReleaseKeyHeld();
    const isActive = state.drag.active || isKeyboardControlling;
    objects.capstanDrum.state = isActive ? "selected" : "idle";
    objects.anchorChain.state = isActive ? "selected" : "idle";
    objects.heavyBarge.state = isActive ? "selected" : "idle";
    objects.mooringBerth.state = isActive ? "selected" : "idle";

    for (const node of capstanNodes) {
      const active = state.drag.nodeIndex === node.index || state.hoverNode === node.index || isKeyboardControlling;
      node.state = active ? "selected" : "idle";
    }
  }

  function isWindKeyHeld() {
    for (const k of WIND_KEYS) {
      if (state.heldKeys.has(k)) return true;
    }
    return false;
  }

  function isReleaseKeyHeld() {
    for (const k of RELEASE_KEYS) {
      if (state.heldKeys.has(k)) return true;
    }
    return false;
  }

  // Shared action: wind rope/chain clockwise around the capstan
  function windRope(radians) {
    if (radians <= 0 || state.moored || state.overpressured || state.blocked) return;
    const drum = objects.capstanDrum;
    const chain = objects.anchorChain;

    drum.angle += radians;
    syncNodePositions();

    const toothStep = (Math.PI * 2) / drum.shape.teethCount;
    const newToothIndex = Math.floor((drum.angle + 0.4) / toothStep);

    if (newToothIndex > drum.toothIndex) {
      const teethGained = newToothIndex - drum.toothIndex;
      drum.toothIndex = newToothIndex;
      drum.pawlKick = 1;
      chain.wound = Math.min(1, chain.wound + teethGained * 0.042);

      // Winding adds temporary strain to the central pressure gauge
      state.pressure = Math.min(100, state.pressure + teethGained * 9.2);

      if (!state.firstSuccess) {
        state.firstSuccess = true;
      }

      const cleat = getBargeCleatPos();
      state.ripples.push({ x: cleat.x, y: cleat.y, r: 6, alpha: 0.55 });
    }
  }

  // Shared action: release rope/chain counter-clockwise to slacken & relieve pressure
  function releaseRope(radians) {
    if (radians <= 0 || state.moored || state.overpressured || state.blocked) return;
    const drum = objects.capstanDrum;
    const chain = objects.anchorChain;
    if (chain.wound <= 0) return;

    drum.angle -= radians;
    syncNodePositions();

    const toothStep = (Math.PI * 2) / drum.shape.teethCount;
    const newToothIndex = Math.floor((drum.angle + 0.4) / toothStep);

    if (newToothIndex < drum.toothIndex) {
      const teethReleased = drum.toothIndex - newToothIndex;
      drum.toothIndex = newToothIndex;
      drum.pawlKick = 0.65;
      chain.wound = Math.max(0, chain.wound - teethReleased * 0.042);
      state.pressure = Math.max(0, state.pressure - teethReleased * 9);
    }
  }

  function clearHeldInputs() {
    state.heldKeys.clear();
    state.drag.active = false;
    state.drag.nodeIndex = -1;
    state.hoverNode = -1;
    canvas.classList.remove("dragging");
    canvas.style.cursor = "default";
    updateInteractiveStates();
  }

  function findHitNode(pt) {
    for (const n of capstanNodes) {
      const dx = pt.x - n.position.x;
      const dy = pt.y - n.position.y;
      if (Math.hypot(dx, dy) <= n.shape.radius + 12) {
        return n.index;
      }
    }
    return -1;
  }

  canvas.addEventListener("pointerdown", (e) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    state.pointer = { x: pt.x, y: pt.y, inside: true };
    if (state.moored || state.overpressured || state.blocked) return;

    const hit = findHitNode(pt);
    if (hit !== -1) {
      const drum = objects.capstanDrum;
      state.drag.active = true;
      state.drag.nodeIndex = hit;
      state.drag.lastPointerAngle = Math.atan2(pt.y - drum.position.y, pt.x - drum.position.x);
      state.drag.accumulatedDelta = 0;
      state.drag.pointerDownPos = pt;
      canvas.classList.add("dragging");
      canvas.setPointerCapture(e.pointerId);
      updateInteractiveStates();
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    state.pointer = { x: pt.x, y: pt.y, inside: true };

    if (!state.drag.active) {
      state.hoverNode = findHitNode(pt);
      canvas.style.cursor = state.hoverNode !== -1 ? "grab" : "default";
      updateInteractiveStates();
      return;
    }

    const drum = objects.capstanDrum;
    const angle = Math.atan2(pt.y - drum.position.y, pt.x - drum.position.x);
    const delta = normalizeAngleDelta(angle - state.drag.lastPointerAngle);
    state.drag.lastPointerAngle = angle;

    if (delta > 0) {
      state.drag.accumulatedDelta += delta;
      windRope(delta);
    } else if (delta < 0) {
      state.drag.accumulatedDelta += Math.abs(delta);
      releaseRope(-delta);
    }
  });

  canvas.addEventListener("pointerleave", () => {
    state.pointer.inside = false;
    state.hoverNode = -1;
    updateInteractiveStates();
  });

  function endDrag(e) {
    if (!state.drag.active) return;

    if (state.drag.accumulatedDelta < 0.12 && state.drag.pointerDownPos) {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      const dist = Math.hypot(pt.x - state.drag.pointerDownPos.x, pt.y - state.drag.pointerDownPos.y);
      if (dist < 12) {
        const oneTooth = (Math.PI * 2) / objects.capstanDrum.shape.teethCount + 0.02;
        windRope(oneTooth);
      }
    }

    state.drag.active = false;
    state.drag.nodeIndex = -1;
    canvas.classList.remove("dragging");
    updateInteractiveStates();
  }

  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  window.addEventListener("keydown", (e) => {
    if (WIND_KEYS.has(e.code) || RELEASE_KEYS.has(e.code)) {
      e.preventDefault();
      state.heldKeys.add(e.code);
      updateInteractiveStates();
    } else if (e.code === "KeyR" && !e.repeat) {
      resetScene();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (state.heldKeys.delete(e.code)) {
      updateInteractiveStates();
    }
  });

  window.addEventListener("blur", clearHeldInputs);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearHeldInputs();
  });

  nextLevelBtn.addEventListener("click", () => loadLevel(2));
  retryBtn.addEventListener("click", resetScene);
  replayBtn.addEventListener("click", resetScene);
  retryDangerBtn.addEventListener("click", resetScene);

  function triggerFailure(reason) {
    state.overpressured = true;
    redlineReasonEl.textContent = reason;
    updateHud();
    state.hudFrozen = true;
    redlineBannerEl.classList.remove("hidden");
  }

  function update(dt) {
    const cfg = LEVELS[state.currentLevel] || LEVELS[1];
    state.time += dt;
    const isEnded = state.moored || state.overpressured || state.blocked;
    if (!isEnded) {
      state.elapsedTime += dt;
      if (state.timeRemaining !== null) {
        state.timeRemaining = Math.max(0, state.timeRemaining - dt);
        if (state.timeRemaining <= 0) {
          triggerFailure("Failure reason: Tighter tide timer expired before the barge was moored.");
        }
      }
    }

    if (!state.moored && !state.overpressured && !state.blocked) {
      if (isWindKeyHeld()) {
        windRope(KEY_RATCHET_SPEED * dt);
      } else if (isReleaseKeyHeld()) {
        releaseRope(KEY_RATCHET_SPEED * dt);
      }
    }

    if (state.firstSuccess && state.hintOpacity > 0) {
      state.hintOpacity = Math.max(0, state.hintOpacity - dt * 2.8);
    }

    const drum = objects.capstanDrum;
    const chain = objects.anchorChain;
    const barge = objects.heavyBarge;
    const berth = objects.mooringBerth;

    if (drum.pawlKick > 0) {
      drum.pawlKick = Math.max(0, drum.pawlKick - dt * 6);
    }

    if (!state.overpressured && !state.moored && !state.blocked) {
      const baseline = chain.wound * 18;
      if (state.pressure > baseline) {
        state.pressure = Math.max(baseline, state.pressure - dt * cfg.pressureDecay);
      }
      if (state.pressure >= cfg.redline) {
        triggerFailure(`Failure reason: Central pressure reached ${Math.round(state.pressure)}%, exceeding the ${cfg.redline}% critical redline.`);
      }
    }

    state.current.angle = 0.25 + Math.sin(state.time * 0.45) * 0.35;
    state.current.strength = cfg.currentStrength + Math.sin(state.time * 0.7) * 4;

    const curVx = Math.cos(state.current.angle) * state.current.strength;
    const curVy = Math.sin(state.current.angle) * state.current.strength;

    const pathX = barge.reset.x + (berth.position.x - barge.reset.x) * chain.wound;
    const pathY = barge.reset.y + (berth.position.y - barge.reset.y) * chain.wound;

    const driftScale = 0.45 + (1 - chain.wound) * 0.55;
    const targetX = pathX + curVx * 0.65 * driftScale;
    const targetY = pathY + curVy * 0.85 * driftScale;

    const dx = targetX - barge.position.x;
    const dy = targetY - barge.position.y;

    barge.vx += dx * 2.2 * dt;
    barge.vy += dy * 2.2 * dt;
    barge.vx *= Math.pow(0.18, dt);
    barge.vy *= Math.pow(0.18, dt);

    barge.position.x += barge.vx * dt;
    barge.position.y += barge.vy * dt;

    const aimAngle = Math.atan2(drum.position.y - barge.position.y, drum.position.x - barge.position.x) + Math.PI;
    const sway = Math.sin(state.time * 1.4) * 0.025;
    barge.angle += normalizeAngleDelta(aimAngle + sway - barge.angle) * Math.min(1, dt * 2.5);

    // Update moving blockers (Level 2+): mark lane for 1.0s before moving, then check sprite-bounds contact
    const blockerMoveTime = Math.max(0, state.time - 1.0);
    for (const blocker of movingBlockers) {
      blocker.position.x = blocker.x;
      blocker.position.y = blocker.baseY + Math.sin(blockerMoveTime * blocker.speed + blocker.phase) * blocker.ampY;
      if (!state.moored && !state.overpressured && !state.blocked && isBargeTouchingCircle(barge, blocker.position, blocker.radius)) {
        state.blocked = true;
        redlineReasonEl.textContent = "Failure reason: Heavy barge struck a moving moon-tide blocker.";
        updateHud();
        state.hudFrozen = true;
        redlineBannerEl.classList.remove("hidden");
      }
    }

    // Keep chain midpoint updated
    const cleat = getBargeCleatPos();
    chain.position.x = (drum.position.x + cleat.x) * 0.5;
    chain.position.y = (drum.position.y + cleat.y) * 0.5;

    // Collect scientific data once per unique id using exact barge sprite bounds
    if (!state.overpressured && !state.moored && !state.blocked) {
      for (const item of collectibles) {
        if (item.collected === false && isBargeTouchingCircle(barge, item.position, item.radius)) {
          item.collected = true;
          state.ripples.push({ x: item.position.x, y: item.position.y, r: 8, alpha: 0.75 });
        }
      }
    }

    const allDataCollected = collectibles.every((c) => c.collected);
    const hasTimeLeft = state.timeRemaining === null || state.timeRemaining > 0;
    const pressureSafe = !state.overpressured && state.pressure < cfg.redline;
    const distToBerth = Math.hypot(barge.position.x - berth.position.x, barge.position.y - berth.position.y);
    if (!state.moored && pressureSafe && !state.blocked && hasTimeLeft && allDataCollected && chain.wound >= 0.98 && distToBerth < berth.shape.radius + 12) {
      state.moored = true;
      victoryReasonEl.textContent = `Success: All ${collectibles.length} scientific data readings collected and heavy barge moored in ${formatElapsed(state.elapsedTime)}.`;
      nextLevelBtn.classList.toggle("hidden", state.currentLevel !== 1);
      updateHud();
      state.hudFrozen = true;
      victoryBannerEl.classList.remove("hidden");
    }

    updateInteractiveStates();

    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const r = state.ripples[i];
      r.r += dt * 28;
      r.alpha -= dt * 0.55;
      if (r.alpha <= 0) state.ripples.splice(i, 1);
    }

    updateHud();
  }

  function formatElapsed(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const mins = String(Math.floor(total / 60)).padStart(2, "0");
    const secs = String(total % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  }

  function updateHud() {
    if (!state.hudFrozen) {
      const pct = Math.round(state.pressure);
      pressureValueEl.textContent = `${pct}%`;
      pressureFillEl.style.width = `${Math.min(100, pct)}%`;
      const collectedCount = collectibles.filter((c) => c.collected).length;
      dataValueEl.textContent = `${collectedCount} / ${collectibles.length}`;
      distanceValueEl.textContent = `${Math.round(objects.anchorChain.wound * 100)}%`;
      if (state.timeRemaining !== null) {
        elapsedLabelEl.textContent = "Tide Timer";
        elapsedValueEl.textContent = formatElapsed(state.timeRemaining);
      } else {
        elapsedLabelEl.textContent = "Elapsed";
        elapsedValueEl.textContent = formatElapsed(state.elapsedTime);
      }
    }

    if (state.pointer.inside) {
      pointerCoordsEl.textContent = `Pointer: ${Math.round(state.pointer.x)}, ${Math.round(state.pointer.y)} / 960×540`;
    } else {
      pointerCoordsEl.textContent = "Pointer: — / 960×540";
    }
  }

  // ==================== RENDERING ====================
  // Distinct state palettes: idle (warm brass), selected (bright white-gold halo), completed (seafoam-emerald locked)

  function getStatePalette(objState) {
    if (objState === "completed") {
      return {
        primary: "#63e2b7",
        mid: "#33a382",
        dark: "#174b3d",
        stroke: "#b8ffea",
        halo: "rgba(99, 226, 183, 0.34)",
      };
    }
    if (objState === "selected") {
      return {
        primary: "#fff7d6",
        mid: "#ffd269",
        dark: "#9e6b1e",
        stroke: "#fff2c2",
        halo: "rgba(255, 224, 130, 0.42)",
      };
    }
    return {
      primary: "#f5cc74",
      mid: "#c78b33",
      dark: "#6b4818",
      stroke: "#d9a44a",
      halo: null,
    };
  }

  function drawBackground() {
    const waterGrad = ctx.createLinearGradient(0, 0, LOGICAL_W, LOGICAL_H);
    waterGrad.addColorStop(0, "#122128");
    waterGrad.addColorStop(0.55, "#182e37");
    waterGrad.addColorStop(1, "#101e24");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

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

      ctx.fillStyle = "rgba(30, 52, 60, 0.45)";
      ctx.beginPath();
      ctx.ellipse(-tp.rx * 0.35, tp.ry * 0.15, 10, 6, 0.2, 0, Math.PI * 2);
      ctx.ellipse(tp.rx * 0.28, -tp.ry * 0.2, 7, 5, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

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
    const berth = objects.mooringBerth;
    const pal = getStatePalette(berth.state);

    ctx.save();
    ctx.translate(berth.position.x, berth.position.y);

    if (pal.halo) {
      ctx.fillStyle = pal.halo;
      ctx.beginPath();
      ctx.arc(0, 0, berth.shape.radius + 6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.setLineDash(berth.state === "completed" ? [] : [6, 5]);
    ctx.strokeStyle = berth.state === "idle" ? "rgba(232, 179, 84, 0.45)" : pal.primary;
    ctx.lineWidth = berth.state === "idle" ? 2 : 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, berth.shape.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = berth.state === "completed" ? pal.primary : "rgba(232, 179, 84, 0.82)";
    ctx.font = "600 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(berth.state === "completed" ? "BERTH LOCKED" : "MOORING BERTH", 0, berth.shape.radius + 14);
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
    const drum = objects.capstanDrum;
    const chain = objects.anchorChain;
    const pal = getStatePalette(chain.state);

    const cleat = getBargeCleatPos();
    const startX = drum.position.x + 21;
    const startY = drum.position.y - 9;

    const dx = cleat.x - startX;
    const dy = cleat.y - startY;
    const dist = Math.hypot(dx, dy);
    const links = Math.max(4, Math.floor(dist / chain.shape.linkSpacing));
    const sag = (1 - chain.wound) * 26;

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
      ctx.strokeStyle = chain.state === "idle" ? (i % 2 === 0 ? "#d9a44a" : "#b88a44") : pal.primary;
      ctx.lineWidth = chain.state === "selected" ? 2.2 : 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBarge() {
    const barge = objects.heavyBarge;
    const pal = getStatePalette(barge.state);

    ctx.save();
    ctx.translate(barge.position.x, barge.position.y);
    ctx.rotate(barge.angle);

    ctx.fillStyle = "rgba(8, 16, 20, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 6, 65, 27, 0, 0, Math.PI * 2);
    ctx.fill();

    if (pal.halo) {
      ctx.strokeStyle = pal.halo;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 66, 26, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const hullGrad = ctx.createLinearGradient(-60, -22, 60, 22);
    hullGrad.addColorStop(0, "#b86b35");
    hullGrad.addColorStop(0.5, "#945125");
    hullGrad.addColorStop(1, "#6b3818");

    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = barge.state === "idle" ? "#1c130d" : pal.stroke;
    ctx.lineWidth = barge.state === "idle" ? 2.8 : 3.2;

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

    // Bow cleat
    ctx.fillStyle = pal.primary;
    ctx.strokeStyle = "#1c140d";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(-52, 3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const lanternGrad = ctx.createRadialGradient(40, 0, 2, 40, 0, 17);
    lanternGrad.addColorStop(0, barge.state === "completed" ? "rgba(120, 255, 210, 0.95)" : "rgba(255, 220, 128, 0.95)");
    lanternGrad.addColorStop(1, "rgba(255, 190, 70, 0)");
    ctx.fillStyle = lanternGrad;
    ctx.beginPath();
    ctx.arc(40, 0, 17, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = barge.state === "completed" ? "#b8ffea" : "#ffe394";
    ctx.beginPath();
    ctx.arc(40, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawCapstan() {
    const drum = objects.capstanDrum;
    const drumPal = getStatePalette(drum.state);

    ctx.save();
    ctx.translate(drum.position.x, drum.position.y);

    ctx.fillStyle = "rgba(10, 14, 16, 0.55)";
    ctx.beginPath();
    ctx.arc(3, 5, drum.shape.radius + 12, 0, Math.PI * 2);
    ctx.fill();

    if (drumPal.halo) {
      ctx.strokeStyle = drumPal.halo;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, drum.shape.radius + 13, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.rotate(drum.angle);
    ctx.fillStyle = "#2b231d";
    ctx.strokeStyle = "#140f0c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < drum.shape.teethCount; i++) {
      const a1 = (i / drum.shape.teethCount) * Math.PI * 2;
      const a2 = ((i + 0.55) / drum.shape.teethCount) * Math.PI * 2;
      const rOuter = drum.shape.radius + 9;
      const rInner = drum.shape.radius + 2;
      if (i === 0) ctx.moveTo(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter);
      else ctx.lineTo(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter);
      ctx.lineTo(Math.cos(a2) * rInner, Math.sin(a2) * rInner);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const drumGrad = ctx.createRadialGradient(-8, -8, 4, 0, 0, drum.shape.radius);
    drumGrad.addColorStop(0, drumPal.primary);
    drumGrad.addColorStop(0.6, drumPal.mid);
    drumGrad.addColorStop(1, drumPal.dark);
    ctx.fillStyle = drumGrad;
    ctx.strokeStyle = "#1c130b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, drum.shape.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#261d16";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-drum.shape.armRadius, 0);
    ctx.lineTo(drum.shape.armRadius, 0);
    ctx.stroke();

    ctx.strokeStyle = drumPal.mid;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-drum.shape.armRadius, 0);
    ctx.lineTo(drum.shape.armRadius, 0);
    ctx.stroke();

    ctx.fillStyle = "#261d16";
    ctx.strokeStyle = drumPal.primary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(-drum.shape.radius - 8, -drum.shape.radius + 5);
    ctx.rotate(-0.35 + drum.pawlKick * 0.25);
    ctx.fillStyle = drumPal.primary;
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

    // Draw the two interactive capstan nodes with distinct idle / selected / completed states
    for (const n of capstanNodes) {
      const pal = getStatePalette(n.state);
      ctx.save();
      ctx.translate(n.position.x, n.position.y);

      if (pal.halo) {
        ctx.fillStyle = pal.halo;
        ctx.beginPath();
        ctx.arc(0, 0, n.shape.radius + 8, 0, Math.PI * 2);
        ctx.fill();
      }

      const nodeGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, n.shape.radius);
      nodeGrad.addColorStop(0, pal.primary);
      nodeGrad.addColorStop(0.55, pal.mid);
      nodeGrad.addColorStop(1, pal.dark);

      ctx.fillStyle = nodeGrad;
      ctx.strokeStyle = n.state === "idle" ? "#1a120b" : pal.stroke;
      ctx.lineWidth = n.state === "idle" ? 2.5 : 3;
      ctx.beginPath();
      ctx.arc(0, 0, n.shape.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (n.state === "completed") {
        ctx.strokeStyle = "#0e2b22";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(-1, 3.5);
        ctx.lineTo(5, -3.5);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function drawFirstInteractionHint() {
    if (state.hintOpacity <= 0.01) return;

    const targetNode = capstanNodes[0];
    const pulse = 1 + Math.sin(state.time * 4.5) * 0.14;

    ctx.save();
    ctx.globalAlpha = state.hintOpacity;

    ctx.strokeStyle = "#ffe08a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(targetNode.position.x, targetNode.position.y, (targetNode.shape.radius + 8) * pulse, 0, Math.PI * 2);
    ctx.stroke();

    const boxX = targetNode.position.x + 22;
    const boxY = targetNode.position.y - 40;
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

  function drawCollectibles() {
    for (const item of collectibles) {
      ctx.save();
      ctx.translate(item.position.x, item.position.y);

      if (item.collected) {
        // Empty spot after single collection: revisiting does not re-collect
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(126, 168, 178, 0.25)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, item.radius * 0.75, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const pulse = 1 + Math.sin(state.time * 3.5) * 0.1;
        ctx.fillStyle = "rgba(107, 240, 255, 0.16)";
        ctx.beginPath();
        ctx.arc(0, 0, item.radius * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#6bf0ff";
        ctx.strokeStyle = "#10232b";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(9, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-9, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#d9faff";
        ctx.font = "600 10px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(item.label, 0, -16);
      }

      ctx.restore();
    }
  }

  function drawBlockerLanes() {
    const isTelegraphing = state.time < 1.0;
    for (const blocker of movingBlockers) {
      const topY = blocker.baseY - blocker.ampY;
      const bottomY = blocker.baseY + blocker.ampY;
      const laneW = blocker.radius * 2;
      const pulse = isTelegraphing ? 0.22 + Math.sin(state.time * 10) * 0.08 : 0.1;

      ctx.save();
      // Shaded hazard corridor showing full sweep bounds
      ctx.fillStyle = `rgba(224, 90, 71, ${pulse})`;
      ctx.fillRect(blocker.x - blocker.radius, topY - blocker.radius, laneW, bottomY - topY + laneW);

      // Dashed center travel track
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = isTelegraphing ? "rgba(255, 148, 128, 0.72)" : "rgba(255, 128, 108, 0.34)";
      ctx.lineWidth = isTelegraphing ? 2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(blocker.x, topY);
      ctx.lineTo(blocker.x, bottomY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Top and bottom lane end-cap markers
      ctx.strokeStyle = "rgba(255, 138, 120, 0.55)";
      ctx.lineWidth = 2;
      for (const capY of [topY - blocker.radius, bottomY + blocker.radius]) {
        ctx.beginPath();
        ctx.moveTo(blocker.x - blocker.radius, capY);
        ctx.lineTo(blocker.x + blocker.radius, capY);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawMovingBlockers() {
    for (const blocker of movingBlockers) {
      ctx.save();
      ctx.translate(blocker.position.x, blocker.position.y);

      // Outer swirling moon-tide hazard ring
      ctx.strokeStyle = "rgba(255, 112, 92, 0.72)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, blocker.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(180, 48, 38, 0.35)";
      ctx.beginPath();
      ctx.arc(0, 0, blocker.radius - 3, 0, Math.PI * 2);
      ctx.fill();

      // Rotating inner eddy vanes
      ctx.rotate(state.time * 2.4);
      ctx.strokeStyle = "#ff9a8b";
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, blocker.radius * 0.55, a, a + 1.1);
        ctx.stroke();
      }

      ctx.restore();
    }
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
    drawBlockerLanes();
    drawCollectibles();
    drawMovingBlockers();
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

  loadLevel(1);
  if (typeof globalThis !== "undefined") {
    globalThis.__halcyon = {
      LEVELS,
      state,
      objects,
      get collectibles() { return collectibles; },
      get movingBlockers() { return movingBlockers; },
      loadLevel,
      windRope,
      releaseRope,
      resetScene,
      clearHeldInputs,
      toCanvasCoords,
      findHitNode,
      isBargeTouchingCircle,
      update,
    };
  }
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(frame);
  }
})();
