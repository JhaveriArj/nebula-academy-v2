package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DistanceSensor;
import com.qualcomm.robotcore.hardware.IMU;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;

@Autonomous(name = "An auto with no guessing")
public class AnAutoWithNoGuessing extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        DistanceSensor distanceSensor = hardwareMap.get(DistanceSensor.class, "distanceSensor");
        IMU imu = hardwareMap.get(IMU.class, "imu");
        imu.initialize(new IMU.Parameters(new RevHubOrientationOnRobot(
                RevHubOrientationOnRobot.LogoFacingDirection.UP,
                RevHubOrientationOnRobot.UsbFacingDirection.FORWARD)));
        double yaw = 0;

        waitForStart();
        imu.resetYaw();

        // Drive up the field until the wall is close.
        while (opModeIsActive() && distanceSensor.getDistance(DistanceUnit.CM) > 95) {
            leftDrive.setPower(0.5);
            rightDrive.setPower(0.5);
        }

        // Turn left. It rolls on a little, so stop at 88.
        while (opModeIsActive() && yaw < 88) {
            leftDrive.setPower(-0.3);
            rightDrive.setPower(0.3);
            yaw = imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.DEGREES);
        }

        // Drive into the zone until the wall is close.
        while (opModeIsActive() && distanceSensor.getDistance(DistanceUnit.CM) > 15) {
            leftDrive.setPower(0.4);
            rightDrive.setPower(0.4);
        }

        // Turn back to the right.
        while (opModeIsActive() && yaw > 0) {
            leftDrive.setPower(0.3);
            rightDrive.setPower(-0.3);
            yaw = imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.DEGREES);
        }

        // Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
