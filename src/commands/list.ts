import { promises as fs } from "node:fs";
import path from "node:path";
import { Command } from "commander";
import { manifestSchema } from "../manifest/schema.js";

type ProofPackConfig = {
  output_dir?: string;
};

async function outputDir(cwd: string): Promise<string> {
  try {
    const raw = await fs.readFile(path.join(cwd, ".proofpack.json"), "utf8");
    const config = JSON.parse(raw) as ProofPackConfig;
    return config.output_dir ?? "proofpacks";
  } catch {
    return "proofpacks";
  }
}

export async function listProofPacks(cwd = process.cwd()): Promise<void> {
  const root = path.resolve(cwd, await outputDir(cwd));
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    console.log("No proof packs found.");
    return;
  }

  const rows = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => b.name.localeCompare(a.name))) {
    try {
      const manifestPath = path.join(root, entry.name, "manifest.json");
      const manifest = manifestSchema.parse(JSON.parse(await fs.readFile(manifestPath, "utf8")));
      rows.push({
        run_id: manifest.run_id,
        agent: manifest.agent,
        prompt: manifest.prompt,
        status: manifest.exit_code === 0 ? "PASS" : "FAIL"
      });
    } catch {
      rows.push({ run_id: entry.name, agent: "unknown", prompt: "unreadable manifest", status: "FAIL" });
    }
  }

  if (rows.length === 0) {
    console.log("No proof packs found.");
    return;
  }

  console.table(rows);
}

export function registerListCommand(program: Command): void {
  program
    .command("list")
    .description("List proof packs in the configured proofpacks directory")
    .action(async () => {
      await listProofPacks();
    });
}
