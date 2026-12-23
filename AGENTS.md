# Workspace Rules

## Pull Request Workflow

Always deliver changes through a Pull Request rather than pushing directly to `main` (unless the user explicitly asks otherwise).

For every task that modifies files in this repository:

1. **Create a branch**: Start from the latest `main` on a new, descriptive branch (e.g., `feat/...`, `fix/...`, `chore/...`).
2. **Check test coverage**: Review the changes and determine whether new or updated tests are needed to cover them. If so, add the tests and run the relevant test suite to verify they pass.
3. **Commit & push**: Commit changes cleanly on the branch and push it to `origin`.
4. **Provide a brief summary**: Write a concise summary explaining what we are trying to do and the key changes made.
5. **Open the Pull Request**: Create the PR against `main` with a clear title and the brief summary in the PR description, then share the PR link with the user.

## Test Coverage

Before opening any Pull Request, review all modified and newly added changes to determine whether new or updated test coverage is needed:

- If the changes introduce new behavior, fix a bug, or alter existing logic, add or update tests covering those changes and verify they pass before opening the PR.
- If no new tests are needed (e.g., documentation-only or non-behavioral changes), briefly note why in the PR description.
