# Nebula Academy — Architecture

## The one decision that shapes everything: how Java runs

The brief says to run real Java in the browser via CheerpJ, to check its current release and
in-browser compilation approach first, to decide once, and to write down what I found. Here is
what I found and what I decided.

### What CheerpJ can actually do (checked November 2026)

- **CheerpJ 5.0** is current. It is a full JVM compiled to WebAssembly, built from OpenJDK, and
  it now **ships the complete JDK rather than just the JRE for every supported version** — so
  `javac` and `jshell` run client-side. Java 8, 11, 17, 21 and 25 are supported, with a new
  WasmGC engine behind `{ wasmGC: true }` (Chrome/Edge 137+, Firefox 153+, Safari 27+).
- **In-browser compilation works like this.** CheerpJ's virtual filesystem has three mounts:
  `/app/` (your web server, read-only), `/files/` (IndexedDB, read-write from Java), and `/str/`
  (written from JavaScript, read-only from Java). You write the kid's source into `/str/`, invoke
  `javac` to compile into `/files/`, then run the resulting main class. Because `javac` is itself
  written in Java, the entire compiler runs in the tab.
- **Interop** is through "library mode" (`cheerpjRunLibrary()`), which exposes Java methods,
  objects and arrays to JavaScript across `async`/`await`, plus JNI native methods implemented in
  JavaScript (added in 4.0).
- **Licensing** is fine for us: the free Community licence explicitly covers personal,
  educational and hobby use and non-commercial open-source projects, loading from the CheerpJ CDN.
- **A real precedent exists.** `aadilanwar95/client-side-java-ide` is a 2025 MSc project doing
  precisely this — CodeMirror 6, `javac` under CheerpJ, compile errors mapped back to editor
  lines. Its documented limitations are the useful part, below.

So: live in-browser compilation of real Java **is** technically workable. I am still not using it
as the lesson runtime, for four reasons that are specific to *this* project rather than to
CheerpJ.

### Why not, for this project

**1. It cannot run our test suite, and the test suite is the quality gate.**
CLAUDE.md requires that `npm run check` be green before every commit, and `tests/learn.test.ts`
runs **every right and wrong answer of every lesson in the sim**. CheerpJ is browser-only. Putting
it on the test path means booting headless Chrome, loading a WASM JVM, warming `javac`, and
compiling and running hundreds of Java files
through a bridged simulator on every commit — minutes per run, and flaky in CI. With an engine
that runs in Node, that suite is seconds and deterministic. A gate that is slow and flaky is a
gate that gets skipped, and then a broken lesson ships to a kid.

**2. An infinite loop must not cost a kid their work.**
Lesson 9 teaches `while` to beginners, so runaway loops are not an edge case, they are
Tuesday. The precedent project lists exactly this: *"a running program can't be stopped, so an
infinite loop means reloading the page."* A reload loses the kid's code. Running CheerpJ inside a
Web Worker does let us `terminate()` it, but then the next Run pays full JVM boot and `javac`
warm-up again — many seconds, after the kid already made a mistake. The brief itself asks for a
10 s timeout; we should be able to enforce it in milliseconds and keep the editor contents.

**3. First-run weight on a school Chromebook on school wifi.**
The full JDK is fetched lazily in chunks from a third-party CDN, and the precedent notes the
first load "takes a few seconds while cheerpj loads java and warms up javac." Our baseline device
is a 1366×768 school Chromebook, frequently on a filtered network where an unrecognised CDN is
simply blocked. The first Run in the first lesson is the moment the whole project is won or lost;
it should be instant and it should work offline.

**4. The sim is TypeScript, and the bridge would be the hardest code in the project.**
Our mocked FTC SDK has to drive a 2D sim bidirectionally at a fixed timestep: motor powers out,
encoders, IMU, distance, color and gamepad in, every tick. Under CheerpJ that is an async JNI
bridge across a Worker boundary at 50 Hz, and `async` interop plus a fixed-timestep deterministic
sim is a genuinely unpleasant combination to make reproducible. Native classes inside our own
interpreter call the sim synchronously, in-process, and determinism is free.

### What I am building instead

**A Java interpreter in TypeScript** at `src/runtime/java/`, covering the language subset the
lessons use, with the mocked FTC SDK implemented as native TypeScript classes registered under
their **real** fully-qualified names and real signatures.

```
kid's source ──▶ lexer ──▶ parser ──▶ resolver ──▶ tree-walking interpreter
                   │          │           │                   │
              javac-shaped diagnostics            native classes:
              (code, line, col, message)          com.qualcomm.robotcore.hardware.DcMotor
                   │                              …Servo, …CRServo, Gamepad, Telemetry,
                   ▼                              ElapsedTime, IMU, DistanceSensor,
            errorTranslator.ts                    ColorSensor, OpMode, LinearOpMode
                   │                                        │
              kid-friendly message              ───▶  src/sim/  (fixed timestep, 50 Hz)
              + line number + likely fix                      │
                                                     recorded by src/club/run.ts
```

The same engine runs in both places, which is the point:

- **In the browser:** inside a Web Worker, with a 10 s wall-clock timeout *and* a step budget, so
  an infinite loop is caught in milliseconds, reported as "your loop never finishes — the robot
  is still waiting at line 12", and the editor contents are untouched. No download, no CDN, works
  offline after first visit.
- **In Vitest:** in-process. Hundreds of lesson programs run in seconds,
  so the gate is real and nobody is tempted to skip it.

Because tests and browser share one engine, "`solution.java` passes" means
the same thing the learner will experience, which is not true of any split-runtime design.

### How we keep the "real Java" guarantee honest

An interpreter for a subset could drift into accepting things that are not Java. Two mechanisms
stop that.

**A real `javac` gate.** `.github/workflows/ci.yml` installs a JDK and compiles **every**
lesson program that is not broken on purpose against real `.java` stub sources of the FTC mock
(`ftc-stubs/`, generated from the same signature table the interpreter registers). If a lesson
file is not genuinely valid Java that would compile in Android Studio, CI fails. This is the
guarantee that kid code pastes into a real `FtcRobotController` project unchanged.
Locally it is `npm run verify:javac`, which finds a Homebrew keg-only JDK without needing
it on `PATH`, and skips itself with a notice when no JDK is installed at all — the Vitest
path never depends on one.

Two things worth knowing about the gate. Java requires a public class to live in a file
named after it, and lesson files are called `start.java`, `solution.java` and so on, so each is
copied to `<ClassName>.java` before compiling. And the interpreter resolves SDK types by
simple name, so it does **not** require imports. `src/runtime/java/imports.ts` checks the source on its
own, and `firstProblem` in `src/runtime/problem.ts` stops a run that is missing one, with the line
to add and javac's own "cannot find symbol" behind "Show the real error". So code that runs here
also compiles in Android Studio.

**One signature table, three consumers.** `src/ftc-mock/signatures.ts` is the single source of
truth. The interpreter registers from it, `ftc-stubs/` is generated from it, and
`docs/FTC_MOCK_COVERAGE.md` is generated from it. A lesson may not call anything absent from it:
the `javac` gate compiles against those stubs. Inventing a method that the real SDK does not have
therefore takes three deliberate edits and still fails review.

### What this costs, stated plainly

The browser runs a **subset** of Java, not all of it. Supported: classes, fields, methods,
constructors, `static`, interfaces (as the SDK needs them), `enum`, annotations, the primitives
plus `String`, arrays, operators, `if`/`else`, `while`, `for`, enhanced `for`, `switch`, `break`,
`continue`, `return`, `new`, casts, `Math`, `String.format`, `System.out.print*`, and the mocked
SDK. Not supported: generics beyond the `Class<T>` token that `hardwareMap.get` needs, lambdas,
inner and anonymous classes, threads, reflection, collections beyond arrays, file and network I/O,
and most of `java.util`.

Unsupported features fail with a deliberate, kind, specific message — *"Nebula's Java doesn't know
lambdas yet. For this lesson, a plain method will do what you want."* — never a parser crash and
never a silent wrong answer. Every one of those messages has a case in `errorTranslator.ts`.

**This is the single decision I most want reviewed.** It trades "literally the OpenJDK" for a
quality gate that actually runs, a `while` loop that cannot eat a kid's work, and an instant first
Run on a filtered school network. If the preference is the OpenJDK regardless, the swap point is
narrow by design: `src/club/run.ts` is the one place lessons start a
program. The honest cost of a swap is the test suite, which would then need a headless browser.

---

## Everything else

### Stack

| Choice | Why |
|---|---|
| Vite + TypeScript, **no UI framework** | Plain DOM and small component functions. Nothing here needs a virtual DOM, and a Chromebook appreciates the absence. |
| Hash router | GitHub Pages serves no rewrites, so `#/learn/make-it-move` is the only thing that reliably deep-links. |
| CodeMirror 6, Java mode | A real editor with a Java grammar, marks for the running line, and folding for the set-up lines. |
| Vitest | Runs the interpreter in-process; that is the whole reason the gate is fast. |
| GitHub Actions | `ci.yml` (lint, test, build, javac gate, contrast check on PR) and `deploy.yml` (build and deploy to Pages on push to main). |

### Directory map

```
content/            Markdown + Java + JSON only. Never imports from src/.
  learn/            the course: order, old names, shared line notes, team jobs, one folder per lesson
  arena/            the arena: its first program, rounds, words, and five programs to fix
  home/ booth/      words for the home page and for booth mode
  season/           this season's game facts and the scored practice run
  pages/            About, join, mentor and workshop sheets
src/
  runtime/java/     lexer, parser, resolver, interpreter, diagnostics
  runtime/          problem.ts (what went wrong), errorTranslator.ts
  ftc-mock/         signatures.ts (source of truth) + native class implementations
  sim/              field, physics at fixed 50 Hz, robot models (tank, mecanum), sensors
  club/             runs a program, measures it, judges it, picks the reason that fits the mistake
  learn/            the course's order, old names, and loading a lesson
  ui/               router, components, pages, theme
  progress/         localStorage + export/import
ftc-stubs/          generated real .java stubs, for the CI javac gate only
public/art/         all SVG art + exported Blender renders + README
art/                Blender scene scripts, .blend files, raw renders (docs/ART_PIPELINE.md)
docs/               DESIGN, ARCHITECTURE, FTC_MOCK_COVERAGE, ADDING_A_LESSON
scripts/            new-lesson, gen-stubs, gen-coverage, check-contrast
```

**The content/src wall.** `content/` holds Markdown, Java and JSON and nothing else, per
CLAUDE.md. A lint rule fails the build if anything under `content/` is a `.ts` file or if
anything in `src/` hardcodes a lesson id.

### Drivetrain fidelity: the mirrored right side

On a real mecanum robot the right-hand motors are bolted on mirrored, so four positive
powers make it spin rather than drive. Teams fix that with two lines in `init()`:

```java
frontRight.setDirection(DcMotor.Direction.REVERSE);
backRight.setDirection(DcMotor.Direction.REVERSE);
```

The sim models this: `frontRight` and `backRight` carry a `mountInverted` flag, and
without reversing them the robot spins exactly as it would on the field. That is what
makes lesson 14 honest, and it keeps four-motor code paste-compatible with Android Studio.

The two-motor robot in the first lessons is deliberately **not** mirrored. Its set-up lines are folded
away there, and a reversal a beginner is told to ignore would cost confusion and buy nothing. That
ends when the lessons reach four motors.

### Determinism

The sim steps at a fixed **20 ms (50 Hz)** and never reads wall-clock time. `ElapsedTime` and
`sleep()` are backed by the sim clock, not `Date.now()`. Gamepad input during tests comes from a
scripted list of moves (`pad` in a lesson's trial). The same source therefore produces bit-identical robot
state on a Chromebook and in CI.

### Robot time and weight

Code costs robot time only where a real robot spends it: each hardware read (encoder, `isBusy`,
IMU, distance, colour) costs 3 ms, `opModeIsActive()` and friends 2 ms, a timer read 1 ms, and
every 20 ms of that is one sim step. A loop that reads the IMU therefore runs about 160 times a
second, close to a real Control Hub, and a loop that reads nothing costs nothing.

The robot has weight: each wheel chases its commanded speed with a 60 ms time constant (120 ms
when coasting on `FLOAT`), and below 0.06 power a drive motor stalls. Motors start on `FLOAT`,
as a REV hub sets them on start-up (in the SDK source, `LynxDcMotorController.initializeHardware`
calls `floatHardware()`), so a stop rolls on a few centimetres; on `BRAKE`, speeding up and braking
take the same time, so distances are exact once the robot has rolled to a stop. When an OpMode
ends the sim cuts every motor, as the real robot does, and lets it come to rest. This is what
makes a turn carry a few degrees past its target and a proportional turn without a minimum power
stop short, so the sensor lessons can show those effects instead of only describing them.
`RUN_TO_POSITION` eases off near its target like the hub's own controller.

### Dependency budget

CLAUDE.md requires a note here for anything over 100 KB. Current list:

| Package | Size | Note |
|---|---|---|
| `codemirror` 6 + `@codemirror/lang-java` | ~380 KB min | Over budget, and justified: a real editor with accessible keyboard handling and a Java grammar is the core of the product, and writing one is not a reasonable alternative. Loaded lazily: Home and the lesson list never pull it. |
| `three` 0.188 | ~650 KB min, 167 KB gzip | Over budget, and justified: the robot run on the home page and the angled field view are real 3D, and WebGL by hand is not a reasonable alternative. Always behind a dynamic `import()`: a page with no 3D never downloads it, and neither does a phone, a browser without WebGL, or anyone who picked pictures in Settings (`src/ui/three/capable.ts`). |
| `@dimforge/rapier3d-compat` 0.21 | 4.3 MB min, 1.65 MB gzip | Far over budget, and justified: the arena (`#/drive`) needs balls that collide, roll and pile up, a HIVE that tips from their weight, and robots that slide along walls. It is the physics engine compiled to WebAssembly. It is behind a dynamic `import()` in `src/sim/arena/world.ts`, so only the arena downloads it, and it is left out of the offline copy. Lessons keep their own small, exact physics. The page's security policy allows `'wasm-unsafe-eval'` for it, which permits WebAssembly and still forbids `eval`. |
| `meshoptimizer` decoder | ~30 KB | Unpacks the 3D models, which would be about three times the size without it. Runs from this site, with no other server involved. |
| `qrcode-generator` 2 | ~20 KB | Makes the join code on the booth page, in the browser. Loaded only there. |

Everything else (`vite`, `typescript`, `vitest`, `eslint`) is dev-only and ships nothing. The art
pipeline adds no package: Blender only makes the pictures and models. The
runtime bundle is first-party apart from CodeMirror and Three.js: interpreter, sim and UI. No framework, no CheerpJ CDN, no polyfills.

## Learn

`content/learn/` holds the lessons and `src/club/` runs them. One run works like this:

1. `client.ts` sends the code to a worker, which stops it if it never ends. One worker waits ready, so a run starts at
   once. If it does not answer, it is tried once more, and then the code runs on the page itself.
2. `run.ts` compiles it with the Java interpreter and runs it against
   the simulator, recording the field 25 times a second and every line that ran, with the motor
   powers and named values at that moment. The same code always gives the same recording.
3. `facts.ts` measures the run (how far, which way, where it ended, balls scored), and `ideas.ts` reads the parsed
   program and the lines that ran: was a name used for the time, was the learner's method called. Only the robot
   decides whether a job is done. A job done without the lesson's idea works too, and gets the idea in one line.
4. If a goal is missed, the first entry in the lesson's `help` list whose `when` matches is shown.

A tab can stay open while a new version of the site goes up. The files it asks for next are then gone. `src/fresh.ts`
sees that the site has a new version, saves the learner's place in the history entry, loads the page once, and carries
on in the same step. It never does this twice for one version. `npm run test:steady` does it with two real builds.

`src/runtime/errorTranslator.ts` puts Java's messages in plain words. `lineSense.ts` looks at the line itself for the
slips beginners make most: a unit after a number, a comma in a number, a missing dot, a name with no quotation marks.

The page plays that recording back (`src/ui/club/playback.ts`), which is why slow motion can step
backward: nothing is run again. `src/ui/club/stage.ts` shows a flat field at once and swaps in the
3D one when it is ready. If frames stay slow, it swaps back.

The BIOBUZZ field, its scoring and the launcher are in `src/sim/biobuzz.ts`. Sizes and points come from
`content/season/biobuzz.json`. A HIVE tips by weight. Our weights are an estimate that
matches all six test amounts in the Event Field Setup Guide, section 12.3 (`hiveTest` in that file).

## Older lessons, addresses and saved work

The site used to have 42 lessons in tiers, and then ten more beside them. The one course replaced both.

- `content/learn/moved.json` sends each of the 52 old names to a lesson. `currentHash` in
  `src/ui/router.ts` swaps an old address for the new one.
- `was` in `course.json` lists what counts as each new lesson. `carry` in `src/progress/store.ts` fills
  in those passes each time a save is read. The old records are kept as they were.

## Drive

`#/drive` (`src/ui/arena/`) is the arena: real physics (`src/sim/arena/`), drawn by `view.ts`, with the
player's own Java driving the robot. The program runs on the page, not in a worker, so a key is on the
field in the next frame or two. We tried a worker (26 December 2026, an M-series Mac, an official match). On the page a key took 6 to 35 ms to
turn the robot, and physics plus Java took 1.5 ms of each frame, or 4 ms with the processor slowed 4 times. Both ran at 60 frames
a second. In a worker a key took 16 to 34 ms, so it stays on the page. `openDriving` in the interpreter pauses after each trip round a loop, and
a loop that never ends is stopped after a quarter of a second.

The programs to fix are in `content/arena/fix/`. Each one is a lesson activity, so `src/club/run.ts` judges
it on the flat field, the same way as a lesson, in a worker.

A lesson with `end.arena` also opens there, at `#/drive/<lesson id>`, with the learner's own Build code
(`src/sim/arena/lesson.ts`). Its Done step starts downloading the arena, unless the browser asks to save data.
In the last 10 seconds of a match, `Round.parking` puts the green ring on the LOADING ZONE.
`#/what-i-can-do` (`src/ui/learn/canDo.ts`) is the page to print: the `can` line of every passed lesson.

What is where in the arena:

- `src/ui/arena/frame.ts` works out where the Driver station and Behind the robot cameras stand. While you hold a ball or
  launch, it moves back, up and wider only as far as it takes to get the raised HIVE and your robot between the score bar and
  the ball counter. It draws nothing, so `tests/arena-camera.test.ts` can ask it about 40 places on every screen size, and
  `npm run test:browser` asks the same of the real page. `view.ts` moves the camera there on a soft spring.
- `src/sim/arena/world.ts` holds any number of robots. A robot is driven by Java through a `Plant` (`seat(n)`
  for a second player) or by a `Mind`, a function that looks at the field and says what the wheels do.
  A blue robot's program measures the field from the blue wall, so the same Java works on both sides.
- `builds.ts` is the three robots, `rival.ts` the computer's drivers and the three levels, and `rounds.ts` every
  mode and drill.
- `physics.ts` is the field, balls and robots. `rules.ts` is the referee, `score.ts` the points, and `story.ts` notes when
  each point came. None of them draws or needs a browser, and none uses `Math.random`: one step is always 1/50 second,
  and the same seed and the same keys give the same match.
- `battle.ts` is Battle, our own rules on the same engine: points, hits, power-ups, and `TUNE`, the small changes that keep
  the three robots even. It runs only when a round asks for it, so an official match never sees it. After changing it, run
  `BATTLES=300 npx vitest run tests/battle.test.ts`: each robot must win 45 to 55 percent. `ui/arena/battleView.ts` draws
  it and `battleCard.ts` holds its words.
- `src/sim/arena/game.ts` steps it all, runs the 30 second auto and the 8 second gap, and keeps the whole match:
  the picture, the sticks, each motor's power and the line that last set it. `look.ts` shows them
  ("Why did it do that?") and plays them back. A saved video is made in the browser and sent nowhere.
- Easy, medium and hard are numbers in `SKILLS`. After changing them, play at least 50 matches per level by script.

Keys, programs, robot, level, ghosts, fixed programs and best scores are in `nebula.arena.v1` in this browser. They are not in the
progress file.

### 1v1 and online

`screens/duel.ts` is the big choice at the top of Play: Computer, Same computer, Online friend. A best of three is
counted there. `screens/online.ts` and `src/net/` load only when Online friend is pressed. The stage takes a
`plan.net` with a few hooks, and shows either its own game or a mirror of one that another browser runs. See
[ONLINE.md](ONLINE.md). In a 1v1 the stage calls
`game.guard(true)`: a robot whose program says aim help is on keeps a ball that cannot go in. The screen has one
`Lane` of messages and controls for each half (`ui/arena/hud.ts`). `server/` is a separate package with its own `node_modules`, so the site does not carry it.

## Keeping 3D fast

`src/ui/three/base.ts` times the graphics chip and the page's own frames. When a scene drops under 30
frames a second it takes away one thing at a time: the glow, shadows, dots, then live 3D itself, which
becomes pictures of the same models. A quality picked in Settings is kept.

The home page also softens the background a little in its two close shots (`src/ui/three/soft-far.ts`).
Nebula, the robot and everything near them stay sharp. On a slow computer this is among the first things to go.

## Nebula on the home page

The scroll says where the story is. The robot's place is worked out from that alone (`run/story.ts`), so the
same scroll always gives the same robot. Nebula is different, and plays each beat in real time:

- `run/nebula-acts.ts` decides what to do: type, react, hop, ride. A hop that has begun is always finished.
- `run/typing.ts` types. One key press is one letter on the page.
- `run/actor.ts` moves the bones. Feet and hands are fixed to what they touch in the same frame. Only the
  head, antennas and small sways follow late, on springs with a fixed clock (`run/spring.ts`).
- `run/riding.ts` holds what Nebula does in each place after the workshop. Each place has one moment of its own.
- `run/face.ts` paints the face on the glass.

There is one place where the robot waits for Nebula: it does not leave the lift until Nebula holds on.
`tests/nebula.test.ts` checks this at slow, normal and fast scroll.

The camera (`WIDE` in `run/journey.ts`) is a list of shots. It flows through them on one smooth path, and only
rests at each shot in the workshop. After a fast scroll the robot follows at a speed a robot could have, in metres
a second and in turning (`canGo`), so it never looks as if it races to catch up. The words wait for the robot, so
they always belong to the picture.

A very big window is drawn with at most 4.2 million dots. The shadows stay longer than the dots do, because people
notice them more.

## Booth mode and working offline

`#/booth` (`src/ui/booth/`) is a three-minute visit for a passer-by. Its programs and words are in
`content/booth/`. The first two steps use the lessons' runner and field. The waiting screen and the driving step are the
arena (`src/ui/booth/arena.ts`), opened one time and kept, so nothing piles up over a day. It saves nothing, and goes back to
the start after 45 seconds without a touch, a key or a gamepad press.

Only the booth page turns on `public/sw.js`. That keeps a copy of the files listed in `offline.json`,
which the build writes (`vite.config.ts`). With a connection, pages still come from the network, so
nobody is stuck on an old version. With none, or after three seconds of waiting, the copy is used.
The home page's 3D is left out of the copy; its pictures are in.

The join code opens this site's own `#/join`. From `localhost` it uses the public address instead, as
no phone can open a laptop's `localhost`.

## Pages of words

About, Privacy, the mentor sheets, the workshop kit and the page for other teams are Markdown in
`content/pages/`, drawn by `docPage` in `src/ui/pages/doc.ts`. Each file prints as its own sheet. The
site names no team or school. The contact on the Privacy page is `contactEmail` in `content/site.json`.
