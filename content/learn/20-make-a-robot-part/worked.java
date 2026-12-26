package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Make a robot part")
public class MakeARobotPart extends LinearOpMode {
    @Override
    public void runOpMode() {
        Wheels wheels = new Wheels();
        wheels.left = hardwareMap.get(DcMotor.class, "leftDrive");
        wheels.right = hardwareMap.get(DcMotor.class, "rightDrive");

        waitForStart();

        wheels.spin(0.3);
        sleep(1000);
        wheels.spin(-0.3);
        sleep(1000);
        wheels.spin(0);
    }

    class Wheels {
        DcMotor left;
        DcMotor right;

        void spin(double power) {
            left.setPower(-power);
            right.setPower(power);
        }
    }
}
