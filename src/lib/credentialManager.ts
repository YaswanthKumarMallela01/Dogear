interface PasswordCredentialPayload {
  id: string;
  password: string;
  name?: string;
}

type PasswordCredentialConstructor = new (data: PasswordCredentialPayload) => Credential;

/**
 * Prompts Chromium-based browsers (Chrome, Edge, Brave) to save email/password via the
 * Credential Management API after SPA fetch() signup/login flows where e.preventDefault()
 * or popup verification prevents automatic form-navigation save heuristics.
 */
export async function offerBrowserPasswordSave(params: {
  email: string;
  password: string;
  name?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  const trimmedEmail = params.email.trim();
  if (!trimmedEmail || !params.password) {
    return false;
  }

  const credCtor = (window as unknown as { PasswordCredential?: PasswordCredentialConstructor })
    .PasswordCredential;
  if (!credCtor || typeof navigator.credentials?.store !== 'function') {
    return false;
  }

  try {
    const credential = new credCtor({
      id: trimmedEmail,
      password: params.password,
      ...(params.name?.trim() ? { name: params.name.trim() } : {}),
    });
    await navigator.credentials.store(credential);
    return true;
  } catch {
    return false;
  }
}
