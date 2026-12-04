<p align="center">
  <img src="assets/icons/icon-256.png" width="128" alt="Collar — pixel black cat desktop pet icon" />
</p>

<h1 align="center">Collar</h1>
<p align="center">
  A pixel black cat desktop pet with a signature lime-green collar — roams your taskbar with playful physics and reacts live to <strong>Claude Code</strong> &amp; <strong>Antigravity</strong>.
</p>

## Features

- **Smart Taskbar Roamer & Magnetic Border Cling**: Walks, loafs, sits in cardboard boxes, naps, grooms, lets you drag & throw with gravity, click-to-pet (blep + hearts, 3× click for belly rubs!), and **drag onto the Top, Left, or Right screen border** to hang/peek with paws over the edge. Automatically pauses roaming whenever an AI coding agent gets busy.
- **Cozy Corner Dock (3 Selectable Beds + Bowls)**: Draggable taskbar furniture strip featuring your choice of **Cozy Cat House**, **Plush Round Bed**, or **Cardboard Castle** (click to send Collar to sleep or wake up with a big stretch & yawn) plus **Food** and **Water** bowls.
- **21 Animated States**: `idle`, `walk`, `drag`, `falling`, `sleep`, `happy` (blep), `grooming`, `eat`, `drink`, `stretch`, `loaf`, `belly-rub`, `box-sit`, `hang-top`, `hang-side`, `mini`, `thinking`, `typing` (mini laptop), `juggling` (2+ subagents), `alert`, and `error`.
- **Smart Pixel Greetings & Launch on Startup**: Pixel-art speech box with 16×16 icons (`Gemini`, `Claude`, `Silent/DND`, `Sun`, `Water`, `Heart`), time-of-day greetings, configurable hydration nudges, uptime milestones (`"You've been up for 5 hours — good job!"`), and a 1-click **Launch on Startup** toggle in Settings & Tray.
- **Claude Code & Antigravity Integration**:
  - **Claude Code**: Live status reactions + stacked floating **Permission Bubbles** (`Ctrl+Shift+Y` Allow / `Ctrl+Shift+N` Deny).
  - **Antigravity CLI**: Live state reactions (`PreInvocation`, `PostToolUse`, `PostInvocation`, `Stop`), keeping Antigravity's native permission menu clean.
  - **1-Click Safe Hook Setup**: Toggle hooks from the System Tray or Settings — automatically creates a timestamped backup before touching `~/.claude/settings.json` or `~/.gemini/config/hooks.json`.
  - **Local HTTP Webhook**: Any local tool or script can drive Collar via `POST http://127.0.0.1:47821/event`.
- **Pluggable Themes**: Ships with **Collar (16-bit Black Cat)** and **Retro Chibi (32×32 Procedural)**. Drop custom `theme.json` packs into your user themes folder anytime.

---

## How AI Coding Hooks Work

When you turn on **AI Coding Hooks** (via **Tray → AI Coding Hooks** or **Settings**), Collar registers lightweight local bridge scripts (`src/hooks/claude-hook.js` and `src/hooks/antigravity-hook.js`) in your agent's config file:

1. **Live State Mirroring**: Whenever Claude Code or Antigravity starts a prompt, runs a tool, spawns subagents, hits an error, or finishes a task, the agent invokes the hook script, which sends a tiny JSON event to Collar's local `127.0.0.1:47821` server:
   - Prompt submitted (`UserPromptSubmit` / `PreInvocation`) → **Thinking**
   - Running tools (`PreToolUse` / `PostToolUse`) → **Typing** on a mini pixel laptop
   - 2+ concurrent subagents (`SubagentStart`) → **Juggling** glowing orbs
   - Tool failure → **Error**
   - Task finished (`Stop` / `PostInvocation`) → **Happy** (blep + hearts)
2. **Claude Code Permission Bubbles**: On `PermissionRequest`, Collar pops a floating **Allow / Deny** card in the bottom-right corner (`Ctrl+Shift+Y` / `Ctrl+Shift+N`). Answering directly in your terminal auto-dismisses the bubble.
3. **Fail-Open & Backup-Safe**: If Collar isn't running (or Do Not Disturb is on), hooks exit cleanly without blocking your coding agent. Enabling or disabling hooks always saves a timestamped backup first and leaves your other hooks untouched.

---

## Running on Another Laptop

### Option A: Regular Users (Installer)
Build a standalone installer once (`npm run build:win` on Windows or `npm run build:mac` on macOS) and share the file from `dist/`. Users just double-click the installer — no Node.js or Git required.

### Option B: Cloning from Source

**Prerequisites**: [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) (**v20 or v22 LTS recommended**).

#### macOS / Linux
```bash
git clone https://github.com/ybrllk/desk-pet.git
cd desk-pet
npm install
npm start
```

#### Windows (PowerShell)
```powershell
git clone https://github.com/ybrllk/desk-pet.git
cd desk-pet
npm.cmd install
npm.cmd start
```

> **Windows Troubleshooting**
> - **PowerShell blocks `npm`**: Use `npm.cmd` (as shown above), or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
> - **Electron binary fails to install** (common if npm blocks install scripts or on Node v26+):
>   ```powershell
>   npm.cmd install-scripts approve electron
>   npm.cmd rebuild electron
>   ```
>   If `node_modules\electron\dist\electron.exe` is still missing, extract the official Electron release directly with PowerShell:
>   ```powershell
>   $ver = node -p "require('./node_modules/electron/package.json').version"
>   $arch = if ([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -eq 'Arm64') { 'arm64' } else { 'x64' }
>   $zip = "$env:TEMP\electron-$ver-win32-$arch.zip"
>   Invoke-WebRequest "https://github.com/electron/electron/releases/download/v$ver/electron-v$ver-win32-$arch.zip" -OutFile $zip
>   Remove-Item -Recurse -Force node_modules\electron\dist -ErrorAction SilentlyContinue
>   Expand-Archive $zip -DestinationPath node_modules\electron\dist -Force
>   "electron.exe" | Set-Content -NoNewline -Encoding ascii node_modules\electron\path.txt
>   npm.cmd start
>   ```

#### Optional: 1-Click Windows Desktop Shortcut (No Terminal Window)
Run inside the `desk-pet` folder:
```powershell
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut("$env:USERPROFILE\Desktop\Collar.lnk")
$lnk.TargetPath = "$PWD\node_modules\electron\dist\electron.exe"
$lnk.Arguments = "."
$lnk.WorkingDirectory = "$PWD"
$lnk.IconLocation = "$PWD\assets\icons\icon.ico"
$lnk.Save()
```

---

## Controls

- **Left-click**: Pet Collar (blep + hearts)
- **Drag & release**: Pick up and toss with taskbar gravity
- **Double-click**: Toggle Mini Edge-Peek mode
- **Right-click / System Tray**: Open Settings, 1-click Hook Installers, and the live 12-State Animation Tester

## Scripts

```bash
npm test                          # Run unit & sprite-asset tests
npm run build:win                 # Build Windows NSIS installers (x64 & arm64)
npm run build:mac                 # Build macOS .dmg & .zip
npm run install:claude-hooks      # Optional CLI hook install for Claude Code
npm run install:antigravity-hooks # Optional CLI hook install for Antigravity
```
