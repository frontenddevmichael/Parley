import { useSyncExternalStore } from "react";

export type InstallOutcome = "accepted" | "dismissed" | "unavailable";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallState = {
  canInstall: boolean;
  installed: boolean;
  dismissed: boolean;
};

const DISMISS_KEY = "parley.pwa.dismissed";

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let dismissed = false;
let initialized = false;
const listeners = new Set<() => void>();

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const displayMode = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return displayMode || iosStandalone;
}

let snapshot: InstallState = { canInstall: false, installed: false, dismissed: false };

function emit() {
  snapshot = { canInstall: deferredPrompt !== null && !installed && !dismissed, installed, dismissed };
  for (const listener of listeners) listener();
}

function getSnapshot(): InstallState {
  return snapshot;
}

const SERVER_STATE: InstallState = { canInstall: false, installed: false, dismissed: false };

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Call once at startup: listens for the browser install prompt and registers the static-asset service worker. */
export function initPwa(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  dismissed = readDismissed();
  installed = isStandalone();

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    if (installed) installed = false;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installed = true;
    dismissed = false;
    try {
      sessionStorage.removeItem(DISMISS_KEY);
    } catch {
      // Storage can be blocked; install state still updates in memory.
    }
    emit();
  });

  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Registration failure only loses static asset caching; the app still works.
      });
    });
  }
}

export function useInstallPrompt() {
  const state = useSyncExternalStore(subscribe, getSnapshot, () => SERVER_STATE);
  return {
    ...state,
    promptInstall,
    dismissInstall,
  };
}

export async function promptInstall(): Promise<InstallOutcome> {
  if (!deferredPrompt) return "unavailable";
  const event = deferredPrompt;
  deferredPrompt = null;
  emit();
  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome;
  } catch {
    return "unavailable";
  }
}

export function dismissInstall(): void {
  dismissed = true;
  try {
    sessionStorage.setItem(DISMISS_KEY, "1");
  } catch {
    // Storage can be blocked; keep the dismissal for this page only.
  }
  deferredPrompt = null;
  emit();
}
