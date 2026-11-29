# Agents in this repository

This page is for an agent that changes urn-forge itself.
To use urn-forge in a project, read [the agent guide of the package](packages/urn-forge/AGENTS.md).
The [contributor guide](CONTRIBUTING.md) tells how the repository works.

## Before you start

The settings of this repository install the dependencies when a session starts and `node_modules` is not there.
To install them yourself, use `npm ci`.

## While you work

After each edit of a file, a hook does the checks that apply to that file.
When a check fails, the hook gives you its output.
Fix the problem before you edit the next file.

| File | Checks |
| --- | --- |
| Code | The format, oxlint and ESLint |
| JSON and YAML | The format, and actionlint on a workflow |
| Markdown | markdownlint, and the ASD-STE100 check on the pages of users and agents |

To fix the format, use `npm run format`.
Do not add a comment that turns off a rule: the settings do not accept it.

## Before you commit

1. Use `npm run check -- --base origin/main`.
   All checks must pass.
2. Write the title of the commit as a Conventional Commit, for example `fix: keep the files of a failed compile`.
   The title has a maximum of 72 characters.

Each commit starts the checks of its staged files and the check of its message.

## The records of old problems

Two files record the problems that the code and the docs had when the checks started:

- `eslint-suppressions.json`, for ESLint.
- `ste-baseline.json`, for the ASD-STE100 check.

A new problem fails.
When you fix an old problem, the check tells you to write the record again:

- For ESLint, use `npm run lint:prune`.
- For the ASD-STE100 check, use `npm run prose:record`.

Do not add a problem to a record.
