/**
 * Per-task serialization lock.
 * Ensures only one onPhaseComplete runs at a time per taskId,
 * preventing race conditions when fan-out phases complete simultaneously.
 */
export function createTaskPhaseLock() {
  const locks = new Map<string, Promise<void>>();

  return {
    async acquire<T>(taskId: string, fn: () => Promise<T>): Promise<T> {
      const prev = locks.get(taskId) ?? Promise.resolve();
      let resolve: () => void;
      const next = new Promise<void>((r) => {
        resolve = r;
      });
      locks.set(taskId, next);

      await prev;
      try {
        return await fn();
      } finally {
        resolve!();
        if (locks.get(taskId) === next) {
          locks.delete(taskId);
        }
      }
    },

    get size() {
      return locks.size;
    },
  };
}
