# Version A

Do not write your name.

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
