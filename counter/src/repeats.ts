/* Slows down anybody who sends the same line over and over. It counts in memory, for an hour at most, and nothing it
   knows is ever written down. A whole school can share one internet address, so the limits leave room for a few classes. */
export const HOUR = 3_600_000;
export const SAME = 90, ALL = 900, KEYS = 10;

export class Repeats {
  private seen = new Map<string, number>();
  private since = 0;
  /** True when this place may still do this. One that is refused does not use anything up. */
  allow(now: number, place: string, what: string, most = SAME): boolean {
    if (now - this.since >= HOUR) { this.seen.clear(); this.since = now; }
    const one = `${place} ${what}`, all = `${place} *`, n = this.seen.get(one) ?? 0, m = this.seen.get(all) ?? 0;
    if (n >= most || m >= ALL) return false;
    this.seen.set(one, n + 1);
    this.seen.set(all, m + 1);
    return true;
  }
}
