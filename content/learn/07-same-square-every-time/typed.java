package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Same square every time")
public class SameSquareEveryTime extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        // Side 1.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(1000);
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1250);

        // Side 2.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(1000);
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1250);

        // Side 3.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(300);
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1250);

        // Side 4.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(1000);
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1250);

        // Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
