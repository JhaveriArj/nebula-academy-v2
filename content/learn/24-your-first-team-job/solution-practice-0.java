package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;

@Autonomous(name = "Your first team job")
public class YourFirstTeamJob extends LinearOpMode {
    DcMotor frontLeft, frontRight, backLeft, backRight;
    DcMotorEx flywheelPollen, flywheelPollen2;
    CRServo pollenServo;
    
    // Numbers to tune at practice.
    int leaveTime = 490;
    double launchSeconds = 7;
    int slideTime = 2100;
    int forwardTime = 3700;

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
        driveForward();
        sleep(leaveTime);
        stopDriving();
    }

    void launchPollen() {
        double endTime = getRuntime() + launchSeconds;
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
        telemetry.addData("Step", "park");
        telemetry.update();
        slideLeft();
        sleep(slideTime);
        stopDriving();
        driveForward();
        sleep(forwardTime);
        stopDriving();
    }

    void driveForward() {
        frontLeft.setPower(0.5);
        frontRight.setPower(0.5);
        backLeft.setPower(0.5);
        backRight.setPower(0.5);
    }

    void slideLeft() {
        frontLeft.setPower(-0.5);
        frontRight.setPower(0.5);
        backLeft.setPower(0.5);
        backRight.setPower(-0.5);
    }

    void stopDriving() {
        frontLeft.setPower(0);
        frontRight.setPower(0);
        backLeft.setPower(0);
        backRight.setPower(0);
        sleep(300);
    }

    void findParts() {
        frontLeft = hardwareMap.get(DcMotor.class, "frontLeft");
        backLeft = hardwareMap.get(DcMotor.class, "backLeft");
        frontRight = hardwareMap.get(DcMotor.class, "frontRight");
        backRight = hardwareMap.get(DcMotor.class, "backRight");
        frontRight.setDirection(DcMotorSimple.Direction.REVERSE);
        backRight.setDirection(DcMotorSimple.Direction.REVERSE);
        flywheelPollen = hardwareMap.get(DcMotorEx.class, "flywheelPollen");
        flywheelPollen2 = hardwareMap.get(DcMotorEx.class, "flywheelPollen2");
        pollenServo = hardwareMap.get(CRServo.class, "pollenServo");
    }
}
