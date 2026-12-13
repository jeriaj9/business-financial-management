import { beforeEach, describe, expect, it, vi } from "vitest";
import { friendlyError } from "@/lib/errors";

const authMocks = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  setSession: vi.fn(),
  verifyOtp: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  updateUser: vi.fn(),
}));

const supabaseState = vi.hoisted(() => ({
  storedSession: null as { access_token?: string } | null,
  initialRecoveryUrlState: {
    isRecovery: false,
    accessToken: null as string | null,
    refreshToken: null as string | null,
    tokenHash: null as string | null,
    code: null as string | null,
    errorDescription: null as string | null,
  },
}));

vi.mock("@/lib/supabase", () => ({
  supabaseAuth: authMocks,
  readStoredSession: () => supabaseState.storedSession,
  initialRecoveryUrlState: supabaseState.initialRecoveryUrlState,
  clearInitialRecoveryTokens: () => {
    supabaseState.initialRecoveryUrlState.accessToken = null;
    supabaseState.initialRecoveryUrlState.refreshToken = null;
    supabaseState.initialRecoveryUrlState.tokenHash = null;
    supabaseState.initialRecoveryUrlState.code = null;
    supabaseState.initialRecoveryUrlState.errorDescription = null;
    supabaseState.initialRecoveryUrlState.isRecovery = false;
  },
}));

import {
  buildResetRedirectUrl,
  establishRecoverySession,
  parseRecoveryCallbackParams,
  requestPasswordReset,
  updateUserPassword,
  validatePasswordReset,
} from "@/lib/auth/passwordRecovery";

describe("passwordRecovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    supabaseState.storedSession = null;
    supabaseState.initialRecoveryUrlState.isRecovery = false;
    supabaseState.initialRecoveryUrlState.accessToken = null;
    supabaseState.initialRecoveryUrlState.refreshToken = null;
    supabaseState.initialRecoveryUrlState.tokenHash = null;
    supabaseState.initialRecoveryUrlState.code = null;
    supabaseState.initialRecoveryUrlState.errorDescription = null;
  });

  it("builds the /restablecer redirect URL without double slashes", () => {
    expect(buildResetRedirectUrl("https://app.rinde.do/")).toBe("https://app.rinde.do/restablecer");
    expect(buildResetRedirectUrl("http://localhost:3000")).toBe("http://localhost:3000/restablecer");
  });

  it("parses implicit, error, token_hash, and PKCE recovery callback parameters", () => {
    expect(
      parseRecoveryCallbackParams("", "#access_token=abc&refresh_token=def&type=recovery")
    ).toEqual({
      error: null,
      errorCode: null,
      errorDescription: null,
      tokenHash: null,
      code: null,
      isRecoveryType: true,
    });

    expect(
      parseRecoveryCallbackParams(
        "",
        "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"
      )
    ).toEqual({
      error: "access_denied",
      errorCode: "otp_expired",
      errorDescription: "Email link is invalid or has expired",
      tokenHash: null,
      code: null,
      isRecoveryType: false,
    });

    expect(parseRecoveryCallbackParams("?token_hash=th_123&type=recovery", "")).toEqual({
      error: null,
      errorCode: null,
      errorDescription: null,
      tokenHash: "th_123",
      code: null,
      isRecoveryType: true,
    });

    expect(parseRecoveryCallbackParams("?code=pkce_code_123", "")).toEqual({
      error: null,
      errorCode: null,
      errorDescription: null,
      tokenHash: null,
      code: "pkce_code_123",
      isRecoveryType: false,
    });
  });

  it("validates password length and confirmation match", () => {
    expect(validatePasswordReset("1234567", "1234567")).toContain("al menos 8 caracteres");
    expect(validatePasswordReset("12345678", "87654321")).toBe("Las contraseñas no coinciden.");
    expect(validatePasswordReset("claveSegura1", "claveSegura1")).toBeNull();
  });

  it("calls supabaseAuth.resetPasswordForEmail with trimmed email and /restablecer redirectTo", async () => {
    authMocks.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });

    await requestPasswordReset("  usuario@empresa.com ", "https://rinde.do");
    expect(authMocks.resetPasswordForEmail).toHaveBeenCalledWith("usuario@empresa.com", {
      redirectTo: "https://rinde.do/restablecer",
    });

    await expect(requestPasswordReset("invalido", "https://rinde.do")).rejects.toThrow(
      "Ingresa un correo electrónico válido."
    );
  });

  it("establishes recovery sessions via setSession, verifyOtp, or exchangeCodeForSession", async () => {
    authMocks.setSession.mockResolvedValue({ data: {}, error: null });
    authMocks.verifyOtp.mockResolvedValue({ data: {}, error: null });
    authMocks.exchangeCodeForSession.mockResolvedValue({ data: {}, error: null });

    await establishRecoverySession({ accessToken: "tok_new", refreshToken: "ref_new" });
    expect(authMocks.setSession).toHaveBeenCalledWith({
      access_token: "tok_new",
      refresh_token: "ref_new",
    });

    supabaseState.storedSession = { access_token: "tok_same" };
    await establishRecoverySession({ accessToken: "tok_same", refreshToken: "ref_same" });
    expect(authMocks.setSession).toHaveBeenCalledTimes(1);

    await establishRecoverySession({ tokenHash: "hash_1" });
    expect(authMocks.verifyOtp).toHaveBeenCalledWith({
      token_hash: "hash_1",
      type: "recovery",
    });

    await establishRecoverySession({ code: "code_1" });
    expect(authMocks.exchangeCodeForSession).toHaveBeenCalledWith("code_1");
  });

  it("updates user password via supabaseAuth.updateUser and clears captured recovery state", async () => {
    supabaseState.initialRecoveryUrlState.isRecovery = true;
    supabaseState.initialRecoveryUrlState.accessToken = "tok_url";
    authMocks.updateUser.mockResolvedValueOnce({
      data: { user: { id: "user-1", email: "ana@empresa.com" } },
      error: null,
    });

    await expect(updateUserPassword("NuevaClave123")).resolves.toEqual({
      id: "user-1",
      email: "ana@empresa.com",
    });
    expect(authMocks.updateUser).toHaveBeenCalledWith({ password: "NuevaClave123" });
    expect(supabaseState.initialRecoveryUrlState.isRecovery).toBe(false);
    expect(supabaseState.initialRecoveryUrlState.accessToken).toBeNull();

    authMocks.updateUser.mockResolvedValueOnce({
      data: { user: null },
      error: new Error("New password should be different from the old password"),
    });
    await expect(updateUserPassword("MismaClave123")).rejects.toThrow(
      "New password should be different from the old password"
    );
  });

  it("falls back to direct GoTrue REST PUT /auth/v1/user if processLock times out", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    supabaseState.storedSession = { access_token: "stored_jwt" };

    const lockError = Object.assign(new Error("Acquiring process lock with name \"lock\" timed out"), {
      isAcquireTimeout: true,
    });
    authMocks.updateUser.mockResolvedValueOnce({ data: { user: null }, error: lockError });

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "user-2", email: "luis@empresa.com" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(updateUserPassword("ClaveNueva456")).resolves.toEqual({
      id: "user-2",
      email: "luis@empresa.com",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.supabase.co/auth/v1/user",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ password: "ClaveNueva456" }),
      })
    );
  });

  it("maps Supabase password recovery errors to friendly Spanish messages", () => {
    expect(friendlyError(new Error("New password should be different from the old password"))).toBe(
      "La nueva contraseña debe ser distinta a la anterior."
    );
    expect(friendlyError(new Error("Password update requires reauthentication"))).toBe(
      "Por seguridad, solicita un nuevo enlace de recuperación para cambiar tu contraseña."
    );
    expect(friendlyError(new Error("weak_password"))).toBe(
      "Elige una contraseña más segura (combina letras y números)."
    );
    expect(friendlyError(new Error("LockAcquireTimeoutError"))).toBe(
      "La sesión tardó demasiado en responder. Recarga la página e inténtalo de nuevo."
    );
    expect(friendlyError(new Error("otp_expired"))).toBe(
      "Este enlace de recuperación no es válido o expiró. Solicita uno nuevo."
    );
    expect(friendlyError(new Error("Auth session missing"))).toBe(
      "Tu sesión de recuperación expiró. Solicita un nuevo enlace."
    );
  });
});
