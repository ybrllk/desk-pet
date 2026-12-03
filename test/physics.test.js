const test = require("node:test");
const assert = require("node:assert/strict");
const { RoamerPhysics } = require("../src/main/physics");

test("applies gravity when dropped from top and settles on taskbar floor", () => {
  const phys = new RoamerPhysics({
    bounds: { x: 0, y: 0, width: 1200, height: 700 },
    petSize: 160,
    bottomOffset: 6,
    random: () => 0.5,
  });

  phys.dropFromTop();
  assert.equal(phys.getState().locomotion, "falling");
  assert.equal(phys.getState().onFloor, false);

  for (let i = 0; i < 240; i++) {
    phys.step(16.67, { isAgentBusy: false });
  }

  const end = phys.getState();
  assert.equal(end.onFloor, true);
  assert.equal(end.y, phys.floorY());
});

test("Smart Pause immediately stops roaming when AI agent becomes busy", () => {
  const phys = new RoamerPhysics({
    bounds: { x: 0, y: 0, width: 1200, height: 700 },
    petSize: 160,
    random: () => 0.1, // always chooses walk
  });

  // Advance until walking starts
  for (let i = 0; i < 200; i++) phys.step(16.67, { isAgentBusy: false });
  assert.equal(phys.getState().locomotion, "walk");
  const posBeforeBusy = phys.getState().x;

  // Agent becomes busy -> Collar pauses walking immediately
  const busyState = phys.step(16.67, { isAgentBusy: true });
  assert.equal(busyState.locomotion, "idle");
  assert.equal(busyState.vx, 0);
  assert.equal(busyState.x, posBeforeBusy);
});

test("transitions to sleep after idle timeout and wakes on pet reaction", () => {
  const phys = new RoamerPhysics({
    bounds: { x: 0, y: 0, width: 1200, height: 700 },
    petSize: 160,
    sleepAfterMs: 1000,
    roamingEnabled: false,
  });

  for (let i = 0; i < 30; i++) phys.step(50, { isAgentBusy: false });
  assert.equal(phys.getState().locomotion, "sleep");

  phys.triggerPetReaction(2000);
  const awake = phys.step(16.67, { isAgentBusy: false });
  assert.equal(awake.locomotion, "happy");
});
