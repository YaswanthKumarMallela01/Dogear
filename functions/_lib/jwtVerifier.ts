import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

export const DEFAULT_AMYGDALA_AUDIENCE = '624587f3-9286-4d57-be3a-989838fe2ce1';

export interface VerifiedAmygdalaClaims extends JWTPayload {
  sub: string;
  email: string;
  name?: string;
  mfa_verified?: boolean;
  iss: string;
  aud?: string | string[];
}

const jwksCacheByUrl = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/**
 * Builds the dynamic JWKS endpoint URL (no hardcoded kid; jose handles RFC 7638 kid lookup & rotation).
 */
export function buildAmygdalaJwksUrl(baseUrl: string): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  return `${normalizedBase}/.well-known/jwks.json`;
}

function getCachedJwks(baseUrl: string): ReturnType<typeof createRemoteJWKSet> {
  const jwksUrl = buildAmygdalaJwksUrl(baseUrl);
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
 * Verifies an Amygdala RS256 access token locally using cached dynamic JWKS keys.
 * Enforces algorithms: ['RS256'], issuer: 'amygdala', audience: projectId, and header typ === 'at+jwt'.
 */
export async function verifyAmygdalaAccessToken(
  token: string,
  baseUrl: string,
  audience: string = DEFAULT_AMYGDALA_AUDIENCE,
): Promise<VerifiedAmygdalaClaims> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new Error('Missing access token.');
  }

  const jwks = getCachedJwks(baseUrl);
  const { payload, protectedHeader } = await jwtVerify(trimmed, jwks, {
    issuer: 'amygdala',
    audience,
    algorithms: ['RS256'],
    typ: 'at+jwt',
  });

  if (protectedHeader.typ !== 'at+jwt') {
    throw new Error('Invalid access token typ header.');
  }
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
