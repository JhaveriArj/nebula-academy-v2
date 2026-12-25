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
            // Slide with the bumpers.
            double sideways = 0;
            if (gamepad1.right_bumper) {
                sideways = 0.5;
            } else if (gamepad1.left_bumper) {
                sideways = -0.5;
            }
            frontLeft.setPower(sideways);
            backLeft.setPower(-sideways);
            frontRight.setPower(-sideways);
            backRight.setPower(sideways);

            // Tell the driver.
            telemetry.addData("Sideways", sideways);
            telemetry.update();
        }
    }
}
