// gets: half
package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "From here to Android Studio")
public class FromHereToAndroidStudio extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "leftDrive");

        waitForStart();

        leftDrive.setPower(-0.3);
        rightDrive.setPower(0.3);
        sleep(1250);
    }
}
