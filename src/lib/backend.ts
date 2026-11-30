// Browser-safe module: decides whether a real backend is configured.
//
// WorkBuddy is designed to start with no secret keys at all. When the backend
// variables are absent, the app runs fully offline: jobs are kept in the
// browser and the language engine runs on the device.
//
// Nothing here imports the Supabase client, so importing this module can never
// trigger the client's "missing environment variable" throw.

const url = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const key = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;

/** True when both browser-side backend variables were supplied at build time. */
export const backendConfigured = Boolean(url && key);

/**
 * True when the app should use the on-device job store and language engine.
 *
 * `localStorage["wb-demo"]` overrides the automatic choice so the offline path
 * can be shown even when a backend is configured: "on" forces demo mode,
 * "off" forces the backend.
 */
export function isDemoMode(): boolean {
  if (typeof window === "undefined") return !backendConfigured;
  try {
    const forced = window.localStorage.getItem("wb-demo");
    if (forced === "on") return true;
    if (forced === "off") return false;
  } catch {
    /* storage blocked: fall through to the build-time answer */
  }
  return !backendConfigured;
}
