package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;

@Autonomous(name = "Careful job")
public class CarefulJob extends LinearOpMode {
    DcMotor frontLeft, frontRight, backLeft, backRight;
    DcMotorEx flywheelPollen, flywheelPollen2;
    CRServo pollenServo;

    // Was 700. Slid too short on a tired battery.
    int slideTime = 900;
    int leaveTime = 490;

    @Override
    public void runOpMode() {
        findParts();
        waitForStart();

        leaveWall();
        slideOver();
    }

    void leaveWall() {
        flywheelPollen.setVelocity(2000);
        flywheelPollen2.setVelocity(-2000);
        driveForward();
        sleep(leaveTime);
        stopDriving();
    }

    void slideOver() {
        slideLeft();
        sleep(slideTime);
        stopDriving();
        if (flywheelPollen.getVelocity() > 1900) {
            pollenServo.setPower(1);
        } else {
            pollenServo.setPower(0);
        }
        sleep(1000);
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
