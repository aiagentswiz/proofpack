import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

export type ChecksumResult = {
  file: string;
  expected: string;
  actual: string | null;
  ok: boolean;
};

export async function sha256File(filePath: string): Promise<string> {
  const contents = await fs.readFile(filePath);
  return createHash("sha256").update(contents).digest("hex");
}

async function walk(dir: string, root = dir): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(fullPath, root)));
      continue;
    }

    const relative = path.relative(root, fullPath);
    if (relative !== "SHA256SUMS") {
      files.push(relative);
    }
  }

  return files.sort();
}

export async function writeSha256Sums(folder: string): Promise<void> {
  const files = await walk(folder);
  const lines = await Promise.all(
    files.map(async (file) => `${await sha256File(path.join(folder, file))}  ${file}`)
  );

  await fs.writeFile(path.join(folder, "SHA256SUMS"), `${lines.join("\n")}\n`, "utf8");
}

export async function verifySha256Sums(folder: string): Promise<ChecksumResult[]> {
  const sumsPath = path.join(folder, "SHA256SUMS");
  const contents = await fs.readFile(sumsPath, "utf8");
  const lines = contents.split(/\r?\n/).filter(Boolean);

  return Promise.all(
    lines.map(async (line) => {
      const match = line.match(/^([a-f0-9]{64})\s{2}(.+)$/i);
      if (!match) {
        return { file: line, expected: "", actual: null, ok: false };
      }

      const [, expected, file] = match;
      try {
        const actual = await sha256File(path.join(folder, file));
        return { file, expected, actual, ok: actual === expected };
      } catch {
        return { file, expected, actual: null, ok: false };
      }
    })
  );
}
