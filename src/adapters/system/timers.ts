import type { RandomProvider, TimeProvider } from "../../core/ports/ports.ts";

export const systemTime: TimeProvider = {
  now: () => new Date(),
  every(ms, task) {
    const id = window.setInterval(task, ms);
    return {
      dispose: () => {
        window.clearInterval(id);
      },
    };
  },
  after(ms, task) {
    const id = window.setTimeout(task, ms);
    return {
      dispose: () => {
        window.clearTimeout(id);
      },
    };
  },
};

export const mathRandom: RandomProvider = {
  next: () => Math.random(),
};
