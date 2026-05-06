import { execa } from "execa";

const SECRET_LINE_PATTERN = /(API_KEY|SECRET|PASSWORD|TOKEN)/i;

export type ProcessCapture = {
  stdout: string;
  stderr: string;
  exitCode: number;
  sensitiveLines: number;
};

export function redactSensitiveLines(input: string): { text: string; redactions: number } {
  let redactions = 0;
  const text = input
    .split(/\r?\n/)
    .map((line) => {
      if (!SECRET_LINE_PATTERN.test(line)) {
        return line;
      }

      redactions += 1;
      return "[REDACTED: sensitive line matched API_KEY/SECRET/PASSWORD/TOKEN]";
    })
    .join("\n");

  return { text, redactions };
}

export async function captureProcess(command: string, args: string[], cwd: string): Promise<ProcessCapture> {
  const result = await execa(command, args, {
    cwd,
    all: false,
    reject: false,
    stdin: "inherit",
    stdout: "pipe",
    stderr: "pipe"
  });

  const stdout = redactSensitiveLines(result.stdout ?? "");
  const stderr = redactSensitiveLines(result.stderr ?? "");

  return {
    stdout: stdout.text,
    stderr: stderr.text,
    exitCode: result.exitCode ?? 1,
    sensitiveLines: stdout.redactions + stderr.redactions
  };
}
