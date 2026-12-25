// gets: always
package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DistanceSensor;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;

@Autonomous(name = "Make a decision")
public class MakeADecision extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        DistanceSensor distanceSensor = hardwareMap.get(DistanceSensor.class, "distanceSensor");

        waitForStart();

        double distance = distanceSensor.getDistance(DistanceUnit.CM);
        boolean wallIsClose = true;

        if (wallIsClose) {
            leftDrive.setPower(-0.3);
            rightDrive.setPower(0.3);
        } else {
            leftDrive.setPower(0.5);
            rightDrive.setPower(0.5);
        }
        sleep(1250);

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
