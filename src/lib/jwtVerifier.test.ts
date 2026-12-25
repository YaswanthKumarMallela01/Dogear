// @vitest-environment node
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  buildAmygdalaJwksUrl,
  DEFAULT_AMYGDALA_AUDIENCE,
  verifyAmygdalaAccessToken,
} from '../../functions/_lib/jwtVerifier';

describe('jwtVerifier', () => {
  const baseUrl = 'https://jwks-test.amygdala.local';
  let privateKey: CryptoKey;
  let publicJwk: Record<string, unknown>;

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    privateKey = pair.privateKey;
    publicJwk = {
      ...(await exportJWK(pair.publicKey)),
      kid: 'rfc7638-rotated-kid-2026',
      use: 'sig',
      alg: 'RS256',
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses root /.well-known/jwks.json endpoint without /v1/auth prefix', () => {
    expect(buildAmygdalaJwksUrl('https://amygdala-api-37nt.onrender.com/')).toBe(
      'https://amygdala-api-37nt.onrender.com/.well-known/jwks.json',
    );
  });

  it('accepts a valid RS256 at+jwt token with dynamic kid, issuer amygdala, and matching audience', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        expect(input.toString()).toBe(`${baseUrl}/.well-known/jwks.json`);
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    const token = await new SignJWT({ email: 'reader@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'rfc7638-rotated-kid-2026', typ: 'at+jwt' })
      .setSubject('user_1')
      .setIssuer('amygdala')
      .setAudience(DEFAULT_AMYGDALA_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(privateKey);

    const claims = await verifyAmygdalaAccessToken(token, baseUrl, DEFAULT_AMYGDALA_AUDIENCE);
    expect(claims.sub).toBe('user_1');
    expect(claims.email).toBe('reader@example.com');
  });

  it('rejects pre-upgrade tokens missing typ=at+jwt or matching audience', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    const missingTyp = await new SignJWT({ email: 'reader@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'rfc7638-rotated-kid-2026', typ: 'JWT' })
      .setSubject('user_1')
      .setIssuer('amygdala')
      .setAudience(DEFAULT_AMYGDALA_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(privateKey);

    await expect(
      verifyAmygdalaAccessToken(missingTyp, baseUrl, DEFAULT_AMYGDALA_AUDIENCE),
    ).rejects.toThrow();

    const wrongAudience = await new SignJWT({ email: 'reader@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'rfc7638-rotated-kid-2026', typ: 'at+jwt' })
      .setSubject('user_1')
      .setIssuer('amygdala')
      .setAudience('wrong-project-id')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(privateKey);

    await expect(
      verifyAmygdalaAccessToken(wrongAudience, baseUrl, DEFAULT_AMYGDALA_AUDIENCE),
    ).rejects.toThrow();

    const missingAud = await new SignJWT({ email: 'reader@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'rfc7638-rotated-kid-2026', typ: 'at+jwt' })
      .setSubject('user_1')
      .setIssuer('amygdala')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(privateKey);

    await expect(
      verifyAmygdalaAccessToken(missingAud, baseUrl, DEFAULT_AMYGDALA_AUDIENCE),
    ).rejects.toThrow();
  });
});
