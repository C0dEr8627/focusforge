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
frontend/         React, Vite, TypeScript, and Tailwind application
infrastructure/   AWS infrastructure placeholder
```

## Local Setup

Change into the frontend app:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Create a local environment file:

```bash
cp .env.example .env.local
```

Set these non-secret Cognito values in `.env.local`:

```text
VITE_AWS_REGION=us-east-1
VITE_COGNITO_USER_POOL_ID=your-user-pool-id
VITE_COGNITO_USER_POOL_CLIENT_ID=your-public-app-client-id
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

The frontend now integrates Amazon Cognito authentication only. It does not connect API Gateway, Lambda, DynamoDB, Bedrock, AppSync, S3, Amplify hosting, or CloudFront yet. Those integrations should be added incrementally after authentication is stable.
