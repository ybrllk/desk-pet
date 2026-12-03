#!/usr/bin/env node
/**
 * Fail-open Claude Code hook client for Collar.
 * Reads Claude Code hook JSON from stdin and forwards state / PermissionRequest
 * to Collar's local HTTP server (127.0.0.1). Always fails open if Collar isn't running.
 */
const http = require("http");

const PORT = Number(process.env.COLLAR_PORT || 47821);
const EVENT_ARG = process.argv[2] || "";

function readStdin(timeoutMs = 1500) {
  return new Promise((resolve) => {
    let raw = "";
    const timer = setTimeout(() => resolve(raw), timeoutMs);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      raw += chunk;
    });
    process.stdin.on("end", () => {
      clearTimeout(timer);
      resolve(raw);
    });
    process.stdin.on("error", () => {
      clearTimeout(timer);
      resolve(raw);
    });
  });
}

function postJson(path, payload, timeoutMs) {
  return new Promise((resolve) => {
    const body = Buffer.from(JSON.stringify(payload), "utf8");
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: PORT,
        path,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": body.length,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(null);
    });
    req.on("error", () => resolve(null));
    req.write(body);
    req.end();
  });
}

function summarizeToolInput(toolInput) {
  if (!toolInput || typeof toolInput !== "object") return "";
  if (typeof toolInput.command === "string") return toolInput.command.slice(0, 140);
  if (typeof toolInput.file_path === "string") return toolInput.file_path.slice(0, 140);
  if (typeof toolInput.path === "string") return toolInput.path.slice(0, 140);
  if (typeof toolInput.pattern === "string") return toolInput.pattern.slice(0, 140);
  try {
    return JSON.stringify(toolInput).slice(0, 140);
  } catch {
    return "";
  }
}

async function main() {
  const raw = await readStdin();
  let input = {};
  try {
    input = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    input = {};
  }

  const eventName = EVENT_ARG || input.hook_event_name || "idle";
  const sessionId = input.session_id || "claude-code:default";
  const toolName = input.tool_name || "";
  const summary = summarizeToolInput(input.tool_input);

  if (eventName === "PermissionRequest") {
    const resp = await postJson(
      "/permission",
      {
        agent: "claude-code",
        sessionId,
        toolName: toolName || "Tool",
        summary,
        cwd: input.cwd || "",
      },
      125000
    );

    if (resp && (resp.decision === "allow" || resp.decision === "deny")) {
      const hookOut = {
        hookSpecificOutput: {
          hookEventName: "PermissionRequest",
          decision: {
            behavior: resp.decision,
            ...(resp.decision === "deny" ? { message: "Denied via Collar desktop pet" } : {}),
          },
        },
      };
      process.stdout.write(JSON.stringify(hookOut) + "\n");
    }
    return;
  }

  await postJson(
    "/event",
    {
      agent: "claude-code",
      sessionId,
      event: eventName,
      toolName,
      detail: summary || input.message || "",
      isError: Boolean(input.is_error),
    },
    1800
  );
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
