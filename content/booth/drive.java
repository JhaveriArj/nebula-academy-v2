package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;

@TeleOp(name = "Booth driving")
public class BoothDrive extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotor frontLeft = hardwareMap.get(DcMotor.class, "frontLeft");
        DcMotor backLeft = hardwareMap.get(DcMotor.class, "backLeft");
        DcMotor frontRight = hardwareMap.get(DcMotor.class, "frontRight");
        DcMotor backRight = hardwareMap.get(DcMotor.class, "backRight");
        frontRight.setDirection(DcMotorSimple.Direction.REVERSE);
        backRight.setDirection(DcMotorSimple.Direction.REVERSE);
        DcMotorEx intake = hardwareMap.get(DcMotorEx.class, "intake");
        DcMotorEx flywheelPollen = hardwareMap.get(DcMotorEx.class, "flywheelPollen");
        DcMotorEx flywheelPollen2 = hardwareMap.get(DcMotorEx.class, "flywheelPollen2");
        CRServo pollenServo = hardwareMap.get(CRServo.class, "pollenServo");

        waitForStart();
        flywheelPollen.setVelocity(2000);
        flywheelPollen2.setVelocity(-2000);
        intake.setPower(1);

        while (opModeIsActive()) {
            double forward = -gamepad1.left_stick_y * 0.28;
            double turn = gamepad1.left_stick_x * 0.25;

            frontLeft.setPower(forward + turn);
            backLeft.setPower(forward + turn);
            frontRight.setPower(forward - turn);
            backRight.setPower(forward - turn);

            if (gamepad1.a && flywheelPollen.getVelocity() > 1900) {
                pollenServo.setPower(1);
            } else {
                pollenServo.setPower(0);
            }
        }
    }
}
