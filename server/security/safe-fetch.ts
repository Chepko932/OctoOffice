import { Agent, fetch as undiciFetch } from "undici";
import type { LookupFunction } from "node:net";
import { assertSsrfSafeUrl, type SsrfPinnedAddress } from "./ssrf.ts";

/**
 * Build a request-scoped undici dispatcher whose `connect.lookup` always
 * returns the pinned IP family + address.  This means the HTTP client will
 * NOT perform its own DNS resolution — eliminating the TOCTOU window between
 * `assertSsrfSafeUrl()` (which validates the IP) and the eventual TCP
 * connection (which would otherwise re-resolve the hostname, possibly to a
 * private/metadata IP under a DNS-rebinding attack).
 *
 * The original URL (and therefore the original Host header + TLS SNI) is
 * preserved untouched, so HTTPS certificate validation still matches the
 * advertised hostname.  Only the underlying `socket.connect()` lookup is
 * pinned.
 */
export function createPinnedDispatcher(pin: SsrfPinnedAddress): Agent {
  const lookup: LookupFunction = (_hostname, _options, cb) => {
    // undici types `LookupFunction` matches `dns.lookup`'s signature.
    // We always answer with the pinned IP — never re-resolve.
    cb(null, pin.ip, pin.family);
  };

  return new Agent({
    connect: { lookup },
  });
}

/**
 * Options accepted by {@link safeFetch}.  Mirrors `RequestInit` plus an
 * `allowLocal` flag forwarded to {@link assertSsrfSafeUrl} for call sites
 * that legitimately target local services (Ollama, LM Studio, etc.).
 */
export interface SafeFetchInit extends RequestInit {
  allowLocal?: boolean;
}

/**
 * SSRF-safe drop-in replacement for `fetch(url, init)`.
 *
 * Pipeline:
 *   1. Calls {@link assertSsrfSafeUrl} which resolves DNS once and validates
 *      every returned IP against the blocklist.  Throws {@link SsrfBlockedError}
 *      on any private / loopback / link-local / cloud-metadata target.
 *   2. Builds a request-scoped undici `Agent` whose `connect.lookup` always
 *      returns the validated IP — closing the rebinding TOCTOU window.
 *   3. Performs the fetch with that dispatcher; the original URL is used as-is
 *      so Host header and TLS SNI/SAN matching stay correct.
 *   4. Closes the dispatcher after the response body is consumed (or on error).
 *
 * Behavioural compatibility: the returned `Response` is undici's web-Fetch
 * implementation, which is the same surface area Node's global `fetch` exposes
 * (it IS the global fetch backend on Node 18+).  Streaming SSE via
 * `response.body` works identically.
 *
 * @throws {SsrfBlockedError} if the URL targets a blocked address range or the
 *   hostname resolves to one.
 */
export async function safeFetch(url: string, init?: SafeFetchInit): Promise<Response> {
  const { allowLocal, ...rest } = init ?? {};
  const pin = await assertSsrfSafeUrl(url, { allowLocal: !!allowLocal });
  const dispatcher = createPinnedDispatcher(pin);

  let response: Response;
  try {
    // undici's fetch returns its own Response class; cast to the global
    // `Response` for callers — the runtime shape is identical.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    response = (await undiciFetch(url, { ...(rest as any), dispatcher })) as unknown as Response;
  } catch (err) {
    await dispatcher.close().catch(() => {});
    throw err;
  }

  // Tear down the dispatcher after the response settles.  `Agent.close()`
  // drains idle keep-alive sockets but does NOT abort in-flight streams, so
  // it is safe to call while the body is still being consumed by an SSE
  // parser.  The dispatcher is dedicated to this one request, so closing it
  // immediately frees the pool once the stream finishes.
  queueMicrotask(() => {
    dispatcher.close().catch(() => {
      // Best-effort teardown; ignore close errors.
    });
  });

  return response;
}
