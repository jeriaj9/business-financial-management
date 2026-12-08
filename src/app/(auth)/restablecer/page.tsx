'use client';

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import {
  PASSWORD_MIN_LENGTH,
  parseRecoveryCallbackParams,
  updateUserPassword,
  validatePasswordReset,
  verifyRecoveryToken,
} from "@/lib/auth/passwordRecovery";
import { initialRecoveryUrlState } from "@/lib/supabase";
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
  const { user, profile, portalAccounts, status, refresh, clearRecovery } = useAuth();
  const toast = useToast();

  const tokenHash =
    params.get("type") === "recovery" || params.has("token_hash")
      ? params.get("token_hash")
      : null;
  const code = params.get("code");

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

  const [verifying, setVerifying] = useState<boolean>(
    () => !initialCallbackError && Boolean(tokenHash || code)
  );
  const [verifyError, setVerifyError] = useState<string | null>(initialCallbackError);
  const verifiedRef = useRef(false);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (verifiedRef.current || initialCallbackError || (!tokenHash && !code)) return;
    verifiedRef.current = true;
    verifyRecoveryToken({ tokenHash, code })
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
  }, [initialCallbackError, tokenHash, code]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validatePasswordReset(password, confirmPassword);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const updated = await updateUserPassword(password);
      clearRecovery();
      await refresh(updated);
      toast.success("Contraseña actualizada", "Ya puedes continuar en tu cuenta.");
      router.replace(status === "ready" ? homeFor(profile, portalAccounts) : "/login");
    } catch (err) {
      setFormError(friendlyError(err));
      setSubmitting(false);
    }
  };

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
        <Button
          type="submit"
          size="lg"
          className="h-10 bg-brand text-brand-foreground hover:bg-brand/90"
          disabled={submitting}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Guardar contraseña
        </Button>
      </form>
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
