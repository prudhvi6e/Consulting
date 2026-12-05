// POST /api/mail/login {user, password}  ·  POST /api/mail/logout  ·  GET /api/mail/me
import { type MailEnv, bad, clearCookie, json, mailboxOf, normBox, sessionCookie, verifyPassword } from "./_mail";

export const onRequestPost: PagesFunction<MailEnv> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (url.pathname.endsWith("/logout")) return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
  let body: { user?: string; password?: string } = {};
  try { body = await request.json(); } catch { /* fallthrough */ }
  const box = normBox(body.user || "");
  const stored = box ? await env.MAILKV.get(`user:${box}`) : null;
  // constant-ish work even for unknown users
  const ok = stored ? await verifyPassword(body.password || "", stored) : (await verifyPassword("x", "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="), false);
  if (!box || !ok) return bad("Wrong address or password", 401);
  return json({ ok: true, mailbox: box }, 200, { "Set-Cookie": await sessionCookie(env, box) });
};

export const onRequestGet: PagesFunction<MailEnv> = async ({ request, env }) => {
  const box = await mailboxOf(request, env);
  return box ? json({ mailbox: box, sending: !!env.RESEND_API_KEY }) : bad("Not signed in", 401);
};
