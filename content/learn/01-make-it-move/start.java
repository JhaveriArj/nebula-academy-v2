package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Make it move")
public class MakeItMove extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        // Change these three numbers
        leftDrive.setPower(0);
        rightDrive.setPower(0);
        sleep(1000);

        // Stop the wheels
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
