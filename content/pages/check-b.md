# Version B

Do not write your name.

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
