import { promises as fs } from "node:fs";
import path from "node:path";
import { Command } from "commander";
import { captureGitDiff, captureGitSnapshot, isSensitivePath } from "../capture/git.js";
import { captureProcess } from "../capture/process.js";
import { writeSha256Sums } from "../capture/checksums.js";
import { ProofPackManifest, manifestSchema } from "../manifest/schema.js";

type ProofPackConfig = {
  test_command?: string;
  output_dir?: string;
  redact?: string[];
};

const DEFAULT_CONFIG: Required<ProofPackConfig> = {
  test_command: "",
  output_dir: "proofpacks",
  redact: [".env", "*.key", "*.pem", "*.secret"]
};

function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "agent-run";
}

function isoForRunId(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "").replaceAll(":", "-");
}

async function loadConfig(cwd: string): Promise<Required<ProofPackConfig>> {
  const configPath = path.join(cwd, ".proofpack.json");
  try {
    const raw = await fs.readFile(configPath, "utf8");
    const parsed = JSON.parse(raw) as ProofPackConfig;
    return {
      test_command: parsed.test_command ?? DEFAULT_CONFIG.test_command,
      output_dir: parsed.output_dir ?? DEFAULT_CONFIG.output_dir,
      redact: [...DEFAULT_CONFIG.redact, ...(parsed.redact ?? [])]
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return DEFAULT_CONFIG;
    }

    throw new Error(`Failed to read .proofpack.json: ${(error as Error).message}`);
  }
}

function splitTestCommand(command: string): { command: string; args: string[] } | null {
  const parts = command.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g);
  if (!parts?.length) {
    return null;
  }

  const [cmd, ...args] = parts.map((part) => part.replace(/^['"]|['"]$/g, ""));
  return { command: cmd, args };
}

async function writeFile(folder: string, file: string, contents: string): Promise<void> {
  await fs.writeFile(path.join(folder, file), contents, "utf8");
}

async function updateLatestPointer(outputRoot: string, outputFolder: string): Promise<void> {
  const latestPath = path.join(outputRoot, "latest");
  await fs.rm(latestPath, { force: true, recursive: true });

  try {
    await fs.symlink(path.basename(outputFolder), latestPath, "dir");
  } catch {
    await fs.cp(outputFolder, latestPath, { recursive: true });
  }
}

export async function runProofPack(agentCommand: string[], cwd = process.cwd()): Promise<number> {
  if (agentCommand.length === 0) {
    throw new Error("Missing agent command. Usage: proofpack run -- <agent command>");
  }

  const config = await loadConfig(cwd);
  const [agent, ...args] = agentCommand;
  const prompt = args.join(" ");
  const started = new Date();
  const runId = `${isoForRunId(started)}-${slugify(prompt || agent)}`;
  const outputRoot = path.resolve(cwd, config.output_dir);
  const outputFolder = path.join(outputRoot, runId);
  const outputRootRelative = path.relative(cwd, outputRoot).split(path.sep).join("/");
  const captureIgnorePatterns =
    outputRootRelative && !outputRootRelative.startsWith("..")
      ? [outputRootRelative, `${outputRootRelative}/**`]
      : [];

  const gitBefore = await captureGitSnapshot(cwd, config.redact, captureIgnorePatterns);
  const commandLog = [`$ ${[agent, ...args].join(" ")}`];
  const runCapture = await captureProcess(agent, args, cwd);
  const completed = new Date();
  const gitAfter = await captureGitSnapshot(cwd, config.redact, captureIgnorePatterns);
  const diffCapture = await captureGitDiff(cwd, config.redact, captureIgnorePatterns);

  let testsExitCode: number | null = null;
  let testsLog = "No test_command configured in .proofpack.json\n";
  if (config.test_command.trim()) {
    const testCommand = splitTestCommand(config.test_command);
    if (testCommand) {
      commandLog.push(`$ ${config.test_command}`);
      const testCapture = await captureProcess(testCommand.command, testCommand.args, cwd);
      testsExitCode = testCapture.exitCode;
      testsLog = [testCapture.stdout, testCapture.stderr].filter(Boolean).join("\n");
      if (testCapture.sensitiveLines > 0) {
        commandLog.push(`[warning] Redacted ${testCapture.sensitiveLines} sensitive test log line(s).`);
      }
    }
  }

  if (runCapture.sensitiveLines > 0) {
    commandLog.push(`[warning] Redacted ${runCapture.sensitiveLines} sensitive agent log line(s).`);
  }

  if (diffCapture.omittedSensitiveFiles.length > 0) {
    commandLog.push(`[warning] Omitted sensitive diff path(s): ${diffCapture.omittedSensitiveFiles.join(", ")}`);
  }

  const sensitiveChanged = [...gitBefore.files, ...gitAfter.files].filter((file) => isSensitivePath(file, config.redact));
  if (sensitiveChanged.length > 0) {
    commandLog.push(`[warning] Sensitive path(s) detected and omitted: ${[...new Set(sensitiveChanged)].join(", ")}`);
  }

  const warnings = commandLog.filter((line) => line.includes("[warning]"));
  if (warnings.length > 0) {
    console.warn(warnings.join("\n"));
  }

  await fs.mkdir(outputFolder, { recursive: true });

  const proofFiles = [
    "prompt.txt",
    "stdout.log",
    "stderr.log",
    "git-before.txt",
    "git-after.txt",
    "git.diff",
    "commands.log",
    "tests.log",
    "manifest.json",
    "SHA256SUMS"
  ];

  const manifest: ProofPackManifest = manifestSchema.parse({
    schema_version: "0.1",
    run_id: runId,
    agent,
    prompt,
    started_at: started.toISOString(),
    completed_at: completed.toISOString(),
    exit_code: runCapture.exitCode,
    git_before: gitBefore.commitHash,
    git_after: gitAfter.commitHash,
    files_changed: diffCapture.filesChanged,
    tests_exit_code: testsExitCode,
    proof_files: proofFiles
  });

  await writeFile(outputFolder, "prompt.txt", `${prompt}\n`);
  await writeFile(outputFolder, "stdout.log", `${runCapture.stdout}${runCapture.stdout.endsWith("\n") ? "" : "\n"}`);
  await writeFile(outputFolder, "stderr.log", `${runCapture.stderr}${runCapture.stderr.endsWith("\n") ? "" : "\n"}`);
  await writeFile(outputFolder, "git-before.txt", gitBefore.statusText);
  await writeFile(outputFolder, "git-after.txt", gitAfter.statusText);
  await writeFile(outputFolder, "git.diff", diffCapture.diff);
  await writeFile(outputFolder, "commands.log", `${commandLog.join("\n")}\n`);
  await writeFile(outputFolder, "tests.log", testsLog.endsWith("\n") ? testsLog : `${testsLog}\n`);
  await writeFile(outputFolder, "manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
  await writeSha256Sums(outputFolder);
  await updateLatestPointer(outputRoot, outputFolder);

  console.log(`ProofPack written to ${path.relative(cwd, outputFolder)}`);
  return runCapture.exitCode;
}

export function registerRunCommand(program: Command): void {
  program
    .command("run")
    .description("Wrap an AI coding agent command and capture a local proof pack")
    .allowUnknownOption(true)
    .argument("[agentCommand...]", "agent command after --")
    .action(async (agentCommand: string[]) => {
      try {
        process.exitCode = await runProofPack(agentCommand);
      } catch (error) {
        console.error((error as Error).message);
        process.exitCode = 1;
      }
    });
}
