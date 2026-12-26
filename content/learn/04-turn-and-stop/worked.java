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

        // Drive away from the wall.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(1500);

        // Turn right.
        leftDrive.setPower(0.3);
        rightDrive.setPower(-0.3);
        sleep(1250);

        // Drive along the field.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(1000);

        // Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
