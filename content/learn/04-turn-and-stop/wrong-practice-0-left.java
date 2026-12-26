// gets: wrong-way
package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Turn and stop")
public class TurnAndStop extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        // Drive a long way.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(4600);

        // Turn left.
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1250);

        // Drive a short way.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(900);

        // Turn left.
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1250);

        // Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
