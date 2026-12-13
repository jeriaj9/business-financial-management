import {
  clearInitialRecoveryTokens,
  initialRecoveryUrlState,
  readStoredSession,
  supabaseAuth,
} from "@/lib/supabase";

export const PASSWORD_MIN_LENGTH = 8;
const AUTH_REST_TIMEOUT_MS = 15_000;

export function buildResetRedirectUrl(origin: string): string {
  return `${origin.replace(/\/+$/, "")}/restablecer`;
}

export interface RecoveryCallbackParams {
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
  tokenHash: string | null;
  code: string | null;
  isRecoveryType: boolean;
}

export function parseRecoveryCallbackParams(search: string, hash: string): RecoveryCallbackParams {
  const searchParams = new URLSearchParams(search.replace(/^\?/, ""));
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
  const type = searchParams.get("type") ?? hashParams.get("type");
  const rawTokenHash = searchParams.get("token_hash") ?? hashParams.get("token_hash");

  return {
    error: hashParams.get("error") ?? searchParams.get("error"),
    errorCode: hashParams.get("error_code") ?? searchParams.get("error_code"),
    errorDescription: hashParams.get("error_description") ?? searchParams.get("error_description"),
    tokenHash: rawTokenHash && (type === "recovery" || !type) ? rawTokenHash : null,
    code: searchParams.get("code"),
    isRecoveryType: type === "recovery",
  };
}

export function validatePasswordReset(password: string, confirmPassword: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }
  if (password !== confirmPassword) {
    return "Las contraseñas no coinciden.";
  }
  return null;
}

export async function requestPasswordReset(email: string, redirectOrigin?: string): Promise<void> {
  const trimmed = email.trim();
  if (!trimmed || !trimmed.includes("@")) {
    throw new Error("Ingresa un correo electrónico válido.");
  }
  const origin = redirectOrigin ?? (typeof window !== "undefined" ? window.location.origin : "");
  const { error } = await supabaseAuth.resetPasswordForEmail(trimmed, {
    redirectTo: buildResetRedirectUrl(origin),
  });
  if (error) throw error;
}

export async function establishRecoverySession(params: {
  accessToken?: string | null;
  refreshToken?: string | null;
  tokenHash?: string | null;
  code?: string | null;
}): Promise<void> {
  if (params.accessToken && params.refreshToken) {
    const stored = readStoredSession();
    if (stored?.access_token !== params.accessToken) {
      const { error } = await supabaseAuth.setSession({
        access_token: params.accessToken,
        refresh_token: params.refreshToken,
      });
      if (error) throw error;
    }
    initialRecoveryUrlState.accessToken = null;
    initialRecoveryUrlState.refreshToken = null;
    return;
  }

  if (params.tokenHash) {
    const { error } = await supabaseAuth.verifyOtp({
      token_hash: params.tokenHash,
      type: "recovery",
    });
    if (error) throw error;
    initialRecoveryUrlState.tokenHash = null;
    return;
  }

  if (params.code) {
    const { error } = await supabaseAuth.exchangeCodeForSession(params.code);
    if (error) throw error;
    initialRecoveryUrlState.code = null;
  }
}

export const verifyRecoveryToken = establishRecoverySession;

function isLockTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { isAcquireTimeout?: boolean; message?: string };
  return (
    Boolean(err.isAcquireTimeout) ||
    /Acquiring process lock|LockAcquireTimeoutError|timed out/i.test(err.message ?? "")
  );
}

async function updatePasswordViaRest(newPassword: string): Promise<{ id: string; email?: string }> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  const token = initialRecoveryUrlState.accessToken ?? readStoredSession()?.access_token;
  if (!supabaseUrl || !token) {
    throw new Error("Auth session missing");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_REST_TIMEOUT_MS);
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: "PUT",
      signal: controller.signal,
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: newPassword }),
    });
    const body = (await res.json().catch(() => null)) as {
      id?: string;
      email?: string;
      user?: { id?: string; email?: string };
      msg?: string;
      error_description?: string;
      message?: string;
    } | null;
    if (!res.ok) {
      throw new Error(body?.msg || body?.error_description || body?.message || `Auth ${res.status}`);
    }
    const userId = body?.user?.id ?? body?.id;
    const userEmail = body?.user?.email ?? body?.email;
    if (!userId) {
      throw new Error("No pudimos actualizar tu contraseña.");
    }
    return { id: userId, email: userEmail };
  } finally {
    clearTimeout(timer);
  }
}

export async function updateUserPassword(newPassword: string): Promise<{ id: string; email?: string }> {
  try {
    const { data, error } = await supabaseAuth.updateUser({ password: newPassword });
    if (error) {
      if (isLockTimeoutError(error)) {
        const updated = await updatePasswordViaRest(newPassword);
        clearInitialRecoveryTokens();
        return updated;
      }
      throw error;
    }
    if (!data.user) {
      throw new Error("No pudimos actualizar tu contraseña.");
    }
    clearInitialRecoveryTokens();
    return { id: data.user.id, email: data.user.email };
  } catch (err) {
    if (isLockTimeoutError(err)) {
      const updated = await updatePasswordViaRest(newPassword);
      clearInitialRecoveryTokens();
      return updated;
    }
    throw err;
  }
}
