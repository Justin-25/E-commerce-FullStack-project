import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { forgetAccountDeleted, readAccountDeleted } from "./accountDeleted";

/** Figma "Account Deleted": the result of "Delete account", once, on the page the browser landed on (Home). */
export function AccountDeletedNotice() {
  const [sentTo] = useState(readAccountDeleted);
  const [open, setOpen] = useState(sentTo !== null);
  useEffect(forgetAccountDeleted, []);
  if (sentTo === null) return null;
  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      tone="success"
      title="Your account was deleted"
      description={`You're signed out on every device. We emailed a receipt to ${sentTo}.`}
    />
  );
}
