import type { TeardownApi } from "../shared/types";

declare global {
  interface Window {
    teardown: TeardownApi;
  }
}

export const api = window.teardown;

/** IPC errors arrive as "Error invoking remote method 'x': Error: message"; keep the message. */
export function errorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(
    /^Error invoking remote method '[^']+': (?:[A-Za-z]*Error: )?/,
    "",
  );
}
