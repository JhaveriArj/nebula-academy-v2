/* Springs on a fixed clock. However uneven the page's frames are, a spring takes the same small steps,
   and what is shown is read between the last two, so it never shakes. */

export const STEP_S = 1 / 240;

/** A row of numbers, each pulled toward its goal. */
export class Springs {
  private now: Float64Array; private last: Float64Array; private rate: Float64Array;
  readonly goal: Float64Array; readonly at: Float64Array;
  private left = 0;
  /** `quick`: how fast it answers. `damp`: 1 stops without passing the goal, and less goes past and settles. */
  constructor(readonly size: number, public quick: number, public damp: number) {
    [this.now, this.last, this.rate, this.goal, this.at] = [0, 1, 2, 3, 4].map(() => new Float64Array(size)) as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array];
  }
  /** Goes straight to the goal and rests there. */
  jump(): void { this.now.set(this.goal); this.last.set(this.goal); this.at.set(this.goal); this.rate.fill(0); this.left = 0; }
  /** A tap: a sudden change of speed. */
  kick(i: number, speed: number): void { this.rate[i]! += speed; }
  tick(dt: number, push?: ArrayLike<number>): void {
    this.left += dt;
    const k = this.quick * this.quick, c = 2 * this.damp * this.quick;
    while (this.left >= STEP_S) {
      this.left -= STEP_S;
      this.last.set(this.now);
      for (let i = 0; i < this.size; i++) {
        this.rate[i]! += ((this.goal[i]! - this.now[i]!) * k - this.rate[i]! * c + (push?.[i] ?? 0)) * STEP_S;
        this.now[i]! += this.rate[i]! * STEP_S;
      }
    }
    const a = this.left / STEP_S;
    for (let i = 0; i < this.size; i++) this.at[i] = this.last[i]! + (this.now[i]! - this.last[i]!) * a;
  }
}
