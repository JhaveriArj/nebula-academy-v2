# Adding a lesson

Learn is one course: `content/learn/`. A lesson is a folder of Java programs and one `lesson.json`.
You do not need to touch anything in `src/`.

## Start

```sh
npm run new-lesson <part> <slug>      # e.g. npm run new-lesson 3 back-away
```

This copies lesson 1 into a new folder at the end of that part, before its project, and moves the
later lessons up by one. Then change the copy.

`content/learn/course.json` holds the order. For each lesson it says:

| Field | What it means |
|---|---|
| `id` | The lesson's address, `#/learn/<id>`. It has no number, so a lesson can move. Never change it once the site has it, because saved progress uses it |
| `can` | "After this you can ..." |
| `teaches` | The Java ideas and robot parts this lesson is the one to introduce |
| `was` | Older lessons that count as this one. A new lesson has `[]` |
| `ready` | `false` keeps it out of the list while you work on it |

If a new lesson teaches something that a later one uses, put it before that one. `npm run check`
fails if a lesson uses a Java idea, a robot part or a word that no earlier lesson has taught. The
list of ideas is in `tests/helpers/ideas.ts`.

## The files

| File | What goes in it |
|---|---|
| `lesson.json` | All the words, goals, hints and reasons |
| `show.java`, `start.java`, `small.java`, `practice.java` ... | The programs `lesson.json` names |
| `worked.java` | A finished program for a different job, shown after four misses |
| `solution*.java` | Right answers. Every one must pass |
| `works-*.java` | Does the job without the lesson's idea. It must work, and get the idea in one line |
| `wrong-*.java` | Mistakes people make. Every one must fail, and get the reason it should |

An answer is checked against the task in its name: `solution-change.java` and `wrong-change-far.java`
belong to Change, `-small` to the smaller step, `-practice-0` to the first extra practice, and
anything else to Build. A `wrong-` file starts with a comment that names the reason it must get.

## The steps

Every lesson has the same five, so nobody has to learn how a lesson works twice.

1. **Try it** (`tryIt`): a robot that does not do its job yet, and the code behind it. Then what
   happened, why, and what is next.
2. **Guess** (`guess`): each new line beside a sentence about it, then one question to answer before
   the robot moves.
3. **Change** (`change`): one small edit.
4. **Build** (`build`): the learner writes the new part. `small` is the smaller step they get after two
   misses, and `worked` is the similar example they get after four.
5. **Done** (`end`): what they learned, what they will use it for next, and extra practice. A `list` is
   for jobs away from the screen. `stop` is what to do, in order, when a real robot goes wrong.

`end.arena` puts "Try it in the arena" under the end of the lesson. It runs the learner's own finished program at
`#/drive/<id>`, on the arena's robot, geared down to lesson speed. `says` is the sentence beside the button, `next` is
the hint by the robot, `start` is another place to begin if the lesson's own has no room, and `balls` puts balls on the
floor. Leave it out when the arena would show nothing new. `tests/arena-lessons.test.ts` drives every one of them.

Nebula's lines after a run are in `content/learn/nebula.json`. `src/ui/learn/nebula.ts` picks one from what the run did.

`words` are the new words, marked `[[like this]]` in a sentence. A tap opens the meaning. They
also make up the glossary.

## Goals and reasons

If the robot does the job, any correct code passes. A goal is a check on what the robot did, not on what the code says. `when` names facts measured from
the run, listed in `src/club/facts.ts`:

```json
{ "label": "It stops in the orange box", "when": { "inZone": true }, "missed": "It drove {forwardCm} cm." }
```

`help` is a list read from top to bottom. The first entry whose `when` matches is shown, so put the most
exact mistakes first. Each one has `say` (what happened), `why` and `attempt` (what to try). Never
write only "try again".

A goal with an `idea` is about how the job was done: was a name used for the time, was the learner's own method called.
Facts for these come from the parsed program and the lines that ran (`src/club/ideas.ts`), never from a search in the text.
Missing one is not a mistake. The learner reads "It works!" and the one line in `idea`, and can go on.

Write numbers of things so they read well for one and for many: "1 balls" is changed to "1 ball" for you.

`hints` are three: a nudge, the line to look at (`look` is some of that line, and the page adds its number), and the
answer explained. After three misses the page offers the answer itself, from `solution-change.java` or `solution.java`.

`trials` run the same code again with a tired battery, another start or other hands on the sticks, so
a lucky number does not pass. The first one plays on screen.

For a driver program, set `scene.period` to `"driver"`. The page adds "Drive it", and `pad` in a trial
says what the test driver's hands do.

## The rules for words

- About 60 words at most before the learner does something. The tests count.
- Plain words, short sentences, no dashes between them. Never "simply", "just", "easy" or "obviously".
- Every program is a robot doing something, and every program uses the club robot.

## Many ways to be right

`tests/answers/<folder>.txt` holds at least 8 correct answers and 8 real mistakes for Change and for Build.
Write yours before you tune the goals. Every correct one must pass, in any style. Every mistake must hear
something true about its own run, and `says:` is a part of it. The format is at the top of `tests/helpers/answers.ts`.

## Check it

```sh
npm run check           # every answer, every rule, and the build
npm run verify:javac    # every program compiles with real Java
npm run build && npm run test:lessons 5    # lesson 5 in a real browser, with clicks and typing
npm run dev             # then do the lesson yourself, once with mistakes
```

A `broken-*.java` file is broken on purpose. It must fail on the line listed for it in
`tests/broken-lines.json`.

`content/learn/jobs.json` lists the team jobs and the lessons that get you ready for each one.

## Notes that explain a line

`lines` in lesson.json, and `content/learn/lines.json` for every lesson, explain one line of code each.
In `match`, `*` is anything the learner typed and `#` is a number. `$1`, `$2` repeat them in `says`.
A note is shown only while Java can read the line. A note about a mistake has `"broken": true`, and is
shown only while Java cannot.

## A wait that is too long

A `sleep` longer than 10 seconds, or than the whole run if that is longer, is stopped after 2 seconds
and the learner is told how long it was. Help that looks at `waitSeconds` replaces that message.
