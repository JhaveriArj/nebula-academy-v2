# Measuring a real POLLEN

Nobody publishes how a POLLEN bounces or rolls, so the arena uses guesses. They are in
`content/season/biobuzz.json`, under `pieces.feel`. Two short films replace the two guesses that matter most.

You need one real POLLEN, one field tile on a hard flat floor, a tape measure, some masking tape, and a phone
that films in slow motion (240 pictures a second is good).

## 1. Bounce: drop it from 1 meter

1. Tape the measure to a wall, with zero at the top of the tile.
2. Put the phone 2 meters away, level with the 40 cm mark, and start a slow-motion film.
3. Hold the ball so its **bottom** is at 100 cm. Let go. Do not push or spin it.
4. In the film, find the top of the first bounce. Read the height of the ball's **bottom**, in centimeters.
5. Do it 5 times. Drop the highest and the lowest, and average the other three.

`bounceOnTile` is the square root of (height ÷ 100).
If it bounces to 16 cm, that is the square root of 0.16, which is **0.40**. That is today's guess.

## 2. Roll: send it across a tile

1. Put three strips of tape across the tile: at 0, 30 and 60 cm.
2. Hold the phone straight above the tile, and film in slow motion.
3. Roll the ball gently, so it takes about one second to cross. It must roll, not slide or bounce.
4. Count the pictures from the first strip to the second, and from the second to the third.
5. Turn each count into seconds: pictures ÷ 240. Do it 5 times, and average the middle three.

Then work out:

- `v1` = 0.30 ÷ the first time, and `v2` = 0.30 ÷ the second time, in meters a second
- `k` = (`v1` − `v2`) ÷ 0.30
- `spinSlowPerSecond` = (1.4 × `k` − 0.12) ÷ 0.4

Leave `rollSlowPerSecond` at 0.12. Today's guess of 2.2 means `k` is 0.71: a ball that crosses the first strip at
0.60 meters a second reaches the last one at about 0.17.

## 3. Put the numbers in

1. Change `bounceOnTile` and `spinSlowPerSecond` in `content/season/biobuzz.json`.
2. Change `why` to say how and when they were measured. Keep `guess` as `true` until every number there is measured.
3. Run `npm run check`. A throw that no longer goes in shows up in `tests/arena.test.ts`.

The other guesses are the bounce off another ball, grip, how much air slows it, and how much spin lifts it.
A throw filmed from the side would settle the last two.
