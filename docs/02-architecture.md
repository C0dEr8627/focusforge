# FocusForge — Architecture

## High-Level Architecture

```text
User
  |
  v
React + TypeScript
  |
  v
AWS Amplify / CloudFront
  |
  +----> Amazon Cognito
  |        Authentication
  |
  +----> API Gateway
  |        |
  |        v
  |      Lambda
  |       |   |       |  +----> Amazon Bedrock
  |       |          AI analysis/planning
  |       |
  |       +----> DynamoDB
  |                  Tasks/sessions/history
  |
  +----> AWS AppSync
           Real-time Focus Chamber state

Amazon S3
  - assets
  - exports/reports where required
```

## Request Flow
1. React sends an authenticated request.
2. Cognito provides the user identity/token.
3. API Gateway receives REST requests.
4. Lambda validates input and executes business logic.
5. Lambda reads/writes DynamoDB.
6. Lambda invokes Bedrock for AI operations.
7. AppSync handles real-time session state.
8. S3 stores files/assets where needed.
9. CloudFront delivers the deployed frontend.

## Architectural Principle
Use each AWS service for a distinct responsibility. Do not add services only to increase the service count.

## Service Roles

| Service | Responsibility |
|---|---|
| Amplify | Frontend deployment/integration |
| CloudFront | CDN/global delivery |
| Cognito | Authentication |
| API Gateway | REST API boundary |
| Lambda | Serverless business logic |
| DynamoDB | Application and user-history data |
| Bedrock | AI inference and insights |
| AppSync | Real-time GraphQL/session updates |
| S3 | Object storage |
| CloudWatch | Monitoring/logging |
