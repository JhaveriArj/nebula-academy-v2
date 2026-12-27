# Arena revamp

Working notes for branch `arena-2`. The arena becomes a simulator that FTC drivers would practice with.
Nothing here is published until the owner says "publish it".

**Look: hyperrealistic.** It should pass for footage of a real event at a glance: hall lighting, real materials,
believable robots, contact shadows, wear. No neon, no space sky, no glow around robots, no floating toy arrows.

## Checklist

Marks: `[ ]` not done, `[~]` partly, `[x]` done and seen working.

### Four sections on one start screen
- [ ] PLAY, the biggest button. PRACTICE, GARAGE, CODE LAB
- [ ] Battle becomes Arcade, a small extra inside PLAY
- [ ] First playable within 3 clicks

### No code editing in Play, Practice or Arcade
- [ ] No editor, Code button or Tab shortcut there
- [ ] Auto presets: Safe leave and park, One tip, Two tips, Collect first, No auto, each with its path on a small map
- [ ] Driving presets: Beginner, Standard, Pro, Field-centric
- [ ] Every preset is real Java in our interpreter, does what its name says, and is locked once a match starts
- [ ] Code Lab page: editor, live robot, Run, Stop, Reset, telemetry, plain errors, slow motion, step
- [ ] "Save as my preset": selectable in Play, never editable there. Lessons link to Code Lab

### The match
- [ ] Every rule, size, count and time checked against the manual and Team Updates. List what is not confirmed
- [ ] 2 v 2 by default, also 1 v 1 and solo
- [ ] Choose alliance, start position and preload; countdown; 30 s AUTO; 8 s change-over; 2:00 TELEOP; last 60 s alert; balls settle; scores line by line; ranking points
- [ ] A person sends in NECTAR by the real rules
- [ ] Automatic referee, shows who, rule and points. Can be off in Practice
- [ ] HIVES tip with real weight; balls pile, roll and get pushed; momentum, wheel slip, battery sag; balls seen going through the robot
- [ ] Cameras: driver station at eye level (default), chase, robot, top-down, audience, free. Own robot always easy to see
- [ ] Original sound: motors, intake, flywheel, balls, HIVE tip, crowd, match cues
- [ ] Clean display. The aiming line shows only when a shot is possible

### Robots and Garage
- [ ] 8 robots: starter, fast collector, turret, dual launcher, FLOWER specialist, defender, tank drive, all-rounder
- [ ] Change drivetrain, gearing, weight, intake width, launcher, turret, colors, and see the effect on speed, pushing and accuracy
- [ ] Save several builds in the browser

### AI robots
- [ ] Easy, Medium, Hard, Expert; offense, defense or mixed
- [ ] Collect, queue, avoid traffic, defend legally, FLOWERS at the end, park. No hidden speed, no perfect aim
- [ ] A beginner wins about half of Easy matches. Expert is hard for a good driver

### Reasons to come back
- [ ] Event: qualification, rankings, alliance selection, playoffs, invented teams
- [ ] Drills: cycle time, shooting on the move, shooting from spots, FLOWER endgame, against defense, auto path, driving accuracy
- [ ] After a match: cycle times, shots, heat map, time wasted, one thing to practice
- [ ] Replay with any camera, speed control, save a match as a file
- [ ] Record an auto by driving, then see it as Java in Code Lab
- [ ] Bests, ghosts, one daily challenge, in the browser only
- [ ] Split screen with a camera each; any controller; remappable buttons; adjustable sticks; touch controls

### Rules for the work
- No accounts, server, tracking, chat, school or team details. No FIRST or sponsor logos. Say it is an independent project
- No online play, but the engine stays ready for it. Saved progress is kept
- 60 fps on the owner's Mac, and a lighter mode for school Chromebooks
- Every physics number marked measured, sourced or a guess
- No half-built buttons, no "coming soon"

### Finish line
- [ ] All tests pass. 500 simulated matches: nothing lost, stuck or mis-scored, red and blue even
- [ ] Played: 5 full matches, every drill, robot and preset, one event, Arcade, split screen, Code Lab
- [ ] Compared with official field pictures, biggest differences fixed
- [ ] Private preview link, a 60-second match video, a short report

## Decisions and progress

### Choices made on the way
- Addresses: `#/drive` is the start screen. `#/drive/play`, `practice`, `garage` and `lab` are the four sections. `#/drive/<lesson>` opens the Code Lab with that lesson's code. One page holds the 3D, so moving between sections loads nothing twice.
- Autos are one Java file (`content/arena/presets/auto.java`) with a different plan for each preset. It turns, then drives, with the position sensor, so the same file works on every robot, from every start place, on both sides.
- Driving presets are the two driver programs with different numbers at the top, listed in `content/arena/presets/presets.json`.
- "Collect first" starts with the 4 POLLEN on the floor in front of the robot. G304 allows that.
- Fouls now give points at every level. Before, Easy showed them but gave no points, which is not the real rule.
- Your human player sends NECTAR by themself unless you turn on "I say when".
- Arcade uses the three robots its power-ups were tuned for.
- The gym round the field is one path-traced picture, drawn in Blender and projected onto plain shapes. Only what is near the field is real 3D. That is what lets it look real on a Chromebook.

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
