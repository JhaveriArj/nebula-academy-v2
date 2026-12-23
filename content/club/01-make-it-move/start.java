package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Leave the wall")
public class LeaveTheWall extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        // TODO: choose the two powers and the time
        leftDrive.setPower(0);
        rightDrive.setPower(0);
        sleep(1000);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
