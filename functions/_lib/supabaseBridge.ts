import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface BridgeConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
}

export interface MintedSupabaseSession {
  access_token: string;
  refresh_token: string;
  user_id: string;
  email: string;
}

export type BridgeSessionResult =
  | {
      status: 'linked';
      alreadySynced?: boolean;
      supabaseUserId: string;
      session?: MintedSupabaseSession;
    }
  | {
      status: 'needs_legacy_verification';
      email: string;
    };

export class BridgeHttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'BridgeHttpError';
    this.status = status;
    this.code = code;
  }
}

interface LinkRow {
  amygdala_user_id: string;
  supabase_user_id: string;
  email: string;
  linked_via: 'created' | 'verified_email' | 'legacy_password';
}

function isBridgeConfigured(config: BridgeConfig): boolean {
  const validUrl =
    /^https?:\/\/.+/.test(config.supabaseUrl) && !config.supabaseUrl.includes('your-project-ref');
  const validAnon =
    config.supabaseAnonKey.trim().length > 0 &&
    !config.supabaseAnonKey.includes('your-supabase-anon-key');
  const validService =
    config.supabaseServiceRoleKey.trim().length > 0 &&
    !config.supabaseServiceRoleKey.includes('your-supabase-secret-key') &&
    !config.supabaseServiceRoleKey.includes('your-supabase-service-role-key');
  return validUrl && validAnon && validService;
}

function createAdminClient(config: BridgeConfig): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function createEphemeralAnonClient(config: BridgeConfig): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function assertMigrationError(error: { message?: string; code?: string } | null): void {
  if (!error) return;
  const msg = error.message ?? '';
  if (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /amygdala_user_links|find_supabase_user_by_email|schema cache|does not exist/i.test(msg)
  ) {
    throw new BridgeHttpError(
      503,
      'MIGRATION_REQUIRED',
      'Database identity-link migration is missing. Run supabase/migrations/202612200001_amygdala_user_links.sql in your Supabase SQL Editor.',
    );
  }
  throw new BridgeHttpError(500, 'BRIDGE_QUERY_FAILED', msg || 'Supabase bridge query failed.');
}

async function mintSupabaseSessionForEmail(
  admin: SupabaseClient,
  anon: SupabaseClient,
  email: string,
): Promise<MintedSupabaseSession> {
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });

  if (linkError || !linkData?.properties?.hashed_token) {
    throw new BridgeHttpError(
      500,
      'SESSION_MINT_FAILED',
      linkError?.message ?? 'Could not mint Supabase session for linked user.',
    );
  }

  const { data: otpData, error: otpError } = await anon.auth.verifyOtp({
    token_hash: linkData.properties.hashed_token,
    type: 'magiclink',
  });

  if (otpError || !otpData.session || !otpData.user) {
    throw new BridgeHttpError(
      500,
      'SESSION_VERIFY_FAILED',
      otpError?.message ?? 'Could not verify minted Supabase session.',
    );
  }

  return {
    access_token: otpData.session.access_token,
    refresh_token: otpData.session.refresh_token,
    user_id: otpData.user.id,
    email: otpData.user.email ?? email,
  };
}

/**
 * Resolves or provisions a linked Supabase Auth session for a verified Amygdala user.
 * Preserves existing users' books/highlights/storage paths cleanly without exposing service_role.
 */
export async function bridgeAmygdalaToSupabase(params: {
  config: BridgeConfig;
  amygdalaUserId: string;
  email: string;
  name?: string;
  emailVerified: boolean;
  currentSupabaseUserId?: string | null;
}): Promise<BridgeSessionResult> {
  if (!isBridgeConfigured(params.config)) {
    throw new BridgeHttpError(
      503,
      'BRIDGE_NOT_CONFIGURED',
      'Server library bridge requires SUPABASE_SECRET_KEY (sb_secret_...) or legacy SUPABASE_SERVICE_ROLE_KEY in .env locally and in Cloudflare Pages Environment Variables.',
    );
  }

  const admin = createAdminClient(params.config);
  const anon = createEphemeralAnonClient(params.config);

  const { data: existingLink, error: linkSelectError } = await admin
    .from('amygdala_user_links')
    .select('amygdala_user_id, supabase_user_id, email, linked_via')
    .eq('amygdala_user_id', params.amygdalaUserId)
    .maybeSingle<LinkRow>();

  assertMigrationError(linkSelectError);

  if (existingLink) {
    if (
      params.currentSupabaseUserId &&
      params.currentSupabaseUserId === existingLink.supabase_user_id
    ) {
      return {
        status: 'linked',
        alreadySynced: true,
        supabaseUserId: existingLink.supabase_user_id,
      };
    }

    let linkEmail = existingLink.email?.trim() ?? '';
    if (!linkEmail) {
      const { data: sbUserRes, error: sbUserErr } = await admin.auth.admin.getUserById(
        existingLink.supabase_user_id,
      );
      if (sbUserErr || !sbUserRes.user?.email) {
        throw new BridgeHttpError(
          500,
          'LINKED_USER_MISSING',
          sbUserErr?.message ?? 'Linked Supabase account could not be loaded.',
        );
      }
      linkEmail = sbUserRes.user.email;
    }

    const session = await mintSupabaseSessionForEmail(admin, anon, linkEmail);
    return {
      status: 'linked',
      supabaseUserId: session.user_id,
      session,
    };
  }

  const { data: foundUsers, error: rpcError } = await admin.rpc('find_supabase_user_by_email', {
    target_email: params.email,
  });
  assertMigrationError(rpcError);

  const matchedUser = Array.isArray(foundUsers)
    ? (foundUsers[0] as { id: string; email: string } | undefined)
    : undefined;

  if (matchedUser) {
    if (!params.emailVerified) {
      return {
        status: 'needs_legacy_verification',
        email: matchedUser.email,
      };
    }

    const { error: insertLinkError } = await admin.from('amygdala_user_links').upsert(
      {
        amygdala_user_id: params.amygdalaUserId,
        supabase_user_id: matchedUser.id,
        email: matchedUser.email,
        linked_via: 'verified_email',
      },
      { onConflict: 'amygdala_user_id' },
    );
    assertMigrationError(insertLinkError);

    if (params.currentSupabaseUserId && params.currentSupabaseUserId === matchedUser.id) {
      return {
        status: 'linked',
        alreadySynced: true,
        supabaseUserId: matchedUser.id,
      };
    }

    const session = await mintSupabaseSessionForEmail(admin, anon, matchedUser.email);
    return {
      status: 'linked',
      supabaseUserId: session.user_id,
      session,
    };
  }

  // Brand-new reader: provision a matching Supabase user and record 1:1 link.
  const { data: createdUserRes, error: createUserError } = await admin.auth.admin.createUser({
    email: params.email,
    email_confirm: true,
    user_metadata: {
      name: params.name ?? '',
      amygdala_user_id: params.amygdalaUserId,
    },
  });

  if (createUserError || !createdUserRes.user?.email) {
    throw new BridgeHttpError(
      500,
      'PROVISION_USER_FAILED',
      createUserError?.message ?? 'Could not provision library storage account.',
    );
  }

  const { error: insertCreatedLinkError } = await admin.from('amygdala_user_links').upsert(
    {
      amygdala_user_id: params.amygdalaUserId,
      supabase_user_id: createdUserRes.user.id,
      email: createdUserRes.user.email,
      linked_via: 'created',
    },
    { onConflict: 'amygdala_user_id' },
  );
  assertMigrationError(insertCreatedLinkError);

  const session = await mintSupabaseSessionForEmail(admin, anon, createdUserRes.user.email);
  return {
    status: 'linked',
    supabaseUserId: session.user_id,
    session,
  };
}

/**
 * Verifies a user's existing legacy Dogear password against Supabase Auth before linking
 * an unverified Amygdala email/password signup to pre-existing Supabase books.
 */
export async function linkLegacySupabaseAccount(params: {
  config: BridgeConfig;
  amygdalaUserId: string;
  amygdalaEmail: string;
  legacyPassword: string;
}): Promise<MintedSupabaseSession> {
  if (!isBridgeConfigured(params.config)) {
    throw new BridgeHttpError(
      503,
      'BRIDGE_NOT_CONFIGURED',
      'Server library bridge requires SUPABASE_SECRET_KEY (sb_secret_...) or legacy SUPABASE_SERVICE_ROLE_KEY in .env locally and in Cloudflare Pages Environment Variables.',
    );
  }

  const admin = createAdminClient(params.config);
  const anon = createEphemeralAnonClient(params.config);

  const { data: foundUsers, error: rpcError } = await admin.rpc('find_supabase_user_by_email', {
    target_email: params.amygdalaEmail,
  });
  assertMigrationError(rpcError);

  const matchedUser = Array.isArray(foundUsers)
    ? (foundUsers[0] as { id: string; email: string } | undefined)
    : undefined;

  if (!matchedUser) {
    throw new BridgeHttpError(
      404,
      'LEGACY_ACCOUNT_NOT_FOUND',
      'No previous Dogear library was found for this email address.',
    );
  }

  const { data: signInData, error: signInError } = await anon.auth.signInWithPassword({
    email: matchedUser.email,
    password: params.legacyPassword,
  });

  if (signInError || !signInData.session || !signInData.user) {
    throw new BridgeHttpError(
      401,
      'INVALID_LEGACY_PASSWORD',
      'Incorrect previous Dogear password. Please try again, or sign in with Google if your Gmail is verified.',
    );
  }

  const { error: upsertError } = await admin.from('amygdala_user_links').upsert(
    {
      amygdala_user_id: params.amygdalaUserId,
      supabase_user_id: signInData.user.id,
      email: matchedUser.email,
      linked_via: 'legacy_password',
    },
    { onConflict: 'amygdala_user_id' },
  );
  assertMigrationError(upsertError);

  return {
    access_token: signInData.session.access_token,
    refresh_token: signInData.session.refresh_token,
    user_id: signInData.user.id,
    email: matchedUser.email,
  };
}

/**
 * Deletes a user's Supabase books bucket objects and auth record when their Amygdala account is deleted.
 */
export async function deleteLinkedSupabaseUser(params: {
  config: BridgeConfig;
  amygdalaUserId: string;
}): Promise<void> {
  if (!isBridgeConfigured(params.config)) {
    return;
  }

  const admin = createAdminClient(params.config);
  const { data: link } = await admin
    .from('amygdala_user_links')
    .select('supabase_user_id')
    .eq('amygdala_user_id', params.amygdalaUserId)
    .maybeSingle<{ supabase_user_id: string }>();

  if (!link?.supabase_user_id) {
    return;
  }

  const { data: books } = await admin
    .from('books')
    .select('storage_path')
    .eq('user_id', link.supabase_user_id);

  const paths = (books ?? [])
    .map((row) => (row as { storage_path?: string }).storage_path)
    .filter((p): p is string => typeof p === 'string' && p.length > 0);

  if (paths.length > 0) {
    await admin.storage.from('books').remove(paths);
  }

  await admin.auth.admin.deleteUser(link.supabase_user_id);
}
