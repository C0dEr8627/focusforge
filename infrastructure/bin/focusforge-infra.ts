#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { FocusForgeStack } from "../lib/focusforge-stack";

const app = new cdk.App();

const region = process.env.CDK_DEFAULT_REGION || "ap-south-1";
const account = process.env.CDK_DEFAULT_ACCOUNT || "161086579147";
const userPoolArn =
  process.env.COGNITO_USER_POOL_ARN ||
  `arn:aws:cognito-idp:${region}:${account}:userpool/ap-south-1_l7Icx8nhX`;

new FocusForgeStack(app, "FocusForgeStack", {
  env: {
    account,
    region,
  },
  userPoolArn,
  description: "FocusForge Serverless Infrastructure: DynamoDB, Lambda, API Gateway with Cognito Authorizer",
});

app.synth();
