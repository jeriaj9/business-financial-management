'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Download, Monitor, Share, Smartphone } from "lucide-react";
import { brand } from "@/config/brand";
import { AppDialog } from "@/components/ui/app-dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toaster";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

type InstallPlatform = "ios" | "macos-safari" | "android" | "desktop";

interface PwaContextValue {
  canInstall: boolean;
  hasNativePrompt: boolean;
  platform: InstallPlatform;
  triggerInstall: () => Promise<void>;
}

const PwaContext = createContext<PwaContextValue>({
  canInstall: false,
  hasNativePrompt: false,
  platform: "desktop",
  triggerInstall: async () => {},
});

const emptySubscribe = () => () => {};

function subscribeStandalone(onStoreChange: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onStoreChange);
  window.addEventListener("appinstalled", onStoreChange);
  return () => {
    media.removeEventListener("change", onStoreChange);
    window.removeEventListener("appinstalled", onStoreChange);
  };
}

function getStandaloneSnapshot(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || Boolean(nav.standalone);
}

function getPlatformSnapshot(): InstallPlatform {
  const ua = navigator.userAgent;
  const isIpadDesktopUa = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (/iPad|iPhone|iPod/.test(ua) || isIpadDesktopUa) {
    return "ios";
  }
  if (/Android/i.test(ua)) {
    return "android";
  }
  if (/Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR/i.test(ua)) {
    return "macos-safari";
  }
  return "desktop";
}

function InstallInstructions({ platform }: { platform: InstallPlatform }) {
  if (platform === "ios") {
    return (
      <ol className="grid gap-3 text-sm text-muted-foreground">
        <li className="rounded-lg border bg-muted/30 p-3">
          <span className="font-medium text-foreground">1. Toca el botón Compartir</span>
          <p className="mt-1 flex items-center gap-1.5">
            En <strong>Safari</strong>, busca el ícono <Share className="inline h-4 w-4 text-brand" /> (cuadrado con flecha hacia arriba) en la barra del navegador.
          </p>
        </li>
        <li className="rounded-lg border bg-muted/30 p-3">
          <span className="font-medium text-foreground">2. Selecciona «Agregar a pantalla de inicio»</span>
          <p className="mt-1">Desliza las opciones hacia abajo hasta encontrar esa opción y tócala.</p>
        </li>
        <li className="rounded-lg border bg-muted/30 p-3">
          <span className="font-medium text-foreground">3. Confirma en «Agregar»</span>
          <p className="mt-1">Toca <strong>Agregar</strong> en la esquina superior derecha para crear el ícono.</p>
        </li>
      </ol>
    );
  }

  if (platform === "macos-safari") {
    return (
      <ol className="grid gap-3 text-sm text-muted-foreground">
        <li className="rounded-lg border bg-muted/30 p-3">
          <span className="font-medium text-foreground">1. Abre el menú Archivo o Compartir</span>
          <p className="mt-1">En la barra superior de Safari, haz clic en <strong>Archivo</strong> (o en el botón Compartir).</p>
        </li>
        <li className="rounded-lg border bg-muted/30 p-3">
          <span className="font-medium text-foreground">2. Selecciona «Agregar al Dock…»</span>
          <p className="mt-1">Haz clic en <strong>Agregar</strong> para fijar {brand.name} como aplicación en tu Mac.</p>
        </li>
      </ol>
    );
  }

  if (platform === "android") {
    return (
      <ol className="grid gap-3 text-sm text-muted-foreground">
        <li className="rounded-lg border bg-muted/30 p-3">
          <span className="font-medium text-foreground">1. Abre el menú del navegador (⋮)</span>
          <p className="mt-1">Toca el botón de tres puntos en la esquina superior derecha.</p>
        </li>
        <li className="rounded-lg border bg-muted/30 p-3">
          <span className="font-medium text-foreground">2. Toca «Instalar aplicación»</span>
          <p className="mt-1">También puede aparecer como <strong>«Agregar a la pantalla principal»</strong>.</p>
        </li>
      </ol>
    );
  }

  return (
    <ol className="grid gap-3 text-sm text-muted-foreground">
      <li className="rounded-lg border bg-muted/30 p-3">
        <span className="font-medium text-foreground">1. Busca el ícono de instalación</span>
        <p className="mt-1">
          En el extremo derecho de la barra de direcciones haz clic en <strong>Instalar</strong>, o abre el menú del navegador (<strong>⋮</strong>) → <strong>Guardar y compartir / Aplicaciones</strong> → <strong>Instalar {brand.name}</strong>.
        </p>
      </li>
      <li className="rounded-lg border bg-muted/30 p-3">
        <span className="font-medium text-foreground">2. Confirma en «Instalar»</span>
        <p className="mt-1">La aplicación se abrirá en su propia ventana y quedará en tu escritorio o Dock.</p>
      </li>
    </ol>
  );
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const isStandalone = useSyncExternalStore(subscribeStandalone, getStandaloneSnapshot, () => true);
  const platform = useSyncExternalStore(emptySubscribe, getPlatformSnapshot, () => "desktop" as InstallPlatform);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {});
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setHelpOpen(false);
      toast.success("Aplicación instalada", `Ya puedes abrir ${brand.name} desde tu dispositivo.`);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [toast]);

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return;
    }
    setHelpOpen(true);
  }, [deferredPrompt]);

  const value = useMemo<PwaContextValue>(
    () => ({
      canInstall: !isStandalone,
      hasNativePrompt: !!deferredPrompt,
      platform,
      triggerInstall,
    }),
    [isStandalone, deferredPrompt, platform, triggerInstall]
  );

  const isMobile = platform === "ios" || platform === "android";

  return (
    <PwaContext.Provider value={value}>
      {children}
      <AppDialog
        open={helpOpen}
        onOpenChange={setHelpOpen}
        title={
          <span className="flex items-center gap-2">
            {isMobile ? <Smartphone className="h-5 w-5 text-brand" /> : <Monitor className="h-5 w-5 text-brand" />}
            Instalar {brand.name}
          </span>
        }
        description="Agrégala como aplicación para abrirla directo desde tu computadora o teléfono."
        footer={
          <Button type="button" onClick={() => setHelpOpen(false)}>
            Entendido
          </Button>
        }
      >
        <div className="grid gap-4">
          <InstallInstructions platform={platform} />
          <p className="text-xs text-muted-foreground">
            Una vez instalada, {brand.name} se abre en su propia ventana sin barras del navegador desde tu Dock, escritorio o pantalla de inicio.
          </p>
        </div>
      </AppDialog>
    </PwaContext.Provider>
  );
}

export function usePwa() {
  return useContext(PwaContext);
}

interface InstallAppButtonProps {
  variant?: "sidebar" | "header" | "footer";
  onAction?: () => void;
  className?: string;
}

export function InstallAppButton({ variant = "header", onAction, className }: InstallAppButtonProps) {
  const { canInstall, triggerInstall } = usePwa();
  if (!canInstall) return null;

  const handleClick = () => {
    onAction?.();
    void triggerInstall();
  };

  if (variant === "sidebar") {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg border border-brand/25 bg-brand/10 px-3 py-2 text-left text-xs font-medium text-brand transition-colors hover:bg-brand/15",
          className
        )}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate">Instalar aplicación</span>
          <span className="block truncate text-[11px] font-normal text-muted-foreground">
            En tu computadora o teléfono
          </span>
        </span>
      </button>
    );
  }

  if (variant === "footer") {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={cn("inline-flex cursor-pointer items-center gap-1.5 hover:text-foreground", className)}
      >
        <Download className="h-3.5 w-3.5" />
        Instalar app
      </button>
    );
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={handleClick} className={className}>
      <Download className="h-3.5 w-3.5" />
      <span>Instalar app</span>
    </Button>
  );
}
