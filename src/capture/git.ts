import path from "node:path";
import { promises as fs } from "node:fs";
import { minimatch } from "minimatch";
import { simpleGit, SimpleGit } from "simple-git";

export type GitSnapshot = {
  statusText: string;
  commitHash: string;
  files: string[];
  isRepo: boolean;
};

export type GitDiffCapture = {
  diff: string;
  filesChanged: string[];
  omittedSensitiveFiles: string[];
};

const DEFAULT_REDACT_PATTERNS = [".env", "*.key", "*.pem", "*.secret"];

export function isSensitivePath(filePath: string, patterns = DEFAULT_REDACT_PATTERNS): boolean {
  const normalized = filePath.split(path.sep).join("/");
  return patterns.some((pattern) => {
    const normalizedPattern = pattern.split(path.sep).join("/");
    return (
      minimatch(normalized, normalizedPattern, { dot: true, matchBase: true }) ||
      minimatch(path.basename(normalized), normalizedPattern, { dot: true })
    );
  });
}

function git(cwd: string): SimpleGit {
  return simpleGit({ baseDir: cwd, binary: "git", trimmed: false });
}

async function syntheticNewFileDiff(cwd: string, file: string): Promise<string> {
  const filePath = path.join(cwd, file);
  const stat = await fs.lstat(filePath);
  if (!stat.isFile()) {
    return "";
  }

  const contents = await fs.readFile(filePath);
  if (contents.includes(0)) {
    return `diff --git a/${file} b/${file}\nnew file mode 100644\nBinary files /dev/null and b/${file} differ\n`;
  }

  const text = contents.toString("utf8");
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") {
    lines.pop();
  }

  return [
    `diff --git a/${file} b/${file}`,
    "new file mode 100644",
    "index 0000000..0000000",
    "--- /dev/null",
    `+++ b/${file}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map((line) => `+${line}`),
    ""
  ].join("\n");
}

export async function captureGitSnapshot(cwd: string, redactPatterns?: string[], ignorePatterns: string[] = []): Promise<GitSnapshot> {
  const repo = git(cwd);
  const isRepo = await repo.checkIsRepo();
  if (!isRepo) {
    return {
      statusText: "Not a git repository\n",
      commitHash: "NO_GIT_REPO",
      files: [],
      isRepo: false
    };
  }

  const status = await repo.status();
  const commitHash = (await repo.revparse(["--short", "HEAD"])).trim();
  const files = status.files.map((file) => file.path);
  const capturedFiles = files.filter((file) => !isSensitivePath(file, ignorePatterns));
  const safeFiles = capturedFiles.filter((file) => !isSensitivePath(file, redactPatterns));
  const omitted = capturedFiles.filter((file) => isSensitivePath(file, redactPatterns));
  const safeStatusFiles = status.files.filter(
    (file) => !isSensitivePath(file.path, redactPatterns) && !isSensitivePath(file.path, ignorePatterns)
  );
  const statusText = [
    `commit ${commitHash}`,
    "",
    "status",
    safeStatusFiles.length === 0 ? "clean" : safeStatusFiles.map((file) => `${file.working_dir || " "} ${file.index || " "} ${file.path}`).join("\n"),
    omitted.length ? `\n[ProofPack omitted sensitive paths from captured status: ${omitted.join(", ")}]` : ""
  ].join("\n");

  return { statusText: `${statusText.trimEnd()}\n`, commitHash, files: safeFiles, isRepo: true };
}

export async function captureGitDiff(cwd: string, redactPatterns?: string[], ignorePatterns: string[] = []): Promise<GitDiffCapture> {
  const repo = git(cwd);
  const isRepo = await repo.checkIsRepo();
  if (!isRepo) {
    return { diff: "Not a git repository\n", filesChanged: [], omittedSensitiveFiles: [] };
  }

  const status = await repo.status();
  const changedRaw = await repo.raw(["diff", "--name-only", "HEAD"]);
  const trackedChangedFiles = changedRaw.split(/\r?\n/).filter(Boolean);
  const untrackedFiles = status.files.filter((file) => file.working_dir === "?").map((file) => file.path);
  const changedFiles = [...new Set([...trackedChangedFiles, ...untrackedFiles])].filter(
    (file) => !isSensitivePath(file, ignorePatterns)
  );
  const safeFiles = changedFiles.filter((file) => !isSensitivePath(file, redactPatterns));
  const safeTrackedFiles = trackedChangedFiles.filter(
    (file) => !isSensitivePath(file, redactPatterns) && !isSensitivePath(file, ignorePatterns)
  );
  const safeUntrackedFiles = untrackedFiles.filter(
    (file) => !isSensitivePath(file, redactPatterns) && !isSensitivePath(file, ignorePatterns)
  );
  const omittedSensitiveFiles = changedFiles.filter((file) => isSensitivePath(file, redactPatterns));

  let diff = "";
  if (safeTrackedFiles.length > 0) {
    diff = await repo.raw(["diff", "HEAD", "--", ...safeTrackedFiles]);
  }

  if (safeUntrackedFiles.length > 0) {
    const untrackedDiffs = await Promise.all(safeUntrackedFiles.map((file) => syntheticNewFileDiff(cwd, file)));
    diff += `${diff && !diff.endsWith("\n") ? "\n" : ""}${untrackedDiffs.filter(Boolean).join("\n")}`;
  }

  if (omittedSensitiveFiles.length > 0) {
    diff += `\n[ProofPack omitted sensitive file diffs: ${omittedSensitiveFiles.join(", ")}]\n`;
  }

  return { diff: diff || "No diff\n", filesChanged: safeFiles, omittedSensitiveFiles };
}
