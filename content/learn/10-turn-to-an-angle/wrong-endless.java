// gets: endless
package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.IMU;
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

@Autonomous(name = "Turn to an angle")
public class TurnToAnAngle extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        DcMotor rightDrive = hardwareMap.get(DcMotor.class, "rightDrive");
        leftDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        rightDrive.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        IMU imu = hardwareMap.get(IMU.class, "imu");
        imu.initialize(new IMU.Parameters(new RevHubOrientationOnRobot(
                RevHubOrientationOnRobot.LogoFacingDirection.UP,
                RevHubOrientationOnRobot.UsbFacingDirection.FORWARD)));
        double yaw = 0;

        waitForStart();
        imu.resetYaw();

        while (opModeIsActive()) {
            telemetry.addData("yaw", yaw);
            telemetry.update();
        }

        while (opModeIsActive() && yaw < 90) {
            leftDrive.setPower(-0.3);
            rightDrive.setPower(0.3);
            yaw = imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.DEGREES);
        }

        leftDrive.setPower(0);
        rightDrive.setPower(0);
    }
}
