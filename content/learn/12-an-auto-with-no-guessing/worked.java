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

        // Drive until the wall is 120 cm away.
        while (opModeIsActive() && distanceSensor.getDistance(DistanceUnit.CM) > 120) {
            leftDrive.setPower(0.5);
            rightDrive.setPower(0.5);
        }

        // Turn right until yaw is -45.
        while (opModeIsActive() && yaw > -45) {
            leftDrive.setPower(0.3);
            rightDrive.setPower(-0.3);
            yaw = imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.DEGREES);
        }

        // Stop.
        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
