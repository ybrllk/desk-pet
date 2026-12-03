const http = require("http");
const crypto = require("crypto");

/**
 * Local 127.0.0.1 HTTP event & permission bridge for Collar.
 *
 * Endpoints:
 *   GET  /health            -> { ok: true, app: "collar", state }
 *   POST /event             -> ingest normalized event from Claude Code, Antigravity, or custom HTTP caller
 *   POST /permission        -> long-poll permission request from Claude Code hook until user clicks Allow/Deny
 *                              (or fails open on timeout / DND / disabled bubbles)
 */
class CollarServer {
  constructor(options = {}) {
    this.port = options.port ?? 47821;
    this.host = "127.0.0.1";
    this.stateMachine = options.stateMachine;
    this.getPrefs = options.getPrefs || (() => ({ permissionBubblesEnabled: true, dnd: false }));
    this.permissionTimeoutMs = options.permissionTimeoutMs ?? 120000;
    this.onPermissionRequest = options.onPermissionRequest || (() => {});
    this.onPermissionResolved = options.onPermissionResolved || (() => {});

    this.server = null;
    this.pendingWaiters = new Map();
  }

  start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => this._handle(req, res));
      this.server.on("error", reject);
      this.server.listen(this.port, this.host, () => {
        const addr = this.server.address();
        this.port = addr.port;
        resolve(this.port);
      });
    });
  }

  stop() {
    for (const [id, waiter] of this.pendingWaiters.entries()) {
      clearTimeout(waiter.timer);
      waiter.finish({ decision: "defer", reason: "server-stopping" });
      this.pendingWaiters.delete(id);
    }
    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => resolve());
    });
  }

  resolvePermission(id, decision, extra = {}) {
    const waiter = this.pendingWaiters.get(id);
    if (!waiter) return false;
    clearTimeout(waiter.timer);
    this.pendingWaiters.delete(id);
    if (this.stateMachine) {
      this.stateMachine.resolvePendingPermission(id);
    }
    waiter.finish({ decision, ...extra });
    this.onPermissionResolved(id, decision);
    return true;
  }

  _readJson(req, limitBytes = 256 * 1024) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > limitBytes) {
          reject(new Error("Payload too large"));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => {
        if (!chunks.length) return resolve({});
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (err) {
          reject(err);
        }
      });
      req.on("error", reject);
    });
  }

  _sendJson(res, status, data) {
    if (res.writableEnded) return;
    const body = JSON.stringify(data);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body),
    });
    res.end(body);
  }

  async _handle(req, res) {
    const url = (req.url || "/").split("?")[0];

    if (req.method === "GET" && url === "/health") {
      return this._sendJson(res, 200, {
        ok: true,
        app: "collar",
        snapshot: this.stateMachine ? this.stateMachine.getSnapshot() : null,
      });
    }

    if (req.method === "POST" && url === "/event") {
      try {
        const body = await this._readJson(req);
        const snapshot = this.stateMachine ? this.stateMachine.ingestEvent(body) : null;
        return this._sendJson(res, 200, { ok: true, snapshot });
      } catch (err) {
        return this._sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === "POST" && url === "/permission") {
      let body;
      try {
        body = await this._readJson(req);
      } catch (err) {
        return this._sendJson(res, 400, { ok: false, error: err.message });
      }

      const prefs = this.getPrefs();
      if (prefs.dnd || !prefs.permissionBubblesEnabled) {
        return this._sendJson(res, 200, { decision: "defer", reason: prefs.dnd ? "dnd" : "disabled" });
      }

      const id = body.id || crypto.randomUUID();
      const request = {
        id,
        agent: body.agent || "claude-code",
        sessionId: body.sessionId || "claude-code:default",
        toolName: body.toolName || "Tool",
        summary: body.summary || "",
        cwd: body.cwd || "",
      };

      const finish = (payload) => this._sendJson(res, 200, { id, ...payload });
      const timer = setTimeout(() => {
        if (this.pendingWaiters.delete(id)) {
          if (this.stateMachine) this.stateMachine.resolvePendingPermission(id);
          finish({ decision: "defer", reason: "timeout" });
          this.onPermissionResolved(id, "defer");
        }
      }, this.permissionTimeoutMs);

      this.pendingWaiters.set(id, { finish, timer, request });

      // If Claude Code closes the HTTP connection (e.g. user answered in terminal), auto-dismiss!
      req.on("close", () => {
        if (!res.writableEnded && this.pendingWaiters.has(id)) {
          clearTimeout(timer);
          this.pendingWaiters.delete(id);
          if (this.stateMachine) this.stateMachine.resolvePendingPermission(id);
          this.onPermissionResolved(id, "dismissed-in-terminal");
        }
      });

      if (this.stateMachine) {
        this.stateMachine.addPendingPermission(request);
      }
      this.onPermissionRequest(request);
      return;
    }

    return this._sendJson(res, 404, { ok: false, error: "Not found" });
  }
}

module.exports = { CollarServer };
