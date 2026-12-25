package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DistanceSensor;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;

@Autonomous(name = "Stop before the wall")
public class StopBeforeTheWall extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");
        DistanceSensor distanceSensor = hardwareMap.get(DistanceSensor.class, "distanceSensor");
        double gap = 200;

        waitForStart();

        while (opModeIsActive() && gap > 30) {
            leftDrive.setPower(0.4);
            rightDrive.setPower(0.4);
            gap = distanceSensor.getDistance(DistanceUnit.CM);
        }

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
