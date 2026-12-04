import type { RandomProvider, TimeProvider } from "../../core/ports/ports.ts";

export const systemTime: TimeProvider = {
  now: () => new Date(),
  every(ms, task) {
    const id = setInterval(task, ms);
    return {
      dispose: () => {
        clearInterval(id);
      },
    };
  },
  after(ms, task) {
    const id = setTimeout(task, ms);
    return {
      dispose: () => {
        clearTimeout(id);
      },
    };
  },
};

export const mathRandom: RandomProvider = {
  next: () => Math.random(),
};
