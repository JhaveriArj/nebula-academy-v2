// gets: no-minus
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

        // 1. Drive forward for two seconds.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(2000);

        // 2. Stand still for one second.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
        sleep(1000);

        // 3. Back up for one second.
        leftDrive.setPower(0.5);
        rightDrive.setPower(0.5);
        sleep(1000);

        // 4. Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
