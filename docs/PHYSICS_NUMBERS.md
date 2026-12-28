# Where every physics number comes from

Three kinds: **measured** (somebody timed or filmed the real thing), **sourced** (a rule book, drawing or maker's page
says it), **guess** (picked because it looks and drives right).

Nothing here is measured by us yet. `docs/BALL_TEST.md` says how to measure the two guesses that matter most.

| What | Value | Kind | Where it is, and why |
|---|---|---|---|
| Field, wall, FLOWER and HIVE sizes | many | sourced | `content/season/biobuzz.json` and `hive.ts`, from the manual, the field drawings and the set-up guide |
| POLLEN size and weight | 7.1 cm, 0.055 lb | sourced | the manual and the seller's page |
| NECTAR size and weight | 9.1 cm, 0.091 lb | sourced | the manual and the seller's page |
| Most balls a robot may hold | 4 | sourced | the manual |
| Largest robot at the start | 18 in | sourced | rule R102 |
| When a HIVE tips | six set-ups | sourced | the set-up guide, section 12.3. Tests check each one |
| HIVE weight, balance, pin friction, stops | `DYN` in `hive.ts` | guess | set so all six set-ups come out right |
| Motor speed, strength and encoder ticks | 3 gearings | sourced | the maker's pages, named in `drivetrain.ts` and `builds.ts` |
| Mecanum wheel radius | 48 mm | sourced | the maker's page |
| Larger wheel radius | 52 mm | guess | 104 mm across, a normal size |
| Pull of the Earth | 9.81 m/s² | sourced | |
| Air drag of a ball | 0.47 | sourced | for a smooth ball. A ball with holes is different, so for POLLEN it is a guess |
| Bounce on a tile, bounce on a ball | 0.40, 0.45 | guess | nobody publishes them |
| Grip, rolling, slowing of spin, lift from spin | `feel` in `biobuzz.json` | guess | nobody publishes them |
| Bounce and grip of the HIVE's walls | 0.25, 0.5 | guess | |
| Wheel grip on foam | 0.80 mecanum, 0.95 tread | guess | |
| Drag of rollers, gearbox and rolling | `drivetrain.ts` | guess | each is marked there |
| Battery at rest, and how far it sags | 12.8 V, 0.13 ohm | guess | a charged battery with normal wires |
| Robot weights, and how high the weight sits | 9.5 to 18 kg | guess | the manual sets no limit (R104) |
| Turret range and speed | 300°, 400° a second | guess | |
| Launch height, angle and speed for each motor speed | `LAUNCHER` in `physics.ts` | guess | set so a good throw goes in from the front of the HIVE |
| How much shots spread | `THROW` in `builds.ts` | guess | |
| Seconds to feed one ball | 0.22 to 0.44 | guess | |
| How the pick-up grabs, and how often it jams | `MOUTH` in `physics.ts` | guess | |
| Arm height and speed | 0.645 m, 0.65 or 1.2 s | guess | inside the size limit in R105 |
| Knock that shakes a ball loose | 1.5 m/s | guess | |
| "Shots that go in" in the Garage | formula in `builds.ts` | from our own simulated matches | not from real robots |
| Medal times in the drills | `content/arena/arena.json` | guess | set from a slow program that presses the keys. No real driver has been timed |
