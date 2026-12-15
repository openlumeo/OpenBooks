
# Contributing to OpenBooks

Thank you for your interest in contributing to OpenBooks.

OpenBooks is building the open financial intelligence infrastructure 
that enables humans, developers, and AI agents to understand, process, 
and reason over financial information as structured, verifiable data.

We believe financial intelligence should be judged by arithmetic, 
not by how convincingly a model generates an answer.

We welcome contributions from engineers, researchers, financial 
professionals, and the broader open-source community.

Please read this guide before opening an issue or pull request.

---

## Table of Contents

- Engineering Principles
- Contribution Policy
- Proposing Work
- Finding an Issue
- Development Environment
- Engineering Standards
- Financial Correctness
- AI-Assisted Contributions
- Research and Model Contributions
- Benchmarking and Performance
- Testing and Validation
- Creating a Pull Request
- Dependency Management
- Security and Privacy
- Documentation
- Review Process
- Qualified Contributors
- Community Standards

---

## 1. Engineering Principles

All contributions to OpenBooks should follow these principles:

- **Correctness over confidence:** Financial outputs must be 
  mathematically and structurally correct.
- **Verification over speculation:** Financial values should be 
  traceable to their original source.
- **Determinism wherever possible:** Prefer deterministic processing 
  when a problem does not require probabilistic inference.
- **Structure over generation:** Preserve financial semantics, 
  relationships, context, and numerical precision.
- **Performance by design:** Minimize latency, memory consumption, 
  computational overhead, and unnecessary token usage.
- **Reproducibility by default:** Results must be independently 
  reproducible.
- **Privacy and security first:** Financial information must be 
  handled responsibly.
- **Fail safely:** Refuse unverifiable results rather than silently 
  returning incorrect financial information.
- **Simplicity over unnecessary complexity:** Every abstraction, 
  dependency, and architectural decision should justify its existence.

---

## 2. Contribution Policy

OpenBooks follows an issue-first contribution policy to ensure that 
engineering and research resources remain focused on work aligned 
with the project's technical direction.

There are two contribution paths.

### Qualified Contributors

Maintainers and individuals explicitly recorded in:

    .github/qualified.yml

may open pull requests directly.

Qualified contributors are expected to understand the architecture, 
engineering standards, research objectives, and security requirements 
of OpenBooks.

### Community Contributors

All other contributors must:

1. Search existing issues and pull requests.
2. Identify an issue labeled `accepted`.
3. Comment on the issue to claim it.
4. Implement the agreed solution.
5. Open a pull request referencing the issue.

Use:

    Fixes #NNN

An issue must be accepted by a maintainer before substantial 
implementation begins.

Pull requests that do not reference an accepted issue may be closed.

Previous contribution history does not automatically exempt 
contributors from this policy.

### Exceptions

The following contributions may be submitted directly:

- Typographical corrections.
- Broken documentation links.
- Minor documentation improvements under 25 changed lines.
- Additions to an established integrations or extensions directory.

Substantial architectural, financial, research, security, or API 
changes always require prior discussion.

### Deferred Issues

Issues labeled `deferred` represent work that is not currently 
prioritized.

Do not open pull requests against deferred issues without explicit 
maintainer approval.

If new evidence becomes available, comment on the original issue 
with the relevant information.

### Duplicate Contributions

Always check whether another contributor is already implementing 
the same change.

Duplicate pull requests may be closed in favor of the earlier 
implementation unless maintainers request an alternative approach.

---

## 3. Why We Follow an Issue-First Policy

Open-source projects increasingly receive large volumes of 
unsolicited, frequently AI-generated contributions.

Writing code is only one component of engineering.

Every contribution introduces costs associated with:

- Architectural review.
- Financial correctness validation.
- Security review.
- Regression testing.
- Performance evaluation.
- Documentation.
- Long-term maintenance.

Agreeing on the problem and implementation direction before writing 
code helps protect contributor time and maintainer capacity.

We value meaningful contributions over contribution volume.

---

## 4. Proposing Work

Before proposing a new feature or improvement:

1. Search existing issues.
2. Review existing pull requests.
3. Understand the relevant architecture.
4. Determine whether the functionality belongs in OpenBooks core.
5. Provide concrete evidence supporting the proposed change.

A strong proposal includes:

- Problem description.
- Motivation.
- Current behavior.
- Expected behavior.
- Proposed solution.
- Alternative approaches.
- Potential compatibility concerns.
- Performance implications.
- Security and privacy implications.

Where applicable, include a minimal reproduction, failing test, 
benchmark, or sanitized financial document.

Maintainers aim to triage proposals within seven days, subject to 
availability.

Proposals may be:

- Accepted.
- Deferred.
- Closed as not planned.
- Marked as duplicates.
- Redirected to the extension ecosystem.
- Returned for additional evidence.

---

## 5. Finding an Issue to Work On

OpenBooks uses GitHub Issues to coordinate development.

Recommended labels include:

| Label | Description |
| --- | --- |
| `accepted` | Approved for implementation |
| `good first issue` | Suitable for new contributors |
| `help wanted` | Community assistance requested |
| `bug` | Incorrect or unexpected behavior |
| `research` | Research-oriented contribution |
| `performance` | Latency, memory, or throughput improvement |
| `financial-correctness` | Financial integrity improvement |
| `security` | Security-related engineering |
| `documentation` | Documentation improvement |
| `breaking-change` | Potential compatibility impact |
| `deferred` | Not currently prioritized |

A `good first issue` is considered accepted.

Once you identify an issue, comment with your intention to work 
on it and briefly describe your proposed approach.

Contributors are generally given seven days to demonstrate progress.

If additional time is required, communicate with maintainers.

Inactive claims may be released to other contributors.

---

## 6. Consider an Extension First

Not every feature belongs in OpenBooks core.

Where possible, independently developed integrations and extensions 
are encouraged.

Potential extension areas include:

- Financial institution connectors.
- Document format adapters.
- Accounting platform integrations.
- Payment gateway integrations.
- Compliance modules.
- Country-specific regulatory workflows.
- Custom financial validators.
- Financial data visualization.
- Agent integrations.
- Model adapters.
- Custom financial schemas.

Extensions allow contributors to maintain independent release 
cycles without increasing the maintenance burden of OpenBooks core.

Changes to public extension interfaces should be discussed with 
maintainers before implementation.

---

## 7. Development Environment

### Prerequisites

Depending on the component being modified, contributors may require:

- Git.
- A supported Python version.
- Node.js.
- The repository's configured package manager.
- Docker.
- A supported Python environment manager.
- CUDA-compatible hardware for applicable model research.

Use the versions specified in the repository configuration rather 
than installing arbitrary latest versions.

### Clone the Repository

Fork OpenBooks through GitHub and clone your fork:

    git clone <your-openbooks-fork-url>
    cd openbooks

Add the upstream repository:

    git remote add upstream <official-openbooks-repository-url>
    git fetch upstream

### Create a Development Branch

    git checkout -b fix/descriptive-issue-name

Recommended branch prefixes:

    feat/
    fix/
    perf/
    research/
    docs/
    refactor/
    test/
    security/

### Install Dependencies

Follow the setup instructions for the relevant workspace.

For Python components using uv:

    uv sync --locked

For JavaScript or TypeScript components, use the package manager 
and lockfile specified by the repository.

Do not regenerate unrelated lockfiles or introduce unnecessary 
dependencies.

---

## 8. Engineering Standards

### General Requirements

All code should be:

- Readable.
- Maintainable.
- Explicitly typed where appropriate.
- Modular.
- Testable.
- Backward-compatible where practical.
- Consistent with existing project conventions.

Avoid:

- Unnecessary abstractions.
- Hidden global state.
- Undocumented behavior.
- Duplicate implementations.
- Excessive dependencies.
- Silent exception handling.
- Hardcoded environment-specific paths.
- Unbounded retries.
- Unbounded memory allocation.
- Unnecessary network requests.

### API Design

Public APIs should:

- Have predictable behavior.
- Use explicit input and output contracts.
- Return actionable errors.
- Preserve compatibility where possible.
- Document exceptional conditions.
- Avoid exposing internal implementation details.

### Error Handling

Errors must be explicit, actionable, and distinguishable.

Do not silently substitute:

- Missing values with zero.
- Invalid dates with arbitrary defaults.
- Missing financial references with fabricated identifiers.
- Unrecognized currencies with default currencies.
- Failed validation results with successful responses.

Financial uncertainty must remain visible to downstream consumers.

---

## 9. Financial Correctness Standards

Financial correctness is a fundamental requirement of OpenBooks.

### Numerical Precision

Financial calculations must use appropriate decimal or 
fixed-point representations.

Avoid binary floating-point arithmetic for monetary calculations 
where exact decimal representation is required.

Preserve:

- Decimal precision.
- Currency information.
- Negative values.
- Accounting sign conventions.
- Original numerical formatting when required.
- Financial units and scale.

### Source Traceability

Where supported by the document and processing pipeline, extracted 
financial values should retain references to:

- Source document.
- Page number.
- Table or section.
- Row and column.
- Original text or image region.
- Extraction and transformation history.

A model's confidence score does not constitute verification.

### Financial Invariants

Contributions must preserve applicable financial invariants.

Examples include:

    Opening Balance + Net Transactions = Closing Balance

    Total Assets = Total Liabilities + Equity

    Total Revenue - Total Expenses = Net Income

    Total Debits = Total Credits

    Gross Amount - Deductions = Net Amount

Apply these checks only where the document's accounting semantics 
and reporting scope make them valid.

### Independent Verification

An assertion cannot be considered independently verified if its 
expected value is derived solely from the same unverified output.

Avoid circular verification.

Where possible, use independent source evidence, document totals, 
or established accounting relationships.

### Safe Refusal

If financial information cannot be reliably associated, validated, 
or reconciled, return an explicit failure or partial result.

Never fabricate financial information to produce a complete-looking 
response.

Incorrect financial information presented as verified is considered 
a critical defect.

---

## 10. AI-Assisted Contributions

AI-assisted development is welcome.

OpenBooks recognizes AI tools as valuable engineering and research 
assistants, but accountability remains with the contributor.

### Contributor Responsibilities

You must:

- Understand every submitted line of code.
- Be able to explain architectural decisions.
- Review all generated changes.
- Verify generated tests.
- Confirm that referenced APIs actually exist.
- Validate security implications.
- Validate financial correctness.
- Disclose the AI tools used.

AI-generated code is held to the same engineering standards as 
human-written code.

### AI Review Requirements

Substantial AI-assisted contributions should undergo independent 
review passes, preferably in fresh contexts.

Recommended review stages:

1. Functional correctness.
2. Architecture and maintainability.
3. Financial correctness.
4. Security and privacy.
5. Performance and resource consumption.
6. Regression and compatibility analysis.

For critical changes, use capable review models and human 
verification where appropriate.

Do not claim that an AI review was completed unless it actually 
occurred.

### AI Disclosure

Include the following in your pull request:

    AI Assistance:
    - Tools and models used:
    - Implementation assistance:
    - Independent review passes:
    - Issues discovered:
    - Issues resolved:
    - Remaining limitations:
    - Human verification:

### Coding Agents

If the repository contains an `AGENTS.md` file, coding agents must 
read and follow it before modifying the repository.

Coding agents must not:

- Invent benchmark results.
- Fabricate citations or research findings.
- Modify unrelated files.
- Disable failing tests to achieve a passing build.
- Weaken financial validation.
- Bypass security controls.
- Expose credentials or private financial data.
- Open unsolicited pull requests against unaccepted issues.

Passing tests alone does not establish correctness.

---

## 11. Research and Model Contributions

OpenBooks welcomes research contributions that improve financial 
document understanding, recognition, reasoning, and verification.

Research contributions must distinguish between experimental 
results and production-ready capabilities.

### Research Proposal

Research-oriented contributions should include:

- Research objective.
- Hypothesis.
- Relevant prior work.
- Experimental methodology.
- Dataset provenance.
- Baseline selection.
- Evaluation metrics.
- Compute requirements.
- Expected limitations.
- Reproducibility instructions.

### Dataset Integrity

All datasets must have appropriate usage permissions.

Contributors must document:

- Dataset source.
- License.
- Collection methodology.
- Annotation methodology.
- Dataset version.
- Training and validation splits.
- Test-set isolation.
- Known limitations.
- Potential contamination risks.

Do not train on private financial documents without authorization.

### Benchmark Integrity

The following practices are prohibited:

- Training on evaluation samples.
- Selecting models against a final holdout.
- Selectively excluding difficult samples.
- Reporting only favorable random seeds.
- Changing evaluation criteria after observing results.
- Comparing incompatible evaluation settings.
- Presenting synthetic results as real-world performance.
- Claiming benchmark superiority without supporting evidence.

Frozen evaluation sets must remain frozen.

Model selection should use development and validation datasets.

### Model Reporting

Model contributions should document, where applicable:

| Metric | Requirement |
| --- | --- |
| Total parameters | Report learned parameter count |
| Active parameters | Report per-invocation activation |
| Architecture | Describe model structure |
| Training data | Document source and splits |
| Training compute | Report hardware and GPU hours |
| Inference latency | Report hardware and methodology |
| Peak memory | Report CPU and GPU usage |
| Accuracy | Report metric and evaluation population |
| Failure rate | Report refusals and invalid outputs |
| Reproducibility | Provide configuration and seeds |

For sparse models, distinguish between active parameters per 
invocation and the parameter union activated across a batch or 
document.

Unmeasured metrics must be marked as `NOT MEASURED`.

### Production Promotion

Research results do not automatically qualify a model for 
production deployment.

Production promotion requires applicable:

- Independent evaluation.
- Financial integrity testing.
- Real-world document evaluation.
- Regression testing.
- Performance validation.
- Security review.
- Maintainer approval.

Negative and inconclusive experimental results are valuable 
research outcomes and should be reported accurately.

---

## 12. Benchmarking and Performance

Performance improvements must be supported by measurements.

Avoid vague claims such as:

    Significantly faster.
    Extremely efficient.
    State-of-the-art.
    Better than all competitors.

Provide quantitative evidence.

### Benchmark Metrics

Depending on the component, report:

- Exact-match accuracy.
- Character error rate.
- Numerical accuracy.
- Financial verification accuracy.
- False acceptance rate.
- False refusal rate.
- Document coverage.
- End-to-end latency.
- Median latency.
- P95 latency.
- P99 latency.
- Throughput.
- Peak CPU memory.
- Peak GPU memory.
- Token consumption.
- Cost per document.
- Cost per verified successful document.

### Benchmark Methodology

Document:

- Hardware specifications.
- Operating system.
- Software versions.
- Dataset version.
- Model version.
- Batch size.
- Thread count.
- Numerical precision.
- Warm-up methodology.
- Number of repetitions.
- Random seeds.
- Preprocessing.
- Postprocessing.
- Confidence intervals where appropriate.

External systems must be evaluated under comparable conditions.

Separate model-only inference performance from complete 
end-to-end document-processing performance.

### Performance Regression

A performance improvement must not silently introduce:

- Lower financial accuracy.
- Reduced document coverage.
- Increased false acceptance.
- Higher memory consumption.
- Weaker security.
- Unbounded computational overhead.

Performance is evaluated alongside correctness, not instead of it.

---

## 13. Testing and Validation

Every contribution should include appropriate tests.

### Test Categories

OpenBooks contributions may require:

- Unit tests.
- Integration tests.
- End-to-end tests.
- Financial invariant tests.
- Property-based tests.
- Regression tests.
- Security tests.
- Performance tests.
- Model evaluation tests.
- Compatibility tests.

### Financial Edge Cases

Where applicable, test:

- Negative balances.
- Zero-value transactions.
- Duplicate transactions.
- Missing line items.
- Decimal precision.
- Large monetary values.
- Multiple currencies.
- Currency conversion.
- International numerical formatting.
- Ambiguous dates.
- Multi-page tables.
- Missing table headers.
- Scanned documents.
- Corrupted documents.
- Unrecognized layouts.
- Inconsistent document totals.
- Rounding differences.

### Running Tests

Use the commands defined by the relevant OpenBooks workspace.

For Python components, where configured:

    uv run pytest
    uv run ruff check .
    uv run ruff format --check .

For JavaScript or TypeScript components, run the configured 
linting, type-checking, build, and test scripts.

Do not assume that passing a single test file is equivalent to 
passing the complete relevant validation suite.

### Gated Tests

Some tests may require:

- Docker.
- External services.
- API credentials.
- GPU hardware.
- Large datasets.
- Extended execution time.

If relevant gated tests cannot be executed, explicitly disclose 
the limitation in the pull request.

Never report an unexecuted test as passing.

---

## 14. Creating a Pull Request

### Pull Request Titles

OpenBooks uses Conventional Commits.

Format:

    type: description

Or:

    type(scope): description

Examples:

    fix(parser): preserve negative transaction amounts
    feat(schema): support multi-currency financial records
    perf(ocr): reduce document recognition latency
    fix(validation): reject inconsistent closing balances
    research(model): evaluate sparse recognition architecture
    docs: improve financial schema documentation
    test: add reconciliation regression coverage
    refactor: simplify document routing

### Supported Types

| Type | Purpose |
| --- | --- |
| `feat` | New functionality |
| `fix` | Bug fix |
| `perf` | Performance improvement |
| `research` | Research contribution |
| `docs` | Documentation |
| `refactor` | Internal restructuring |
| `test` | Testing improvement |
| `build` | Build configuration |
| `ci` | Continuous integration |
| `chore` | Maintenance |
| `revert` | Revert a previous change |

Breaking changes must be explicitly identified.

Example:

    feat(schema)!: revise transaction representation

Include a migration explanation beginning with:

    BREAKING CHANGE:

### Pull Request Description

Use the following structure:

    ## Summary

    Describe the change and its user-facing impact.

    ## Related Issue

    Fixes #NNN

    ## Problem

    Explain the original problem.

    ## Implementation

    Describe the technical approach.

    ## Financial Correctness

    Explain relevant validation and numerical integrity checks.

    ## Compatibility and Migration

    Describe compatibility impact and migration requirements.

    ## Performance

    Provide benchmark results where applicable.

    ## Validation

    List commands executed and their actual results.

    ## Security and Privacy

    Describe relevant implications.

    ## AI Assistance

    Disclose tools, review passes, and human verification.

    ## Known Limitations

    Describe unresolved limitations or unexecuted tests.

### Pull Request Scope

Keep pull requests focused.

Avoid combining unrelated:

- Formatting changes.
- Dependency upgrades.
- Architectural refactoring.
- Feature implementations.
- Research experiments.
- Documentation restructuring.

Large changes should be divided into coherent, independently 
reviewable contributions.

Do not manually modify generated changelogs unless the repository's 
release process explicitly requires it.

---

## 15. Dependency Management

Every new dependency introduces maintenance and security costs.

Before adding a dependency, evaluate:

- Necessity.
- License compatibility.
- Security history.
- Maintenance activity.
- Transitive dependencies.
- Installation size.
- Runtime overhead.
- Platform compatibility.
- Supply-chain risk.
- Available alternatives.

Prefer existing project dependencies where appropriate.

Dependency changes must include relevant lockfile updates.

Do not:

- Introduce unnecessary dependencies.
- Install unverified packages.
- Use untrusted package registries.
- Hardcode access credentials.
- Download executable code without appropriate verification.
- Introduce restrictive licenses without review.

Any dependency cooldown or emergency update policy configured in 
the repository must be respected.

---

## 16. Security and Privacy

OpenBooks processes information that may be highly sensitive.

Contributors must treat financial documents, identifiers, and 
associated metadata responsibly.

### Sensitive Information

Never commit:

- Bank statements containing personal information.
- Tax identification numbers.
- Bank account numbers.
- Payment credentials.
- API keys.
- Access tokens.
- Customer financial records.
- Private datasets.
- Proprietary documents without authorization.

Use synthetic, anonymized, or explicitly authorized test data.

### Security Requirements

Applicable contributions should consider:

- Input validation.
- Malicious document handling.
- Path traversal.
- Command injection.
- Prompt injection.
- Arbitrary code execution.
- Unauthorized file access.
- Resource exhaustion.
- Tenant isolation.
- Authentication.
- Authorization.
- Data retention.
- Secure logging.

Treat external financial documents and model-generated content 
as untrusted input.

Never execute instructions found inside financial documents 
without appropriate authorization and isolation.

### Reporting Vulnerabilities

Do not publicly disclose exploitable security vulnerabilities 
through ordinary GitHub issues.

Follow the instructions in `SECURITY.md` or use the repository's 
configured private vulnerability reporting channel.

Include:

- Vulnerability description.
- Affected components.
- Reproduction steps.
- Potential impact.
- Suggested mitigation.

Allow maintainers reasonable time to investigate and remediate 
the issue before public disclosure.

---

## 17. Documentation

Documentation is a first-class contribution.

Public features should include appropriate:

- Usage instructions.
- API references.
- Input and output examples.
- Configuration options.
- Error behavior.
- Compatibility requirements.
- Security considerations.
- Performance limitations.

Financial examples should use realistic but synthetic data.

Do not document experimental functionality as stable.

Distinguish between:

- Experimental.
- Preview.
- Stable.
- Deprecated.

Code examples should be verified wherever practical.

---

## 18. Review Process

Contributions are reviewed for:

1. Alignment with project objectives.
2. Functional correctness.
3. Financial integrity.
4. Architectural quality.
5. Security and privacy.
6. Performance.
7. Test coverage.
8. Maintainability.
9. Compatibility.
10. Documentation.

Maintainers may request changes, additional tests, benchmarks, 
or architectural revisions.

Approval is not guaranteed simply because a pull request passes CI.

### Review Etiquette

Feedback should focus on the implementation rather than the 
individual contributor.

When reviewing another contributor's pull request, provide 
constructive technical comments.

Unless requested by maintainers, community contributors should 
leave feedback as comments rather than formal approval or 
requests for changes.

### Inactive Pull Requests

Non-draft pull requests that remain inactive for 60 days may 
be closed.

Contributors are welcome to reopen them when they are ready 
to resume development.

Closure due to inactivity is not a judgment of contribution quality.

---

## 19. Becoming a Qualified Contributor

Qualified contributor status is earned through sustained, 
high-quality participation.

Maintainers may consider contributors who demonstrate:

- Consistent engineering quality.
- Strong understanding of OpenBooks architecture.
- Responsible financial data handling.
- Reproducible research practices.
- Constructive code review.
- Reliable communication.
- Ownership of previously contributed functionality.
- Respect for project governance.

As a general guideline, contributors should demonstrate several 
months of meaningful participation and a strong record of 
accepted and merged contributions.

A merge rate of approximately 75% or higher may be considered 
alongside contribution quality, complexity, and responsiveness.

Qualified status is granted at maintainer discretion.

Maintainers may revoke qualified status where project standards 
or community expectations are no longer met.

---

## 20. Contribution Licensing

By submitting a contribution, you represent that you have the 
necessary rights to submit the work.

Contributions are provided under the repository's applicable 
license unless otherwise agreed in writing.

Do not submit:

- Proprietary third-party code without authorization.
- Code under incompatible licenses.
- Restricted model weights.
- Unauthorized financial datasets.
- Confidential research materials.

Disclose relevant third-party code, datasets, models, and 
research sources.

Follow any contributor agreement or Developer Certificate of 
Origin requirements established by the repository.

---

## 21. Community Standards

OpenBooks is committed to maintaining a professional, inclusive, 
and technically rigorous community.

We expect contributors to:

- Communicate respectfully.
- Provide evidence for technical claims.
- Welcome constructive criticism.
- Acknowledge mistakes.
- Give appropriate attribution.
- Respect contributor and maintainer time.
- Avoid spam and low-quality submissions.
- Protect confidential information.
- Follow the project's Code of Conduct, where provided.

Disagreement is welcome when supported by evidence and 
communicated constructively.

Harassment, discrimination, deliberate misinformation, and 
malicious contributions are not tolerated.

---

## 22. Before You Submit

Use this checklist before opening a pull request:

- [ ] The contribution references an accepted issue or qualifies
      for a documented exception.
- [ ] No duplicate pull request exists.
- [ ] The implementation follows existing architecture.
- [ ] Financial correctness has been considered.
- [ ] Relevant financial invariants are preserved.
- [ ] Source traceability is preserved where applicable.
- [ ] No financial data has been fabricated.
- [ ] Appropriate tests have been added.
- [ ] Relevant existing tests pass.
- [ ] Linting and formatting checks pass.
- [ ] Security implications have been reviewed.
- [ ] Performance claims are supported by evidence.
- [ ] Compatibility concerns are documented.
- [ ] Documentation has been updated.
- [ ] AI assistance has been disclosed.
- [ ] Unexecuted tests and limitations are documented.
- [ ] No secrets or private financial information are included.
- [ ] The pull request title follows Conventional Commits.
- [ ] The contribution is focused and independently reviewable.
- [ ] I understand and can defend every submitted line.

---

## Thank You

OpenBooks is built on the belief that the future of financial 
intelligence requires more than increasingly capable language 
models.

It requires reliable foundations, structured information, 
mathematical correctness, and systems that can be trusted 
with consequential financial decisions.

Every meaningful contribution helps build that foundation.

We look forward to building with you.

**OpenBooks**

*Built for financial intelligence. Engineered for correctness.*

A project by Lumeo.
