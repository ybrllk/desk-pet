#!/usr/bin/env node
/**
 * Fail-open Antigravity CLI hook client for Collar (state-only).
 * Mirrors PreInvocation, PostToolUse, PostInvocation, and Stop events to Collar's
 * local HTTP server and always prints a valid empty JSON object so Antigravity never blocks.
 */
const http = require("http");

const PORT = Number(process.env.COLLAR_PORT || 47821);
const EVENT_ARG = process.argv[2] || "";

function readStdin(timeoutMs = 1200) {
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

function postEvent(payload, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const body = Buffer.from(JSON.stringify(payload), "utf8");
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: PORT,
        path: "/event",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": body.length,
        },
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        res.on("end", resolve);
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve();
    });
    req.on("error", () => resolve());
    req.write(body);
    req.end();
  });
}

async function main() {
  const raw = await readStdin();
  let input = {};
  try {
    input = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    input = {};
  }

  const eventName = EVENT_ARG || input.hook_event_name || input.event || "PreInvocation";
  const sessionId = input.session_id || input.conversation_id || "antigravity:default";
  const toolName = input.tool_name || input.tool || "";

  await postEvent({
    agent: "antigravity",
    sessionId,
    event: eventName,
    toolName,
    detail: input.summary || toolName || "",
    isError: Boolean(input.is_error || input.error),
  });
}

main()
  .catch(() => {})
  .finally(() => {
    // Antigravity expects valid JSON on stdout; empty object is a clean no-op pass-through.
    process.stdout.write("{}\n");
    process.exit(0);
  });
