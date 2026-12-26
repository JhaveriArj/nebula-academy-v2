// gets: short-turn
package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Give it a name")
public class GiveItAName extends LinearOpMode {
    DcMotor leftDrive;
    DcMotor rightDrive;

    @Override
    public void runOpMode() {
        leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        driveForward();
        turnLeft();
        driveForward();
        stopDriving();
    }

    void driveForward() {
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(1000);
    }

    void turnLeft() {
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(500);
    }

    void stopDriving() {
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
