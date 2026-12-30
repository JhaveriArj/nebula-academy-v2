# The night of polish, 2026-12-29

Branch `1v1-polish`. Polish only: no new modes, robots, power-ups or redesigns. Nothing published.

## Done

1. **Play menu.** The 1v1 box now asks how wide its menu is, not the window, so its buttons are never crushed. The three tabs share one width and sit above the box, so they stay put. The box is hidden on the Arcade tab. "Play against the computer" and "Two players" are the same size. An online Arcade match starts from the 1v1 box on the other two tabs.
2. **A new test, `npm run test:words`.** It opens every page and arena menu at five window sizes, with normal and larger text. It fails if words are cut off, overlap, or stick out of their button. On the version before fix 1 it finds 14 problems.
3. **Screens.** The Settings card no longer runs off the right edge of a phone. With larger text, Menu no longer covers the site name on a phone. The keyboard page names what the keys do instead of "Hold Right trigger". "Try it in free drive" in the Garage starts free drive. Two-player results name the player they are about.
4. **Drill hints.** "Tip" and "Shots" said "Back up a little" even with an empty robot or on the wrong side. They now say what is needed.
5. **Player 2 was 8 points behind before a 1v1 even started.** When player 2's Auto program ended, their robot kept its last power and drove into the wall. It lost the points for leaving and parking, every time. Both players now get the same points for the same program, on either colour. Recordings saved before this still play as they were (`rests` in the tape).
6. **Fouls.** With two players a call names Player 1 or Player 2 instead of "You". After a match, the advice is about the rule that was broken most, not always "robots and HIVES".
7. **Learn's messages.** 4,600 small slips were typed into the answers of lessons 1 to 12 and every message was read. Fixed: `if` where `while` was, a missing `waitForStart()`, power on one side only, `50%`, the letter O for a zero, a space inside a name, a comma or nothing where a dot belongs, `doble`, `yaw ==`, and `time` with no type, which was called a command. Each is now a test in tests/answers.
8. **The home page was never let go.** Each time you left it, its 3D stayed in memory: about 33 MB a visit. One forgotten listener kept it. `npm run test:browser` now visits the home page, a lesson and the arena three times each and fails if one is still held.
9. **More time for a slow computer.** A run was cut off after 2.5 seconds of real time and then said "the loop never finishes", even when the computer was only busy. It is 4 seconds now. Loops that never end are still caught within about a second, by counting steps.

## Checked

- Played with real key presses: 5 split-screen matches, 3 against the computer, 3 Arcade, every drill, one full event.
- 30 minutes of switching between pages and matches: memory flat, frames about 17 ms, no errors. One harmless graphics warning in the console.
- Pages load as fast as the live version.
- Saved progress and a learner's own code survive a refresh and the update from the live version.

## Left for Arjun

- Ramming a FLOWER costs 20 points each time after a warning. It decided some of the 1v1 matches played by the test script. The rule is as it was. Watch if new players find it harsh.
- After a split-screen match, a thin strip of player 1's half shows beside the results. It covers nothing. Hiding it means changing the camera layout.
- The two Auto programs can still differ by one TIP between players, because balls bounce differently.
