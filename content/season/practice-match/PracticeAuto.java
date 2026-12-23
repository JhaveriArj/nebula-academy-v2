package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;

@Autonomous(name = "Practice auto")
public class PracticeAuto extends LinearOpMode {
    DcMotor frontLeft, frontRight, backLeft, backRight;
    DcMotorEx flywheelPollen, flywheelPollen2;
    CRServo pollenServo;

    @Override
    public void runOpMode() {
        findParts();
        waitForStart();

        leaveWall();
        launchPollen();
        park();
    }

    void leaveWall() {
        flywheelPollen.setVelocity(2000);
        flywheelPollen2.setVelocity(-2000);
        drive(0.5, 0, 490);
    }

    void launchPollen() {
        double endTime = getRuntime() + 7;
        while (opModeIsActive() && getRuntime() < endTime) {
            if (flywheelPollen.getVelocity() > 1900) {
                pollenServo.setPower(1);
            } else {
                pollenServo.setPower(0);
            }
        }
        pollenServo.setPower(0);
        flywheelPollen.setVelocity(0);
        flywheelPollen2.setVelocity(0);
    }

    void park() {
        drive(0, -0.5, 2100);
        drive(0.5, 0, 3400);
    }

    void drive(double forward, double sideways, int milliseconds) {
        frontLeft.setPower(forward + sideways);
        frontRight.setPower(forward - sideways);
        backLeft.setPower(forward - sideways);
        backRight.setPower(forward + sideways);
        sleep(milliseconds);
        frontLeft.setPower(0);
        frontRight.setPower(0);
        backLeft.setPower(0);
        backRight.setPower(0);
        sleep(300);
    }

    void findParts() {
        frontLeft = hardwareMap.get(DcMotor.class, "frontLeft");
        frontRight = hardwareMap.get(DcMotor.class, "frontRight");
        backLeft = hardwareMap.get(DcMotor.class, "backLeft");
        backRight = hardwareMap.get(DcMotor.class, "backRight");
        frontRight.setDirection(DcMotorSimple.Direction.REVERSE);
        backRight.setDirection(DcMotorSimple.Direction.REVERSE);

        flywheelPollen = hardwareMap.get(DcMotorEx.class, "flywheelPollen");
        flywheelPollen2 = hardwareMap.get(DcMotorEx.class, "flywheelPollen2");
        pollenServo = hardwareMap.get(CRServo.class, "pollenServo");
    }
}
