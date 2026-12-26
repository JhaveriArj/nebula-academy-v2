// gets: no-dot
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

        wheels.go(0.5, 0.5);
        sleep(1000);

        wheels.go(-0.3, 0.3);
        sleep(1250);

        wheels.go(0.5, 0.5);
        sleep(1000);

        stopWheels();
    }

    class Wheels {
        DcMotor left;
        DcMotor right;

        void go(double leftPower, double rightPower) {
            left.setPower(leftPower);
            right.setPower(rightPower);
        }

        void stopWheels() {
            left.setPower(0);
            right.setPower(0);
        }
    }
}
