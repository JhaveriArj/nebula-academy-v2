// gets: home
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

        int time = 4000;

        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(time);

        leftDrive.setPower(-0.5);
        rightDrive.setPower(-0.5);
        sleep(time / 2);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
