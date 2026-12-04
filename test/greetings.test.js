const test = require("node:test");
const assert = require("node:assert/strict");
const { CollarGreetings, getTimeOfDayGreeting } = require("../src/main/greetings");

test("returns appropriate time-of-day greetings", () => {
  assert.match(getTimeOfDayGreeting(new Date("2026-12-03T08:00:00")).text, /Good morning/i);
  assert.match(getTimeOfDayGreeting(new Date("2026-12-03T14:00:00")).text, /Good afternoon/i);
  assert.match(getTimeOfDayGreeting(new Date("2026-12-03T20:00:00")).text, /Good evening/i);
  assert.match(getTimeOfDayGreeting(new Date("2026-12-03T02:00:00")).text, /Working late/i);
});

test("fires hydration reminders and 2h/4h/5h uptime milestones while respecting DND", () => {
  let clock = 0;
  const g = new CollarGreetings({ now: () => clock });

  // Nothing due at start
  assert.equal(g.tick({ hydrationIntervalMinutes: 90 }), null);

  // At 90 min -> hydration reminder
  clock = 90 * 60 * 1000;
  const h1 = g.tick({ hydrationIntervalMinutes: 90 });
  assert.equal(h1.kind, "hydration");
  assert.equal(h1.icon, "water");

  // Suppressed during DND
  clock = 2 * 60 * 60 * 1000;
  assert.equal(g.tick({ dnd: true }), null);

  // When DND ends -> 2h milestone fires once
  const m2 = g.tick({ dnd: false });
  assert.equal(m2.kind, "milestone");
  assert.equal(m2.hours, 2);
  assert.equal(g.tick({ dnd: false }), null);

  // Jump to 5 hours -> fires 4h then 5h milestone
  clock = 5 * 60 * 60 * 1000;
  const m4 = g.tick({ dnd: false });
  assert.equal(m4.hours, 4);
  const m5 = g.tick({ dnd: false });
  assert.equal(m5.hours, 5);
  assert.match(m5.text, /5 hours/);
  assert.equal(m5.pose, "stretch");
});
