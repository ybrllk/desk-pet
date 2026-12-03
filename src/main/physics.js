/**
 * Smart Taskbar Roamer Physics Engine for Collar.
 * Pure JS (no DOM/Electron dependency) so it works identically in renderer & unit tests.
 */
class RoamerPhysics {
  constructor(options = {}) {
    this.bounds = options.bounds || { x: 0, y: 0, width: 1280, height: 720 };
    this.petSize = options.petSize || 168;
    this.bottomOffset = options.bottomOffset ?? 6;
    this.gravity = options.gravity ?? 0.65;
    this.walkSpeed = options.walkSpeed ?? 1.35;
    this.sleepAfterMs = options.sleepAfterMs ?? 5 * 60 * 1000;
    this.roamingEnabled = options.roamingEnabled ?? true;
    this.random = options.random ?? Math.random;

    this.x = options.x ?? this.bounds.x + this.bounds.width - this.petSize - 80;
    this.y = options.y ?? this.floorY();
    this.vx = 0;
    this.vy = 0;
    this.facing = 1; // 1 = right, -1 = left

    this.dragging = false;
    this.onFloor = this.y >= this.floorY() - 1;
    this.locomotion = "idle"; // idle | walk | drag | falling | grooming | sleep | happy
    this.phaseTimerMs = 2400;
    this.idleElapsedMs = 0;
    this.happyTimerMs = 0;
  }

  floorY() {
    return this.bounds.y + this.bounds.height - this.petSize + this.bottomOffset;
  }

  minX() {
    return this.bounds.x;
  }

  maxX() {
    return Math.max(this.bounds.x, this.bounds.x + this.bounds.width - this.petSize);
  }

  updateBounds(bounds) {
    const wasOnFloor = this.onFloor;
    this.bounds = { ...bounds };
    this.x = Math.max(this.minX(), Math.min(this.maxX(), this.x));
    if (wasOnFloor) {
      this.y = this.floorY();
    } else {
      this.y = Math.min(this.floorY(), this.y);
    }
  }

  setPetSize(size) {
    const wasOnFloor = this.onFloor;
    this.petSize = size;
    this.x = Math.max(this.minX(), Math.min(this.maxX(), this.x));
    if (wasOnFloor) {
      this.y = this.floorY();
    }
  }

  setRoamingEnabled(enabled) {
    this.roamingEnabled = Boolean(enabled);
    if (!this.roamingEnabled && this.locomotion === "walk") {
      this.locomotion = "idle";
      this.vx = 0;
    }
  }

  triggerPetReaction(durationMs = 2400) {
    this.idleElapsedMs = 0;
    this.happyTimerMs = durationMs;
    if (this.onFloor && !this.dragging) {
      this.locomotion = "happy";
      this.vx = 0;
    }
  }

  startDrag() {
    this.dragging = true;
    this.onFloor = false;
    this.vx = 0;
    this.vy = 0;
    this.idleElapsedMs = 0;
    this.happyTimerMs = 0;
    this.locomotion = "drag";
  }

  moveDrag(x, y, dx = 0, dy = 0) {
    if (!this.dragging) return;
    this.x = Math.max(this.minX() - 24, Math.min(this.maxX() + 24, x));
    this.y = Math.max(this.bounds.y - 24, Math.min(this.floorY(), y));
    this.vx = Math.max(-18, Math.min(18, dx * 0.45));
    this.vy = Math.max(-18, Math.min(18, dy * 0.45));
    if (Math.abs(dx) > 0.5) {
      this.facing = dx >= 0 ? 1 : -1;
    }
  }

  endDrag() {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.y >= this.floorY() - 2 && this.vy >= 0) {
      this.y = this.floorY();
      this.onFloor = true;
      this.vx = 0;
      this.vy = 0;
      this.locomotion = "idle";
      this.phaseTimerMs = 2000;
    } else {
      this.onFloor = false;
      this.locomotion = "falling";
    }
  }

  dropFromTop() {
    this.dragging = false;
    this.onFloor = false;
    this.y = this.bounds.y + 16;
    this.vy = 0;
    this.vx = (this.random() - 0.5) * 6;
    this.idleElapsedMs = 0;
    this.locomotion = "falling";
  }

  /**
   * Step simulation by dtMs milliseconds.
   * @param {number} dtMs
   * @param {{ isAgentBusy?: boolean, miniMode?: boolean, dnd?: boolean }} context
   */
  step(dtMs, context = {}) {
    const dt = Math.min(50, Math.max(1, dtMs));
    const scale = dt / 16.6667;
    const { isAgentBusy = false, miniMode = false, dnd = false } = context;

    if (this.dragging) {
      this.locomotion = "drag";
      return this.getState();
    }

    // Mini mode anchors gently to the floor edge without walking
    if (miniMode && !isAgentBusy) {
      this.y = this.floorY();
      this.x = Math.max(this.minX(), Math.min(this.maxX(), this.x));
      this.vx = 0;
      this.vy = 0;
      this.onFloor = true;
      this.locomotion = "mini";
      return this.getState();
    }

    // Gravity & falling
    const floor = this.floorY();
    if (!this.onFloor || this.y < floor - 0.5 || this.vy < 0) {
      this.vy += this.gravity * scale;
      this.x += this.vx * scale;
      this.y += this.vy * scale;

      if (this.x < this.minX()) {
        this.x = this.minX();
        this.vx = Math.abs(this.vx) * 0.5;
      } else if (this.x > this.maxX()) {
        this.x = this.maxX();
        this.vx = -Math.abs(this.vx) * 0.5;
      }

      if (this.y >= floor) {
        this.y = floor;
        if (Math.abs(this.vy) > 4.5) {
          this.vy = -this.vy * 0.28;
          this.vx *= 0.65;
          this.onFloor = false;
          this.locomotion = "falling";
        } else {
          this.vy = 0;
          this.vx = 0;
          this.onFloor = true;
          this.locomotion = "idle";
          this.phaseTimerMs = 1800;
        }
      } else {
        this.onFloor = false;
        this.locomotion = "falling";
      }
      return this.getState();
    }

    // Grounded on taskbar/dock
    this.y = floor;
    this.onFloor = true;

    // Smart Pause: stop autonomous roaming immediately when an AI agent is busy
    if (isAgentBusy) {
      this.vx = 0;
      this.idleElapsedMs = 0;
      this.happyTimerMs = 0;
      this.locomotion = "idle";
      return this.getState();
    }

    if (dnd) {
      this.vx = 0;
      this.locomotion = "sleep";
      return this.getState();
    }

    if (this.happyTimerMs > 0) {
      this.happyTimerMs = Math.max(0, this.happyTimerMs - dt);
      this.vx = 0;
      this.locomotion = this.happyTimerMs > 0 ? "happy" : "idle";
      return this.getState();
    }

    // Track idle time for nap transition
    this.idleElapsedMs += dt;
    if (this.idleElapsedMs >= this.sleepAfterMs) {
      this.vx = 0;
      this.locomotion = "sleep";
      return this.getState();
    }

    // Autonomous roaming cycle (idle -> walk -> groom -> idle)
    this.phaseTimerMs -= dt;
    if (this.phaseTimerMs <= 0) {
      const r = this.random();
      if (this.roamingEnabled && r < 0.48) {
        this.locomotion = "walk";
        this.facing = this.random() < 0.5 ? -1 : 1;
        this.vx = this.facing * this.walkSpeed;
        this.phaseTimerMs = 2600 + this.random() * 3400;
      } else if (r < 0.72) {
        this.locomotion = "grooming";
        this.vx = 0;
        this.phaseTimerMs = 2800 + this.random() * 2000;
      } else {
        this.locomotion = "idle";
        this.vx = 0;
        this.phaseTimerMs = 3000 + this.random() * 3500;
      }
    }

    if (this.locomotion === "walk") {
      this.x += this.vx * scale;
      if (this.x <= this.minX()) {
        this.x = this.minX();
        this.facing = 1;
        this.vx = this.walkSpeed;
      } else if (this.x >= this.maxX()) {
        this.x = this.maxX();
        this.facing = -1;
        this.vx = -this.walkSpeed;
      }
    }

    return this.getState();
  }

  getState() {
    return {
      x: Math.round(this.x),
      y: Math.round(this.y),
      vx: this.vx,
      vy: this.vy,
      facing: this.facing,
      onFloor: this.onFloor,
      dragging: this.dragging,
      locomotion: this.locomotion,
    };
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { RoamerPhysics };
} else if (typeof window !== "undefined") {
  window.RoamerPhysics = RoamerPhysics;
}
