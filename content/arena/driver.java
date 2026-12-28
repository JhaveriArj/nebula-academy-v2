package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.gobilda.GoBildaPinpointDriver;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;
import com.qualcomm.robotcore.hardware.Servo;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;
import org.firstinspires.ftc.robotcore.external.navigation.UnnormalizedAngleUnit;

@TeleOp(name = "Nebula drive")
public class NebulaDrive extends LinearOpMode {

    // Change a number, then press Run.
    double driveSpeed = 1.0;
    double turnSpeed = 0.55;
    double slowSpeed = 0.35;
    double extraThrow = 1.07;
    int armUp = 1200;
    boolean aimHelp = true;
    boolean fieldDrive = false;
    boolean canSlide = true;

    DcMotor frontLeft;
    DcMotor frontRight;
    DcMotor backLeft;
    DcMotor backRight;
    DcMotorEx intake;
    DcMotorEx flywheelPollen;
    DcMotorEx flywheelPollen2;
    CRServo pollenServo;
    DcMotor armMotor;
    Servo clawServo;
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
        armMotor = hardwareMap.get(DcMotor.class, "armMotor");
        clawServo = hardwareMap.get(Servo.class, "clawServo");
        pinpoint = hardwareMap.get(GoBildaPinpointDriver.class, "pinpoint");
        frontRight.setDirection(DcMotorSimple.Direction.REVERSE);
        backRight.setDirection(DcMotorSimple.Direction.REVERSE);
        steady(frontLeft);
        steady(frontRight);
        steady(backLeft);
        steady(backRight);
        armMotor.setTargetPosition(0);
        armMotor.setMode(DcMotor.RunMode.RUN_TO_POSITION);
        armMotor.setPower(1);

        waitForStart();

        boolean intakeOn = true;

        while (opModeIsActive()) {
            pinpoint.update();

            // The sticks. Up on a stick is minus, so turn it round.
            double forward = -gamepad1.left_stick_y * driveSpeed;
            double slide = gamepad1.left_stick_x * driveSpeed;
            double turn = gamepad1.right_stick_x * turnSpeed;
            if (gamepad1.left_trigger > 0.2) {
                forward = forward * slowSpeed;
                slide = slide * slowSpeed;
                turn = turn * slowSpeed;
            }

            // Switches. One press changes each one.
            if (gamepad1.yWasPressed()) {
                fieldDrive = !fieldDrive;
            }
            if (gamepad1.xWasPressed()) {
                aimHelp = !aimHelp;
            }
            if (gamepad1.rightBumperWasPressed()) {
                intakeOn = !intakeOn;
            }

            // Field drive: up is always away from you. You stand at the side of
            // the field, so a robot that faces away from you is at -90 degrees.
            double heading = pinpoint.getHeading(AngleUnit.RADIANS);
            if (fieldDrive) {
                double away = forward;
                double over = slide;
                double cos = Math.cos(heading + Math.PI / 2);
                double sin = Math.sin(heading + Math.PI / 2);
                forward = away * cos - over * sin;
                slide = away * sin + over * cos;
            }

            // Tank wheels cannot slide. In field drive they turn to where you point.
            if (!canSlide) {
                if (fieldDrive) {
                    turn = turn + slide * 0.7;
                }
                slide = 0;
            }

            // Where the open end of your HIVE is, seen from the robot.
            double x = pinpoint.getPosX(DistanceUnit.METER);
            double y = pinpoint.getPosY(DistanceUnit.METER);
            double hiveX = 0.44;
            if (x < 0) {
                hiveX = -0.44;
            }
            double speedX = pinpoint.getVelX(DistanceUnit.METER);
            double speedY = pinpoint.getVelY(DistanceUnit.METER);
            double airTime = 0.85;
            double toHiveX = hiveX - x - speedX * airTime;
            double toHiveY = 0.324 - y - speedY * airTime;
            double distance = Math.hypot(toHiveX, toHiveY);
            distance = Math.max(0.3, distance);

            // A farther HIVE needs a faster throw.
            double ballSpeed = throwSpeed(distance) * extraThrow;
            double wheelSpeed = ballSpeed / 0.0027;
            flywheelPollen.setVelocity(wheelSpeed);
            flywheelPollen2.setVelocity(-wheelSpeed);

            // Launch: turn to the HIVE, then feed when it is ready.
            boolean launching = gamepad1.right_trigger > 0.2;
            double tooSlow = wheelSpeed - flywheelPollen.getVelocity();
            boolean ready = Math.abs(tooSlow) < 90;
            if (launching && aimHelp) {
                double toHive = Math.atan2(toHiveY, toHiveX);
                double miss = Math.toDegrees(toHive - heading);
                while (miss > 180) {
                    miss = miss - 360;
                }
                while (miss < -180) {
                    miss = miss + 360;
                }
                turn = -miss * 0.04 + spin(pinpoint) * 0.0024;
                turn = Math.max(-0.8, Math.min(0.8, turn));
                // Close enough: the ball passes near the middle.
                double wide = distance * Math.sin(Math.toRadians(miss));
                boolean straight = Math.abs(miss) < 20;
                ready = ready && straight && Math.abs(wide) < 0.14;
            }
            if (launching && ready) {
                pollenServo.setPower(1);
            } else {
                pollenServo.setPower(0);
            }

            // The arm lifts a ball over a FLOWER. The claw lets it go.
            if (gamepad1.a) {
                armMotor.setTargetPosition(armUp);
            } else {
                armMotor.setTargetPosition(0);
            }
            if (gamepad1.b) {
                clawServo.setPosition(1);
            } else {
                clawServo.setPosition(0);
            }

            // Pick up balls all the time, unless you switch it off.
            if (gamepad1.left_bumper) {
                intake.setPower(-1);
            } else if (intakeOn) {
                intake.setPower(1);
            } else {
                intake.setPower(0);
            }

            frontLeft.setPower(forward + slide + turn);
            frontRight.setPower(forward - slide - turn);
            backLeft.setPower(forward - slide + turn);
            backRight.setPower(forward + slide - turn);

            telemetry.addData("Drive", fieldDrive ? "field" : "robot");
            telemetry.addData("Aim help", aimHelp ? "on" : "off");
            telemetry.addData("Pick up", intakeOn ? "on" : "off");
            telemetry.update();
        }
    }

    // Hold the speed you ask for, and stop when you let go.
    void steady(DcMotor motor) {
        motor.setMode(DcMotor.RunMode.RUN_USING_ENCODER);
        motor.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
    }

    // How fast the robot is turning, in degrees each second.
    double spin(GoBildaPinpointDriver pinpoint) {
        return pinpoint.getHeadingVelocity(UnnormalizedAngleUnit.DEGREES);
    }

    // How fast a ball must leave to land this far away, 1.12 metres up.
    double throwSpeed(double distance) {
        double angle = Math.toRadians(70);
        double cos = Math.cos(angle);
        double above = distance * Math.tan(angle) - 1.12;
        double drop = 2 * cos * cos * above;
        if (drop < 0.1) {
            drop = 0.1;
        }
        return Math.sqrt(9.81 * distance * distance / drop);
    }
}
