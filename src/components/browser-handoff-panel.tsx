import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, MonitorSmartphone } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import {
  callHandoff,
  handoffUrl,
  type HandoffAuthorization,
  type HandoffPayload,
  type HandoffSessionSummary,
} from "@/lib/browser-handoff-client";

export function BrowserHandoffPanel({ clientId }: { clientId: string }) {
  const [portal, setPortal] = useState("cfpb");
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<HandoffPayload | null>(null);
  const [master, setMaster] = useState<HandoffPayload | null>(null);
  const [attestName, setAttestName] = useState("");
  const [attestDoc, setAttestDoc] = useState("");
  const [attestAccepted, setAttestAccepted] = useState(false);
  const [rows, setRows] = useState<{
    authorizations: HandoffAuthorization[];
    sessions: HandoffSessionSummary[];
  }>({ authorizations: [], sessions: [] });
  const [providerNote, setProviderNote] = useState<string | null>(null);

  const { data: documents } = useQuery({
    queryKey: ["handoff-documents", clientId],
    queryFn: async () => {
      const { data } = await supabase
        .from("documents")
        .select("id, file_name, folder")
        .eq("client_id", clientId)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const refresh = async () => {
    const [list, status] = await Promise.all([
      callHandoff({ action: "list", clientId }),
      callHandoff({ action: "provider_status" }),
    ]);
    if (list.authorizations && list.sessions) {
      setRows({ authorizations: list.authorizations, sessions: list.sessions });
    } else if (list.error) {
      toast.error(list.error);
    }
    setProviderNote(status.configured ? null : (status.error ?? "Browser Use is not configured."));
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const copy = async (value: string) => {
    await navigator.clipboard.writeText(value);
    toast.success("Copied");
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const [list, status] = await Promise.all([
        callHandoff({ action: "list", clientId }),
        callHandoff({ action: "provider_status" }),
      ]);
      if (!active) return;
      if (list.authorizations && list.sessions) {
        setRows({ authorizations: list.authorizations, sessions: list.sessions });
      }
      setProviderNote(
        status.configured ? null : (status.error ?? "Browser Use is not configured."),
      );
    })();
    return () => {
      active = false;
    };
  }, [clientId]);

  const activeAuthorization = rows.authorizations.some(
    (row) =>
      !row.revokedAt && (row.kind === "standing_consent" || row.kind === "written_attestation"),
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <MonitorSmartphone className="h-4 w-4" />
            Browser handoff
          </CardTitle>
          <Button
            size="sm"
            variant="outline"
            onClick={() => run(async () => undefined)}
            disabled={busy}
          >
            Refresh
          </Button>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            Send a client a one-time link so they can sign the authorization and sign in to their
            own portal. Or, when a standing authorization is on file, open a master browser and sign
            in yourself, then hand it to the agent.
          </p>
          {providerNote ? (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-foreground">
              {providerNote} A link can still be created. The browser starts only after Browser Use
              is configured.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Client sign-in link</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label>Portal</Label>
            <Select value={portal} onValueChange={setPortal}>
              <SelectTrigger className="w-full sm:w-80">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cfpb">CFPB complaint</SelectItem>
                <SelectItem value="state_ag">Illinois Attorney General</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button
            disabled={busy}
            onClick={() =>
              run(async () => {
                const result = await callHandoff({
                  action: "create_client_link",
                  clientId,
                  portal,
                });
                if (!result.ok || !result.path || !result.agentToken) {
                  toast.error(result.error ?? "The link could not be created.");
                  return;
                }
                setIssued(result);
                toast.success("Client link created. Copy it now.");
              })
            }
          >
            Create client link
          </Button>
          {issued?.path ? (
            <SecretBlock
              label={issued.agentToken ? "Client link" : "Consent link"}
              url={handoffUrl(issued.path)}
              agentToken={issued.agentToken}
              sessionId={issued.sessionId ?? ""}
              onCopy={copy}
            />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Authorization on file</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {rows.authorizations.length ? (
            <ul className="space-y-2 text-sm">
              {rows.authorizations.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b pb-2"
                >
                  <span>
                    {labelKind(row.kind)} · {row.signerName} ·{" "}
                    {row.revokedAt ? "revoked" : "on file"}
                  </span>
                  {!row.revokedAt ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const result = await callHandoff({
                            action: "revoke_authorization",
                            authorizationId: row.id,
                          });
                          if (!result.ok) toast.error(result.error ?? "Could not revoke.");
                        })
                      }
                    >
                      Revoke
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No authorization recorded yet.</p>
          )}

          <div className="space-y-2">
            <p className="text-sm font-medium">Client signs once</p>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const result = await callHandoff({ action: "create_standing_link", clientId });
                  if (!result.ok || !result.path) {
                    toast.error(result.error ?? "The consent link could not be created.");
                    return;
                  }
                  setIssued({ ...result, agentToken: undefined });
                  toast.success("Consent link created.");
                })
              }
            >
              Create consent link
            </Button>
          </div>

          <form
            className="space-y-3 rounded-md border p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const result = await callHandoff({
                  action: "attest",
                  clientId,
                  signerName: attestName,
                  documentId: attestDoc,
                  accepted: attestAccepted,
                });
                if (!result.ok) {
                  toast.error(result.error ?? "The attestation could not be saved.");
                  return;
                }
                toast.success("Written authorization recorded.");
                setAttestAccepted(false);
              });
            }}
          >
            <p className="text-sm font-medium">Or attest to written authorization</p>
            <p className="text-xs text-muted-foreground">
              Upload the client&apos;s written authorization on the Documents tab, then select it
              here. This does not store a portal password.
            </p>
            <Select value={attestDoc} onValueChange={setAttestDoc}>
              <SelectTrigger>
                <SelectValue placeholder="Select the authorization document" />
              </SelectTrigger>
              <SelectContent>
                {(documents ?? []).map((document) => (
                  <SelectItem key={document.id} value={document.id}>
                    {document.folder}: {document.file_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="space-y-1.5">
              <Label htmlFor="attest-name">Your name</Label>
              <Input
                id="attest-name"
                value={attestName}
                onChange={(event) => setAttestName(event.target.value)}
              />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox
                checked={attestAccepted}
                onCheckedChange={(value) => setAttestAccepted(value === true)}
                className="mt-0.5"
              />
              <span>
                I attest that this client has given written authorization for Continuum Capital
                Chicago and Fendi Frost to prepare and submit complaints on their behalf, and that
                the selected document is that authorization.
              </span>
            </label>
            <Button
              type="submit"
              variant="outline"
              disabled={busy || !attestAccepted || !attestDoc}
            >
              Record written authorization
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Master browser</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {activeAuthorization
              ? "A standing authorization is on file. You sign in, then hand the same browser to the agent."
              : "A standing client consent or a written authorization has to be on file first."}
          </p>
          <Button
            disabled={busy || !activeAuthorization}
            onClick={() =>
              run(async () => {
                const result = await callHandoff({
                  action: "create_master_session",
                  clientId,
                  portal,
                });
                if (!result.ok || !result.liveUrl) {
                  toast.error(result.error ?? "The master browser could not be started.");
                  return;
                }
                setMaster(result);
              })
            }
          >
            Start master browser
          </Button>
          {master?.liveUrl ? (
            <div className="space-y-3">
              {master.path && master.agentToken ? (
                <SecretBlock
                  label="Master link"
                  url={handoffUrl(master.path)}
                  agentToken={master.agentToken}
                  sessionId={master.sessionId ?? ""}
                  onCopy={copy}
                />
              ) : null}
              <iframe
                title="Master browser"
                src={master.liveUrl}
                className="h-[70vh] w-full rounded-md border bg-white"
                allow="autoplay; clipboard-read; clipboard-write"
              />
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  disabled={busy || !master.path}
                  onClick={() =>
                    run(async () => {
                      const token = master.path?.split("/").pop() ?? "";
                      const result = await callHandoff({ action: "handover", token });
                      if (!result.ok) toast.error(result.error ?? "Could not hand over.");
                      else toast.success("Handed to the agent.");
                    })
                  }
                >
                  I&apos;m signed in, hand over
                </Button>
                <Button
                  variant="outline"
                  disabled={busy || !master.sessionId}
                  onClick={() =>
                    run(async () => {
                      const result = await callHandoff({
                        action: "stop",
                        sessionId: master.sessionId,
                      });
                      if (!result.ok) toast.error(result.error ?? "Could not stop the browser.");
                      else {
                        setMaster(null);
                        toast.success("Browser stopped.");
                      }
                    })
                  }
                >
                  Stop browser
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Recent sessions</CardTitle>
        </CardHeader>
        <CardContent>
          {rows.sessions.length ? (
            <ul className="space-y-2 text-sm">
              {rows.sessions.map((session) => (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b pb-2"
                >
                  <span>
                    {session.mode} · {session.portal} · {session.status}
                  </span>
                  {["awaiting_consent", "awaiting_login", "handed_over", "agent_active"].includes(
                    session.status,
                  ) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const result = await callHandoff({
                            action: "stop",
                            sessionId: session.id,
                          });
                          if (!result.ok)
                            toast.error(result.error ?? "Could not stop the browser.");
                        })
                      }
                    >
                      Stop
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No sessions yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SecretBlock({
  label,
  url,
  agentToken,
  sessionId,
  onCopy,
}: {
  label: string;
  url: string;
  agentToken?: string;
  sessionId: string;
  onCopy: (value: string) => Promise<void>;
}) {
  return (
    <div className="space-y-3 rounded-md border bg-muted/40 p-3 text-sm">
      <div className="space-y-1">
        <p className="font-medium">{label}</p>
        <p className="break-all font-mono text-xs">{url}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => onCopy(url)}>
          <Copy className="h-3.5 w-3.5" /> Copy link
        </Button>
      </div>
      {agentToken ? (
        <div className="space-y-1">
          <p className="font-medium">Agent token — shown once</p>
          <p className="text-xs text-muted-foreground">
            Put this token in the agent with session {sessionId}. It cannot be shown again. It does
            not work until the browser is handed over.
          </p>
          <p className="break-all font-mono text-xs">{agentToken}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => onCopy(agentToken)}>
            <Copy className="h-3.5 w-3.5" /> Copy agent token
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function labelKind(kind: string): string {
  if (kind === "standing_consent") return "Client consent";
  if (kind === "written_attestation") return "Written authorization";
  return "This session";
}
