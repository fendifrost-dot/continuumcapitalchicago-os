import { assertPortalUrl } from "./rules.ts";

export type CdpSocket = {
  ready: Promise<void>;
  send(data: string): void;
  close(): void;
  onmessage: ((data: string) => void) | null;
  onerror: ((message: string) => void) | null;
  onclose: (() => void) | null;
};

type CdpMessage = {
  id?: number;
  result?: {
    targetInfos?: { targetId?: string; type?: string }[];
    sessionId?: string;
  };
  error?: { message?: string };
};

/**
 * Opens the allowlisted portal in the cloud browser before the human sees it.
 * Failures stay generic so a CDP address never lands in a log line.
 */
export async function navigateOverCdp(
  cdpUrl: string,
  targetUrl: string,
  open: (url: string) => CdpSocket,
  timeoutMs = 8000,
): Promise<void> {
  assertPortalUrl(targetUrl);
  if (!cdpUrl.startsWith("ws://") && !cdpUrl.startsWith("wss://")) {
    throw new Error("Could not open the portal.");
  }
  const socket = open(cdpUrl);
  socket.ready.catch(() => undefined);
  const pending = new Map<number, (message: CdpMessage) => void>();
  let nextId = 1;
  socket.onmessage = (raw) => {
    let message: CdpMessage;
    try {
      message = JSON.parse(raw) as CdpMessage;
    } catch {
      return;
    }
    if (message.id && pending.has(message.id)) {
      const resolve = pending.get(message.id);
      pending.delete(message.id);
      resolve?.(message);
    }
  };

  const call = (method: string, params?: Record<string, unknown>, sessionId?: string) =>
    new Promise<CdpMessage>((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Could not open the portal."));
      }, timeoutMs);
      pending.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error("Could not open the portal."));
        else resolve(message);
      });
      const payload: Record<string, unknown> = { id, method };
      if (params) payload.params = params;
      if (sessionId) payload.sessionId = sessionId;
      socket.send(JSON.stringify(payload));
    });

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Could not open the portal.")), timeoutMs);
      socket.ready.then(
        () => {
          clearTimeout(timer);
          resolve();
        },
        () => {
          clearTimeout(timer);
          reject(new Error("Could not open the portal."));
        },
      );
    });
    const targets = await call("Target.getTargets");
    const page = targets.result?.targetInfos?.find(
      (target) => target.type === "page" && target.targetId,
    );
    if (!page?.targetId) {
      await call("Target.createTarget", { url: targetUrl });
      return;
    }
    const attached = await call("Target.attachToTarget", {
      targetId: page.targetId,
      flatten: true,
    });
    const sessionId = attached.result?.sessionId;
    if (!sessionId) throw new Error("Could not open the portal.");
    await call("Page.navigate", { url: targetUrl }, sessionId);
  } finally {
    socket.close();
  }
}

export function openCdpSocket(url: string): CdpSocket {
  const ws = new WebSocket(url);
  let resolveReady: () => void = () => undefined;
  let rejectReady: (error: Error) => void = () => undefined;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  ready.catch(() => undefined);
  const socket: CdpSocket = {
    ready,
    send(data: string) {
      ws.send(data);
    },
    close() {
      ws.close();
    },
    onmessage: null,
    onerror: null,
    onclose: null,
  };
  ws.addEventListener("open", () => resolveReady());
  ws.addEventListener("message", (event) => {
    void messageText(event.data).then((data) => socket.onmessage?.(data));
  });
  ws.addEventListener("error", () => {
    socket.onerror?.("cdp connection failed");
    rejectReady(new Error("Could not open the portal."));
  });
  ws.addEventListener("close", () => socket.onclose?.());
  return socket;
}

async function messageText(data: unknown): Promise<string> {
  if (typeof data === "string") return data;
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
  if (ArrayBuffer.isView(data)) return new TextDecoder().decode(data as ArrayBufferView);
  if (typeof Blob !== "undefined" && data instanceof Blob) return data.text();
  return "";
}
