# Real Bug Fix Example

This proof pack was generated from an actual local ProofPack run against a tiny git fixture.

The wrapped command was:

```bash
node fix-login-bug.mjs "fix login bug"
```

The command changed `auth.js` so login requires a `credentialHash`, then ProofPack captured the prompt, logs, git state, diff, configured test output, manifest, and checksums.
