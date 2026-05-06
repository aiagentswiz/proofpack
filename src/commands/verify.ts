import { promises as fs } from "node:fs";
import path from "node:path";
import { Command } from "commander";
import { verifySha256Sums } from "../capture/checksums.js";
import { manifestSchema } from "../manifest/schema.js";

export async function verifyProofPack(folder: string): Promise<boolean> {
  const absolute = path.resolve(process.cwd(), folder);
  const manifestPath = path.join(absolute, "manifest.json");
  const manifest = manifestSchema.safeParse(JSON.parse(await fs.readFile(manifestPath, "utf8")));
  const checksumResults = await verifySha256Sums(absolute);
  const failed = checksumResults.filter((result) => !result.ok);

  console.log(`ProofPack: ${folder}`);
  console.log(`Manifest: ${manifest.success ? "PASS" : "FAIL"}`);
  console.log(`Checksums: ${failed.length === 0 ? "PASS" : "FAIL"}`);

  if (!manifest.success) {
    console.log(manifest.error.issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`).join("\n"));
  }

  if (failed.length > 0) {
    console.log("Failed files:");
    for (const result of failed) {
      console.log(`- ${result.file}`);
    }
  }

  const ok = manifest.success && failed.length === 0;
  console.log(`Status: ${ok ? "PASS" : "FAIL"}`);
  return ok;
}

export function registerVerifyCommand(program: Command): void {
  program
    .command("verify")
    .description("Verify a proof pack folder by manifest schema and SHA256SUMS")
    .argument("<folder>", "proof pack folder")
    .action(async (folder: string) => {
      try {
        process.exitCode = (await verifyProofPack(folder)) ? 0 : 1;
      } catch (error) {
        console.error(`Verification failed: ${(error as Error).message}`);
        process.exitCode = 1;
      }
    });
}
