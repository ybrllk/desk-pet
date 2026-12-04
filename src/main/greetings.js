/**
 * Smart & Unobtrusive Greetings and Wellness Scheduler for Collar.
 * Pure JS so it can be unit-tested with a fake clock.
 */
const UPTIME_MILESTONES_HOURS = [2, 4, 5, 6, 8, 10, 12];

function getTimeOfDayGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) {
    return { text: "Good morning! Ready to code?", icon: "sun", style: "warm", pose: "stretch" };
  }
  if (hour >= 12 && hour < 18) {
    return { text: "Good afternoon! Welcome back!", icon: "sun", style: "", pose: "happy" };
  }
  if (hour >= 18 && hour < 23) {
    return { text: "Good evening! You've got this!", icon: "spark", style: "", pose: "happy" };
  }
  return { text: "Working late? Don't forget to rest!", icon: "heart", style: "warm", pose: "loaf" };
}

class CollarGreetings {
  constructor(options = {}) {
    this.now = options.now ?? (() => Date.now());
    this.getDate = options.getDate ?? (() => new Date(this.now()));
    this.startedAt = this.now();
    this.lastHydrationAt = this.startedAt;
    this.announcedMilestones = new Set();
    this.hydrationMessages = [
      { text: "Stay hydrated! Take a sip of water!", icon: "water", style: "water" },
      { text: "Quick break? Stretch & drink some water!", icon: "water", style: "water", pose: "stretch" },
      { text: "Water check! Stay refreshed!", icon: "water", style: "water" },
    ];
    this.hydrationCursor = 0;
  }

  getLaunchGreeting() {
    return getTimeOfDayGreeting(this.getDate());
  }

  getWelcomeBackGreeting() {
    return { text: "Welcome back! I missed you!", icon: "heart", style: "", pose: "happy" };
  }

  getTaskCompleteCheer() {
    return { text: "Good job on that task! *purr*", icon: "heart", style: "", pose: "happy" };
  }

  /**
   * Check whether a milestone or hydration reminder is due.
   * Returns null if DND/disabled/busy or nothing is due.
   */
  tick(options = {}) {
    const {
      enabled = true,
      dnd = false,
      isAgentBusy = false,
      hydrationIntervalMinutes = 90,
    } = options;

    if (!enabled || dnd || isAgentBusy) return null;

    const ts = this.now();
    const uptimeHours = (ts - this.startedAt) / (60 * 60 * 1000);

    // 1. Check uptime milestones (2h, 4h, 5h, 6h, ...)
    for (const hr of UPTIME_MILESTONES_HOURS) {
      if (uptimeHours >= hr && !this.announcedMilestones.has(hr)) {
        this.announcedMilestones.add(hr);
        const text =
          hr >= 5
            ? `You've been up for ${hr} hours — good job! Take a stretch!`
            : `You've been up for ${hr} hours — good job!`;
        return {
          kind: "milestone",
          hours: hr,
          text,
          icon: hr >= 5 ? "warm" === "warm" ? "sun" : "spark" : "spark",
          style: "warm",
          pose: hr >= 5 ? "stretch" : "happy",
          durationMs: 6000,
        };
      }
    }

    // 2. Check configurable hydration/stretch check-in
    const intervalMin = Number(hydrationIntervalMinutes) || 0;
    if (intervalMin > 0) {
      const intervalMs = intervalMin * 60 * 1000;
      if (ts - this.lastHydrationAt >= intervalMs) {
        this.lastHydrationAt = ts;
        const msg = this.hydrationMessages[this.hydrationCursor % this.hydrationMessages.length];
        this.hydrationCursor++;
        return {
          kind: "hydration",
          ...msg,
          durationMs: 5500,
        };
      }
    }

    return null;
  }

  resetSessionTimers() {
    this.startedAt = this.now();
    this.lastHydrationAt = this.startedAt;
    this.announcedMilestones.clear();
  }
}

module.exports = {
  CollarGreetings,
  getTimeOfDayGreeting,
  UPTIME_MILESTONES_HOURS,
};
