import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { AuditLog, AuditView } from "./auditState";

/** A page of the audit log. Fetched again whenever it opens: it grows with everything the admins do. */
export function useAuditLog(view: AuditView) {
  const { area, actor, target, from, to, page } = view;
  return useQuery({
    queryKey: ["admin-audit", area, actor, target, from, to, page],
    queryFn: async (): Promise<AuditLog> =>
      unwrap(
        api.GET("/api/v1/admin/audit", {
          params: { query: { area: area || undefined, actor: actor || undefined, target: target || undefined, from: from || undefined, to: to || undefined, page } }
        })
      ),
    staleTime: 0,
    placeholderData: keepPreviousData
  });
}
