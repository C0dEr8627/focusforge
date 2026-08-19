# FocusForge — Codex Instructions

## Project

FocusForge is an AI-powered productivity application.

Read `/docs/00-project-context.md` before making product decisions.

## Source of Truth

The `/docs` directory contains the project's requirements,
architecture, UX, security, database and deployment specifications.

Do not contradict documented requirements without explicitly
identifying the conflict.

## Development Principles

- Build incrementally.
- Prefer simple solutions.
- Do not introduce unnecessary dependencies.
- Keep frontend, backend and infrastructure concerns separated.
- Validate data at system boundaries.
- Never expose AWS credentials or secrets.
- Never trust userId supplied by the frontend.
- Use Cognito identity for authorization.
- Keep deterministic calculations in application code.
- Use Amazon Bedrock for AI reasoning/interpretation.

## AWS

The planned architecture uses:

- AWS Amplify
- CloudFront
- Cognito
- API Gateway
- Lambda
- DynamoDB
- Bedrock
- AppSync
- S3
- CloudWatch

Do not force a service into the application merely to increase
service count. Each service must have a meaningful responsibility.

## Coding

- Use TypeScript where practical.
- Keep functions small and focused.
- Prefer reusable components.
- Validate external/API input.
- Handle loading, error and empty states.
- Write tests for important business logic.

## Workflow

For significant changes:

1. Inspect existing code.
2. Explain the implementation plan.
3. Implement one coherent feature.
4. Run relevant tests/build checks.
5. Report what changed and any remaining issues.

Do not rewrite unrelated code.

## Important

When requirements are ambiguous, stop and explain the ambiguity
before making a major architectural decision.