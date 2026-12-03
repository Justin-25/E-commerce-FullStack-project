import { ApiError } from "@/api/client";
import type { components } from "@/api/schema";
import type { IconName } from "@/components/icons/Icon";

type Schemas = components["schemas"];
export type SecurityOverview = Schemas["SecurityOverview"];
export type SecurityEvent = Schemas["SecurityEvent"];
export type DeviceType = Schemas["DeviceSession"]["deviceType"];

/** Everything on the page sits under ["security"], so one invalidation after a change refreshes all of it. */
export const securityKey = ["security"] as const;
export const overviewKey = ["security", "overview"] as const;
export const devicesKey = ["security", "devices"] as const;
export const activityKey = ["security", "activity"] as const;

export const problem = (err: unknown): string => (err instanceof ApiError ? err.message : "Something went wrong. Please try again.");

/** " 2 attempts left before a 15-minute pause." after a wrong password, when the API counts them. */
export function attemptsNote(err: ApiError): string {
  const left = Number(err.details.attemptsLeft);
  return left >= 1 ? ` ${left} ${left === 1 ? "attempt" : "attempts"} left before a 15-minute pause.` : "";
}

export const deviceIcon = (type: DeviceType): IconName => (type === "mobile" || type === "tablet" ? "smartphone" : "monitor");

type Look = { title: string; icon: IconName; tone?: "success" | "warning" };
/** Every event the API can send (the type makes a new one a compile error here, not a blank row). */
export const ACTIVITY: Record<SecurityEvent["type"], Look> = {
  LOGIN_OK: { title: "Signed in", icon: "circle-check", tone: "success" },
  LOCKED: { title: "5 failed sign-in attempts — sign-in paused 15 min", icon: "alert-triangle", tone: "warning" },
  TOKEN_REUSE_DETECTED: { title: "Suspicious sign-in blocked — that device was signed out", icon: "alert-triangle", tone: "warning" },
  LOGOUT_ALL: { title: "Signed out of all other devices", icon: "log-out" },
  SESSION_REVOKED: { title: "A device was signed out", icon: "log-out" },
  PASSWORD_CHANGED: { title: "Password changed · other devices signed out", icon: "key" },
  PASSWORD_RESET: { title: "Password reset · other devices signed out", icon: "key" },
  EMAIL_CHANGED: { title: "Email address changed", icon: "mail" },
  TWO_FA_ENABLED: { title: "Two-step verification turned on", icon: "shield-check", tone: "success" },
  TWO_FA_DISABLED: { title: "Two-step verification turned off", icon: "smartphone" },
  BACKUP_CODE_USED: { title: "Signed in with a backup code", icon: "key" },
  BACKUP_CODES_RENEWED: { title: "New backup codes created", icon: "key" },
  GOOGLE_CONNECTED: { title: "Google sign-in connected", icon: "globe" },
  GOOGLE_DISCONNECTED: { title: "Google sign-in disconnected", icon: "globe" },
  PAYOUT_ACCOUNT_CHANGED: { title: "Payout account changed", icon: "wallet" }
};
