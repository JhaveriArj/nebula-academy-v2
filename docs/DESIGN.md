# Design

Who it is for: club members, mostly 13 to 18, who find programming confusing. When looking good
and being easy to understand conflict, being easy to understand wins.

## The idea

The club is a crew. The course is one flight through one 3D place: it leaves a hangar on a small moon and ends at a BIOBUZZ field on a space
station. You can always see where you are going, because the station is in the sky from the start.

Two registers, never mixed on one surface:

| | Where | What it looks like |
|---|---|---|
| **Spectacle** | Home, the arena, the moment someone passes | Full-bleed 3D, hard sunlight, black sky, large type |
| **Calm** | Lessons, guides, every place people read or code | Flat plain ground, strong contrast, one orange button |

On a calm screen the only 3D is the practice field, and it sits in its own frame.

## Colour

Colours live only in `src/ui/theme.css`. Neutrals are one cool graphite family. There is one
accent, launch-suit orange (`--flare`), and it means "do this next". The mascot supplies violet,
blue, yellow and pink, so the interface does not use them.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--page` | #F3F5F7 | #0B0E13 | the ground |
| `--panel` | #FFFFFF | #141920 | a raised work surface |
| `--inset` | #E7EBEF | #1E252E | code readouts, fields, chosen rows |
| `--line` | #CDD4DC | #303945 | a divider |
| `--line-strong` | #76818E | #76818E | a control's edge (3:1) |
| `--ink` | #12161C | #F2F4F7 | text |
| `--ink-2` | #4A5563 | #B1BAC6 | secondary text |
| `--flare` | #FF6B2C | #FF6B2C | the main button, the running line |
| `--on-flare` | #1B0A02 | #1B0A02 | text on orange |
| `--flare-ink` | #A83A05 | #FF9A6B | links, orange text |
| `--pass` | #0B6E45 | #5CD9A2 | it worked |
| `--confused` | #A8154B | #FF92B4 | the robot got confused |

Red and blue appear only as the two alliances. Never use colour as the only signal: a pass has a
tick and a word, a problem has a line number and a sentence.

## Type

- **Archivo** (variable, weight and width). Titles use width 125 and weight 750 to 800, tight
  tracking, sentence case. Reading text uses width 100 and weight 400.
- **JetBrains Mono** for code, because `0` and `O`, `1` and `l` must never be confused.
- Both are self-hosted. Nothing a learner needs is under 16 px, and nothing at all is
  under 14 px. Body is 17 px, 65 characters a line at most.

Scale: 14, 16, 17, 20, 26, 36, 52, 76 (`--t-1` to `--t-8`). The largest two are for spectacle only.

## Space and shape

One spacing scale: 4, 8, 12, 16, 24, 32, 48, 72, 112 (`--s-1` to `--s-9`).
Corners: 6 px on controls and panels, 0 on full-bleed scenes. Nothing is pill-shaped.
Tap targets are at least 44 by 44 px.
Group with space first, a line second, a box last. No rows of identical cards.

## Lesson screen

Two columns from 900 px up. The left one holds the task, the code and the Run bar. The right one
holds the field and the readouts. At 1366x768 and 1024x768 the code, Run and the robot are all in
view with no page scroll; long text scrolls inside the task panel.

Under 900 px the task sits on top, then a two-way switch between Code and Field. Run is in a bar
fixed to the bottom, and pressing it shows the field.

There is one orange button on screen at a time. Everything else is quiet.

Five steps, always in this order: Try it, Guess, Change, Build, Done. The step row shows words, not
only dots. After every run the page says what happened, why, and what to try.

## The menu

Learn, Drive, For mentors, and one Settings button that also holds progress. Everything else is in the
footer. Each page has one orange button.

## Voice

Short sentences. One new idea at a time. Explain a word before using it. Grade 6 to 8 reading
level. No "simply", "just", "easy" or "obviously". A wrong answer gets told what the robot did,
never a red cross alone. No streaks, timers, scores for people, or guilt.
Every example is a robot doing something.

## Motion

- Motion explains: the camera moves because you moved on, the line lights because it is running.
- Buttons press to 0.97 in 120 ms. Panels take 180 to 240 ms. Curve `--ease-out`
  (0.23, 1, 0.32, 1). Moving things already on screen use `--ease-move` (0.77, 0, 0.175, 1).
- Only `transform` and `opacity`. Nothing animates because of a key press.
- Hover is polish and sits behind `@media (hover: hover)`. It never reveals anything.
- Passing a lesson: one second, then the next button.
- **Reduced motion:** the flight becomes a set of still pictures that change with no camera move.
  The practice robot still drives, because that is the lesson, but the camera stays put.

## 3D rules

- Text and buttons work before any 3D arrives. Pages without 3D never download it.
- One sun: hard, white, high from the left. A dim cool fill comes from the opposite side.
- Materials are painted metal, anodised aluminium, rubber, foam and polycarbonate. No glow except
  real lamps.
- The first scene is at most 3 MB. It pauses when hidden or off screen.
- Pre-rendered pictures replace it when WebGL is missing, the device is weak, data saver is on, the
  screen is narrower than 700 px, or the frame rate stays under 30.
- The practice field has the same fallback: a flat top-down view made from Blender renders.

## Never

Gradient blobs, glass panels, glowing borders, tiny uppercase labels, scattered dots or stars used
as decoration on calm screens, fade-ups on everything, stock icons in circles, browser dialogs,
hover-only controls, game or sponsor logos.

## Checked by machine

`npm run lint` holds the 14 px floor, no browser dialogs, no hover-only controls, content file
types and no hardcoded lesson ids. `scripts/check-contrast.mjs` measures the pairs above.
