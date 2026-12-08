import { beforeEach, describe, expect, it, vi } from "vitest";
import { friendlyError } from "@/lib/errors";

const authMocks = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  verifyOtp: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabaseAuth: authMocks,
}));

import {
  buildResetRedirectUrl,
  parseRecoveryCallbackParams,
  requestPasswordReset,
  updateUserPassword,
  validatePasswordReset,
  verifyRecoveryToken,
} from "@/lib/auth/passwordRecovery";

describe("passwordRecovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it("verifies recovery tokens via verifyOtp or exchangeCodeForSession", async () => {
    authMocks.verifyOtp.mockResolvedValue({ data: {}, error: null });
    authMocks.exchangeCodeForSession.mockResolvedValue({ data: {}, error: null });

    await verifyRecoveryToken({ tokenHash: "hash_1" });
    expect(authMocks.verifyOtp).toHaveBeenCalledWith({
      token_hash: "hash_1",
      type: "recovery",
    });

    await verifyRecoveryToken({ code: "code_1" });
    expect(authMocks.exchangeCodeForSession).toHaveBeenCalledWith("code_1");
  });

  it("updates user password via supabaseAuth.updateUser and propagates errors", async () => {
    authMocks.updateUser.mockResolvedValueOnce({
      data: { user: { id: "user-1", email: "ana@empresa.com" } },
      error: null,
    });

    await expect(updateUserPassword("NuevaClave123")).resolves.toEqual({
      id: "user-1",
      email: "ana@empresa.com",
    });
    expect(authMocks.updateUser).toHaveBeenCalledWith({ password: "NuevaClave123" });

    authMocks.updateUser.mockResolvedValueOnce({
      data: { user: null },
      error: new Error("New password should be different from the old password"),
    });
    await expect(updateUserPassword("MismaClave123")).rejects.toThrow(
      "New password should be different from the old password"
    );
  });

  it("maps Supabase password recovery errors to friendly Spanish messages", () => {
    expect(friendlyError(new Error("New password should be different from the old password"))).toBe(
      "La nueva contraseña debe ser distinta a la anterior."
    );
    expect(friendlyError(new Error("otp_expired"))).toBe(
      "Este enlace de recuperación no es válido o expiró. Solicita uno nuevo."
    );
    expect(friendlyError(new Error("Auth session missing"))).toBe(
      "Tu sesión de recuperación expiró. Solicita un nuevo enlace."
    );
  });
});
