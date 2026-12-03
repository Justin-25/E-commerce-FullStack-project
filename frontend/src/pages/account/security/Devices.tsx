import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, api, unwrap } from "@/api/client";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatLastActive } from "@/lib/time";
import { LoadError, LoadingRows, SecurityCard, SettingRow } from "./parts";
import { deviceIcon, devicesKey, problem, securityKey } from "./securityApi";

/**
 * Figma "Where you're signed in". Signing a device out takes effect at once and needs no confirmation (agreed in 3d):
 * the row goes away and a line says what happened. Places show only when the API knows them.
 */
export function Devices() {
  const client = useQueryClient();
  const [said, setSaid] = useState("");
  const devices = useQuery({ queryKey: devicesKey, queryFn: async () => (await unwrap(api.GET("/api/v1/auth/sessions"))).sessions });
  const refresh = () => client.invalidateQueries({ queryKey: securityKey });

  const signOutOne = useMutation({
    mutationFn: async ({ id }: { id: string; device: string }) => {
      try {
        await unwrap(api.POST("/api/v1/auth/sessions/{id}/sign-out", { params: { path: { id } } }));
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 404)) throw err; // already signed out: what was wanted
      }
    },
    onSuccess: async (_, { device }) => {
      setSaid(`${device} was signed out.`);
      await refresh();
    }
  });
  const signOutOthers = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/sessions/sign-out-others")),
    onSuccess: async ({ signedOut }) => {
      setSaid(`Signed out of ${signedOut} other ${signedOut === 1 ? "device" : "devices"}.`);
      await refresh();
    }
  });
  const failed = signOutOne.error ?? signOutOthers.error;
  const hasOthers = devices.data?.some((d) => !d.current) ?? false;
  const all = (size: "s" | "l", className: string) =>
    hasOthers && (
      <Button variant="outline" size={size} icon="log-out" className={className} busy={signOutOthers.isPending} onClick={() => signOutOthers.mutate()}>
        Sign out of all other devices
      </Button>
    );

  return (
    <>
      <SecurityCard title="Where you're signed in" aside={all("s", "max-lg:hidden")}>
        <p role="status" className="type-body-xs text-text-success">
          {said}
        </p>
        {devices.isPending && <LoadingRows rows={2} />}
        {devices.isError && <LoadError what="your devices" onRetry={() => void devices.refetch()} />}
        {devices.data && (
          <ul>
            {devices.data.map((d) => (
              <SettingRow key={d.id} icon={deviceIcon(d.deviceType)} title={d.device} note={[d.location, d.current ? "Active now" : formatLastActive(d.lastActiveAt)].filter(Boolean).join(" · ")}>
                {d.current ? (
                  <Badge variant="success">This device</Badge>
                ) : (
                  <Button
                    variant="ghost"
                    size="s"
                    aria-label={`Sign out ${d.device}`}
                    busy={signOutOne.isPending && signOutOne.variables.id === d.id}
                    onClick={() => signOutOne.mutate({ id: d.id, device: d.device })}
                  >
                    Sign out
                  </Button>
                )}
              </SettingRow>
            ))}
          </ul>
        )}
      </SecurityCard>
      {all("l", "w-full lg:hidden")}
      <Modal
        open={Boolean(failed)}
        onOpenChange={() => {
          signOutOne.reset();
          signOutOthers.reset();
        }}
        tone="danger"
        title="That device is still signed in"
        description={problem(failed)}
      />
    </>
  );
}
