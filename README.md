# Receipts for AI coding agents

When your agent says done, get the proof.

ProofPack is an open-source, local-only CLI wrapper for AI coding agents. It runs tools like Claude Code, Codex CLI, Hermes, or any other command, then writes a proof folder with the prompt, logs, git state, diff, test output, manifest, and checksums.

## Install

```bash
npm install -g proofpack
```

## Usage

```bash
proofpack run -- claude "fix login bug"
proofpack run -- codex "add auth tests"
proofpack verify proofpacks/latest
proofpack list
```

ProofPack wraps any command after `--`, so local scripts work too:

```bash
proofpack run -- npm run lint
proofpack run -- node ./agent-wrapper.js "repair checkout flow"
```

## Output

```text
proofpacks/2026-05-06T10-42-11-login-bug/
├── prompt.txt
├── stdout.log
├── stderr.log
├── git-before.txt
├── git-after.txt
├── git.diff
├── commands.log
├── tests.log
├── manifest.json
└── SHA256SUMS
```

## manifest.json

```json
{
  "schema_version": "0.1",
  "run_id": "2026-05-06T10-42-11-login-bug",
  "agent": "claude",
  "prompt": "fix login bug",
  "started_at": "2026-05-06T10:42:11Z",
  "completed_at": "2026-05-06T10:48:32Z",
  "exit_code": 0,
  "git_before": "abc1234",
  "git_after": "def5678",
  "files_changed": ["src/auth.ts", "tests/auth.test.ts"],
  "tests_exit_code": 0,
  "proof_files": ["prompt.txt", "stdout.log", "stderr.log", "git.diff", "manifest.json", "SHA256SUMS"]
}
```

## Config

Create `.proofpack.json` in your project root:

```json
{
  "test_command": "npm test",
  "output_dir": "proofpacks",
  "redact": [".env", "*.key", "*.pem"]
}
```

## Security

ProofPack is local only: no SaaS, no API keys, no telemetry.

It never captures contents from `.env`, `*.key`, `*.pem`, or `*.secret` files. Additional redaction globs can be added in `.proofpack.json`. Lines containing `API_KEY`, `SECRET`, `PASSWORD`, or `TOKEN` are redacted from stdout, stderr, and test logs before files are written. ProofPack prints a warning when sensitive patterns are detected.

## Supported Agents

- Claude Code
- Codex CLI
- Hermes
- Cursor agent wrappers
- Aider
- Any local command that can be run from a shell

## Examples

See [`examples/real-bug-fix`](examples/real-bug-fix) for a real proof pack generated from an actual local run.

## Roadmap

- v0.2: richer command tracing for agent subprocesses
- v0.3: browser screenshot capture
- v0.4: cryptographic signing
- v0.5: CI-friendly proof pack upload hooks, still optional and off by default

## Not Included

ProofPack does not include a dashboard, UI, cloud sync, telemetry, accounts, auth, browser screenshot capture, or cryptographic signing.
