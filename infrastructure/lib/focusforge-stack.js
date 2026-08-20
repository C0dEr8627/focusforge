"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.FocusForgeStack = void 0;
const path = __importStar(require("path"));
const aws_cdk_lib_1 = require("aws-cdk-lib");
const apigw = __importStar(require("aws-cdk-lib/aws-apigateway"));
const cognito = __importStar(require("aws-cdk-lib/aws-cognito"));
const dynamodb = __importStar(require("aws-cdk-lib/aws-dynamodb"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const lambda = __importStar(require("aws-cdk-lib/aws-lambda"));
const lambdaNodejs = __importStar(require("aws-cdk-lib/aws-lambda-nodejs"));
const logs = __importStar(require("aws-cdk-lib/aws-logs"));
class FocusForgeStack extends aws_cdk_lib_1.Stack {
    apiUrl;
    tableName;
    taskHandlerName;
    constructor(scope, id, props) {
        super(scope, id, props);
        const rootDir = path.resolve(__dirname, "../../");
        const backendDir = path.join(rootDir, "backend");
        // 1. DynamoDB Single-Table
        const table = new dynamodb.Table(this, "FocusForgeTable", {
            tableName: "FocusForgeTable",
            partitionKey: {
                name: "PK",
                type: dynamodb.AttributeType.STRING,
            },
            sortKey: {
                name: "SK",
                type: dynamodb.AttributeType.STRING,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            removalPolicy: aws_cdk_lib_1.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: false,
            },
        });
        // 2. Reference Existing Cognito User Pool
        const userPool = cognito.UserPool.fromUserPoolArn(this, "ExistingUserPool", props.userPoolArn);
        const authorizer = new apigw.CognitoUserPoolsAuthorizer(this, "FocusForgeCognitoAuthorizer", {
            cognitoUserPools: [userPool],
            authorizerName: "FocusForgeCognitoAuthorizer",
            identitySource: "method.request.header.Authorization",
        });
        // 3. CloudWatch Log Group for Lambda
        const taskLogGroup = new logs.LogGroup(this, "FocusForgeTaskLogGroup", {
            logGroupName: "/aws/lambda/FocusForgeTaskHandler",
            retention: logs.RetentionDays.TWO_WEEKS,
            removalPolicy: aws_cdk_lib_1.RemovalPolicy.DESTROY,
        });
        // 4. Lambda Task Handler
        const taskHandler = new lambdaNodejs.NodejsFunction(this, "FocusForgeTaskHandler", {
            functionName: "FocusForgeTaskHandler",
            projectRoot: rootDir,
            depsLockFilePath: path.join(backendDir, "package-lock.json"),
            entry: path.join(backendDir, "src/handlers/tasks.ts"),
            handler: "handler",
            runtime: lambda.Runtime.NODEJS_20_X,
            memorySize: 256,
            timeout: aws_cdk_lib_1.Duration.seconds(29),
            environment: {
                TABLE_NAME: table.tableName,
                AWS_NODEJS_CONNECTION_REUSE_ENABLED: "1",
                BEDROCK_MODEL_ID: "apac.amazon.nova-lite-v1:0",
                BEDROCK_REGION: this.region,
            },
            logGroup: taskLogGroup,
            bundling: {
                minify: true,
                sourceMap: true,
                target: "es2022",
            },
        });
        // Least-privilege IAM permissions: DynamoDB Read/Write
        table.grantReadWriteData(taskHandler);
        // Least-privilege IAM permissions: Bedrock InvokeModel
        taskHandler.addToRolePolicy(new iam.PolicyStatement({
            actions: ["bedrock:InvokeModel"],
            resources: [
                "arn:aws:bedrock:*::foundation-model/*",
                "arn:aws:bedrock:*::inference-profile/*",
                `arn:aws:bedrock:*:${this.account}:inference-profile/*`,
            ],
        }));
        // 5. API Gateway REST API
        const api = new apigw.RestApi(this, "FocusForgeApi", {
            restApiName: "FocusForgeApi",
            description: "FocusForge Serverless REST API",
            deployOptions: {
                stageName: "prod",
            },
            defaultCorsPreflightOptions: {
                allowOrigins: apigw.Cors.ALL_ORIGINS,
                allowMethods: apigw.Cors.ALL_METHODS,
                allowHeaders: [
                    "Content-Type",
                    "Authorization",
                    "X-Amz-Date",
                    "X-Api-Key",
                    "X-Amz-Security-Token",
                ],
            },
        });
        const taskIntegration = new apigw.LambdaIntegration(taskHandler);
        // /tasks
        const tasksResource = api.root.addResource("tasks");
        // POST /tasks
        tasksResource.addMethod("POST", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // GET /tasks
        tasksResource.addMethod("GET", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // /tasks/{taskId}
        const singleTaskResource = tasksResource.addResource("{taskId}");
        // GET /tasks/{taskId}
        singleTaskResource.addMethod("GET", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // PATCH /tasks/{taskId}
        singleTaskResource.addMethod("PATCH", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // DELETE /tasks/{taskId}
        singleTaskResource.addMethod("DELETE", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // POST /tasks/{taskId}/analyze
        const analyzeResource = singleTaskResource.addResource("analyze");
        analyzeResource.addMethod("POST", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // /tasks/{taskId}/sessions
        const taskSessionsResource = singleTaskResource.addResource("sessions");
        taskSessionsResource.addMethod("POST", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        taskSessionsResource.addMethod("GET", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // /sessions
        const sessionsResource = api.root.addResource("sessions");
        // GET /sessions
        sessionsResource.addMethod("GET", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // /sessions/{sessionId}
        const singleSessionResource = sessionsResource.addResource("{sessionId}");
        // GET /sessions/{sessionId}
        singleSessionResource.addMethod("GET", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // PATCH /sessions/{sessionId}
        singleSessionResource.addMethod("PATCH", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // /reports
        const reportsResource = api.root.addResource("reports");
        // /reports/daily
        const reportsDailyResource = reportsResource.addResource("daily");
        // POST /reports/daily
        reportsDailyResource.addMethod("POST", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // /reports/daily/{date}
        const reportsDailyDateResource = reportsDailyResource.addResource("{date}");
        // GET /reports/daily/{date}
        reportsDailyDateResource.addMethod("GET", taskIntegration, {
            authorizer,
            authorizationType: apigw.AuthorizationType.COGNITO,
        });
        // Outputs
        this.apiUrl = api.url;
        this.tableName = table.tableName;
        this.taskHandlerName = taskHandler.functionName;
        new aws_cdk_lib_1.CfnOutput(this, "FocusForgeApiUrl", {
            value: api.url,
            description: "FocusForge REST API URL",
            exportName: "FocusForgeApiUrl",
        });
        new aws_cdk_lib_1.CfnOutput(this, "FocusForgeTableName", {
            value: table.tableName,
            description: "DynamoDB Table Name",
            exportName: "FocusForgeTableName",
        });
        new aws_cdk_lib_1.CfnOutput(this, "FocusForgeTaskHandlerName", {
            value: taskHandler.functionName,
            description: "Lambda Task Handler Function Name",
            exportName: "FocusForgeTaskHandlerName",
        });
    }
}
exports.FocusForgeStack = FocusForgeStack;
