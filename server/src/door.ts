/* Counts how often something was asked for in the last minute, exactly. Cloudflare's own rate limit is quick but loose:
   on the real server it let about 80 fast guesses through before it said no. */
export const MINUTE = 60_000;
export class Door {
  private times: number[] = [];
  /** True when this one is still allowed. One that is refused does not count, so waiting a minute always helps. */
  knock(now: number, most: number): boolean {
    this.times = this.times.filter((t) => now - t < MINUTE);
    if (this.times.length >= most) return false;
    this.times.push(now);
    return true;
  }
}
