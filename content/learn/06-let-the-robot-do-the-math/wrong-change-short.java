// gets: short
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

        int distance = 90;
        int speed = 50;
        int time = distance * 1000 / speed;

        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(time);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
