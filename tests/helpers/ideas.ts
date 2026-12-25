/* What a piece of robot code asks the reader to know. Each Java idea is one pattern, looked for in
   the part of a program a lesson shows (from waitForStart down, or the whole class body when it
   has methods of its own). content/learn/course.json says which lesson introduces each one. */

export const JAVA_IDEAS: Record<string, RegExp> = {
  'set-power': /\.setPower\(/,
  sleep: /\bsleep\(/,
  'minus-power': /\.setPower\(\s*-/,
  comment: /\/\/ (?!TODO)/,
  'int-variable': /\bint \w+\s*=/,
  'double-variable': /\bdouble \w+\s*=/,
  'boolean-variable': /\bboolean \w+\s*=/,
  'set-variable': /^\s*(?!int |double |boolean |String )[a-z]\w*\s*[-+]?=(?!=)/m,
  math: /[\w)] [*/+] [\w(]|[\w)] - [\w(]/,
  if: /\bif\s*\(/,
  else: /\belse\b/,
  compare: /[<>]=?(?!\w+>)|[=!]=/,
  while: /\bwhile\s*\(/,
  for: /\bfor\s*\(/,
  and: /&&/,
  or: /\|\|/,
  not: /!(?=[a-z(])/,
  'op-mode-active': /opModeIsActive\(/,
  runtime: /getRuntime\(|ElapsedTime/,
  distance: /getDistance\(/,
  color: /ColorSensor|colorSensor/,
  imu: /\bimu\./,
  encoder: /getCurrentPosition\(|RunMode/,
  stick: /_stick_[xy]/,
  button: /gamepad\d\.(?:[abxy]\b|\w+_bumper|\w+_trigger|dpad_\w+)/,
  telemetry: /\btelemetry\./,
  'set-velocity': /\.setVelocity\(/,
  'get-velocity': /\.getVelocity\(/,
  servo: /\.setPosition\(/,
  text: /\bString\b/,
  method: /^\s*(?:public |private )?(?:void|double|int|boolean) (?!runOpMode)\w+\([^)]*\)\s*\{/m,
  call: /^\s*(?!waitForStart|sleep|resetRuntime)[a-z]\w*\([^;]*\);/m,
  parameter: /\b\w+\((?:int|double|boolean|String|HardwareMap) \w+/,
  return: /\breturn\b/,
  class: /^\s*(?:public |private )?(?:static )?class \w+(?! extends (?:LinearOpMode|OpMode))/m,
  new: /\bnew (?!IMU|RevHub)/,
  switch: /\bswitch\s*\(/,
  'hardware-map': /hardwareMap/,
};

export const ROBOT_PARTS = ['leftDrive', 'rightDrive', 'frontLeft', 'frontRight', 'backLeft', 'backRight', 'distanceSensor', 'colorSensor', 'imu', 'intake', 'flywheelPollen', 'flywheelPollen2', 'pollenServo', 'armMotor', 'clawServo', 'leftEncoder'];

/** The lines a lesson talks about. Looking parts up by name is set-up until lesson 22 teaches it. */
export function shown(source: string, withSetUp = false): string {
  const lines = source.replace(/"(?:\\.|[^"\\\n])*"/g, '""').split('\n');
  const from = withSetUp ? lines.findIndex((l) => /public class/.test(l)) : lines.findIndex((l) => l.includes('waitForStart'));
  return lines.slice(from + 1).filter((l) => withSetUp || !/hardwareMap\.get|\.setDirection\(|setZeroPowerBehavior/.test(l)).join('\n');
}

/** Words a beginner cannot be expected to know. A lesson may use one once its `words` explained it. */
export const HARD_WORDS = ['auto', 'autonomous', 'millisecond', 'milliseconds', 'IMU', 'yaw', 'telemetry', 'intake', 'flywheel', 'flywheels', 'feeder', 'servo', 'encoder', 'encoders', 'tick', 'ticks', 'method', 'methods', 'parameter', 'argument', 'class', 'object', 'objects', 'instance', 'field of a class', 'variable', 'variables', 'loop', 'loops', 'boolean', 'mecanum', 'strafe', 'TeleOp', 'HIVE', 'POLLEN', 'NECTAR', 'FLOWER', 'LOADING ZONE', 'LEAVE', 'sensor', 'sensors', 'compile', 'compiler', 'Gradle', 'commit', 'branch', 'pull request', 'GitHub', 'Android Studio', 'Control Hub', 'Driver Station', 'TeamCode', 'configuration', 'bumper', 'syntax', 'debug', 'velocity', 'gamepad', 'OpMode', 'return value'];
