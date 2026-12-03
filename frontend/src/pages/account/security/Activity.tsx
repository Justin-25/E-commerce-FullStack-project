import { useInfiniteQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import { Button } from "@/components/ui/Button";
import { formatWhen } from "@/lib/time";
import { LoadError, LoadingRows, SecurityCard, SettingRow } from "./parts";
import { ACTIVITY, activityKey } from "./securityApi";

/** Figma "Recent security activity": newest first, five at a time. "Not you?" on a warning opens the password change. */
export function Activity({ onNotYou }: { onNotYou: () => void }) {
  const activity = useInfiniteQuery({
    queryKey: activityKey,
    queryFn: ({ pageParam }) => unwrap(api.GET("/api/v1/auth/activity", { params: { query: { limit: 5, ...(pageParam ? { before: pageParam } : {}) } } })),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor
  });
  const events = activity.data?.pages.flatMap((p) => p.events) ?? [];
  return (
    <SecurityCard title="Recent security activity">
      {activity.isPending && <LoadingRows rows={3} />}
      {activity.isError && !activity.data && <LoadError what="your security activity" onRetry={() => void activity.refetch()} />}
      {activity.data && events.length === 0 && <p className="py-3 type-body-s text-text-secondary">Nothing yet. Sign-ins and security changes will show here.</p>}
      {events.length > 0 && (
        <ul>
          {events.map((e) => {
            const look = ACTIVITY[e.type];
            const signIn = e.type === "LOGIN_OK";
            return (
              <SettingRow
                key={e.id}
                icon={look.icon}
                tone={look.tone}
                title={signIn ? `${look.title} · ${e.device}` : look.title}
                note={[formatWhen(e.createdAt), signIn ? null : e.device, e.location].filter(Boolean).join(" · ")}
              >
                {look.tone === "warning" && (
                  <Button variant="ghost" size="s" onClick={onNotYou}>
                    Not you?
                  </Button>
                )}
              </SettingRow>
            );
          })}
        </ul>
      )}
      {activity.isFetchNextPageError && <p role="alert" className="type-body-xs text-text-danger">We couldn't load more. Please try again.</p>}
      {activity.hasNextPage && (
        <Button variant="ghost" size="s" className="mb-2 self-start" busy={activity.isFetchingNextPage} onClick={() => void activity.fetchNextPage()}>
          Show more activity
        </Button>
      )}
    </SecurityCard>
  );
}
