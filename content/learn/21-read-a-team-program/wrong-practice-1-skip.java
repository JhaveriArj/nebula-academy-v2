// gets: skipped
package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorSimple;

@Autonomous(name = "One step at a time")
public class OneStepAtATime extends LinearOpMode {
    DcMotor frontLeft, frontRight, backLeft, backRight;

    @Override
    public void runOpMode() {
        findParts();

        waitForStart();
        resetRuntime();

        int step = 1;

        while (opModeIsActive()) {
            if (step == 1) {
                driveForward();
                if (getRuntime() > 1) {
                    step = 3;
                }
            }
            if (step == 2) {
                slideLeft();
                if (getRuntime() > 2.5) {
                    step = 3;
                }
            }
            if (step == 3) {
                stopDriving();
            }
        }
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
    }

    void findParts() {
        frontLeft = hardwareMap.get(DcMotor.class, "frontLeft");
        backLeft = hardwareMap.get(DcMotor.class, "backLeft");
        frontRight = hardwareMap.get(DcMotor.class, "frontRight");
        backRight = hardwareMap.get(DcMotor.class, "backRight");
        frontRight.setDirection(DcMotorSimple.Direction.REVERSE);
        backRight.setDirection(DcMotorSimple.Direction.REVERSE);
    }
}
