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
    double launchPlace = -1.20;
    double turnAngle = -39;
    double launchSpeed = 2000;

    DcMotor frontLeft;
    DcMotor frontRight;
    DcMotor backLeft;
    DcMotor backRight;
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
        flywheelPollen = hardwareMap.get(DcMotorEx.class, "flywheelPollen");
        flywheelPollen2 = hardwareMap.get(DcMotorEx.class, "flywheelPollen2");
        pollenServo = hardwareMap.get(CRServo.class, "pollenServo");
        pinpoint = hardwareMap.get(GoBildaPinpointDriver.class, "pinpoint");
        frontRight.setDirection(DcMotorSimple.Direction.REVERSE);
        backRight.setDirection(DcMotorSimple.Direction.REVERSE);

        waitForStart();

        // The plan. The robot does these lines in order, with nobody driving.
        spinUp();
        driveUntil(launchPlace);
        turnTo(turnAngle);
        launch();
        turnTo(0);
    }

    // Drive forward until the robot is this many metres up the field.
    void driveUntil(double place) {
        pinpoint.update();
        while (opModeIsActive() && pinpoint.getPosX(DistanceUnit.METER) < place) {
            wheels(0.35, 0.35);
            pinpoint.update();
        }
        wheels(0, 0);
    }

    // Turn on the spot to this angle. Left is plus and right is minus.
    void turnTo(double angle) {
        pinpoint.update();
        double miss = angle - pinpoint.getHeading(AngleUnit.DEGREES);
        while (opModeIsActive() && Math.abs(miss) > 3) {
            if (miss > 0) {
                wheels(-0.2, 0.2);
            } else {
                wheels(0.2, -0.2);
            }
            pinpoint.update();
            miss = angle - pinpoint.getHeading(AngleUnit.DEGREES);
        }
        wheels(0, 0);
        sleep(300);
    }

    void spinUp() {
        flywheelPollen.setVelocity(launchSpeed);
        flywheelPollen2.setVelocity(-launchSpeed);
    }

    // Push the balls into the launcher for two seconds.
    void launch() {
        pollenServo.setPower(1);
        sleep(2000);
        pollenServo.setPower(0);
    }

    void wheels(double left, double right) {
        frontLeft.setPower(left);
        backLeft.setPower(left);
        frontRight.setPower(right);
        backRight.setPower(right);
    }
}
