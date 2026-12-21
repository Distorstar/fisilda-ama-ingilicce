import { isIP } from 'node:net';

const FIELD = /"(?:url|host)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
const NETWORK_SCHEMES = new Set(['http:', 'https:', 'ws:', 'wss:']);
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function decode(raw) {
  try {
    return JSON.parse(`"${raw}"`);
  } catch {
    return raw;
  }
}

function remoteHost(value) {
  // A bare IPv6 host such as 'fe80::1' would otherwise read as a URL scheme.
  const ip = [value, value.replace(/:\d+$/, '')].find((v) => isIP(v));
  if (ip) return ip.toLowerCase();
  // 'localhost:5173' also parses as a URL whose scheme is 'localhost:'.
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^/:]+:\d+$/.test(value)) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return value;
    }
    return NETWORK_SCHEMES.has(url.protocol) ? url.hostname : null;
  }
  const host = value.toLowerCase();
  return /^(\[[^\]]*\]|[^:]*):\d+$/.exec(host)?.[1] ?? host;
}

export function externalRequests(netLogText) {
  const offenders = new Set();
  for (const [, raw] of netLogText.matchAll(FIELD)) {
    const value = decode(raw);
    if (!value) continue;
    const host = remoteHost(value);
    if (host !== null && !LOOPBACK.has(host)) offenders.add(value);
  }
  return [...offenders];
}
