package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Name your numbers")
public class NameYourNumbers extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        double drivePower = 0.5;
        // TODO: make a name for the time

        leftDrive.setPower(drivePower);
        rightDrive.setPower(drivePower);
        sleep(1200);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
