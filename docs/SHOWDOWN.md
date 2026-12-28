# Showdown

A party game for two people at one screen. It is not the FTC game, and the arena's first page says so. Everything here is
for fun first. The real match lives in other files and shares only the drawing.

## The rules

- Fill your own HIVE until it tips. First to 3 tips wins the round, and 2 rounds win the match. There are no points.
- At 75 seconds: overtime. All balls go, one golden ball drops in the middle, and whoever lands it wins the round.
- Three buttons. LAUNCH: hold it, and let go when the ring closes for a perfect shot. BOOST: ram somebody and their balls
  fall out. A wall behind them makes them spin. POWER-UP: Magnet, Shield, Mega ball or Freeze.
- After a hit nobody can hit you for 2 seconds. Boosting into the foot of the other HIVE slows its tip, and can shake a ball out.
- Whoever is behind on tips gets their boost back sooner. Nothing else is given to them.

## Where things are

| File | What it does |
|---|---|
| `src/sim/showdown/rules.ts` | Every number: the rules, the field, the four robots, the three feels |
| `src/sim/showdown/game.ts` | The game, 60 times a second. It draws nothing and says what happened in `events`. The same seed and hands play the same match. |
| `src/sim/showdown/brain.ts` | The computer's hands: Easy, Medium, Hard |
| `src/ui/arena/showdown/index.ts` | Who is playing, the match, the replay, playing again |
| `.../look.ts`, `camera.ts`, `frames.ts` | Rings, sparks, lights, power-ups; the shared camera; the bridge to the arena's drawing |
| `.../hands.ts`, `sound.ts`, `hud.ts`, `showdown.css` | Keys, controllers and touch; the music and sounds, made in code; words and lights on the screen |
| `src/net/showdown.ts` | A match with an online friend. See `docs/ONLINE.md`. |

The replay is a second game that gets the same presses 2.7 seconds late. Online it is made from the last messages.

## The three feels

| | Driving | Boost | Hits |
|---|---|---|---|
| A: Fast and slippery | Very fast, slides a long way | Two in a row | Light, far |
| B: Heavy, with big crashes | Slow to start, stops short | One, after a short wind-up | Very hard, and the floor shakes: loose balls near it jump |
| C: Balanced | Quick, with small slides | One | Hard |

`even` in each feel is a small push for each robot, found by playing thousands of matches, so that the four are fair there.

## Changing a number

    npx vite-node scripts/showdown-balance.ts 1000 C medium     (matches, feel, skill)
    npx vitest run tests/showdown.test.ts tests/showdown-online.test.ts

The goals: no robot above 55%, red and blue even, rounds of 45 to 75 seconds on average, one match in four or more to a
third round, and never more than 5 seconds without something happening.

What 6,048 matches in each feel gave on December 28, 2026 (Medium against Medium, seeds nobody tuned on):

| | A | B | C |
|---|---|---|---|
| Red wins | 50.2% | 50.2% | 49.8% |
| Fast | 47.8% | 49.6% | 49.8% |
| Heavy | 48.4% | 51.0% | 49.7% |
| Long shot | 52.3% | 48.7% | 49.9% |
| Thief | 51.5% | 50.7% | 50.6% |
| Third round | 49.9% | 50.8% | 48.5% |
| Average round | 63.5 s | 60.7 s | 64.0 s |
| Rounds that reach overtime | 16.8% | 9.7% | 14.0% |
| Moments over 5 seconds with nothing happening | 0 | 3 (6.3 s at most) | 0 |

A thousand matches can be off by 3 points or more for a robot, so tune on 6,000. In one set of 1,008, long shot had 55.3% in
A. Two Hard computers finish a round in 46 to 52 seconds. These are computer players. How fair it is between people is not
known yet.

The field looks the same turned half around, but not in a mirror. So round 1 starts at the front, round 2 at the back and round 3
at either. Before that, red won about 2 points too often.

A make-believe beginner (slow, late hands that stop for a second now and then) against Easy had a first tip after 15 to 18
seconds in the middle, and after 30 seconds in 3 of 120 matches. They won 57 of the 120.

## Calm

"Calm picture" in the pause menu, or reduced motion on the computer, turns off shaking, flashing, slow motion, the freeze at a
hit, the turning robots and the replay. For everybody, the light flashes at most twice a second (`flash()` in `look.ts`).
