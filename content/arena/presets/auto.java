package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.gobilda.GoBildaPinpointDriver;
import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;

@Autonomous(name = "Nebula auto")
public class NebulaAuto extends LinearOpMode {

    // Change a number, then press Run to watch the auto again.
    double fast = 0.8;
    double turnPower = 0.5;
    double extraThrow = 1.07;

    DcMotor frontLeft;
    DcMotor frontRight;
    DcMotor backLeft;
    DcMotor backRight;
    DcMotorEx intake;
    DcMotorEx flywheelPollen;
    DcMotorEx flywheelPollen2;
    CRServo pollenServo;
    GoBildaPinpointDriver pinpoint;

    @Override
    public void runOpMode() {
        frontLeft = hardwareMap.get(DcMotor.class, "frontLeft");
        frontRight = hardwareMap.get(DcMotor.class, "frontRight");
        backLeft = hardwareMap.get(DcMotor.class, "backLeft");
        backRight = hardwareMap.get(DcMotor.class, "backRight");
        intake = hardwareMap.get(DcMotorEx.class, "intake");
        flywheelPollen = hardwareMap.get(DcMotorEx.class, "flywheelPollen");
        flywheelPollen2 = hardwareMap.get(DcMotorEx.class, "flywheelPollen2");
        pollenServo = hardwareMap.get(CRServo.class, "pollenServo");
        pinpoint = hardwareMap.get(GoBildaPinpointDriver.class, "pinpoint");
        frontRight.setDirection(DcMotorSimple.Direction.REVERSE);
        backRight.setDirection(DcMotorSimple.Direction.REVERSE);
        steady(frontLeft);
        steady(frontRight);
        steady(backLeft);
        steady(backRight);

        waitForStart();
        pinpoint.update();

        // The plan. The robot does these lines in order, with nobody driving.
        goToLaunch();
        launch(-1);
        park();
    }

    // Leave the wall and stop where the raised end of the HIVE is in reach.
    void goToLaunch() {
        spinUp(-1);
        if (up() > -0.6) {
            driveTo(-0.6, 1.17);
        }
        if (left() > 0.6) {
            driveTo(-1.2, 0.95);
        } else {
            driveTo(-1.3, 0.32);
        }
    }

    // Go round the outside to the LOADING ZONE and touch it.
    void park() {
        if (up() < -0.9 && left() < 1.0) {
            driveTo(-1.15, 1.1);
        }
        if (up() < 0.1) {
            driveTo(0.2, 1.17);
        }
        driveTo(0.9, 1.4);
    }

    // Pick up the POLLEN at the bottom of the FLOWER beside your wall.
    void sideFlower() {
        intake.setPower(1);
        driveTo(-0.594, 1.2);
        turnTo(90, 4);
        push();
        push();
    }

    // Pick up the POLLEN at the bottom of the FLOWER at the far wall.
    void farFlower() {
        intake.setPower(1);
        driveTo(1.2, 0.594);
        turnTo(0, 4);
        push();
        push();
    }

    // How far up the field the robot is, in metres. Your wall is -1.8.
    double up() {
        return pinpoint.getPosX(DistanceUnit.METER);
    }

    // How far left of the middle the robot is, in metres.
    double left() {
        return pinpoint.getPosY(DistanceUnit.METER);
    }

    // Turn to a place on the field, then drive straight to it.
    void driveTo(double x, double y) {
        double way = Math.toDegrees(Math.atan2(y - left(), x - up()));
        turnTo(way, 10);
        double far = Math.hypot(x - up(), y - left());
        double last = far + 1;
        while (opModeIsActive() && far > 0.03 && (far < last + 0.02 || far > 0.3)) {
            last = Math.min(last, far);
            way = Math.toDegrees(Math.atan2(y - left(), x - up()));
            double miss = 0;
            if (far > 0.1) {
                miss = shortest(way - pinpoint.getHeading(AngleUnit.DEGREES));
            }
            double power = Math.min(fast, 0.1 + far * 1.1);
            double bend = miss * 0.02;
            wheels(power - bend, power + bend);
            pinpoint.update();
            far = Math.hypot(x - up(), y - left());
        }
        wheels(0, 0);
    }

    // Turn on the spot until the robot is this close to an angle, in degrees.
    // Left is plus and right is minus.
    void turnTo(double angle, double close) {
        double miss = shortest(angle - pinpoint.getHeading(AngleUnit.DEGREES));
        while (opModeIsActive() && Math.abs(miss) > close) {
            double power = Math.min(turnPower, 0.1 + Math.abs(miss) * 0.011);
            if (miss > 0) {
                wheels(-power, power);
            } else {
                wheels(power, -power);
            }
            pinpoint.update();
            miss = shortest(angle - pinpoint.getHeading(AngleUnit.DEGREES));
        }
        wheels(0, 0);
    }

    // The short way round: 350 degrees left is 10 degrees right.
    double shortest(double angle) {
        while (angle > 180) {
            angle = angle - 360;
        }
        while (angle < -180) {
            angle = angle + 360;
        }
        return angle;
    }

    // Roll forward against the FLOWER and rock from side to side, so that a
    // ball stuck behind another one comes loose. Then back away.
    void push() {
        wheels(0.3, 0.3);
        sleep(400);
        for (int i = 0; i < 2; i++) {
            wheels(0.45, 0.05);
            sleep(250);
            wheels(0.05, 0.45);
            sleep(250);
        }
        pinpoint.update();
        double x = up();
        double y = left();
        while (opModeIsActive() && Math.hypot(x - up(), y - left()) < 0.12) {
            wheels(-0.4, -0.4);
            pinpoint.update();
        }
        wheels(0, 0);
    }

    // The raised end of the HIVE is at -1, near you, or at 1, far away.
    double spinUp(double end) {
        double far = Math.hypot(end * 0.44 - up(), 0.324 - left());
        double speed = throwSpeed(Math.max(0.3, far)) * extraThrow / 0.0027;
        flywheelPollen.setVelocity(speed);
        flywheelPollen2.setVelocity(-speed);
        return speed;
    }

    // Face the HIVE, wait for the launcher, and send every ball.
    void launch(double end) {
        turnTo(Math.toDegrees(Math.atan2(0.324 - left(), end * 0.44 - up())), 2);
        double speed = spinUp(end);
        while (opModeIsActive() && flywheelPollen.getVelocity() < speed - 60) {
            sleep(20);
        }
        pollenServo.setPower(1);
        sleep(1700);
        pollenServo.setPower(0);
    }

    // How fast a ball must leave to land this far away, 1.12 metres up.
    double throwSpeed(double distance) {
        double angle = Math.toRadians(70);
        double cos = Math.cos(angle);
        double above = distance * Math.tan(angle) - 1.12;
        double drop = Math.max(0.1, 2 * cos * cos * above);
        return Math.sqrt(9.81 * distance * distance / drop);
    }

    // Hold the speed you ask for.
    void steady(DcMotor motor) {
        motor.setMode(DcMotor.RunMode.RUN_USING_ENCODER);
        motor.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
    }

    void wheels(double left, double right) {
        frontLeft.setPower(left);
        backLeft.setPower(left);
        frontRight.setPower(right);
        backRight.setPower(right);
    }
}
