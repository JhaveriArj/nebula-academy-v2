package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Spin both ways")
public class SpinBothWays extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        // 1. Spin right for one second.
        leftDrive.setPower(0.3);
        rightDrive.setPower(-0.3);
        sleep(1000);

        // 2. Stand still for half a second.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
        sleep(500);

        // 3. Spin back to the left for one second.
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1000);

        // 4. Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
