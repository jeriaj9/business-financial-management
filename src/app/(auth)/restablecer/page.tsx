'use client';

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import {
  PASSWORD_MIN_LENGTH,
  establishRecoverySession,
  parseRecoveryCallbackParams,
  requestPasswordReset,
  updateUserPassword,
  validatePasswordReset,
} from "@/lib/auth/passwordRecovery";
import { initialRecoveryUrlState, readStoredSession } from "@/lib/supabase";
import { friendlyError } from "@/lib/errors";
import { homeFor, useAuth } from "@/components/auth/AuthProvider";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Callout, LoadingState } from "@/components/ui/page";
import { useToast } from "@/components/ui/toaster";
import { cn } from "@/lib/utils";

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, profile, portalAccounts, status, recoveryMode, refresh, clearRecovery } = useAuth();
  const toast = useToast();

  const tokenHash =
    (params.get("type") === "recovery" || params.has("token_hash")
      ? params.get("token_hash")
      : null) ?? initialRecoveryUrlState.tokenHash;
  const code = params.get("code") ?? initialRecoveryUrlState.code;
  const capturedAccessToken = initialRecoveryUrlState.accessToken;
  const capturedRefreshToken = initialRecoveryUrlState.refreshToken;

  const [initialCallbackError] = useState<string | null>(() => {
    const search = typeof window !== "undefined" ? window.location.search : params.toString();
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const parsed = parseRecoveryCallbackParams(search, hash);
    const rawError =
      parsed.errorDescription ??
      parsed.errorCode ??
      parsed.error ??
      initialRecoveryUrlState.errorDescription;
    return rawError ? friendlyError(new Error(rawError)) : null;
  });

  const needsExchange =
    !initialCallbackError &&
    Boolean(
      tokenHash ||
        code ||
        (capturedAccessToken &&
          capturedRefreshToken &&
          readStoredSession()?.access_token !== capturedAccessToken)
    );

  const [verifying, setVerifying] = useState<boolean>(() => needsExchange);
  const [verifyError, setVerifyError] = useState<string | null>(initialCallbackError);
  const verifiedRef = useRef(false);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [sendingResetLink, setSendingResetLink] = useState(false);
  const [resetLinkSent, setResetLinkSent] = useState(false);

  useEffect(() => {
    if (verifiedRef.current || !needsExchange) return;
    verifiedRef.current = true;
    establishRecoverySession({
      accessToken: capturedAccessToken,
      refreshToken: capturedRefreshToken,
      tokenHash,
      code,
    })
      .then(() => {
        if (typeof window !== "undefined") {
          window.history.replaceState(window.history.state, "", window.location.pathname);
        }
      })
      .catch((err) => {
        setVerifyError(friendlyError(err));
      })
      .finally(() => {
        setVerifying(false);
      });
  }, [needsExchange, capturedAccessToken, capturedRefreshToken, tokenHash, code]);

  useEffect(() => {
    if (!completed) return;
    if (status === "ready" && user) {
      router.replace(homeFor(profile, portalAccounts));
    } else if (status === "error") {
      router.replace("/login");
    }
  }, [completed, status, user, profile, portalAccounts, router]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validatePasswordReset(password, confirmPassword);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setResetLinkSent(false);
    try {
      const updated = await updateUserPassword(password);
      clearRecovery();
      setCompleted(true);
      toast.success("Contraseña actualizada", "Tu nueva contraseña ya está activa.");
      await refresh(updated);
    } catch (err) {
      setFormError(friendlyError(err));
      setSubmitting(false);
    }
  };

  const handleSendResetLink = async () => {
    if (!user?.email) return;
    setSendingResetLink(true);
    try {
      await requestPasswordReset(user.email);
      setResetLinkSent(true);
      toast.success("Enlace enviado", `Revisa ${user.email} para continuar.`);
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setSendingResetLink(false);
    }
  };

  if (completed) {
    return (
      <div className="rounded-2xl border bg-card p-6 text-center shadow-sm sm:p-8">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
        <h1 className="mt-4 text-xl font-semibold">Contraseña actualizada</h1>
        <p className="mt-2 text-sm text-muted-foreground">Entrando a tu cuenta…</p>
        <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-6 h-10 w-full")}>
          Continuar
        </Link>
      </div>
    );
  }

  if (verifying || (status === "loading" && !verifyError)) {
    return <LoadingState label="Verificando enlace de recuperación…" />;
  }

  if (verifyError || (status === "ready" && !user)) {
    return (
      <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <h1 className="text-xl font-semibold">Enlace no disponible</h1>
        <Callout tone="warning" className="mt-4">
          {verifyError ??
            "No encontramos una sesión de recuperación activa. El enlace pudo haber expirado o ya fue utilizado."}
        </Callout>
        <Link
          href="/recuperar"
          className={cn(
            buttonVariants({ size: "lg" }),
            "mt-6 h-10 w-full bg-brand text-brand-foreground hover:bg-brand/90"
          )}
        >
          Solicitar nuevo enlace
        </Link>
        <Link
          href="/login"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-2 h-10 w-full")}
        >
          Ir a iniciar sesión
        </Link>
      </div>
    );
  }

  const needsEmailReauth = Boolean(formError?.includes("nuevo enlace de recuperación") && user?.email);

  return (
    <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/15 text-brand">
          <KeyRound className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-semibold leading-tight">Crea tu nueva contraseña</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {user?.email
              ? `Ingresa una nueva contraseña para ${user.email}.`
              : "Ingresa y confirma tu nueva contraseña."}
          </p>
        </div>
      </div>

      <form onSubmit={onSubmit} className="mt-6 grid gap-4">
        <FormField
          label="Nueva contraseña"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          description={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres.`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <FormField
          label="Confirmar contraseña"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
        {formError && <Callout tone="danger">{formError}</Callout>}
        {needsEmailReauth && !resetLinkSent && (
          <Button type="button" variant="outline" onClick={handleSendResetLink} disabled={sendingResetLink}>
            {sendingResetLink && <Loader2 className="h-4 w-4 animate-spin" />} Enviar enlace a mi correo
          </Button>
        )}
        {resetLinkSent && (
          <Callout tone="success">
            Te enviamos un enlace a <span className="font-medium text-foreground">{user?.email}</span> para confirmar el cambio.
          </Callout>
        )}
        <Button
          type="submit"
          size="lg"
          className="h-10 bg-brand text-brand-foreground hover:bg-brand/90"
          disabled={submitting}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Guardar contraseña
        </Button>
      </form>

      {!recoveryMode && user && status === "ready" && (
        <div className="mt-6 border-t pt-4 text-center">
          <Link href={homeFor(profile, portalAccounts)} className="text-sm text-muted-foreground hover:text-foreground">
            Cancelar y volver
          </Link>
        </div>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
