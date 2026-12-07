import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { callHandoff, type HandoffPayload } from "@/lib/browser-handoff-client";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/handoff/$token")({
  ssr: false,
  component: HandoffPage,
});

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "consent"; info: HandoffPayload }
  | { kind: "standing_done" }
  | { kind: "admin_gate"; message: string }
  | { kind: "browser"; info: HandoffPayload; liveUrl: string }
  | { kind: "handed" }
  | { kind: "revoked" };

function HandoffPage() {
  const { token } = Route.useParams();
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [accepted, setAccepted] = useState(false);
  const [signerName, setSignerName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const info = await callHandoff({ action: "inspect", token });
      if (!active) return;
      if (!info.ok) {
        setPhase({ kind: "error", message: info.error ?? "This link is not valid." });
        return;
      }
      if (info.requiresAdmin) {
        const { data } = await supabase.auth.getSession();
        if (!data.session) {
          setPhase({
            kind: "admin_gate",
            message: "This master link opens only for a signed-in Continuum administrator.",
          });
          return;
        }
        const view = await callHandoff({ action: "resume", token });
        if (!active) return;
        if (!view.ok || !view.liveUrl) {
          setPhase({
            kind: "admin_gate",
            message: view.error ?? "This Continuum account cannot open the master browser.",
          });
          return;
        }
        setPhase({ kind: "browser", info, liveUrl: view.liveUrl });
        return;
      }
      if (info.purpose === "standing_consent" && info.status === "authorized") {
        setPhase({ kind: "standing_done" });
        return;
      }
      if (info.status === "awaiting_consent" || info.status === "authorized") {
        setPhase({ kind: "consent", info });
        return;
      }
      const view = await callHandoff({ action: "resume", token });
      if (!active) return;
      if (view.liveUrl) {
        setPhase({
          kind: "browser",
          info,
          liveUrl: view.liveUrl,
        });
        return;
      }
      setPhase({ kind: "error", message: view.error ?? "This browser session is no longer open." });
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const sign = async () => {
    setBusy(true);
    const result = await callHandoff({
      action: "sign",
      token,
      accepted,
      signerName,
    });
    setBusy(false);
    if (!result.ok) {
      setPhase({ kind: "error", message: result.error ?? "The authorization could not be saved." });
      return;
    }
    if (result.status === "authorized") {
      setPhase({ kind: "standing_done" });
      return;
    }
    if (result.liveUrl) {
      setPhase({
        kind: "browser",
        info: {
          portalLabel: result.portalLabel,
          expiresAt: result.expiresAt,
          status: result.status,
        },
        liveUrl: result.liveUrl,
      });
    }
  };

  const handover = async () => {
    setBusy(true);
    const result = await callHandoff({ action: "handover", token });
    setBusy(false);
    if (!result.ok) {
      setPhase({ kind: "error", message: result.error ?? "The browser could not be handed over." });
      return;
    }
    setPhase({ kind: "handed" });
  };

  const revoke = async () => {
    setBusy(true);
    const result = await callHandoff({ action: "client_revoke", token });
    setBusy(false);
    if (!result.ok) {
      setPhase({ kind: "error", message: result.error ?? "This session could not be revoked." });
      return;
    }
    setPhase({ kind: "revoked" });
  };

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-5">
        <header className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/20 text-sm font-bold"
            style={{
              backgroundImage: "linear-gradient(135deg, #FDE68A 0%, #D4AF37 45%, #8E6E37 100%)",
              color: "#2a1e00",
            }}
          >
            CC
          </div>
          <div>
            <p className="text-sm font-semibold">Continuum Capital Chicago</p>
            <p className="text-xs text-muted-foreground">Complaint assistance</p>
          </div>
        </header>

        {phase.kind === "loading" ? (
          <p className="text-sm text-muted-foreground">Opening this secure link…</p>
        ) : null}

        {phase.kind === "error" ? (
          <StatusCard title="This link is not open" body={phase.message} />
        ) : null}
        {phase.kind === "revoked" ? (
          <StatusCard
            title="Authorization revoked"
            body="The browser has been stopped. Continuum will not keep using this session. Your password was not stored."
          />
        ) : null}
        {phase.kind === "handed" ? (
          <StatusCard
            title="Continuum has the browser"
            body="You can close this page. The assistant will prepare the complaint in the browser you signed in to. Your password was not stored. Ask Continuum if you want the session stopped."
          />
        ) : null}
        {phase.kind === "standing_done" ? (
          <StatusCard
            title="Authorization saved"
            body="Continuum can prepare complaints you ask for, until you revoke this. Your password is not stored. You can revoke it now or by telling Continuum later."
            action={
              <Button className="h-12 w-full" variant="outline" disabled={busy} onClick={revoke}>
                Revoke this authorization
              </Button>
            }
          />
        ) : null}
        {phase.kind === "admin_gate" ? (
          <StatusCard
            title="Administrator sign-in required"
            body={phase.message}
            action={
              <Button className="h-12 w-full" asChild>
                <Link to="/auth" search={{ next: `/handoff/${token}` }}>
                  Sign in to Continuum
                </Link>
              </Button>
            }
          />
        ) : null}

        {phase.kind === "consent" ? (
          <section className="space-y-4">
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-6">
              <div className="mb-1 flex items-center gap-2 font-medium">
                <ShieldCheck className="h-4 w-4" />
                Read this before you sign in
              </div>
              You are about to use your own account at {phase.info.portalLabel}. Continuum Capital
              Chicago and Fendi Frost prepare and submit the complaint only after you hand the
              browser over. Continuum will not store your password. You can revoke this session.
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">{phase.info.agreementTitle}</h1>
              <p className="mt-1 text-xs text-muted-foreground">
                Agreement {phase.info.agreementVersion}
                {phase.info.expiresAt ? ` · link expires ${formatWhen(phase.info.expiresAt)}` : ""}
              </p>
            </div>
            <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border p-3 text-sm leading-6">
              {phase.info.agreementText}
            </div>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void sign();
              }}
            >
              <label className="flex items-start gap-3 text-sm leading-6">
                <Checkbox
                  checked={accepted}
                  onCheckedChange={(value) => setAccepted(value === true)}
                  className="mt-1 h-5 w-5"
                  id="handoff-accept"
                />
                <span>
                  I have read this authorization. I authorize Continuum Capital Chicago and Fendi
                  Frost to prepare and submit this complaint on my behalf.
                </span>
              </label>
              <div className="space-y-1.5">
                <Label htmlFor="signer-name">Type your full name to sign</Label>
                <Input
                  id="signer-name"
                  autoComplete="name"
                  className="h-12 text-base"
                  value={signerName}
                  onChange={(event) => setSignerName(event.target.value)}
                />
              </div>
              <Button type="submit" className="h-12 w-full text-base" disabled={busy || !accepted}>
                {phase.info.purpose === "standing_consent"
                  ? "Sign authorization"
                  : "Sign and open the secure browser"}
              </Button>
            </form>
          </section>
        ) : null}
      </div>

      {phase.kind === "browser" ? (
        <div className="mx-auto mt-2 w-full max-w-5xl pb-28">
          <p className="mb-3 text-sm text-muted-foreground">
            Sign in to {phase.info.portalLabel ?? "the portal"} yourself, including any code the
            site texts or emails you. When the account is open, hand the browser to Continuum.
            {phase.info.expiresAt ? ` This session ends ${formatWhen(phase.info.expiresAt)}.` : ""}
          </p>
          <iframe
            title="Secure browser — sign in here"
            src={phase.liveUrl}
            className="h-[70vh] w-full rounded-md border bg-white"
            allow="autoplay; clipboard-read; clipboard-write"
          />
          <div className="fixed inset-x-0 bottom-0 border-t bg-background/95 p-4 backdrop-blur">
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 sm:flex-row">
              <Button className="h-12 flex-1 text-base" disabled={busy} onClick={handover}>
                I&apos;m signed in, hand over
              </Button>
              <Button className="h-12 flex-1" variant="outline" disabled={busy} onClick={revoke}>
                Stop and revoke
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function StatusCard({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <section className="space-y-4 rounded-lg border p-4">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm leading-6 text-muted-foreground">{body}</p>
      {action}
    </section>
  );
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "soon";
  return date.toLocaleString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    day: "numeric",
  });
}
