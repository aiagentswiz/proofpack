import { z } from "zod";

export const manifestSchema = z.object({
  schema_version: z.literal("0.1"),
  run_id: z.string().min(1),
  agent: z.string().min(1),
  prompt: z.string(),
  started_at: z.string().datetime(),
  completed_at: z.string().datetime(),
  exit_code: z.number().int(),
  git_before: z.string(),
  git_after: z.string(),
  files_changed: z.array(z.string()),
  tests_exit_code: z.number().int().nullable(),
  proof_files: z.array(z.string())
});

export type ProofPackManifest = z.infer<typeof manifestSchema>;
