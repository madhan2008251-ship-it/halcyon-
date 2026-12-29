const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function createMockElement(id) {
  return {
    id,
    textContent: "",
    style: {},
    classList: {
      add() {},
      remove() {},
      toggle() {},
    },
    addEventListener() {},
    setPointerCapture() {},
    getBoundingClientRect() {
      // Simulate a 1920x1080 CSS-scaled canvas (2x logical 960x540)
      return { left: 0, top: 0, width: 1920, height: 1080 };
    },
    getContext() {
      return {};
    },
  };
}

const elements = new Map();
const listeners = { window: {}, document: {}, elements: {} };
const getEl = (id) => {
  if (!elements.has(id)) {
    const el = createMockElement(id);
    el.addEventListener = (ev, fn) => {
      listeners.elements[`${id}:${ev}`] = fn;
    };
    elements.set(id, el);
  }
  return elements.get(id);
};

const sandbox = {
  console,
  Math,
  Set,
  performance: { now: () => 0 },
  document: {
    hidden: false,
    getElementById: getEl,
    addEventListener(ev, fn) {
      listeners.document[ev] = fn;
    },
  },
  window: {
    addEventListener(ev, fn) {
      listeners.window[ev] = fn;
    },
  },
  requestAnimationFrame: undefined,
};
sandbox.globalThis = sandbox;

const code = fs.readFileSync(path.join(__dirname, "game.js"), "utf8");
vm.runInNewContext(code, sandbox, { filename: "game.js" });

const api = sandbox.__halcyon;
assert(api, "__halcyon test API should be exposed");

// 1. Test canvas coordinates for clicks & valid action
api.resetScene();
const nodeA = api.objects.capstanNodeA;
const mapped = api.toCanvasCoords(nodeA.position.x * 2, nodeA.position.y * 2);
assert(Math.abs(mapped.x - nodeA.position.x) < 0.01, "Canvas X mapping should match logical 960x540");
assert(Math.abs(mapped.y - nodeA.position.y) < 0.01, "Canvas Y mapping should match logical 960x540");
assert.strictEqual(api.findHitNode(mapped), 0, "Mapped canvas click should hit capstanNodeA");

const prevWound = api.objects.anchorChain.wound;
api.windRope(0.6);
assert(api.objects.anchorChain.wound > prevWound, "Valid windRope action should advance anchorChain.wound");

// Move barge sprite bounds onto data-1 and verify collection
const d1 = api.collectibles[0];
api.objects.heavyBarge.position.x = d1.position.x;
api.objects.heavyBarge.position.y = d1.position.y;
api.update(0.016);
assert.strictEqual(d1.collected, true, "Valid sprite-bounds contact should collect data-1");
assert.strictEqual(api.collectibles[1].collected, false, "Remaining data-2 should stay uncollected");
assert.strictEqual(api.collectibles[2].collected, false, "Remaining data-3 should stay uncollected");

// 2. Prevent double credit when revisiting / overlapping collected spot
for (let i = 0; i < 5; i++) {
  api.objects.heavyBarge.position.x = d1.position.x;
  api.objects.heavyBarge.position.y = d1.position.y;
  api.update(0.016);
}
const collectedAfterRevisit = api.collectibles.filter((c) => c.collected).length;
assert.strictEqual(collectedAfterRevisit, 1, "Double credit must be prevented on already-collected spot");

// 3. Near miss: barge just outside sprite-bounds contact threshold of data-2
const d2 = api.collectibles[1];
api.objects.heavyBarge.angle = 0;
const nearMissOffset = api.objects.heavyBarge.shape.width * 0.5 + d2.radius + 3;
api.objects.heavyBarge.position.x = d2.position.x - nearMissOffset;
api.objects.heavyBarge.position.y = d2.position.y;
assert.strictEqual(
  api.isBargeTouchingCircle(api.objects.heavyBarge, d2.position, d2.radius),
  false,
  "Near miss outside sprite bounds should not register contact"
);
api.update(0.016);
assert.strictEqual(d2.collected, false, "Near miss must not collect data-2");

// 4. Held input: holding KeyD winds continuously across ticks, and clearHeldInputs stops it
api.resetScene();
api.state.heldKeys.add("KeyD");
const woundBeforeHold = api.objects.anchorChain.wound;
for (let i = 0; i < 10; i++) {
  api.update(0.05);
}
const woundAfterHold = api.objects.anchorChain.wound;
assert(woundAfterHold > woundBeforeHold, "Held KeyD should wind rope across update ticks");

api.clearHeldInputs();
assert.strictEqual(api.state.heldKeys.size, 0, "clearHeldInputs should release all held keys");
api.update(0.05);
assert.strictEqual(api.objects.anchorChain.wound, woundAfterHold, "No further winding after held input cleared");

// 5. HUD updates from game state and freezes on completion
api.resetScene();
for (let i = 0; i < 40; i++) api.update(0.05);
assert.strictEqual(getEl("elapsedValue").textContent, "00:02", "Elapsed HUD should update during active play");

api.collectibles.forEach((c) => { c.collected = true; });
api.objects.anchorChain.wound = 1;
api.objects.heavyBarge.position.x = api.objects.mooringBerth.position.x;
api.objects.heavyBarge.position.y = api.objects.mooringBerth.position.y;
api.update(0.05);
assert.strictEqual(api.state.moored, true, "Barge should be moored once all data is collected");
assert.strictEqual(api.state.hudFrozen, true, "HUD should freeze on completion");
assert(getEl("victoryReason").textContent.includes("All 3 scientific data readings collected"), "Victory reason should be shown");

const frozenElapsed = api.state.elapsedTime;
const frozenElapsedText = getEl("elapsedValue").textContent;
for (let i = 0; i < 20; i++) api.update(0.1);
assert.strictEqual(api.state.elapsedTime, frozenElapsed, "Elapsed time must remain frozen after completion");
assert.strictEqual(getEl("elapsedValue").textContent, frozenElapsedText, "Elapsed HUD readout must stay frozen");

// 6. Winnable directly from play (steady winding without hitting redline)
api.resetScene();
for (let step = 0; step < 30; step++) {
  api.windRope(0.6);
  for (let t = 0; t < 20; t++) api.update(0.05);
  if (api.state.moored) break;
}
assert.strictEqual(api.state.overpressured, false, "Steady play should not overpressure");
assert.strictEqual(api.state.moored, true, "Level 1 must be winnable directly from play");
assert(api.collectibles.every((c) => c.collected), "All 3 collectibles should be collected during play");

// 7. Stated failure condition (critical redline) and clean reset via R key
api.resetScene();
for (let i = 0; i < 8; i++) api.windRope(0.6);
api.update(0.016);
assert.strictEqual(api.state.overpressured, true, "Rapid over-ratcheting should trigger critical redline failure");
assert(getEl("redlineReason").textContent.includes("Failure reason:"), "Failure reason should be displayed");

listeners.window.keydown({ code: "KeyR", repeat: false });
assert.strictEqual(api.state.overpressured, false, "R key should reset overpressured state");
assert.strictEqual(api.state.moored, false, "R key should reset moored state");
assert.strictEqual(api.state.hudFrozen, false, "R key should unfreeze HUD");
assert.strictEqual(api.state.elapsedTime, 0, "R key should reset elapsed time");
assert.strictEqual(api.objects.anchorChain.wound, 0, "R key should reset chain wound");
assert(api.collectibles.every((c) => !c.collected), "R key should reset all collectibles");

// 8. Level 2 transition via Next button, moving blockers, tighter timing, and transient state cleanup
api.state.ripples.push({ x: 100, y: 100, r: 5, alpha: 0.5 });
api.state.heldKeys.add("KeyD");
listeners.elements["nextLevelBtn:click"]();
assert.strictEqual(api.state.currentLevel, 2, "Next button should switch to Level 2");
assert.strictEqual(api.state.ripples.length, 0, "Transition should clear transient ripples");
assert.strictEqual(api.state.heldKeys.size, 0, "Transition should clear transient heldKeys");
assert.strictEqual(api.state.timeRemaining, 45, "Level 2 should start with 45s tighter tide timer");
assert.strictEqual(api.movingBlockers.length, 2, "Level 2 should have 2 moving blockers");
assert.strictEqual(api.collectibles.length, 4, "Level 2 should have 4 scientific data collectibles");

const b1 = api.movingBlockers[0];
api.objects.heavyBarge.position.x = b1.position.x;
api.objects.heavyBarge.position.y = b1.position.y;
api.update(0.016);
assert.strictEqual(api.state.blocked, true, "Touching moving blocker should trigger failure");
assert(getEl("redlineReason").textContent.includes("moving moon-tide blocker"), "Blocker failure reason should be shown");

api.resetScene();
assert.strictEqual(api.state.blocked, false, "Reset should clear blocked state");
assert.strictEqual(api.state.timeRemaining, 45, "Reset should restore Level 2 tide timer");

api.state.timeRemaining = 0.01;
api.update(0.05);
assert.strictEqual(api.state.overpressured, true, "Timer expiry should trigger failure");
assert(getEl("redlineReason").textContent.includes("Tighter tide timer expired"), "Timer expiry reason should be shown");

// 9. Level 2: test waiting in safe pocket, passing through open gap, and restart restoring opening state
api.resetScene();
// Wait for 2.5s at start (during 1.0s lane telegraph + initial blocker sweep) without moving
for (let i = 0; i < 20; i++) {
  api.update(0.05);
}
assert.strictEqual(api.state.blocked, false, "Waiting before blocker-1 must remain safe");

// Pass cleanly through open gaps across both blockers to win Level 2
for (let t = 0; t < 900; t++) {
  const b = api.objects.heavyBarge;
  const blockerAhead = api.movingBlockers.find((m) => b.position.x - 65 > m.position.x + 16 && b.position.x - 65 < m.position.x + 75);
  const inBlockerZone = api.movingBlockers.some((m) => Math.abs(b.position.x - m.position.x) <= 82);
  const wait = blockerAhead && (Math.abs(blockerAhead.position.y - b.position.y) < 70 || api.state.pressure > 25);
  if ((inBlockerZone || !wait) && api.state.pressure < 75) {
    api.state.heldKeys.add("KeyD");
  } else {
    api.state.heldKeys.delete("KeyD");
  }
  api.update(0.05);
  if (api.state.moored || api.state.blocked || api.state.overpressured) break;
}
assert.strictEqual(api.state.moored, true, "Passing through open blocker gaps should win Level 2");
assert.strictEqual(api.state.blocked, false, "Clean pass should not hit any blocker");
assert(api.collectibles.every((c) => c.collected), "All 4 Level 2 collectibles should be collected");

// Restart Level 2 and verify opening state is fully restored
listeners.window.keydown({ code: "KeyR", repeat: false });
assert.strictEqual(api.state.currentLevel, 2, "Restart should stay on Level 2");
assert.strictEqual(api.state.time, 0, "Restart should reset state.time to 0");
assert.strictEqual(api.state.timeRemaining, 45, "Restart should restore 45s tide timer");
assert.strictEqual(api.state.moored, false, "Restart should clear moored");
assert.strictEqual(api.state.blocked, false, "Restart should clear blocked");
assert.strictEqual(api.state.overpressured, false, "Restart should clear overpressured");
assert.strictEqual(api.state.hudFrozen, false, "Restart should unfreeze HUD");
assert.strictEqual(api.objects.anchorChain.wound, 0, "Restart should reset chain wound to 0");
assert.strictEqual(api.objects.heavyBarge.position.x, api.objects.heavyBarge.reset.x, "Restart should restore barge opening X");
assert.strictEqual(api.movingBlockers[0].position.y, api.movingBlockers[0].baseY, "Restart should restore blocker-1 opening Y");
assert.strictEqual(api.movingBlockers[1].position.y, api.movingBlockers[1].baseY, "Restart should restore blocker-2 opening Y");
assert(api.collectibles.every((c) => !c.collected), "Restart should restore all Level 2 collectibles to uncollected");

console.log("ALL_INTERACTION_TESTS_PASSED", {
  mappedClick: mapped,
  collectedAfterRevisit,
  woundAfterHold: Number(woundAfterHold.toFixed(4)),
  frozenElapsedText,
  level2Blockers: api.movingBlockers.length,
  level2Collectibles: api.collectibles.length,
});
