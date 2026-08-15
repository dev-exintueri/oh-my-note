export type DebouncedWrite = {
  schedule(content: string): void;
  /** Write any pending content immediately and clear the timer. */
  flush(): void;
};

export function createDebouncedWrite(options: {
  delayMs: number;
  write: (content: string) => void;
}): DebouncedWrite {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: string | null = null;

  const flush = (): void => {
    if (timer != null) {
      clearTimeout(timer);
      timer = null;
    }
    if (pending == null) return;
    const content = pending;
    pending = null;
    options.write(content);
  };

  return {
    schedule(content: string): void {
      pending = content;
      if (timer != null) clearTimeout(timer);
      timer = setTimeout(flush, options.delayMs);
    },
    flush,
  };
}
