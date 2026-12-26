# How to use the check

1. Give version A before lesson 1.
2. Give version B after the last session.
3. Ask for the program below a week later, on a blank page.
4. Count the right answers for the group. Do not collect names.

Both versions test the same five skills with different numbers.

## A week later

On a blank page, write the lines that make a robot drive forward at half power for two seconds, then stop. The motors are called `leftDrive` and `rightDrive`.

## Answers

| | Version A | Version B |
|---|---|---|
| 1 | Drives forward for 2 seconds, then stops | Drives backward for 3 seconds, then stops |
| 2 | Change 2000 to 1000 | Change 3000 to 6000 |
| 3 | Line 2. It has no `;` at the end | Line 2. `setPower` needs a capital P |
| 4 | Left | Right |
| 5 | Off, because 1500 is not more than 1900 | On, because 2100 is more than 1800 |

A week later: both motors to 0.5, `sleep(2000)`, then both motors to 0. Count it if the robot would do the right thing, even with a small spelling slip.
