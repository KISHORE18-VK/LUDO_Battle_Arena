/* Shared test utilities: fetch mock with route handler + fake WebSocket. */

import { vi } from "vitest";
import type { WebSocketLike } from "@/services/realtime";

export interface FetchCall {
  method: string;
  path: string;
  url: string;
  body: unknown;
  headers: Record<string, string>;
}

export interface MockResult {
  status?: number;
  body?: unknown;
  /** Raw response text (takes precedence over `body`; e.g. malformed JSON). */
  raw?: string;
}

export type MockHandler = (call: FetchCall) => MockResult | undefined;

function jsonResponse(result: MockResult): Response {
  const status = result.status ?? 200;
  const raw = result.raw !== undefined ? result.raw : result.body === undefined ? "" : JSON.stringify(result.body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => raw,
  } as unknown as Response;
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details: Record<string, unknown> = {},
): MockResult {
  return { status, body: { detail: { code, message, details } } };
}

/** Install a `fetch` mock that delegates to `handler`; unmatched calls return 404. */
export function installFetch(handler: MockHandler) {
  const calls: FetchCall[] = [];
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const parsed = new URL(url, "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    const bodyText = typeof init?.body === "string" ? init.body : undefined;
    const call: FetchCall = {
      method,
      path: parsed.pathname,
      url,
      body: bodyText ? (JSON.parse(bodyText) as unknown) : undefined,
      headers: { ...((init?.headers as Record<string, string> | undefined) ?? {}) },
    };
    calls.push(call);
    const result = handler(call) ?? apiError(404, "NOT_FOUND", `No mock for ${method} ${call.path}`);
    return jsonResponse(result);
  });
  vi.stubGlobal("fetch", mock);
  return { mock, calls };
}

/** Explicitly flush the microtask queue a few times. */
export async function flush(times = 3): Promise<void> {
  for (let index = 0; index < times; index += 1) {
    await Promise.resolve();
  }
}

export class FakeWebSocket implements WebSocketLike {
  static instances: FakeWebSocket[] = [];

  readyState = 0;
  url: string;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code?: number; reason?: string; wasClean?: boolean }) => void) | null =
    null;
  onerror: ((event: unknown) => void) | null = null;
  sent: string[] = [];
  closeCalls: Array<{ code?: number; reason?: string }> = [];

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3;
    this.closeCalls.push({ code, reason });
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }

  serverClose(code = 1006, reason = ""): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  emit(message: unknown): void {
    this.onmessage?.({
      data: typeof message === "string" ? message : JSON.stringify(message),
    });
  }

  messages(): Array<Record<string, unknown>> {
    return this.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
  }

  lastMessage(): Record<string, unknown> | undefined {
    return this.messages().at(-1);
  }
}

export function installWebSocket() {
  const original = (globalThis as { WebSocket?: unknown }).WebSocket;
  FakeWebSocket.instances = [];
  (globalThis as { WebSocket?: unknown }).WebSocket = FakeWebSocket;
  return {
    sockets: FakeWebSocket.instances,
    restore() {
      (globalThis as { WebSocket?: unknown }).WebSocket = original;
      FakeWebSocket.instances = [];
    },
  };
}

export { };
