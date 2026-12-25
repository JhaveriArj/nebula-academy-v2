package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "A safe first test")
public class ASafeFirstTest extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);

        waitForStart();

        telemetry.addData("Testing", "left");
        telemetry.update();
        leftDrive.setPower(0.2);
        sleep(500);
        leftDrive.setPower(0);

        sleep(1000);

        telemetry.addData("Testing", "right");
        telemetry.update();
        rightDrive.setPower(0.2);
        sleep(500);
        rightDrive.setPower(0);
    }
}
