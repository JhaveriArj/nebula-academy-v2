package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Drive and turn")
public class DriveAndTurn extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(2000);

        leftDrive.setPower(-0.3);
        rightDrive.setPower(-0.3);
        sleep(1250);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
