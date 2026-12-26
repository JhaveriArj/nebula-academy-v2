package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Tell it how much")
public class TellItHowMuch extends LinearOpMode {
    DcMotor leftDrive;
    DcMotor rightDrive;

    @Override
    public void runOpMode() {
        leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        // The box is 50 cm up and 100 cm across.
        driveFor(1000);
        turnLeft();
        driveFor(1000);
        stopDriving();
    }

    void driveFor(int time) {
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(time);
    }

    // TODO: write int timeFor(int distance) { } here

    void turnLeft() {
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1250);
    }

    void stopDriving() {
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
