// gets: still-in
package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotorEx;

@TeleOp(name = "Pick up and launch")
public class PickUpAndLaunch extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotorEx flywheelPollen = hardwareMap.get(DcMotorEx.class, "flywheelPollen");
        DcMotorEx flywheelPollen2 = hardwareMap.get(DcMotorEx.class, "flywheelPollen2");
        CRServo pollenServo = hardwareMap.get(CRServo.class, "pollenServo");
        DcMotorEx intake = hardwareMap.get(DcMotorEx.class, "intake");

        waitForStart();

        flywheelPollen.setVelocity(2000);
        flywheelPollen2.setVelocity(-2000);

        while (opModeIsActive()) {
            double speed = flywheelPollen.getVelocity();
            if (gamepad1.a && speed > 1900) {
                pollenServo.setPower(1);
            } else {
                pollenServo.setPower(0);
            }

            if (gamepad1.right_bumper) {
                intake.setPower(1);
            } else if (gamepad1.left_bumper) {
                intake.setPower(1);
            } else {
                intake.setPower(0);
            }
        }
    }
}
