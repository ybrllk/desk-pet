const { EventEmitter } = require("events");

const STATE_PRIORITY = {
  alert: 100,
  error: 90,
  juggling: 80,
  typing: 70,
  thinking: 60,
  happy: 40,
  idle: 10,
};

const VALID_STATES = new Set([
  "idle",
  "walk",
  "drag",
  "falling",
  "sleep",
  "happy",
  "grooming",
  "thinking",
  "typing",
  "juggling",
  "alert",
  "error",
  "mini",
  "eat",
  "drink",
  "hang-top",
  "hang-side",
  "stretch",
  "loaf",
  "belly-rub",
  "box-sit",
]);

class CollarStateMachine extends EventEmitter {
  constructor(options = {}) {
    super();
    this.sessionTtlMs = options.sessionTtlMs ?? 10 * 60 * 1000;
    this.happyDurationMs = options.happyDurationMs ?? 4500;
    this.errorDurationMs = options.errorDurationMs ?? 6000;
    this.now = options.now ?? (() => Date.now());

    this.sessions = new Map();
    this.pendingPermissions = new Map();
    this.dnd = false;
    this.miniMode = false;
    this.manualPreviewState = null;
    this.manualPreviewUntil = 0;
    this.lastSnapshot = null;
  }

  setDnd(enabled) {
    this.dnd = Boolean(enabled);
    this._emitIfChanged();
  }

  setMiniMode(enabled) {
    this.miniMode = Boolean(enabled);
    this._emitIfChanged();
  }

  setManualPreview(state, durationMs = 0) {
    if (!state) {
      this.manualPreviewState = null;
      this.manualPreviewUntil = 0;
    } else if (VALID_STATES.has(state)) {
      this.manualPreviewState = state;
      this.manualPreviewUntil = durationMs > 0 ? this.now() + durationMs : 0;
    }
    this._emitIfChanged();
  }

  /**
   * Ingest a normalized agent event from Claude Code, Antigravity, or HTTP webhook.
   * @param {object} event
   */
  ingestEvent(event = {}) {
    const ts = this.now();
    const agent = String(event.agent || "custom").toLowerCase();
    const sessionId = String(event.sessionId || `${agent}:default`);
    const type = String(event.event || event.state || "idle");
    const detail = event.detail ? String(event.detail) : "";
    const toolName = event.toolName ? String(event.toolName) : "";

    const existing = this.sessions.get(sessionId) || {
      sessionId,
      agent,
      state: "idle",
      detail: "",
      toolName: "",
      subagents: 0,
      updatedAt: ts,
      expiresAt: 0,
    };

    existing.agent = agent;
    existing.updatedAt = ts;
    existing.expiresAt = 0;
    if (detail) existing.detail = detail;
    if (toolName) existing.toolName = toolName;

    switch (type) {
      case "SessionStart":
        existing.state = "idle";
        existing.detail = detail || "Session connected";
        existing.subagents = 0;
        break;
      case "SessionEnd":
        this.sessions.delete(sessionId);
        this._emitIfChanged();
        return this.getSnapshot();
      case "UserPromptSubmit":
      case "PreInvocation":
      case "thinking":
        existing.state = "thinking";
        existing.detail = detail || "Thinking...";
        break;
      case "PreToolUse":
      case "typing":
        existing.state = "typing";
        existing.detail = toolName ? `Running ${toolName}` : detail || "Working...";
        break;
      case "PostToolUse":
        existing.state = event.isError ? "error" : "typing";
        existing.detail = event.isError
          ? detail || `${toolName || "Tool"} failed`
          : toolName
            ? `Finished ${toolName}`
            : detail || "Working...";
        if (event.isError) existing.expiresAt = ts + this.errorDurationMs;
        break;
      case "PostInvocation":
      case "Stop":
      case "happy":
        existing.state = "happy";
        existing.subagents = 0;
        existing.detail = detail || "Task complete!";
        existing.expiresAt = ts + this.happyDurationMs;
        break;
      case "SubagentStart":
        existing.subagents = Math.max(0, existing.subagents) + 1;
        existing.state = existing.subagents >= 2 ? "juggling" : "typing";
        existing.detail =
          existing.subagents >= 2
            ? `Juggling ${existing.subagents} subagents`
            : "1 subagent active";
        break;
      case "SubagentStop":
        existing.subagents = Math.max(0, existing.subagents - 1);
        if (existing.subagents >= 2) {
          existing.state = "juggling";
          existing.detail = `Juggling ${existing.subagents} subagents`;
        } else if (existing.subagents === 1) {
          existing.state = "typing";
          existing.detail = "1 subagent active";
        } else {
          existing.state = "thinking";
          existing.detail = "Wrapping up...";
        }
        break;
      case "Notification":
      case "alert":
        existing.state = "alert";
        existing.detail = detail || "Needs your attention";
        existing.expiresAt = ts + 8000;
        break;
      case "Error":
      case "error":
        existing.state = "error";
        existing.detail = detail || "Something went wrong";
        existing.expiresAt = ts + this.errorDurationMs;
        break;
      case "idle":
      default:
        existing.state = VALID_STATES.has(type) ? type : "idle";
        break;
    }

    this.sessions.set(sessionId, existing);
    this._emitIfChanged();
    return this.getSnapshot();
  }

  addPendingPermission(request) {
    this.pendingPermissions.set(request.id, {
      ...request,
      createdAt: this.now(),
    });
    this._emitIfChanged();
  }

  resolvePendingPermission(id) {
    const existed = this.pendingPermissions.delete(id);
    if (existed) {
      this._emitIfChanged();
    }
    return existed;
  }

  prune() {
    const ts = this.now();
    let changed = false;

    if (this.manualPreviewState && this.manualPreviewUntil > 0 && ts >= this.manualPreviewUntil) {
      this.manualPreviewState = null;
      this.manualPreviewUntil = 0;
      changed = true;
    }

    for (const [id, session] of this.sessions.entries()) {
      if (session.expiresAt > 0 && ts >= session.expiresAt) {
        session.state = "idle";
        session.detail = "";
        session.expiresAt = 0;
        changed = true;
      } else if (ts - session.updatedAt > this.sessionTtlMs) {
        this.sessions.delete(id);
        changed = true;
      }
    }

    if (changed) {
      this._emitIfChanged();
    }
    return this.getSnapshot();
  }

  getSnapshot() {
    const ts = this.now();

    // Check expired manual preview inline without mutating unexpectedly
    const previewActive =
      this.manualPreviewState &&
      (this.manualPreviewUntil === 0 || ts < this.manualPreviewUntil);

    if (previewActive) {
      return {
        state: this.manualPreviewState,
        isAgentBusy: !["idle", "walk", "sleep", "grooming", "mini"].includes(this.manualPreviewState),
        isManualPreview: true,
        dnd: this.dnd,
        miniMode: this.miniMode,
        activeAgent: "preview",
        detail: `Preview: ${this.manualPreviewState}`,
        sessionCount: this.sessions.size,
        subagentCount: 0,
        pendingPermissions: Array.from(this.pendingPermissions.values()),
      };
    }

    if (this.dnd) {
      return {
        state: this.miniMode ? "mini" : "sleep",
        isAgentBusy: false,
        isManualPreview: false,
        dnd: true,
        miniMode: this.miniMode,
        activeAgent: null,
        detail: "Do Not Disturb",
        sessionCount: this.sessions.size,
        subagentCount: 0,
        pendingPermissions: [],
      };
    }

    let totalSubagents = 0;
    let bestSession = null;
    let bestPriority = 0;

    for (const session of this.sessions.values()) {
      totalSubagents += session.subagents || 0;
      const prio = STATE_PRIORITY[session.state] || 0;
      if (
        prio > bestPriority ||
        (prio === bestPriority && bestSession && session.updatedAt > bestSession.updatedAt)
      ) {
        bestPriority = prio;
        bestSession = session;
      }
    }

    let resolvedState = bestSession ? bestSession.state : "idle";
    let resolvedAgent = bestSession ? bestSession.agent : null;
    let resolvedDetail = bestSession ? bestSession.detail : "";

    // Aggregate subagent juggling across concurrent sessions
    if (totalSubagents >= 2 && (STATE_PRIORITY[resolvedState] || 0) < STATE_PRIORITY.juggling) {
      resolvedState = "juggling";
      resolvedDetail = `Juggling ${totalSubagents} subagents`;
    }

    // Pending Claude Code permission always takes top priority
    if (this.pendingPermissions.size > 0) {
      const latest = Array.from(this.pendingPermissions.values()).at(-1);
      resolvedState = "alert";
      resolvedAgent = latest.agent || "claude-code";
      resolvedDetail = `Approve ${latest.toolName || "tool"}?`;
    }

    const isAgentBusy = ["alert", "error", "juggling", "typing", "thinking"].includes(resolvedState);

    return {
      state: this.miniMode && !isAgentBusy ? "mini" : resolvedState,
      rawAgentState: resolvedState,
      isAgentBusy,
      isManualPreview: false,
      dnd: false,
      miniMode: this.miniMode,
      activeAgent: resolvedState === "idle" ? null : resolvedAgent,
      detail: resolvedState === "idle" ? "" : resolvedDetail,
      sessionCount: this.sessions.size,
      subagentCount: totalSubagents,
      pendingPermissions: Array.from(this.pendingPermissions.values()),
    };
  }

  _emitIfChanged() {
    const snap = this.getSnapshot();
    const sig = JSON.stringify({
      state: snap.state,
      isAgentBusy: snap.isAgentBusy,
      dnd: snap.dnd,
      miniMode: snap.miniMode,
      activeAgent: snap.activeAgent,
      detail: snap.detail,
      pendingCount: snap.pendingPermissions.length,
    });
    if (sig !== this.lastSnapshot) {
      this.lastSnapshot = sig;
      this.emit("change", snap);
    }
  }
}

module.exports = {
  CollarStateMachine,
  STATE_PRIORITY,
  VALID_STATES,
};
