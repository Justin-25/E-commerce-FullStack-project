import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";

export type HomeData = components["schemas"]["HomePage"];

/** ["home"] always holds HomePage. The API caches it for a minute for everyone, so the browser does too. */
export function useHome() {
  return useQuery({ queryKey: ["home"], queryFn: () => unwrap(api.GET("/api/v1/home")), staleTime: 60_000 });
}

/** "08h 42m 19s"; "2d 03h 10m" when it's more than a day away (Figma: "Ends in 08h 42m 19s"). */
export function countdownText(seconds: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m` : `${pad(h)}h ${pad(m)}m ${pad(s)}s`;
}
