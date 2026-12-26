// gets: method-name
package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "When it breaks")
public class WhenItBreaks extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        leftDrive.setPower(0.5);
        rightDrive.setpower(0.5);
        sleep(2000);

        leftdrive.setPower(0);
        rightDrive.setPower(0);
    }
}
