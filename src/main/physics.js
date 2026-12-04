/**
 * Smart Taskbar Roamer Physics Engine for Collar (v2).
 * Pure JS (no DOM/Electron dependency) so it works identically in renderer & unit tests.
 * Supports taskbar roaming, gravity/throw, magnetic Top/Left/Right border cling,
 * walk-to-target navigation (for Cozy Corner Bed & Bowls), bed sleep/wake, and bonus poses.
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
    this.borderClingEnabled = options.borderClingEnabled ?? true;
    this.random = options.random ?? Math.random;

    this.x = options.x ?? this.bounds.x + this.bounds.width - this.petSize - 80;
    this.y = options.y ?? this.floorY();
    this.vx = 0;
    this.vy = 0;
    this.facing = 1; // 1 = right, -1 = left

    this.dragging = false;
    this.onFloor = this.y >= this.floorY() - 1;
    this.clingingEdge = null; // null | "top" | "left" | "right"
    this.sleepingInBed = false;
    this.targetWalk = null; // { targetX, onArrive }

    this.locomotion = "idle";
    this.phaseTimerMs = 2400;
    this.idleElapsedMs = 0;
    this.tempPose = null;
    this.tempPoseTimerMs = 0;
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
    if (this.clingingEdge === "top") {
      this.y = this.bounds.y;
    } else if (this.clingingEdge === "right") {
      this.x = this.maxX();
      this.y = Math.max(this.bounds.y + 32, Math.min(this.floorY() - 48, this.y));
    } else if (this.clingingEdge === "left") {
      this.x = this.minX();
      this.y = Math.max(this.bounds.y + 32, Math.min(this.floorY() - 48, this.y));
    } else if (wasOnFloor) {
      this.y = this.floorY();
    } else {
      this.y = Math.min(this.floorY(), this.y);
    }
  }

  setPetSize(size) {
    const wasOnFloor = this.onFloor;
    this.petSize = size;
    this.x = Math.max(this.minX(), Math.min(this.maxX(), this.x));
    if (this.clingingEdge === "right") {
      this.x = this.maxX();
    } else if (wasOnFloor && !this.clingingEdge) {
      this.y = this.floorY();
    }
  }

  setRoamingEnabled(enabled) {
    this.roamingEnabled = Boolean(enabled);
    if (!this.roamingEnabled && this.locomotion === "walk" && !this.targetWalk) {
      this.locomotion = "idle";
      this.vx = 0;
    }
  }

  setBorderClingEnabled(enabled) {
    this.borderClingEnabled = Boolean(enabled);
    if (!this.borderClingEnabled && this.clingingEdge) {
      this.releaseEdge();
    }
  }

  triggerPose(poseName, durationMs = 2800) {
    this.idleElapsedMs = 0;
    this.sleepingInBed = false;
    this.targetWalk = null;
    if (this.clingingEdge) {
      this.clingingEdge = null;
      this.y = this.floorY();
      this.onFloor = true;
    }
    this.tempPose = poseName;
    this.tempPoseTimerMs = durationMs;
    if (this.onFloor && !this.dragging) {
      this.locomotion = poseName;
      this.vx = 0;
    }
  }

  triggerPetReaction(durationMs = 2400) {
    this.triggerPose("happy", durationMs);
  }

  walkTo(targetX, onArrive = null) {
    this.idleElapsedMs = 0;
    this.sleepingInBed = false;
    this.tempPose = null;
    this.tempPoseTimerMs = 0;
    if (this.clingingEdge) {
      this.clingingEdge = null;
      this.y = this.floorY();
      this.onFloor = true;
    }
    const clampedX = Math.max(this.minX(), Math.min(this.maxX(), targetX));
    this.targetWalk = { targetX: clampedX, onArrive };
  }

  sleepInBed() {
    this.clingingEdge = null;
    this.targetWalk = null;
    this.tempPose = null;
    this.tempPoseTimerMs = 0;
    this.sleepingInBed = true;
    this.onFloor = true;
    this.y = this.floorY();
    this.vx = 0;
    this.vy = 0;
    this.locomotion = "sleep";
  }

  wakeFromBed(stretchDurationMs = 3000) {
    this.sleepingInBed = false;
    this.triggerPose("stretch", stretchDurationMs);
  }

  snapToEdge(edge) {
    if (!["top", "left", "right"].includes(edge)) return;
    this.dragging = false;
    this.sleepingInBed = false;
    this.targetWalk = null;
    this.tempPose = null;
    this.tempPoseTimerMs = 0;
    this.vx = 0;
    this.vy = 0;
    this.onFloor = false;
    this.clingingEdge = edge;

    if (edge === "top") {
      this.x = Math.max(this.minX() + 24, Math.min(this.maxX() - 24, this.x));
      this.y = this.bounds.y;
      this.locomotion = "hang-top";
    } else if (edge === "right") {
      this.x = this.maxX();
      this.y = Math.max(
        this.bounds.y + 40,
        Math.min(this.floorY() - 60, this.y >= this.floorY() - 40 ? this.bounds.y + Math.round(this.bounds.height * 0.35) : this.y)
      );
      this.facing = 1;
      this.locomotion = "hang-side";
    } else if (edge === "left") {
      this.x = this.minX();
      this.y = Math.max(
        this.bounds.y + 40,
        Math.min(this.floorY() - 60, this.y >= this.floorY() - 40 ? this.bounds.y + Math.round(this.bounds.height * 0.35) : this.y)
      );
      this.facing = -1;
      this.locomotion = "hang-side";
    }
  }

  releaseEdge() {
    if (!this.clingingEdge) return;
    this.clingingEdge = null;
    this.onFloor = false;
    this.vx = 0;
    this.vy = 1.5;
    this.locomotion = "falling";
  }

  startDrag() {
    this.dragging = true;
    this.onFloor = false;
    this.clingingEdge = null;
    this.sleepingInBed = false;
    this.targetWalk = null;
    this.vx = 0;
    this.vy = 0;
    this.idleElapsedMs = 0;
    this.tempPose = null;
    this.tempPoseTimerMs = 0;
    this.locomotion = "drag";
  }

  moveDrag(x, y, dx = 0, dy = 0) {
    if (!this.dragging) return;
    this.x = Math.max(this.minX() - 24, Math.min(this.maxX() + 24, x));
    this.y = Math.max(this.bounds.y - 12, Math.min(this.floorY(), y));
    this.vx = Math.max(-18, Math.min(18, dx * 0.45));
    this.vy = Math.max(-18, Math.min(18, dy * 0.45));
    if (Math.abs(dx) > 0.5) {
      this.facing = dx >= 0 ? 1 : -1;
    }
  }

  endDrag() {
    if (!this.dragging) return;
    this.dragging = false;

    // Magnetic border cling on Top / Left / Right edges when enabled
    if (this.borderClingEnabled) {
      const floor = this.floorY();
      if (this.y <= this.bounds.y + 28) {
        this.snapToEdge("top");
        return;
      }
      if (this.x <= this.minX() + 24 && this.y < floor - 48) {
        this.snapToEdge("left");
        return;
      }
      if (this.x >= this.maxX() - 24 && this.y < floor - 48) {
        this.snapToEdge("right");
        return;
      }
    }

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
    this.clingingEdge = null;
    this.sleepingInBed = false;
    this.targetWalk = null;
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

    // If an AI agent becomes busy while clinging to a border, gently drop back to taskbar
    if (this.clingingEdge) {
      if (isAgentBusy || dnd || miniMode) {
        this.clingingEdge = null;
        this.y = this.floorY();
        this.onFloor = true;
      } else {
        this.locomotion = this.clingingEdge === "top" ? "hang-top" : "hang-side";
        return this.getState();
      }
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
      this.tempPose = null;
      this.tempPoseTimerMs = 0;
      this.targetWalk = null;
      this.sleepingInBed = false;
      this.locomotion = "idle";
      return this.getState();
    }

    if (dnd) {
      this.vx = 0;
      this.targetWalk = null;
      this.locomotion = "sleep";
      return this.getState();
    }

    // Walk-to-target (heading to Cat House / Food Bowl / Water Bowl)
    if (this.targetWalk) {
      const diff = this.targetWalk.targetX - this.x;
      const stepDist = Math.max(2.2, this.walkSpeed * 1.7) * scale;
      if (Math.abs(diff) <= stepDist) {
        this.x = this.targetWalk.targetX;
        this.vx = 0;
        const cb = this.targetWalk.onArrive;
        this.targetWalk = null;
        this.locomotion = "idle";
        if (typeof cb === "function") cb();
      } else {
        this.facing = diff >= 0 ? 1 : -1;
        this.vx = this.facing * (stepDist / scale);
        this.x += this.facing * stepDist;
        this.locomotion = "walk";
      }
      return this.getState();
    }

    // Sleeping in Cat House / Bed stays asleep until user clicks House to wake (or AI wakes it)
    if (this.sleepingInBed) {
      this.vx = 0;
      this.locomotion = "sleep";
      return this.getState();
    }

    // Active temporary pose (happy, eat, drink, stretch, loaf, belly-rub, box-sit)
    if (this.tempPose && this.tempPoseTimerMs > 0) {
      this.tempPoseTimerMs = Math.max(0, this.tempPoseTimerMs - dt);
      this.vx = 0;
      if (this.tempPoseTimerMs > 0) {
        this.locomotion = this.tempPose;
      } else {
        this.tempPose = null;
        this.locomotion = "idle";
      }
      return this.getState();
    }

    // Track idle time for nap transition
    this.idleElapsedMs += dt;
    if (this.idleElapsedMs >= this.sleepAfterMs) {
      this.vx = 0;
      this.locomotion = "sleep";
      return this.getState();
    }

    // Autonomous roaming cycle (walk / grooming / loaf / box-sit / idle)
    this.phaseTimerMs -= dt;
    if (this.phaseTimerMs <= 0) {
      const r = this.random();
      if (this.roamingEnabled && r < 0.42) {
        this.locomotion = "walk";
        this.facing = this.random() < 0.5 ? -1 : 1;
        this.vx = this.facing * this.walkSpeed;
        this.phaseTimerMs = 2600 + this.random() * 3400;
      } else if (r < 0.58) {
        this.locomotion = "grooming";
        this.vx = 0;
        this.phaseTimerMs = 2800 + this.random() * 2000;
      } else if (r < 0.72) {
        this.locomotion = "loaf";
        this.vx = 0;
        this.phaseTimerMs = 4000 + this.random() * 3000;
      } else if (r < 0.80) {
        this.locomotion = "box-sit";
        this.vx = 0;
        this.phaseTimerMs = 4500 + this.random() * 2500;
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
      clingingEdge: this.clingingEdge,
      sleepingInBed: this.sleepingInBed,
      locomotion: this.locomotion,
    };
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { RoamerPhysics };
} else if (typeof window !== "undefined") {
  window.RoamerPhysics = RoamerPhysics;
}
