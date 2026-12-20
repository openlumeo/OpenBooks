# Skills

This directory holds agent skills for the Open Books repository. Each subfolder is one skill.

## What a skill directory is

A skill is a folder that contains a `SKILL.md` file. `SKILL.md` starts with YAML frontmatter that has two fields: `name`, which must match the folder name, and `description`, one line that says when to use the skill. The rest of the file gives the instructions. Other files in the folder are optional supporting material.

## Index

| Skill | What it covers | Source |
|---|---|---|
| `finance-formula-discovery` | Discovering how the columns of an unfamiliar financial table relate, and what each column means. Libraries: TaCLe, RoleNet. | Slice B2 |
| `finance-reconciliation` | Matching bank, gateway, invoice and ledger records; duplicate detection; OCR ambiguity; cross-document checks. Libraries: Tieout, recon-kit, OR-Tools, Splink. | Slice B2 |
| `finance-spreadsheet-audit` | Recalculating financial workbooks and modelling cash flow under scenarios. Libraries: Formualizer, IronCalc. | Slice B2 |
| `finance-returns-and-loans` | XIRR and XNPV returns, EMI and loan schedule verification, comparing financing options. Libraries: PyXIRR, financial. | Slice B2 |
| `finance-filing-validation` | Validating XBRL financial reports against taxonomies and calculation relationships. Library: Arelle. | Slice B2 |
| `rust-best-practices` | Rust skill written by another slice. See its `SKILL.md`. | Another slice. Present in this worktree when checked. Not reviewed by slice B2. |
| `rust-port` | Rust skill written by another slice. See its `SKILL.md`. | Another slice. Present in this worktree when checked. Not reviewed by slice B2. |
| `rust-review` | Rust skill written by another slice. See its `SKILL.md`. | Another slice. Present in this worktree when checked. Not reviewed by slice B2. |
| `rust-openbooks` | Rust skill written by another slice. | Another slice. Folder present but empty when checked, so no `SKILL.md` yet. |

The finance skills use the library list and the priorities in [`docs/FINANCIAL_WORKFLOW_LIBRARIES.md`](../docs/FINANCIAL_WORKFLOW_LIBRARIES.md). That file is the only source for library facts. P0 libraries (TaCLe, OR-Tools, Formualizer) are the first integration targets.

## Install

Copy or symlink each skill folder into a skills directory that your agent reads:

- `.agents/skills`, a common skills directory for coding agents.
- Your agent's own skills directory, if it reads a different path (see its documentation).

The `.agents/skills` path is gitignored in this repository, so installed copies stay local. Checked with `git check-ignore`: `/.agents/skills/` is ignored by `.gitignore` line 92.

Copy example, run from the repository root:

```
mkdir -p .agents/skills
cp -r skills/* .agents/skills/
```

Copying avoids symlink setup, which can need extra permissions on Windows. Re-copy after you change a skill, because a copy does not update itself.

Installing a skill does not connect it to any library. Libraries are added only after their license review, as each `SKILL.md` describes.
