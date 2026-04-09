/**
 * Block SSRF targets.
 *
 * Two modes controlled by `options.allowLocal`:
 *
 *  - **strict** (default, `allowLocal: false`):
 *    Blocks cloud metadata, loopback, link-local, 0.0.0.0, RFC 1918,
 *    and IPv6 private ranges.  Use for outbound calls to external APIs
 *    (OpenAI, Anthropic, etc.) where localhost is never expected.
 *
 *  - **local-friendly** (`allowLocal: true`):
 *    Only blocks cloud metadata endpoints (169.254.169.254, metadata.google.internal).
 *    Use for user-configured local services (ComfyUI, MCP servers, self-hosted LLMs)
 *    where localhost / RFC 1918 addresses are normal and expected.
 *
 * Returns true if the URL should be blocked.
 */
export function isBlockedSsrfTarget(urlStr: string, options?: { allowLocal?: boolean }): boolean {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    const bare = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;

    // Always block cloud metadata endpoints regardless of mode
    if (bare === "169.254.169.254" || bare === "metadata.google.internal") return true;

    // In local-friendly mode, only block cloud metadata — allow everything else
    if (options?.allowLocal) return false;

    // Strict mode: block all private/loopback/link-local addresses
    if (bare === "localhost" || bare === "::1") return true;
    if (bare === "0.0.0.0") return true;
    if (/^127\.\d+\.\d+\.\d+$/.test(bare)) return true;
    if (bare.startsWith("169.254.")) return true;
    // Block IPv6 unique-local (fc00::/7) and link-local (fe80::/10)
    if (bare.startsWith("fc") || bare.startsWith("fd") || bare.startsWith("fe80:")) return true;
    // Handle IPv6-mapped IPv4: ::ffff: prefix with dot-decimal (pre-normalization input)
    if (bare.startsWith("::ffff:")) {
      const mapped = bare.slice(7);
      if (isBlockedIpv4(mapped)) return true;
      if (isBlockedIpv4FromHexGroups(mapped)) return true;
    }
    if (isBlockedIpv4(bare)) return true;
    return false;
  } catch {
    return true;
  }
}

/**
 * Decode two colon-separated hex groups (as produced by URL normalization of
 * ::ffff:<ipv4>) back to dotted-decimal and check against blocked ranges.
 * Example: "a00:1" → 10.0.0.1, "c0a8:101" → 192.168.1.1
 */
function isBlockedIpv4FromHexGroups(hexGroups: string): boolean {
  const m = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(hexGroups);
  if (!m) return false;
  const combined = (parseInt(m[1], 16) << 16) | parseInt(m[2], 16);
  const a = (combined >>> 24) & 0xff;
  const b = (combined >>> 16) & 0xff;
  const dotted = `${a}.${b}.${(combined >>> 8) & 0xff}.${combined & 0xff}`;
  return isBlockedIpv4(dotted);
}

function isBlockedIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length === 4 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b] = parts.map(Number);
    if (a === 127) return true;
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }
  return false;
}
