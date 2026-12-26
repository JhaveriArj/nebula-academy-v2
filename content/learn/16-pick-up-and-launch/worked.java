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

        while (opModeIsActive()) {
            if (gamepad1.b) {
                flywheelPollen.setVelocity(1000);
                flywheelPollen2.setVelocity(-1000);
            } else {
                flywheelPollen.setVelocity(0);
                flywheelPollen2.setVelocity(0);
            }
        }
    }
}
