import { useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { mergeNoticeKey, useMergeNotice, type MergeNotice } from "./mergeNotice";

/** Items from before signing in that couldn't all be added (sold out, no longer sold, or fewer left). Once, dismissible. */
export function MergeNoticeAlert() {
  const notice = useMergeNotice().data;
  const client = useQueryClient();
  if (!notice) return null;
  return (
    <Alert
      tone="info"
      role="status"
      title="We updated your cart"
      action={
        <Button variant="ghost" size="s" onClick={() => client.setQueryData<MergeNotice>(mergeNoticeKey, () => null)}>
          OK
        </Button>
      }
    >
      {notice.changed === 1 ? "1 item from before you signed in" : `${notice.changed} items from before you signed in`} couldn't be added as they were (sold out, no
      longer sold, or fewer left).
    </Alert>
  );
}
