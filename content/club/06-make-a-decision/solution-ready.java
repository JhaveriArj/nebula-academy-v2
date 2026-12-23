package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotorEx;

@Autonomous(name = "Launch when ready")
public class LaunchWhenReady extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotorEx flywheelPollen = hardwareMap.get(DcMotorEx.class, "flywheelPollen");
        DcMotorEx flywheelPollen2 = hardwareMap.get(DcMotorEx.class, "flywheelPollen2");
        CRServo pollenServo = hardwareMap.get(CRServo.class, "pollenServo");

        waitForStart();

        flywheelPollen.setVelocity(2000);
        flywheelPollen2.setVelocity(-2000);

        while (opModeIsActive()) {
            double speed = flywheelPollen.getVelocity();

            boolean ready = speed > 1910;
            if (ready) {
                pollenServo.setPower(1);
            } else {
                pollenServo.setPower(0);
            }
        }
    }
}
