const test = require("node:test");
const assert = require("node:assert/strict");
const { CollarStateMachine } = require("../src/main/state-machine");

test("resolves highest-priority state across concurrent Claude Code and Antigravity sessions", () => {
  let clock = 1000;
  const sm = new CollarStateMachine({ now: () => clock });

  sm.ingestEvent({ agent: "antigravity", sessionId: "agy-1", event: "PreInvocation" });
  assert.equal(sm.getSnapshot().state, "thinking");
  assert.equal(sm.getSnapshot().isAgentBusy, true);

  sm.ingestEvent({ agent: "claude-code", sessionId: "cc-1", event: "PreToolUse", toolName: "Bash" });
  assert.equal(sm.getSnapshot().state, "typing");
  assert.equal(sm.getSnapshot().activeAgent, "claude-code");

  // Two subagents trigger juggling
  sm.ingestEvent({ agent: "claude-code", sessionId: "cc-1", event: "SubagentStart" });
  sm.ingestEvent({ agent: "claude-code", sessionId: "cc-1", event: "SubagentStart" });
  assert.equal(sm.getSnapshot().state, "juggling");
  assert.equal(sm.getSnapshot().subagentCount, 2);

  // Pending Claude Code permission always outranks juggling
  sm.addPendingPermission({ id: "p1", agent: "claude-code", toolName: "Bash", summary: "rm -rf /tmp/x" });
  assert.equal(sm.getSnapshot().state, "alert");
  assert.equal(sm.getSnapshot().pendingPermissions.length, 1);

  sm.resolvePendingPermission("p1");
  assert.equal(sm.getSnapshot().state, "juggling");
});

test("happy completion burst decays back to idle after happyDurationMs", () => {
  let clock = 1000;
  const sm = new CollarStateMachine({ now: () => clock, happyDurationMs: 4000 });

  sm.ingestEvent({ agent: "antigravity", sessionId: "agy-1", event: "Stop" });
  assert.equal(sm.getSnapshot().state, "happy");
  assert.equal(sm.getSnapshot().isAgentBusy, false);

  clock += 4500;
  sm.prune();
  assert.equal(sm.getSnapshot().state, "idle");
});

test("DND forces sleep and suppresses busy states", () => {
  const sm = new CollarStateMachine();
  sm.ingestEvent({ agent: "claude-code", sessionId: "cc-1", event: "PreToolUse", toolName: "Edit" });
  assert.equal(sm.getSnapshot().state, "typing");

  sm.setDnd(true);
  assert.equal(sm.getSnapshot().state, "sleep");
  assert.equal(sm.getSnapshot().isAgentBusy, false);
});
