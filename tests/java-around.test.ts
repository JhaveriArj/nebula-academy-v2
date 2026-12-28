import { describe, expect, it } from 'vitest';
import { firstProblem } from '../src/runtime/problem';
import { runJava } from '../src/runtime/java/interpreter';
import { Simulation } from '../src/sim/simulation';

/* Java that real teams write and beginners hit by accident: a part's class inside the program,
   older hardwareMap lines, and the slips Android Studio refuses. */

const run = (body: string, below = '') => {
  const sim = new Simulation({ robot: 'tank' });
  const source = `import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.hardware.DcMotor;

@Autonomous(name = "Around")
public class Around extends LinearOpMode {
    DcMotor leftDrive;
    @Override
    public void runOpMode() {
        leftDrive = hardwareMap.get(DcMotor.class, "leftDrive");
        waitForStart();
${body}
    }
${below}
}
`;
  const result = runJava(source, { sim });
  return { result, sim, said: firstProblem(result, sim, source) };
};

describe('a class inside the program', () => {
  it('can use what the program around it has: sleep, telemetry, its parts and its methods', () => {
    const { said, sim } = run('        Wheels wheels = new Wheels();\n        wheels.go();\n        telemetry.update();', `
    int half() { return 500; }
    class Wheels {
        void go() { leftDrive.setPower(0.5); sleep(half()); leftDrive.setPower(0); telemetry.addData("Went", half()); }
    }`);
    expect(said).toBeNull();
    expect(sim.timeMs).toBeGreaterThanOrEqual(500);
    expect(sim.telemetry[0]).toMatchObject({ key: 'Went', value: '500' });
  });
  it('that is static cannot, as in Java', () => {
    expect(run('        new Wheels().go();', '    static class Wheels { void go() { sleep(5); } }').said?.headline).toMatch(/does not know sleep/);
  });
});

it('reads the older way to connect a part', () => {
  const { said, sim } = run('        DcMotor right = hardwareMap.dcMotor.get("rightDrive");\n        right.setPower(0.4);\n        sleep(400);');
  expect(said).toBeNull();
  expect(sim.pose.headingDeg).toBeGreaterThan(1);
});

describe('what Android Studio refuses, this refuses too', () => {
  it.each([
    ['a name made twice', 'int time = 5;\nint time = 6;', /time a second time/, /take out the word int/],
    ['a name made again in a loop', 'double yaw = 1;\nwhile (yaw < 2) { double yaw = 3; }', /yaw a second time/, /take out the word double/],
    ['text in a question', 'if ("time" < 60) { sleep(1); }', /text in quotation marks/, /quotation marks off/],
    ['two questions run together', 'int d = 5;\nif (1 < d < 9) { sleep(1); }', /yes or no with a number/, /&&/],
    ['a minus on a command', '-leftDrive.setPower(0.5);', /minus/, /setPower\(-0\.3\)/],
    ['a number before the comma on the screen', 'telemetry.addData(5, 0);', /starts with a number/, /A word comes first/],
  ])('%s', (_, code, headline, fix) => {
    const { said, result } = run(code);
    expect(result.diagnostics.length).toBeGreaterThan(0);
    expect(said?.headline).toMatch(headline);
    expect(said?.fix).toMatch(fix);
    expect(said?.raw).toMatch(/error: /);
  });
  it('but two blocks can each make the same name, and a name can cover one of the class', () => {
    expect(run('for (int i = 0; i < 2; i++) { int a = i; }\nfor (int i = 0; i < 2; i++) { int a = i; }\nint leftDrive = 3;\nsleep(leftDrive);').said).toBeNull();
  });
});

it('never says a line needs a ; when it has one', () => {
  for (const code of ['int drive time = 5;', 'int time == 5;', 'sleep(5));', 'int time = 5cm;', 'If (true) { sleep(1); }']) {
    const { said } = run(code);
    expect(said, code).not.toBeNull();
    expect(`${said!.headline} ${said!.fix}`, code).not.toMatch(/needs a semicolon/);
  }
});
