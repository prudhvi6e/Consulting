// POST /api/mail/send {to, cc?, subject, text, inReplyTo?}  — sends as the signed-in mailbox via Resend.
// Needs secret RESEND_API_KEY and the domain psrao.co.in verified in Resend (DKIM/SPF records). Until then: 503.
import { type MailEnv, bad, json, mailboxOf } from "./_mail";

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export const onRequestPost: PagesFunction<MailEnv> = async ({ request, env }) => {
  const box = await mailboxOf(request, env);
  if (!box) return bad("Not signed in", 401);
  if (!env.RESEND_API_KEY) return bad("Sending is not configured yet. Ask the admin to add the Resend key.", 503);
  let b: { to?: string; cc?: string; subject?: string; text?: string; inReplyTo?: string } = {};
  try { b = await request.json(); } catch { return bad("Invalid JSON"); }
  const split = (s?: string) => (s || "").split(/[,;\s]+/).filter(Boolean);
  const to = split(b.to), cc = split(b.cc);
  if (!to.length || [...to, ...cc].some((e) => !EMAIL.test(e)) || to.length + cc.length > 20) return bad("Check the recipient addresses");
  if (!b.subject && !b.text) return bad("Empty message");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `PS Rao & Associates <${box}>`, to, cc: cc.length ? cc : undefined, reply_to: box,
      subject: (b.subject || "(no subject)").slice(0, 200), text: (b.text || "").slice(0, 200_000),
      headers: b.inReplyTo ? { "In-Reply-To": b.inReplyTo, References: b.inReplyTo } : undefined,
    }),
  });
  if (!r.ok) return bad(`Send failed (${r.status})`, 502);
  return json({ ok: true });
};
