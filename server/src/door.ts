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

/** The name one home is counted under. A home with the newer kind of internet address (IPv6) has a huge number of them,
    and only the first half stays the same, so that half is what counts. */
export function home(address: string): string {
  if (!address.includes(':') || address.includes('.')) return address;
  const [front = '', back] = address.toLowerCase().split('::'), a = front.split(':').filter(Boolean), b = (back ?? '').split(':').filter(Boolean);
  const all = back === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}
