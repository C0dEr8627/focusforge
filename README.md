# FocusForge

FocusForge is an AI-powered productivity application that turns raw tasks into an adaptive daily plan, guides focused work sessions, records outcomes, and learns from observed work patterns.

This repository currently contains the local project foundation only. AWS services are intentionally not connected yet.

## Stack

- React
- TypeScript
- Vite
- Tailwind CSS
- React Router

Planned AWS architecture is documented in [docs](C:/Users/UMAR/OneDrive/Desktop/focusforge/docs).

## Project Structure

```text
backend/          Serverless backend placeholder
docs/             Product, architecture, data, AI, and UX source of truth
infrastructure/   AWS infrastructure placeholder
src/              React frontend
```

## Local Setup

Install dependencies:

```bash
npm install
```

Start the local dev server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

## Current Routes

- `/auth` - authentication placeholder
- `/dashboard` - dashboard and task intake placeholder
- `/focus` - Focus Chamber placeholder
- `/report` - Slag Report placeholder

## MVP Boundary

The scaffold does not connect Cognito, API Gateway, Lambda, DynamoDB, Bedrock, AppSync, S3, Amplify, or CloudFront yet. Those integrations should be added incrementally after the local foundation is stable.
