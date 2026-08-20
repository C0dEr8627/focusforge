import { Amplify } from "aws-amplify";

const requiredEnv = {
  region: import.meta.env.VITE_AWS_REGION,
  userPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID,
  userPoolClientId: import.meta.env.VITE_COGNITO_USER_POOL_CLIENT_ID,
};

export function getMissingCognitoConfig() {
  return Object.entries(requiredEnv)
    .filter(([, value]) => !value)
    .map(([key]) => key);
}

export function configureAmplifyAuth() {
  const missingConfig = getMissingCognitoConfig();

  if (missingConfig.length > 0) {
    return {
      configured: false,
      missingConfig,
    } as const;
  }

  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: requiredEnv.userPoolId!,
        userPoolClientId: requiredEnv.userPoolClientId!,
      },
    },
  });

  return {
    configured: true,
    missingConfig: [],
  } as const;
}
