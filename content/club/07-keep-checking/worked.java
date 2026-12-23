package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.CRServo;
import com.qualcomm.robotcore.hardware.DcMotorEx;

@Autonomous(name = "Wait for the flywheel")
public class WaitForTheFlywheel extends LinearOpMode {
    @Override
    public void runOpMode() {
        DcMotorEx flywheelPollen = hardwareMap.get(DcMotorEx.class, "flywheelPollen");
        CRServo pollenServo = hardwareMap.get(CRServo.class, "pollenServo");

        waitForStart();

        while (opModeIsActive() && flywheelPollen.getVelocity() < 1900) {
            flywheelPollen.setVelocity(2000);
        }

        pollenServo.setPower(1);
        sleep(1000);
        pollenServo.setPower(0);
    }
}
