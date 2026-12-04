import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { api, unwrap } from "@/api/client";
import { Icon } from "@/components/icons/Icon";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { LoadError } from "../security/parts";
import { problem } from "../security/securityApi";
import { addressesKey, MAX_ADDRESSES, PHONE_BAR, useAddresses } from "./addressesApi";
import { addressLines, addressTitle, type Address } from "./addressUtils";

const NEW = "/account/addresses/new";

/**
 * /account/addresses (Figma "Addresses", "Addresses · Empty", "Remove Address", "Addresses · Full"): the saved addresses,
 * the default first with a navy border. Edit opens the form page; Remove asks first; Set as default moves it to the top.
 * At 10 addresses (the API's limit) Add explains instead of opening a form that would be refused.
 */
export default function AddressesPage() {
  const client = useQueryClient();
  const list = useAddresses();
  const addresses = list.data;
  const heading = useRef<HTMLHeadingElement>(null);
  const [removing, setRemoving] = useState<Address | null>(null);
  const [failure, setFailure] = useState("");
  const [fullOpen, setFullOpen] = useState(false);
  const [said, setSaid] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);

  const remove = useMutation({
    mutationFn: (a: Address) => unwrap(api.DELETE("/api/v1/addresses/{id}", { params: { path: { id: a.id } } })),
    onSuccess: async (_, a) => {
      setRemoving(null);
      setSaid(`${addressTitle(a)} was removed.`);
      await client.invalidateQueries({ queryKey: addressesKey });
      heading.current?.focus(); // its card and buttons are gone
    },
    onError: (err) => {
      setRemoving(null);
      setFailure(problem(err));
    }
  });
  const makeDefault = useMutation({
    mutationFn: (a: Address) => unwrap(api.POST("/api/v1/addresses/{id}/default", { params: { path: { id: a.id } } })),
    onSuccess: async (_, a) => {
      setSaid(`${addressTitle(a)} is now your default address.`);
      await client.invalidateQueries({ queryKey: addressesKey });
      setFocusId(a.id);
    },
    onError: (err) => setFailure(problem(err))
  });

  const full = (addresses?.length ?? 0) >= MAX_ADDRESSES;
  const add = (look: (onFull: (() => void) | null) => ReactNode) => look(full ? () => setFullOpen(true) : null);

  return (
    <>
      <title>Addresses · Vendora</title>
      <div className="flex items-center gap-1 lg:gap-3">
        <Link to="/account" aria-label="Back to Account" className="-ml-2.5 flex size-10 shrink-0 items-center justify-center rounded-full text-icon-primary hover:bg-bg-muted lg:hidden">
          <Icon name="chevron-left" size={20} />
        </Link>
        <div className="flex flex-1 flex-col gap-1">
          <h1 ref={heading} tabIndex={-1} className="type-heading-h4 text-text-primary outline-none lg:type-heading-h1">
            Addresses
          </h1>
          <p className="hidden type-body-s text-text-secondary lg:block">Used at checkout. Riders call the mobile number on the address.</p>
        </div>
        {addresses && addresses.length > 0 && (
          <span className="max-lg:hidden">
            {add((onFull) =>
              onFull ? (
                <Button variant="primary" icon="plus" onClick={onFull}>
                  Add address
                </Button>
              ) : (
                <ButtonLink to={NEW} variant="primary" icon="plus">
                  Add address
                </ButtonLink>
              )
            )}
          </span>
        )}
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>

      {list.isPending && <Loading />}
      {list.isError && <LoadError what="your addresses" onRetry={() => void list.refetch()} />}
      {addresses?.length === 0 && <Empty />}
      {addresses && addresses.length > 0 && (
        <>
          <ul className="grid gap-3 lg:grid-cols-2 lg:gap-5">
            {addresses.map((a) => (
              <AddressCard
                key={a.id}
                address={a}
                onRemove={() => setRemoving(a)}
                onDefault={() => !makeDefault.isPending && makeDefault.mutate(a)}
                busy={makeDefault.isPending && makeDefault.variables?.id === a.id}
                focus={focusId === a.id}
              />
            ))}
            <li className="max-lg:hidden">
              {add((onFull) => {
                const tile = "flex h-full min-h-45 w-full flex-col items-center justify-center gap-2.5 rounded-xl p-5 outline-dashed outline-[1.5px] -outline-offset-[1.5px] outline-border-strong hover:bg-bg-page";
                const inside = (
                  <>
                    <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
                      <Icon name="plus" size={20} />
                    </span>
                    <span className="type-label-m text-text-primary">Add a new address</span>
                    <span className="type-body-xs text-text-secondary">Region, city, barangay and street</span>
                  </>
                );
                return onFull ? (
                  <button type="button" className={tile} onClick={onFull}>
                    {inside}
                  </button>
                ) : (
                  <Link to={NEW} className={tile}>
                    {inside}
                  </Link>
                );
              })}
            </li>
          </ul>
          <div className={PHONE_BAR}>
            {add((onFull) =>
              onFull ? (
                <Button variant="primary" size="l" icon="plus" fullWidth onClick={onFull}>
                  Add a new address
                </Button>
              ) : (
                <ButtonLink to={NEW} variant="primary" size="l" icon="plus" fullWidth>
                  Add a new address
                </ButtonLink>
              )
            )}
          </div>
        </>
      )}

      <Modal
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        tone="danger"
        icon="trash"
        title="Remove this address?"
        description={removing ? removeText(removing) : undefined}
        confirmLabel="Remove"
        onConfirm={() => removing && remove.mutate(removing)}
        busy={remove.isPending}
      />
      <Modal
        open={fullOpen}
        onOpenChange={setFullOpen}
        icon="map-pin"
        title={`You have ${MAX_ADDRESSES} addresses`}
        description="That's the most you can save. Remove one you don't use, then add the new one."
      />
      <Modal open={failure !== ""} onOpenChange={() => setFailure("")} tone="danger" title="That didn't work" description={failure} />
    </>
  );
}

/** "“Office” (9F, 123 Paseo de Roxas, Makati City) will be removed. Orders you already placed keep their own copy." */
const removeText = (a: Address) => `${a.label ? `“${a.label}”` : "This address"} (${a.street}, ${a.city}) will be removed. Orders you already placed keep their own copy.`;

/** Figma "addressCard": the label (and Default), three lines, Edit · Remove · Set as default. */
function AddressCard({ address: a, onRemove, onDefault, busy, focus }: { address: Address; onRemove: () => void; onDefault: () => void; busy: boolean; focus: boolean }) {
  const title = addressTitle(a);
  const self = useRef<HTMLLIElement>(null);
  // Just made the default: it moved to the top and its button is gone, so focus goes to the card itself.
  useEffect(() => {
    if (focus && a.isDefault) self.current?.focus();
  }, [focus, a.isDefault]);
  return (
    <li
      ref={self}
      id={`address-${a.id}`}
      tabIndex={-1}
      aria-label={a.isDefault ? `${title}, default address` : title}
      className={cn("flex flex-col gap-3 rounded-xl bg-bg-page p-5 outline-none", a.isDefault ? "inset-ring-2 inset-ring-border-focus" : "inset-ring inset-ring-border-default")}
    >
      <div className="flex items-center gap-2">
        <Icon name="map-pin" size={18} className="shrink-0 text-icon-primary" />
        <h2 className="min-w-0 truncate type-label-l text-text-primary">{title}</h2>
        {a.isDefault && <Badge variant="neutral">Default</Badge>}
      </div>
      <p className="flex flex-col type-body-s text-text-secondary">
        {addressLines(a).map((line) => (
          <span key={line} className="break-words">
            {line}
          </span>
        ))}
      </p>
      <div className="-ml-3 flex flex-wrap items-center gap-1">
        <ButtonLink to={`/account/addresses/${a.id}/edit`} variant="ghost" size="s" icon="pencil" aria-label={`Edit ${title}`}>
          Edit
        </ButtonLink>
        <Button variant="ghost" size="s" icon="trash" aria-label={`Remove ${title}`} onClick={onRemove}>
          Remove
        </Button>
        {!a.isDefault && (
          // Not `busy` (disabled): it keeps focus while it works.
          // The visible words come first in the name (WCAG 2.5.3), so "click Set as default" works with voice control.
          <Button variant="ghost" size="s" aria-label={`Set as default: ${title}`} aria-busy={busy || undefined} onClick={onDefault}>
            Set as default
          </Button>
        )}
      </div>
    </li>
  );
}

function Empty() {
  return (
    <section aria-labelledby="no-addresses" className="flex flex-col items-center gap-3 rounded-xl border border-border-default bg-bg-page px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-bg-muted text-icon-primary">
        <Icon name="map-pin" size={26} />
      </span>
      <h2 id="no-addresses" className="type-heading-h4 text-text-primary">
        No saved addresses yet
      </h2>
      <p className="type-body-s text-text-secondary">Add one now, and checking out takes a few seconds.</p>
      <ButtonLink to={NEW} variant="primary" icon="plus">
        Add address
      </ButtonLink>
    </section>
  );
}

function Loading() {
  return (
    <div aria-busy="true" className="grid gap-3 lg:grid-cols-2 lg:gap-5">
      <span className="sr-only">Loading…</span>
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-3 rounded-xl border border-border-default bg-bg-page p-5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-56 max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
          <Skeleton className="h-4 w-44" />
        </div>
      ))}
    </div>
  );
}
