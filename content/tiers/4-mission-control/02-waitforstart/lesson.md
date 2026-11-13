---
id: t4-waitforstart
title: Waiting for the whistle
tier: 4
minutes: 20
concept: Nothing should move before PLAY, and nothing should keep moving after STOP.
robot: mecanum
explorerLockedRanges: [[1, 22]]
---

## Mission

The robot sets itself up, waits for the whistle, and only then moves.

## Watch

The robot sits still for a moment, then drives. The pause is it waiting to be allowed to start.

## Learn

A match has two buttons. INIT gets the robot ready. PLAY starts the clock.

Everything before `waitForStart()` happens on INIT. Everything after happens on PLAY:

```
waitForStart();
```

That one line stops your program where it stands until the driver presses PLAY. Moving before that is a rules violation, so this line is not optional.

The second half matters as much. `opModeIsActive()` is `true` between PLAY and STOP, and `false` outside:

```
if (opModeIsActive()) {
    ... drive ...
}
```

Wrapping your moves in that means pressing STOP ends them. Without it, a robot that is still part way through a long autonomous keeps going after the referee has called time.

Setting up goes before `waitForStart`. Moving goes after, inside the guard.

:::why
There is a third one, `opModeInInit()`, and it covers the one case `opModeIsActive()` gets wrong: during INIT, before PLAY, `opModeIsActive()` is already false. So a setup loop written as `while (opModeIsActive())` never runs at all. The right guard for anything before PLAY is `while (opModeInInit())`, which is true from INIT until the driver presses PLAY or STOP. (`while (!isStopRequested())` would run, but it would keep running straight through PLAY.)

Teams meet this when they try to aim a camera during INIT and find their loop does nothing.

The real reason `opModeIsActive()` matters is the one from last lesson: pressing STOP sets a flag, and your code only notices when it asks. A `sleep` ends early on STOP, but the line after it still runs, so an unguarded autonomous rushes through every move it has left. A `while` loop that never asks keeps going until the robot restarts its software. So ask in every loop condition, and before every move.
:::

## Try

Two TODOs. Add `waitForStart()`, then show `Started` as the `status` on telemetry and write last lesson's driving inside `if (opModeIsActive())`: `0.5` for 1500 milliseconds, then stop.

## Check

The checks want `Started` on the Driver Station and the robot driving at least 80 cm. Without `waitForStart`, the OpMode is never active and nothing moves.

## Boost

Take `waitForStart()` out again and press Run. The robot does not move, and now you know which line was the reason.
