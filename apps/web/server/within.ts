/** The promise's answer, or an error once `ms` have passed (the work itself is not stopped). */
export function within<T>(work: Promise<T>, ms: number, what = 'work'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${what}: no answer in time`)),
      Math.max(0, ms),
    );
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
