// gets: count
package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DistanceSensor;

@Autonomous(name = "Keep checking")
public class KeepChecking extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        DistanceSensor distanceSensor = hardwareMap.get(DistanceSensor.class, "distanceSensor");

        waitForStart();

        int side = 0;
        while (opModeIsActive() && side < 4) {
            leftDrive.setPower(0.5);
            rightDrive.setPower(0.5);
            sleep(1000);
            leftDrive.setPower(-0.3);
            rightDrive.setPower(0.3);
            sleep(1250);
        }
        side = side + 1;

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
