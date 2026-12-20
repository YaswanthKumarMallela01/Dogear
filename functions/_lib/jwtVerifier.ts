import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

export interface VerifiedAmygdalaClaims extends JWTPayload {
  sub: string;
  email: string;
  name?: string;
  mfa_verified?: boolean;
  iss: string;
}

const jwksCacheByUrl = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getCachedJwks(baseUrl: string): ReturnType<typeof createRemoteJWKSet> {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const jwksUrl = `${normalizedBase}/v1/auth/.well-known/jwks.json`;
  const existing = jwksCacheByUrl.get(jwksUrl);
  if (existing) {
    return existing;
  }

  const remoteJwks = createRemoteJWKSet(new URL(jwksUrl), {
    cacheMaxAge: 600_000,
    cooldownDuration: 30_000,
  });
  jwksCacheByUrl.set(jwksUrl, remoteJwks);
  return remoteJwks;
}

/**
 * Verifies an Amygdala RS256 access token locally using cached JWKS keys.
 */
export async function verifyAmygdalaAccessToken(
  token: string,
  baseUrl: string,
): Promise<VerifiedAmygdalaClaims> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new Error('Missing access token.');
  }

  const jwks = getCachedJwks(baseUrl);
  const { payload } = await jwtVerify(trimmed, jwks, {
    issuer: 'amygdala',
    algorithms: ['RS256'],
  });

  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    throw new Error('Token missing subject claim.');
  }
  if (typeof payload.email !== 'string' || !payload.email.trim()) {
    throw new Error('Token missing email claim.');
  }

  return payload as VerifiedAmygdalaClaims;
}

/**
 * Extracts a Bearer token from an Authorization header if present.
 */
export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}
