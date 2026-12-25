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
            double forward = -gamepad1.left_stick_y;
            double sideways = gamepad1.left_stick_x;
            double turn = gamepad1.right_stick_x;

            frontLeft.setPower(forward + sideways + turn);
            backLeft.setPower(forward - sideways + turn);
            frontRight.setPower(forward - sideways - turn);
            backRight.setPower(forward + sideways - turn);

            // Launch.
            // TODO: feed while A is held and the wheels are over 1900

            // Pick up.
            // TODO: run the intake while the right bumper is held

            // Tell the driver.
            // TODO: show the flywheel speed
        }
    }
}
