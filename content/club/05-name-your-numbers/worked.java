package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Turn twice")
public class TurnTwice extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        double turnPower = 0.3;
        int turnTime = 1250;

        leftDrive.setPower(turnPower);
        rightDrive.setPower(-turnPower);
        sleep(turnTime);

        leftDrive.setPower(-turnPower);
        rightDrive.setPower(turnPower);
        sleep(turnTime);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
