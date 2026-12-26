package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Read it like a story")
public class ReadItLikeAStory extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        // 1. Turn right for one second.
        leftDrive.setPower(0.3);
        rightDrive.setPower(-0.3);
        sleep(1000);

        // 2. Stand still for half a second.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
        sleep(500);

        // 3. Turn back for one second.
        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1000);

        // 4. Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
