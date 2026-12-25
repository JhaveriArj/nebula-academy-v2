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

        turnFor(turnTimeFor(180));
        stopDriving();
    }

    void turnFor(int time) {
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(time);
    }

    int turnTimeFor(int degrees) {
        return degrees * 14;
    }

    void stopDriving() {
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
