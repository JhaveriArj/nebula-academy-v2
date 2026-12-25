// gets: mixed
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

        int sideTime = 1000;
        int turnTime = 1250;

        // Side 1.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(sideTime);
        leftDrive.setPower(0.3);
        rightDrive.setPower(-0.3);
        sleep(turnTime);

        // Side 2.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(sideTime);
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(turnTime);

        // Side 3.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(sideTime);
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(turnTime);

        // Side 4.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(sideTime);
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(turnTime);

        // Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
