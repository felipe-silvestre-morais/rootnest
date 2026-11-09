# Rootnest architecture

Engineering documentation for Rootnest: how the system is built, what its data means, how AI drafts are made, and how to host it on AWS. Start with the system overview, then read whichever part you're about to change.

| Document | Read it to learn |
|---|---|
| [1. System architecture](01-system-architecture.md) | The parts that run and how they connect: web app, workers, PostgreSQL with row-level security, private storage, rendering, accounts, queues and configuration |
| [2. Data model](02-data-model.md) | Subjects, topics, lessons, revisions, pages, paths, planned lessons, library, My Plan and community records, and the rules the database enforces on them |
| [3. AI generation](03-ai-generation.md) | Every kind of AI request, the queue and worker, the stages of a lesson and a path, prompts, models, safety layers, spending limits, retries and the trace |
| [4. AWS deployment plan](04-aws-deployment-plan.md) | A proposed AWS set-up: ECS Fargate, RDS, S3, SES, CloudFront, the code changes it needs, the release pipeline, security, monitoring and rollout phases |

Diagrams are written in [Mermaid](https://mermaid.js.org/) and render on GitHub. To edit one, change the text in the code block; the [Mermaid live editor](https://mermaid.live/) previews it.

## Related records

- Product and feature specs: [`docs/specs/`](../specs/), starting with [Spec 03 — technical foundation](../specs/03-project-foundation.md) and [Spec 04 — relational model](../specs/04-relational-model.md)
- Operations notes: [`docs/operations/`](../operations/)
- Hosting decision: [ADR 001](../decisions/001-portable-postgres-and-deferred-hosting.md)
- Working rules for code changes: [`AGENTS.md`](../../AGENTS.md)

These pages describe the code as of November 2026. When you change how parts connect, the data model or the AI pipeline, update the matching page in the same pull request.
