# FocusForge — Technology Stack

## Frontend

- React
- TypeScript
- Vite
- Tailwind CSS
- React Router where required

## UI

FocusForge uses the **Forged Copper** design system.

The interface should feel like a modern productivity application inspired by:

- Dark workshops
- Forged metal
- Warm firelight
- Industrial minimalism

The UI must intentionally avoid looking like an AWS Console.

## AWS Services

- AWS Amplify
- Amazon CloudFront
- Amazon Cognito
- Amazon API Gateway
- AWS Lambda
- Amazon DynamoDB
- Amazon Bedrock
- AWS AppSync
- Amazon S3
- Amazon CloudWatch

## Backend

Preferred implementation:

- AWS Lambda
- Node.js / TypeScript

Alternative:

- Python where a specific Lambda function benefits from it

REST APIs:

- Amazon API Gateway

Real-time functionality:

- AWS AppSync + GraphQL

## Database

Amazon DynamoDB.

Used for:

- Tasks
- Focus sessions
- Daily plans
- User productivity history
- Productivity profiles
- Slag Reports

## Authentication

Amazon Cognito.

Used for:

- Registration
- Login
- Identity
- User isolation

## AI

Amazon Bedrock.

Used for:

- Task analysis
- Task classification
- Effort estimation
- Daily planning
- Productivity insights
- Slag Report generation

AI output should use structured formats wherever practical.

## Storage

Amazon S3.

Used for:

- Static assets where appropriate
- Generated exports
- Reports
- Future user-generated files

## Real-Time

AWS AppSync.

Used primarily for:

- Focus Chamber session state
- Real-time session updates

AppSync should not be used simply because it is available. Its role must remain meaningful.

## Deployment

- AWS Amplify
- Amazon CloudFront

## Monitoring

Amazon CloudWatch for:

- Lambda logs
- Errors
- Operational metrics
- Debugging

## Development

- Git
- GitHub
- AI coding agent
- AWS CLI / SDK where appropriate

## Primary Design Palette

```text
Forge Black      #171717
Iron             #292929
Molten Copper    #C76B32
Ember Gold       #E0A458
Forged Steel     #A7A9AC
Ash White        #F2EFEA
Coal Gray        #3A3A3A
Success Green    #6FA36F