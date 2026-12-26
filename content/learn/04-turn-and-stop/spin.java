package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Turn and stop")
public class TurnAndStop extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        // Turn.
        leftDrive.setPower(0.3);
        rightDrive.setPower(-0.3);
        sleep(1250);

        // Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
