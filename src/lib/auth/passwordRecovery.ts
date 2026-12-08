import { supabaseAuth } from "@/lib/supabase";

export const PASSWORD_MIN_LENGTH = 8;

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

export async function verifyRecoveryToken(params: {
  tokenHash?: string | null;
  code?: string | null;
}): Promise<void> {
  if (params.tokenHash) {
    const { error } = await supabaseAuth.verifyOtp({
      token_hash: params.tokenHash,
      type: "recovery",
    });
    if (error) throw error;
    return;
  }

  if (params.code) {
    const { error } = await supabaseAuth.exchangeCodeForSession(params.code);
    if (error) throw error;
  }
}

export async function updateUserPassword(newPassword: string): Promise<{ id: string; email?: string }> {
  const { data, error } = await supabaseAuth.updateUser({ password: newPassword });
  if (error || !data.user) {
    throw error ?? new Error("No pudimos actualizar tu contraseña.");
  }
  return { id: data.user.id, email: data.user.email };
}
