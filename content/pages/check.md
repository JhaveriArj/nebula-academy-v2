# Before-and-after check

Give version A before lesson 1 and version B after the last session. Then ask for the program again a week later. Do not write names on the papers. Count the right answers for the group.

## Version A

**1.** What does the robot do?

```java
leftDrive.setPower(0.5);
rightDrive.setPower(0.5);
sleep(2000);
leftDrive.setPower(0);
rightDrive.setPower(0);
```

**2.** It should go half as far. Which number do you change, and to what?

**3.** One line below will stop the program from starting. Which one, and why?

```java
leftDrive.setPower(0.5);
rightDrive.setPower(0.5)
sleep(1000);
```

**4.** The left motor gets `-0.3` and the right motor gets `0.3`. Which way does the robot turn?

**5.** The flywheel speed is 1500. Is the feeder on or off?

```java
if (speed > 1900) {
    pollenServo.setPower(1);
} else {
    pollenServo.setPower(0);
}
```

## Version B

**1.** What does the robot do?

```java
leftDrive.setPower(-0.4);
rightDrive.setPower(-0.4);
sleep(3000);
leftDrive.setPower(0);
rightDrive.setPower(0);
```

**2.** It should go twice as far. Which number do you change, and to what?

**3.** One line below will stop the program from starting. Which one, and why?

```java
leftDrive.setPower(0.6);
rightDrive.setpower(0.6);
sleep(1500);
```

**4.** The left motor gets `0.4` and the right motor gets `-0.4`. Which way does the robot turn?

**5.** The flywheel speed is 2100. Is the feeder on or off?

```java
if (speed > 1800) {
    pollenServo.setPower(1);
} else {
    pollenServo.setPower(0);
}
```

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
