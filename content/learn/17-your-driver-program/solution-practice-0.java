package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;

@TeleOp(name = "Your driver program")
public class YourDriverProgram extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor frontLeft = hardwareMap.get(DcMotor.class, "frontLeft");
        DcMotor backLeft = hardwareMap.get(DcMotor.class, "backLeft");
        DcMotor frontRight = hardwareMap.get(DcMotor.class, "frontRight");
        DcMotor backRight = hardwareMap.get(DcMotor.class, "backRight");
        frontRight.setDirection(DcMotorSimple.Direction.REVERSE);
        backRight.setDirection(DcMotorSimple.Direction.REVERSE);
        DcMotorEx flywheelPollen = hardwareMap.get(DcMotorEx.class, "flywheelPollen");
        DcMotorEx flywheelPollen2 = hardwareMap.get(DcMotorEx.class, "flywheelPollen2");
        CRServo pollenServo = hardwareMap.get(CRServo.class, "pollenServo");
        DcMotorEx intake = hardwareMap.get(DcMotorEx.class, "intake");

        waitForStart();

        flywheelPollen.setVelocity(2000);
        flywheelPollen2.setVelocity(-2000);

        while (opModeIsActive()) {
            // Drive.
            double slow = 1;
            if (gamepad1.left_bumper) {
                slow = 0.4;
            }
            double forward = -gamepad1.left_stick_y * slow;
            double sideways = gamepad1.left_stick_x * slow;
            double turn = gamepad1.right_stick_x * slow;

            frontLeft.setPower(forward + sideways + turn);
            backLeft.setPower(forward - sideways + turn);
            frontRight.setPower(forward - sideways - turn);
            backRight.setPower(forward + sideways - turn);

            // Launch.
            double speed = flywheelPollen.getVelocity();
            if (gamepad1.a && speed > 1900) {
                pollenServo.setPower(1);
            } else {
                pollenServo.setPower(0);
            }

            // Pick up.
            if (gamepad1.right_bumper) {
                intake.setPower(1);
            } else {
                intake.setPower(0);
            }

            // Tell the driver.
            telemetry.addData("Speed", speed);
            telemetry.update();
        }
    }
}
