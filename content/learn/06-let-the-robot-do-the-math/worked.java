package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Let the robot do the math")
public class LetTheRobotDoTheMath extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        int degrees = 90;
        int turnTime = degrees * 14;

        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(turnTime);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
