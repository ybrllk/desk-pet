const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const { CollarStateMachine } = require("../src/main/state-machine");
const { CollarServer } = require("../src/main/server");

function postJson(port, urlPath, payload) {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(JSON.stringify(payload), "utf8");
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: urlPath,
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": body.length },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
      }
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

test("ingests events and completes long-polled Claude Code permission round-trip", async () => {
  const sm = new CollarStateMachine();
  let capturedReq = null;
  const srv = new CollarServer({
    port: 0,
    stateMachine: sm,
    onPermissionRequest: (req) => {
      capturedReq = req;
    },
  });

  const port = await srv.start();
  try {
    const evRes = await postJson(port, "/event", {
      agent: "claude-code",
      sessionId: "s1",
      event: "PreToolUse",
      toolName: "Edit",
    });
    assert.equal(evRes.status, 200);
    assert.equal(evRes.json.snapshot.state, "typing");

    // Start long-poll permission request and resolve it asynchronously
    const permPromise = postJson(port, "/permission", {
      agent: "claude-code",
      sessionId: "s1",
      toolName: "Bash",
      summary: "npm test",
    });

    // Wait briefly for server to register pending waiter
    await new Promise((r) => setTimeout(r, 40));
    assert.ok(capturedReq, "expected permission request callback");
    assert.equal(sm.getSnapshot().state, "alert");

    const resolved = srv.resolvePermission(capturedReq.id, "allow");
    assert.equal(resolved, true);

    const permRes = await permPromise;
    assert.equal(permRes.status, 200);
    assert.equal(permRes.json.decision, "allow");
    assert.equal(sm.getSnapshot().state, "typing");
  } finally {
    await srv.stop();
  }
});
