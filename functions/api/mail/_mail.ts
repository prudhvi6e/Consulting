// Shared helpers for the webmail (functions/api/mail/*). Mailboxes live in KV `psrao-mail` (binding MAILKV)
// and R2 `psrao-mail` (binding MAILBOX); users are KV `user:<mailbox>` -> PBKDF2 hash. Web-standard APIs only.
import { hashPassword, verifyPassword, json, bad } from "../_cms";

export { hashPassword, verifyPassword, json, bad };

export type MailEnv = {
  MAILKV: KVNamespace;
  MAILBOX: R2Bucket;
  ADMIN_SESSION_SECRET?: string;
  MAIL_SESSION_SECRET?: string;
  RESEND_API_KEY?: string;
};

const enc = new TextEncoder();
const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const b64url = (s: string) => s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
const COOKIE = "psrao_mail";
const TTL = 60 * 60 * 24 * 14;

const secretOf = (env: MailEnv) => (env.MAIL_SESSION_SECRET || (env.ADMIN_SESSION_SECRET ? env.ADMIN_SESSION_SECRET + ":mail" : ""));

async function sign(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(b64(await crypto.subtle.sign("HMAC", key, enc.encode(data))));
}

export async function sessionCookie(env: MailEnv, box: string) {
  const s = secretOf(env);
  if (!s) throw new Error("mail session secret not set");
  const payload = b64url(btoa(JSON.stringify({ b: box, exp: Math.floor(Date.now() / 1000) + TTL })));
  return `${COOKIE}=${payload}.${await sign(s, payload)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${TTL}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

/** Returns the signed-in mailbox address (e.g. info@psrao.co.in) or null. */
export async function mailboxOf(request: Request, env: MailEnv): Promise<string | null> {
  const s = secretOf(env);
  if (!s) return null;
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const [payload, sig] = m[1].split(".");
  if (!payload || !sig || (await sign(s, payload)) !== sig) return null;
  try {
    const d = JSON.parse(atob(unb64url(payload))) as { b: string; exp: number };
    return d.exp > Math.floor(Date.now() / 1000) ? d.b : null;
  } catch {
    return null;
  }
}

export const MAILBOXES = ["info", "appointments", "media", "admin", "career", "kvs"];
export const normBox = (s: string) => {
  const local = s.trim().toLowerCase().split("@")[0];
  return MAILBOXES.includes(local) ? `${local}@psrao.co.in` : null;
};
