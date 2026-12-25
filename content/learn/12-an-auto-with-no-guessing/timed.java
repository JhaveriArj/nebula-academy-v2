package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DistanceSensor;
import com.qualcomm.robotcore.hardware.IMU;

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

        // Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
