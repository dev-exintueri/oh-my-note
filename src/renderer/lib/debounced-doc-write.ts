export type DebouncedWrite = {
  schedule(content: string): void;
  /** Write any pending content immediately and clear the timer. */
  flush(): void;
  /** Discard pending content and clear the timer without writing. */
  cancel(): void;
};

export function createDebouncedWrite(options: {
  delayMs: number;
  write: (content: string) => void;
}): DebouncedWrite {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: string | null = null;
  let generation = 0;

  const clearTimer = (): void => {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const flush = (): void => {
    clearTimer();
    if (pending == null) return;
    const content = pending;
    pending = null;
    options.write(content);
  };

  return {
    schedule(content: string): void {
      pending = content;
      clearTimer();
      const gen = generation;
      timer = setTimeout(() => {
        timer = null;
        if (gen !== generation) return;
        flush();
      }, options.delayMs);
    },
    flush,
    cancel(): void {
      clearTimer();
      pending = null;
      generation += 1;
    },
  };
}

/** On unmount: flush pending edits, or cancel them when replacing the workspace. */
export function runUnmountWrite(debounced: DebouncedWrite, discardPending: boolean): void {
  if (discardPending) debounced.cancel();
  else debounced.flush();
}
