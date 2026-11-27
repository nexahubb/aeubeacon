import tls from 'node:tls';

export const MAX_RESPONSE_BYTES = 262_144; // 256 KB cap

export interface DnsResolver {
  resolveA(hostname: string): Promise<string[]>;
  resolveAaaa(hostname: string): Promise<string[]>;
  resolveCname?(hostname: string): Promise<string[]>;
}

export function isBlockedIpv4(ip: string): boolean {
  const match = ip.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return true;
  const nums = match.slice(1).map(Number);
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = nums;
  return (
    a === 0 || // 0.0.0.0/8 ("this network")
    a === 10 || // RFC1918 10.0.0.0/8
    a === 127 || // Loopback 127.0.0.0/8
    (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64.0.0/10
    (a === 169 && b === 254) || // Link-local & cloud metadata 169.254.0.0/16
    (a === 172 && b >= 16 && b <= 31) || // RFC1918 172.16.0.0/12
    (a === 192 && b === 168) || // RFC1918 192.168.0.0/16
    (a === 192 && b === 0 && (c === 0 || c === 2)) || // IETF / TEST-NET-1
    (a === 198 && (b === 18 || b === 19)) || // Benchmarking 198.18.0.0/15
    (a === 198 && b === 51 && c === 100) || // TEST-NET-2
    (a === 203 && b === 0 && c === 113) || // TEST-NET-3
    a >= 224 // Multicast & reserved 224.0.0.0/4+
  );
}

function parseIpv6ToHextets(rawIp: string): number[] | null {
  let ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) ip = ip.slice(0, zoneIdx);

  // Convert trailing embedded IPv4 (e.g. ::ffff:127.0.0.1 or ::127.0.0.1) to two 16-bit hextets
  const lastColon = ip.lastIndexOf(':');
  const tail = lastColon !== -1 ? ip.slice(lastColon + 1) : '';
  if (tail.includes('.')) {
    const v4Match = tail.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!v4Match) return null;
    const octets = v4Match.slice(1).map(Number);
    if (octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) return null;
    const h1 = ((octets[0] << 8) | octets[1]).toString(16);
    const h2 = ((octets[2] << 8) | octets[3]).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${h1}:${h2}`;
  }

  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) return null;

  let left: string[] = [];
  let right: string[] = [];
  if (doubleColonParts.length === 2) {
    left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
    right = doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    const zeros = Array<string>(missing).fill('0');
    const all = [...left, ...zeros, ...right];
    if (all.length !== 8) return null;
    return parseHexParts(all);
  }

  const parts = ip.split(':');
  if (parts.length !== 8) return null;
  return parseHexParts(parts);
}

function parseHexParts(parts: string[]): number[] | null {
  const out: number[] = [];
  for (const p of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
    out.push(Number.parseInt(p, 16));
  }
  return out;
}

export function isBlockedIpv6(ip: string): boolean {
  const h = parseIpv6ToHextets(ip);
  if (!h) return true;

  const isAllZeroPrefix6 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;
  // :: (unspecified) and ::1 (loopback)
  if (isAllZeroPrefix6 && h[5] === 0 && h[6] === 0 && (h[7] === 0 || h[7] === 1)) {
    return true;
  }
  // IPv4-mapped (::ffff:a.b.c.d) or IPv4-compatible (::a.b.c.d)
  if (isAllZeroPrefix6 && (h[5] === 0xffff || h[5] === 0)) {
    const embeddedV4 = `${(h[6] >> 8) & 0xff}.${h[6] & 0xff}.${(h[7] >> 8) & 0xff}.${h[7] & 0xff}`;
    return isBlockedIpv4(embeddedV4);
  }
  // Discard prefix 100::/64
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;
  // NAT64 64:ff9b::/96 & 64:ff9b:1::/48 (can tunnel arbitrary IPv4!)
  if (h[0] === 0x0064 && h[1] === 0xff9b) {
    const embeddedV4 = `${(h[6] >> 8) & 0xff}.${h[6] & 0xff}.${(h[7] >> 8) & 0xff}.${h[7] & 0xff}`;
    return h[1] === 0xff9b ? isBlockedIpv4(embeddedV4) || h[2] === 1 : true;
  }
  // Teredo 2001::/32 & Benchmarking 2001:2::/48
  if (h[0] === 0x2001 && (h[1] === 0x0000 || (h[1] === 0x0002 && h[2] === 0x0000))) return true;
  // 6to4 2002::/16 (embeds IPv4 in h[1], h[2])
  if (h[0] === 0x2002) {
    const embeddedV4 = `${(h[1] >> 8) & 0xff}.${h[1] & 0xff}.${(h[2] >> 8) & 0xff}.${h[2] & 0xff}`;
    return isBlockedIpv4(embeddedV4);
  }
  // ULA fc00::/7
  if ((h[0] & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10 & Site-local fec0::/10
  if ((h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((h[0] & 0xff00) === 0xff00) return true;

  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim().replace(/\.$/, '');
  if (
    !lower ||
    lower.length > 253 ||
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.arpa') ||
    lower.endsWith('.home') ||
    lower.endsWith('.lan') ||
    !lower.includes('.')
  ) {
    return true;
  }
  // Reject raw IPv4, octal/decimal/hex IP representations, and IPv6 literals outright
  if (/^\d+$/.test(lower) || /^0x[0-9a-f]+$/i.test(lower)) return true;
  if (/^[\d.]+$/.test(lower)) return true;
  if (lower.includes(':')) return true;
  // Strict FQDN label validation
  if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(lower)) {
    return true;
  }
  return false;
}

export function isDomainAuthorizedForWorkspace(targetHost: string, workspaceDomain: string): boolean {
  const cleanTarget = targetHost.toLowerCase().trim().replace(/\.$/, '').replace(/^www\./, '');
  const cleanWs = workspaceDomain
    .toLowerCase()
    .trim()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/\.$/, '')
    .replace(/^www\./, '');
  if (!cleanWs || isBlockedHostname(cleanWs)) return false;
  return cleanTarget === cleanWs || cleanTarget.endsWith(`.${cleanWs}`);
}

export interface PinnedResolution {
  ip: string;
  family: 4 | 6;
  allPublicIps: string[];
}

export async function resolveAndPinPublicIp(
  hostname: string,
  resolver: DnsResolver
): Promise<PinnedResolution | null> {
  if (isBlockedHostname(hostname)) return null;

  // Validate CNAME chain targets so aliases cannot pivot into .internal / localhost
  if (resolver.resolveCname) {
    try {
      const cnames = await resolver.resolveCname(hostname);
      for (const cname of cnames) {
        if (isBlockedHostname(cname)) {
          return null;
        }
      }
    } catch {
      // No CNAME record is normal for apex domains
    }
  }

  const publicV4: string[] = [];
  const publicV6: string[] = [];

  try {
    const aRecords = await resolver.resolveA(hostname);
    for (const ip of aRecords) {
      // Fail closed if ANY returned record resolves to a blocked/private range
      if (isBlockedIpv4(ip)) return null;
      publicV4.push(ip);
    }
  } catch {
    // A lookup absent
  }

  try {
    const aaaaRecords = await resolver.resolveAaaa(hostname);
    for (const ip of aaaaRecords) {
      // Fail closed if ANY AAAA record resolves to a blocked/private range
      if (isBlockedIpv6(ip)) return null;
      publicV6.push(ip);
    }
  } catch {
    // AAAA lookup absent
  }

  if (publicV4.length > 0) {
    return { ip: publicV4[0], family: 4, allPublicIps: [...publicV4, ...publicV6] };
  }
  if (publicV6.length > 0) {
    return { ip: publicV6[0], family: 6, allPublicIps: [...publicV6] };
  }
  return null;
}

export function validateAuditTargetUrl(rawDomain: string, workspaceDomain: string): {
  ok: true;
  hostname: string;
} | {
  ok: false;
  status: number;
  error: string;
} {
  const trimmed = rawDomain.trim();
  const normalizedInput = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(normalizedInput);
  } catch {
    return { ok: false, status: 400, error: 'Malformed domain format.' };
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.username ||
    parsedUrl.password ||
    (parsedUrl.port && parsedUrl.port !== '443') ||
    isBlockedHostname(parsedUrl.hostname)
  ) {
    return { ok: false, status: 400, error: 'Only public HTTPS domains on port 443 are permitted.' };
  }

  const cleanHost = parsedUrl.hostname.toLowerCase().replace(/\.$/, '');
  if (!isDomainAuthorizedForWorkspace(cleanHost, workspaceDomain)) {
    return {
      ok: false,
      status: 403,
      error: 'Audits are restricted to the domain registered on this workspace.',
    };
  }

  return { ok: true, hostname: cleanHost };
}

function decodeChunkedBody(rawChunked: string, maxBytes: number): string {
  let out = '';
  let idx = 0;
  while (idx < rawChunked.length && out.length < maxBytes) {
    const lineEnd = rawChunked.indexOf('\r\n', idx);
    if (lineEnd === -1) break;
    const sizeHex = rawChunked.slice(idx, lineEnd).split(';')[0].trim();
    const chunkSize = Number.parseInt(sizeHex, 16);
    if (!Number.isFinite(chunkSize) || chunkSize <= 0) break;
    const chunkStart = lineEnd + 2;
    const chunkEnd = Math.min(rawChunked.length, chunkStart + chunkSize);
    out += rawChunked.slice(chunkStart, chunkEnd);
    idx = chunkEnd + 2;
  }
  return out.slice(0, maxBytes);
}

// Opens TLS socket directly to the already-validated public IP (no second DNS resolution -> prevents DNS rebinding)
export async function pinnedHttpsGet(params: {
  hostname: string;
  pinnedIp: string;
  path: string;
  timeoutMs: number;
  maxBytes?: number;
}): Promise<{ status: number; body: string }> {
  const maxBytes = params.maxBytes ?? MAX_RESPONSE_BYTES;

  return new Promise((resolve, reject) => {
    let settled = false;
    const socket = tls.connect({
      host: params.pinnedIp,
      port: 443,
      servername: params.hostname,
      rejectUnauthorized: true,
    });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        socket.destroy();
        reject(new Error('Upstream TLS request timed out.'));
      }
    }, params.timeoutMs);

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const maxRawWithHeaders = maxBytes + 16_384;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();

      const totalLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }

      const rawText = new TextDecoder().decode(merged);
      const headerSplit = rawText.indexOf('\r\n\r\n');
      if (headerSplit === -1) {
        reject(new Error('Malformed HTTP response headers.'));
        return;
      }

      const headerBlock = rawText.slice(0, headerSplit);
      const bodyRaw = rawText.slice(headerSplit + 4);
      const statusMatch = headerBlock.match(/^HTTP\/\d\.\d\s+(\d{3})/i);
      const status = statusMatch ? Number(statusMatch[1]) : 0;

      // Reject 3xx redirects cleanly (manual redirect enforcement prevents redirect SSRF)
      if (status >= 300 && status < 400) {
        resolve({ status, body: '' });
        return;
      }

      const isChunked = /transfer-encoding:\s*chunked/i.test(headerBlock);
      const body = isChunked ? decodeChunkedBody(bodyRaw, maxBytes) : bodyRaw.slice(0, maxBytes);
      resolve({ status, body });
    };

    socket.on('secureConnect', () => {
      const safePath = params.path.startsWith('/') ? params.path : `/${params.path}`;
      const reqLines = [
        `GET ${safePath} HTTP/1.1`,
        `Host: ${params.hostname}`,
        'User-Agent: AEOBeacon-AuditBot/1.0',
        'Accept: text/html,text/plain;q=0.9',
        'Accept-Encoding: identity',
        'Connection: close',
        '',
        '',
      ].join('\r\n');
      socket.write(reqLines);
    });

    socket.on('data', (chunk: Uint8Array) => {
      totalBytes += chunk.byteLength;
      if (totalBytes <= maxRawWithHeaders) {
        chunks.push(chunk);
      } else {
        const remaining = maxRawWithHeaders - (totalBytes - chunk.byteLength);
        if (remaining > 0) {
          chunks.push(chunk.slice(0, remaining));
        }
        finish();
      }
    });

    socket.on('end', finish);
    socket.on('close', finish);
    socket.on('error', (err: Error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        reject(err);
      }
    });
  });
}
