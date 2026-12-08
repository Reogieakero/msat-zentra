export const REFRESH_COOKIE_NAME = "zentra.refresh";

export const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

// Value prefix records whether the person asked to be remembered. A remembered
// cookie carries `Max-Age`; a session-only cookie omits it so the browser drops
// it on close. `/refresh` re-issues the same shape, so an open tab rotating its
// token can't silently upgrade a session-only login to a persistent one. The
// refresh JWT itself never starts with these markers, so legacy unprefixed
// cookies are read as remembered.
const PERSISTENT_PREFIX = "p.";
const SESSION_ONLY_PREFIX = "s.";

export interface CookieOptions {
  secure: boolean;
  maxAge?: number;
}

export interface RefreshCookieOptions extends CookieOptions {
  /** Persist across browser restarts (`remember me`). Default: true. */
  persistent?: boolean;
}

export interface RefreshCookie {
  token: string;
  persistent: boolean;
}

// `SameSite=Lax` is the default and is correct whenever the web app and this
// API share a registrable domain (e.g. zentra.school.ph + api.zentra.school.ph),
// because those are same-site even though they are cross-origin.
//
// On split hosting with no shared domain (a *.vercel.app frontend calling a
// *.onrender.com API) every request is cross-site, and a Lax cookie is simply
// not sent: login succeeds, then every refresh 401s. Such a deployment must set
// COOKIE_SAMESITE=none, which browsers only honour together with Secure.
function sameSiteSetting(): { value: "Lax" | "None"; requiresSecure: boolean } {
  const none = (process.env.COOKIE_SAMESITE ?? "").trim().toLowerCase() === "none";
  return none
    ? { value: "None", requiresSecure: true }
    : { value: "Lax", requiresSecure: false };
}

function serialize(
  name: string,
  value: string,
  { secure, maxAge }: CookieOptions,
): string {
  const sameSite = sameSiteSetting();
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/api/auth",
    "HttpOnly",
    `SameSite=${sameSite.value}`,
  ];
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  // SameSite=None without Secure is dropped by every browser, so a cross-site
  // deployment is forced secure even if a caller passed secure: false.
  if (secure || sameSite.requiresSecure) parts.push("Secure");
  return parts.join("; ");
}

export function setRefreshCookie(
  res: { setHeader: (name: string, value: string | string[]) => void },
  token: string,
  opts: RefreshCookieOptions,
): void {
  const persistent = opts.persistent ?? true;
  res.setHeader(
    "Set-Cookie",
    serialize(
      REFRESH_COOKIE_NAME,
      `${persistent ? PERSISTENT_PREFIX : SESSION_ONLY_PREFIX}${token}`,
      {
        secure: opts.secure,
        maxAge: persistent ? REFRESH_COOKIE_MAX_AGE : undefined,
      },
    ),
  );
}

export function clearRefreshCookie(
  res: { setHeader: (name: string, value: string | string[]) => void },
  opts: CookieOptions,
): void {
  res.setHeader(
    "Set-Cookie",
    serialize(REFRESH_COOKIE_NAME, "", { ...opts, maxAge: 0 }),
  );
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[name] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

export function getRefreshCookie(req: {
  headers: { cookie?: string };
}): RefreshCookie | null {
  const raw = parseCookies(req.headers.cookie)[REFRESH_COOKIE_NAME];
  if (!raw) return null;
  if (raw.startsWith(SESSION_ONLY_PREFIX)) {
    return { token: raw.slice(SESSION_ONLY_PREFIX.length), persistent: false };
  }
  if (raw.startsWith(PERSISTENT_PREFIX)) {
    return { token: raw.slice(PERSISTENT_PREFIX.length), persistent: true };
  }
  // Cookie minted before remember-me existed: keep it persistent.
  return { token: raw, persistent: true };
}

export function isSecureContext(): boolean {
  return process.env.NODE_ENV === "production";
}
