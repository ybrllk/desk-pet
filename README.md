<p align="center">
  <img src="assets/icons/icon-256.png" width="128" alt="Collar — pixel black cat desktop pet icon" />
</p>

<h1 align="center">Collar</h1>
<p align="center">
  A pixel black cat desktop pet with a signature lime-green collar — roams your taskbar with playful physics and reacts live to <strong>Claude Code</strong> &amp; <strong>Antigravity</strong>.
</p>

## Features

- **Smart Taskbar Roamer**: Walks, naps, grooms, lets you drag & throw with gravity, and click-to-pet (blep + hearts!). Automatically pauses wandering whenever an AI coding agent gets busy.
- **12 Animated States + Edge-Peek Mini Mode**: `idle`, `walk`, `drag`, `falling`, `sleep`, `happy` (blep), `grooming`, `thinking`, `typing` (mini laptop), `juggling` (2+ subagents), `alert` (permission), `error`, plus double-click `mini` edge-peek mode.
- **Claude Code & Antigravity Integration**:
  - **Claude Code**: Live status reactions + stacked floating **Permission Bubbles** (`Ctrl+Shift+Y` Allow / `Ctrl+Shift+N` Deny).
  - **Antigravity CLI**: Live state reactions (`PreInvocation`, `PostToolUse`, `PostInvocation`, `Stop`), keeping Antigravity's native permission menu clean.
  - **1-Click Safe Hook Setup**: Toggle hooks from the System Tray or Settings — automatically creates a timestamped backup before touching `~/.claude/settings.json` or `~/.gemini/config/hooks.json`.
  - **Local HTTP Webhook**: Any local tool or script can drive Collar via `POST http://127.0.0.1:47821/event`.
- **Pluggable Themes**: Ships with **Collar (16-bit Black Cat)** and **Retro Chibi (32×32 Procedural)**. Drop custom `theme.json` packs into your user themes folder anytime.

## Quick Start (Windows / macOS)

```bash
npm install
npm start
```

- **Left-click**: Pet Collar (blep + hearts)
- **Drag & release**: Pick up and toss with taskbar gravity
- **Double-click**: Toggle Mini Edge-Peek mode
- **Right-click / System Tray**: Open Settings, 1-click Hook Installers, and the live 12-State Animation Tester

## Scripts

```bash
npm test                     # Run unit & sprite-asset tests
npm run build:win            # Build Windows NSIS installers (x64 & arm64)
npm run build:mac            # Build macOS .dmg & .zip
npm run install:claude-hooks # Optional CLI hook install for Claude Code
npm run install:antigravity-hooks # Optional CLI hook install for Antigravity
```
