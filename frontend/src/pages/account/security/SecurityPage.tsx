import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api, unwrap } from "@/api/client";
import { Icon } from "@/components/icons/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatDate } from "@/lib/time";
import { Activity } from "./Activity";
import { BackupCodesPage } from "./BackupCodesPage";
import { ChangeEmail } from "./ChangeEmail";
import { DeleteAccount } from "./DeleteAccount";
import { Devices } from "./Devices";
import { GoogleResult, GoogleRow } from "./GoogleRow";
import { ChangePasswordModal, CreatePasswordModal } from "./PasswordModals";
import { LoadError, LoadingRows, SecurityCard, SettingRow } from "./parts";
import { overviewKey, type SecurityOverview } from "./securityApi";
import { TwoStepCard } from "./TwoStepCard";

/**
 * /account/security (Figma "Security Settings", "Security · Google Only", "Security · Two-Step Off"): email, password,
 * Google, two-step verification, devices, activity and Delete account.
 */
export default function SecurityPage() {
  const overview = useQuery({ queryKey: overviewKey, queryFn: () => unwrap(api.GET("/api/v1/auth/security")) });
  const data = overview.data;
  // `n` gives the password form a fresh start each time it opens; `open` alone lets it close smoothly.
  const [changing, setChanging] = useState({ open: false, n: 0 });
  const [sentOpen, setSentOpen] = useState(false);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const sendLink = useMutation({
    mutationFn: (email: string) => unwrap(api.POST("/api/v1/auth/forgot-password", { body: { email } })),
    onSettled: () => setSentOpen(true)
  });
  const password = () => {
    if (!data) return;
    if (data.hasPassword) setChanging((c) => ({ open: true, n: c.n + 1 }));
    else if (!sendLink.isPending) sendLink.mutate(data.email);
  };

  if (newCodes) return <BackupCodesPage codes={newCodes} onDone={() => setNewCodes(null)} />;
  return (
    <>
      <title>Sign-in & security · Vendora</title>
      <GoogleResult />
      <div className="flex items-center gap-1">
        <Link to="/account" aria-label="Back to Account" className="-ml-2.5 flex size-10 shrink-0 items-center justify-center rounded-full text-icon-primary hover:bg-bg-muted lg:hidden">
          <Icon name="chevron-left" size={20} />
        </Link>
        <div className="flex flex-col gap-1">
          <h1 className="type-heading-h4 text-text-primary lg:type-heading-h1">Sign-in & security</h1>
          <p className="hidden type-body-s text-text-secondary lg:block">Manage how you sign in and keep your account safe.</p>
        </div>
      </div>

      <SecurityCard label="Sign-in details">
        {overview.isPending && <LoadingRows rows={3} />}
        {overview.isError && <LoadError what="your sign-in details" onRetry={() => void overview.refetch()} />}
        {data && <SignInDetails data={data} onPassword={password} sending={sendLink.isPending} />}
      </SecurityCard>
      {data && <TwoStepCard twoFactor={data.twoFactor} onNewCodes={setNewCodes} />}
      <Devices />
      <Activity onNotYou={password} />
      {data && <DeleteAccount email={data.email} />}

      {data && (
        <>
          <ChangePasswordModal key={changing.n} open={changing.open} onOpenChange={(open) => setChanging((c) => ({ ...c, open }))} email={data.email} />
          <CreatePasswordModal open={sentOpen} onOpenChange={setSentOpen} email={data.email} error={sendLink.error} />
        </>
      )}
    </>
  );
}

function SignInDetails({ data, onPassword, sending }: { data: SecurityOverview; onPassword: () => void; sending: boolean }) {
  const verified = data.emailVerified && <Badge variant="success">Verified</Badge>;
  return (
    <ul>
      {/* Phones: the badge sits beside the title, so the address keeps its own line (Figma). */}
      <SettingRow icon="mail" title="Email address" tag={verified && <span className="lg:hidden">{verified}</span>} note={data.email}>
        {verified && <span className="max-lg:hidden">{verified}</span>}
        <ChangeEmail />
      </SettingRow>
      <SettingRow icon="key" title="Password" note={data.hasPassword ? `Last changed ${formatDate(data.passwordChangedAt ?? data.accountCreatedAt)}` : "Not set — you sign in with Google"}>
        {data.hasPassword ? (
          <Button variant="ghost" size="s" aria-label="Change password" onClick={onPassword}>
            Change
          </Button>
        ) : (
          // Not `busy` (disabled): it must keep focus, so the Modal can give it back when it closes.
          <Button variant="outline" size="s" aria-busy={sending || undefined} onClick={onPassword}>
            Create a password
          </Button>
        )}
      </SettingRow>
      <GoogleRow data={data} onCreatePassword={onPassword} />
    </ul>
  );
}
