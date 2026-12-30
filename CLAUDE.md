# Nebula Academy — project rules

## What this is
A static site for a robotics club: confused beginners, mostly 13 to 18, who want to help with this season's FTC game. There is one course, called Learn (content/learn): 24 short lessons on real Java, in six parts, each ending with a small project. Java runs in the browser against a mocked FTC SDK and a virtual robot. Deployed to GitHub Pages.

## Hard rules
- Java only. Never add Python, Blocks, or any other language to lessons.
- Content (content/) and code (src/) never mix. A lesson is Markdown + Java + JSON only.
- The FTC mock uses real package names and real method signatures. Never invent a method that doesn't exist in the real FTC SDK (ftc-docs.firstinspires.org, github.com/FIRST-Tech-Challenge/FtcRobotController). Check docs/FTC_MOCK_COVERAGE.md; if a lesson needs an unmocked method, mock it first and update the coverage doc.
- No accounts, no analytics about people. Progress lives in localStorage with file export/import. The site is files and calls no server, with two exceptions the owner asked for. One is the lesson counter (docs/COUNTING.md): daily totals of lessons started and finished and three tapped questions a part, only the lines src/count/lines.ts defines, never a name, ID, cookie, code or device detail. The other is a match with an online friend (docs/ONLINE.md), which sends only what src/net/talk.ts and src/net/wire.ts define, after a press on that screen, and is hidden while src/net/server.json has no address. Nothing else contacts anybody. Never add emails, names, code uploads or tracking.
- Macs and home computers (trackpad, mouse, sometimes touch); 1366×768 is the baseline. No hover-only UI: hover may add polish, never the only way to find or do something. Tap targets at least 44×44 px.
- `npm run check` (lint + test + build) must pass before every commit. Never commit a lesson whose solution.java does not pass, or whose wrong answers do.

## Voice for lesson text
- Second person, present tense, one idea per lesson. "You tell the motor how fast to spin."
- At most about 60 words before the learner does something. Every new term gets a tap-to-see meaning in the lesson's `words`; the glossary page is made from those.
- A lesson uses only ideas already taught. tests/learn.test.ts checks this.
- Never say "simply", "just", "easy", or "obviously". Never shame a wrong answer. Errors are framed as "the robot got confused", not "you were wrong".
- Every code example is a robot doing something. No bank accounts, no grade calculators, no abstract `foo`.
- Hardware names are fixed in every lesson: `leftDrive`, `rightDrive`, `frontLeft`, `frontRight`, `backLeft`, `backRight`, `armMotor`, `clawServo`, `distanceSensor`, `colorSensor`, `imu`.
- Celebrations are brief: 1 second, then the next-lesson button. No paragraph of praise.

## Design
docs/DESIGN.md is the spec. When looking good and being easy to understand conflict, being easy to understand wins. Never put the team's own numbers, routes, comments or files in this repo; it is public.

## Lesson file contract
docs/ADDING_A_LESSON.md is the spec. content/learn/<nn>-<slug>/ holds lesson.json and the .java files it names:
  start.java, show.java, worked.java   compile as-is
  solution*.java   pass; works-*.java do the job without the lesson's idea; wrong-*.java fail, each for its own stated reason
tests/answers/<nn>-<slug>.txt holds 8 or more correct answers and 8 or more mistakes for each of Change and Build.
If the robot does the job, any correct code passes. Never check code with a text pattern.
The order of the lessons is in content/learn/course.json. A lesson's id is its slug and never changes: saved work uses it.

## Error translation
src/runtime/errorTranslator.ts maps javac/runtime errors to kid-friendly messages WITH the line number and the likely fix. Add a case for every new error kids will hit in a lesson. Keep the original error visible behind a "Show the real error" toggle.

## Commands
npm run dev · npm run check · npm run test:browser (real Chrome, after a build: page shake, blank field, playback speed, pages left in memory) · npm run test:privacy (real Chrome, after a build: no outside requests, no cookies, Clear everything) · npm run test:online (two real Chromes and the server program on this computer; run `npm install` in server/ once) · npm run test:count (lessons finished in real Chromes with the counter program on this computer, every total exact; run `npm install` in counter/ once) · npm run test:lessons (every lesson in real Chrome, after a build) · npm run test:steady (Learn keeps working through updates, lost internet and full storage) · npm run test:words (every page and arena menu at five sizes: no words cut off, overlapping or outside their button) · npm run build · npm run new-lesson <part> <slug> (copies lesson 1 and renumbers the rest)

## When unsure
Prefer the choice that is simpler for a 10-year-old over the choice that is more "correct" for an engineer. Do not add a dependency over 100 KB without a note in docs/ARCHITECTURE.md saying why.
