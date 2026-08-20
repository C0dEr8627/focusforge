import type { APIGatewayProxyEvent } from "aws-lambda";

export function getUserIdFromEvent(event: APIGatewayProxyEvent): string | null {
  // Cognito User Pool authorizer on REST API populates claims under authorizer.claims
  const claims = event.requestContext?.authorizer?.claims;
  if (claims && typeof claims.sub === "string" && claims.sub.trim().length > 0) {
    return claims.sub.trim();
  }

  // Fallback for JWT authorizer or custom context mapping if applicable
  const jwtClaims = event.requestContext?.authorizer?.jwt?.claims;
  if (jwtClaims && typeof jwtClaims.sub === "string" && jwtClaims.sub.trim().length > 0) {
    return jwtClaims.sub.trim();
  }

  return null;
}
