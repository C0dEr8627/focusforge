# FocusForge — AI Coding Agent Instructions

## Before Coding
Read all files in `/docs`.

Treat the documentation as the current source of truth.

## Agent Responsibilities
- Implement the documented architecture.
- Prefer small, testable changes.
- Explain significant architectural changes.
- Keep frontend/backend concerns separated.
- Follow existing project conventions.
- Update documentation when an implementation decision changes the architecture.

## Do Not
- Introduce new frameworks without justification.
- Replace AWS services without discussion.
- Add unnecessary dependencies.
- Hard-code credentials or secrets.
- Put AWS credentials in frontend code.
- Modify the architecture merely to make implementation easier.
- Build features outside the MVP unless explicitly requested.

## Security
- Use Cognito for identity.
- Validate authorization server-side.
- Never trust client-supplied userId.
- Keep secrets/configuration in appropriate environment or AWS configuration mechanisms.
- Do not expose Bedrock or AWS credentials directly to the browser.

## Coding Style
- Prefer readable, maintainable code over clever abstractions.
- Keep functions focused.
- Add useful error handling.
- Use structured logging for backend failures.
- Keep AI prompts versioned/documented where practical.

## Working Method
1. Inspect existing code.
2. Read relevant docs.
3. Explain the intended change briefly.
4. Implement.
5. Run tests/build/lint where available.
6. Report what changed and any remaining issues.
