// gets: unused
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
        sleep(2000);

        wheels.go(-0.3, 0.3);
        sleep(2500);

        wheels.go(0.5, 0.5);
        sleep(2000);

        wheels.stop();
    }

    class Wheels {
        DcMotor left;
        DcMotor right;
        double limit = 0.5;

        void go(double leftPower, double rightPower) {
            left.setPower(leftPower);
            right.setPower(rightPower);
        }

        void stop() {
            left.setPower(0);
            right.setPower(0);
        }
    }
}
