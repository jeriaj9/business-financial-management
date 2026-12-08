'use client';

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import { requestPasswordReset } from "@/lib/auth/passwordRecovery";
import { friendlyError } from "@/lib/errors";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Callout } from "@/components/ui/page";
import { cn } from "@/lib/utils";

function RecoverPasswordForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState(() => params.get("email") ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await requestPasswordReset(email);
      setSentTo(email.trim());
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (sentTo) {
    return (
      <div className="rounded-2xl border bg-card p-6 text-center shadow-sm sm:p-8">
        <MailCheck className="mx-auto h-10 w-10 text-brand" />
        <h1 className="mt-4 text-xl font-semibold">Revisa tu correo</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Si existe una cuenta con <span className="font-medium text-foreground">{sentTo}</span>, recibirás un enlace para crear una nueva
          contraseña. Revisa también tu carpeta de correo no deseado.
        </p>
        <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-6 h-10 w-full")}>
          Volver a iniciar sesión
        </Link>
        <button
          type="button"
          className="mt-3 text-xs text-muted-foreground underline hover:text-foreground"
          onClick={() => setSentTo(null)}
        >
          Probar con otro correo o reenviar
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
      <h1 className="text-xl font-semibold">Recupera tu contraseña</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Escribe el correo de tu cuenta y te enviaremos un enlace para restablecerla.
      </p>

      <form onSubmit={onSubmit} className="mt-6 grid gap-4">
        <FormField
          label="Correo electrónico"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {error && <Callout tone="danger">{error}</Callout>}
        <Button type="submit" size="lg" className="h-10 bg-brand text-brand-foreground hover:bg-brand/90" disabled={submitting}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Enviar enlace
        </Button>
      </form>

      <div className="mt-6 border-t pt-6 text-center">
        <Link href="/login" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Volver a iniciar sesión
        </Link>
      </div>
    </div>
  );
}

export default function RecoverPasswordPage() {
  return (
    <Suspense>
      <RecoverPasswordForm />
    </Suspense>
  );
}
