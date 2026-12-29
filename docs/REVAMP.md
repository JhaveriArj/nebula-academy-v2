# Arena revamp

Working notes for branch `arena-2`. The arena becomes a simulator that FTC drivers would practice with.
Nothing here is published until the owner says "publish it".

**Look: a championship arena on a space station.** The field, robots and balls stay real: real materials, wear and
soft shadows. They sit on a round platform inside a glass dome, with a nebula, a ringed planet, stars and slow
rocks outside. It should look like a big-budget space film. The field is always the clearest thing on screen.
No people anywhere. No toy arrows, no glow round robots, no fog over the field.

## Checklist

Marks: `[ ]` not done, `[~]` partly, `[x]` done and seen working.

### The place
- [x] Three stills made in Blender and compared (see "Which dome")
- [x] Every person and every gym part gone from code, files and pictures
- [x] Field on a round platform in a glass dome; nebula, stars, ringed planet, rocks
- [x] Alliance stations with empty desks, two live score screens, light rigs
- [x] Floor softly reflects the field and the sky
- [x] Nebula is the referee; camera drones stay out of the driver's view
- [x] Reacts: start, GO, HIVE TIP, last 60 seconds, winner. Something passes outside now and then
- [x] Reduced motion turns off sweeps, pulses and flying things
- [x] Driver camera closer and lower
- [x] Garage is a workshop bay in the same station
- [x] 60 fps on the owner's Mac, a lighter version, loads no slower than the gym did
- [x] Three rounds of "find the 10 weakest things and fix them"

### Four sections on one start screen
- [x] PLAY, the biggest button. PRACTICE, GARAGE, CODE LAB
- [x] Battle becomes Arcade, a small extra inside PLAY
- [x] First playable within 3 clicks

### No code editing in Play, Practice or Arcade
- [x] No editor, Code button or Tab shortcut there
- [x] Auto presets: Safe leave and park, One tip, Two tips, Collect first, No auto, each with its path on a small map
- [x] Driving presets: Beginner, Standard, Pro, Field-centric
- [x] Every preset is real Java in our interpreter, does what its name says, and is locked once a match starts
- [x] Code Lab page: editor, live robot, Run, Stop, Reset, telemetry, plain errors, slow motion, step
- [x] "Save as my preset": selectable in Play, never editable there. Lessons link to Code Lab

### The match
- [~] Every rule, size, count and time checked against the manual and Team Updates. List what is not confirmed
  - Two things are not confirmed: ranking point numbers for the Championship and for Premier events.
- [x] 2 v 2 by default, also 1 v 1 and solo
- [x] Choose alliance, start position and preload; countdown; 30 s AUTO; 8 s change-over; 2:00 TELEOP; last 60 s alert; balls settle; scores line by line; ranking points
- [x] A person sends in NECTAR by the real rules
- [x] Automatic referee, shows who, rule and points. Can be off in Practice
- [x] HIVES tip with real weight; balls pile, roll and get pushed; momentum, wheel slip, battery sag; balls seen going through the robot
- [x] Cameras: driver station at eye level (default), chase, robot, top-down, wide, free. Own robot always easy to see
- [~] Original sound: motors, intake, flywheel, balls, HIVE tip, the station, match cues
  - Made in the browser and running without errors. No person has listened to it and judged it yet.
- [x] Clean display. The aiming line shows only when a shot is possible

### Robots and Garage
- [x] 8 robots: starter, fast collector, turret, dual launcher, FLOWER specialist, defender, tank drive, all-rounder
- [x] Change drivetrain, gearing, weight, intake width, launcher, turret, colors, and see the effect on speed, pushing and accuracy
- [x] Save several builds in the browser

### AI robots
- [x] Easy, Medium, Hard, Expert; offense, defense or mixed
- [x] Collect, queue, avoid traffic, defend legally, FLOWERS at the end, park. No hidden speed, no perfect aim
- [~] A beginner wins about half of Easy matches. Expert is hard for a good driver
  - A pretend slow beginner wins 16 of 40 on Easy, with 2 ties. A pretend good driver wins about 58% on Hard and 40% on Expert. No real beginner has tried it.

### Reasons to come back
- [x] Event: qualification, rankings, alliance selection, playoffs, invented teams
- [x] Drills: cycle time, shooting on the move, shooting from spots, FLOWER endgame, against defense, auto path, driving accuracy
- [x] After a match: cycle times, shots, heat map, time wasted, one thing to practice
- [x] Replay with any camera, speed control, save a match as a file
- [x] Record an auto by driving, then see it as Java in Code Lab
- [x] Bests, ghosts, one daily challenge, in the browser only
- [~] Split screen with a camera each; any controller; remappable buttons; adjustable sticks; touch controls
  - All seen working, but controllers were tested with a pretend one, not a real one.

### Rules for the work
- No accounts, server, tracking, chat, school or team details. No FIRST or sponsor logos. Say it is an independent project
- No online play, but the engine stays ready for it. Saved progress is kept
- 60 fps on the owner's Mac, and a lighter mode for school Chromebooks
- Every physics number marked measured, sourced or a guess
- No half-built buttons, no "coming soon"

### Finish line
- [x] All tests pass. 500 simulated matches: nothing lost, stuck or mis-scored, red and blue even
- [x] Played: 5 full matches, every drill, robot and preset, one event, Arcade, split screen, Code Lab
- [x] Compared with official field pictures, biggest differences fixed
- [x] Private preview link, a 60-second match video, a short report

## Decisions and progress

### Choices made on the way
- Addresses: `#/drive` is the start screen. `#/drive/play`, `practice`, `garage` and `lab` are the four sections. `#/drive/<lesson>` opens the Code Lab with that lesson's code. One page holds the 3D, so moving between sections loads nothing twice.
- Autos are one Java file (`content/arena/presets/auto.java`) with a different plan for each preset. It turns, then drives, with the position sensor, so the same file works on every robot, from every start place, on both sides.
- Driving presets are the two driver programs with different numbers at the top, listed in `content/arena/presets/presets.json`.
- "Collect first" starts with the 4 POLLEN on the floor in front of the robot. G304 allows that.
- Fouls now give points at every level. Before, Easy showed them but gave no points, which is not the real rule.
- Your human player sends NECTAR by themself unless you turn on "I say when".
- Arcade uses the three robots its power-ups were tuned for.
- The place is built in Blender from numbers in `content/arena/station.json`. What is near is real 3D with light baked into its points, the outside station is simpler 3D, and the nebula is a picture.

### Which dome
Three stills with the same light, field and cameras:
- **Crown**: thick ribs that meet at a round window in the roof. The planet, its rings and the nebula all show, and the frames stay clear of the field. **Picked.**
- **Lantern**: a net of crossing beams. Handsome alone, but it is busy right behind the HIVES and cuts the planet into pieces.
- **Harbor**: four huge arches and a giant planet. The strongest single picture, but the orange pulls the eye off the field and hides the nebula.

### Rules check (manual with Team Update 15, December 24, 2026)
- Checked: 30 s, 8 s and 2:00; the 60 second unlock; 16 POLLEN in FLOWERS, 4 in each GARDEN, 4 preloaded; 3 NECTAR in each raised CELL and 5 in each ALLIANCE AREA; every point, ranking point and foul value; R105 size; G304 starting rules.
- R104 has no robot weight limit, so our weights are guesses at normal robots.
- Not confirmed: the ranking point numbers for the Championship, which are not out yet, and those that Premier events set themselves.

### Bugs found on the way
- A POLLEN could hang in the air inside a FLOWER after the one below it was taken. The engine now lets it drop.
- The Java reader called `(a < b || c)` a mistake in some programs. Fixed, with a test.

### Done
- Engine: 8 robots, tank drive, playing on blue, 2 v 2, 1 v 1 and alone, four levels, defenders, floor preload, saved matches with all of it.
- Presets: all 5 autos do what they say on all 8 robots from all 4 start places on both sides (160 pairs run). Driving presets have tests for what each one promises.
- 500 matches between computer robots (seeds 5000 to 5124 on each level): 0 lost balls, 0 stuck robots, 0 wrong scores. Red won 247, blue 246, 7 ties. The average difference was 0.8 points.
- Played with real key presses in Chrome: more than 15 whole matches, every drill, all 8 robots, all 5 auto presets, all 4 driving presets, 2 v 2, 1 v 1 and solo, a whole event with playoffs, Arcade to the end, split screen, Code Lab, replay, a saved match opened again (same score, 152 to 98), ghosts and changed keys.
- Looked at on a laptop size, a tablet and a phone, held both ways.

### Bugs found by playing
- A robot that had backed away from a pin could never turn again in that match.
- A robot with a second NECTAR kept opening an empty claw at the FLOWER. The arm has to go down to take the next ball.
- Two paths round the HIVE went back and forth without end.
- The privacy test found two boxes to type in, for naming builds and presets. The rule is that the site has none, so both get a name by themselves.

### Still weak
- Nothing is measured on a real robot or a real field yet. `docs/PHYSICS_NUMBERS.md` marks every number as sourced or a guess.
- Speed was measured on one Mac. At full detail on a sharp 1440x900 screen it held 60 pictures a second for 20 seconds with none late. With the screen's limit off it draws about 70 a second there and at 1920x1080, and 240 with the lighter picture at 1366x768. No school Chromebook has run it.
- The station opens in about 0.92 seconds on that Mac. The gym took 0.98.

### Seeing the HIVE (December 27, 2026)
- The score bar is 43 pixels tall on a laptop and was 66. Settings has a Large one. The messages, the referee's calls and the controls share a corner at the bottom, and change sides when your robot is there.
- While you hold a ball or press Space, Driver station and Behind the robot keep your raised HIVE and your robot between the bar and the ball counter. They back away, rise, tilt and widen on a soft spring. Checked from 40 places, both sides, each end up, five screen sizes, two bar sizes.
- With your back to the HIVE, the camera behind the robot backs off past the HIVE along the same line. It never swings round to the front, because then left and right would swap.
- On the robot, the camera backs off and rises when a FLOWER or the wall is right ahead.
- Settings: camera height, camera distance, score bar size. H hides or shows the controls.

### 1v1, and a friend online (December 27, 2026)
- 1v1 is the big choice at the top of Play: Computer or Same computer, a real match or Arcade, one match or best of three, with a Rematch.
- Online friend is built and tested on one computer. Its button stays hidden until the server runs. `docs/ONLINE.md` has the rules, the limits and the steps.
- The friend's own robot moves at once. With 200 ms each way and 2% of messages lost, no picture moved it more than 4 cm beyond its own speed, and both screens ended with the same score.
- Found on the way: after a bump, the friend's robot could fall over in the small world that moves it early, while the real one stood. It now stands up again with the real one.
- 80 matches between computer robots gave the same scores as before.

### 1v1, cleaned up (December 28, 2026, branch `1v1-polish`)
Same robots, driving, physics, points and modes. What changed:
- In a 1v1 every robot is painted in its side's colour, with a P1 or P2 tag on both halves. The Garage colours come back everywhere else.
- On half a screen the camera keeps the raised HIVE at least 2 metres away while you aim, and a HIVE in front of your robot goes thin.
- With aim help on, a ball stays in when the robot is on the wrong side or too close. The screen says why, with an arrow to the right place. Pro launches from anywhere. `Physics.cannot` decides, and it never stops a throw that would go in.
- Messages, foul cards and the controls are on the half of the player they are about. The controls go away once that player drives. H shows them.
- The last 1v1 is saved. Two presses start it: Same computer, Start. "Start the last one again" is one press. Arcade's rules are behind "How it works".
- A hit has a lower thump, a small shake for the two robots in it, and a longer rumble. No shake with reduced motion.
- Rematch is already selected when a match ends. "Swap sides" gives each player the other colour, and their wins go with them.
- Ten whole matches with fixed hands, against the version before, ended with the same scores, calls, launches and places to a thousandth of a millimetre.
