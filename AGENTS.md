# Workspace Rules

## Pull Request Workflow

Always deliver changes through a Pull Request rather than pushing directly to `main` (unless the user explicitly asks otherwise).

For every task that modifies files in this repository:

1. **Create a branch**: Start from the latest `main` on a new, descriptive branch (e.g., `feat/...`, `fix/...`, `chore/...`).
2. **Commit & push**: Commit changes cleanly on the branch and push it to `origin`.
3. **Provide a brief summary**: Write a concise summary explaining what we are trying to do and the key changes made.
4. **Open the Pull Request**: Create the PR against `main` with a clear title and the brief summary in the PR description, then share the PR link with the user.

## Test Coverage

For every change that modifies code or security rules in this repository:

1. **Check test coverage**: Review whether unit, component, or Firestore rules tests need to be added or updated for new logic, UI states, edge cases, and security rule changes.
2. **Run relevant suites**: Run `bun run test` (and `npm run test:rules` when `firestore.rules` changes) before opening or updating the PR, and note the verification results in the PR description.
