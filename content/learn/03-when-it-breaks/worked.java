package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "When it breaks")
public class WhenItBreaks extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        // This line had no ; at the end.
        leftDrive.setPower(0.3);
        // This line said rightdrive.
        rightDrive.setPower(0.3);
        sleep(800);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
