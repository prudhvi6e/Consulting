// GET /api/mail/message?k=<revts>:<id>   -> parsed message JSON (marks read)
// DELETE /api/mail/message?k=...         -> removes message + attachments
import { type MailEnv, bad, json, mailboxOf } from "./_mail";

const parseKey = (url: URL) => {
  const k = url.searchParams.get("k") || "";
  const m = k.match(/^(\d{13}):([a-f0-9]{16})$/);
  return m ? { k, id: m[2] } : null;
};

export const onRequestGet: PagesFunction<MailEnv> = async ({ request, env }) => {
  const box = await mailboxOf(request, env);
  if (!box) return bad("Not signed in", 401);
  const key = parseKey(new URL(request.url));
  if (!key) return bad("Bad message key");
  const obj = await env.MAILBOX.get(`${box}/${key.id}.json`);
  if (!obj) return bad("Message not found", 404);
  const kvKey = `m:${box}:${key.k}`;
  const { value, metadata } = await env.MAILKV.getWithMetadata(kvKey);
  const md = metadata as Record<string, unknown> | null;
  if (value !== null && md && !md.r) await env.MAILKV.put(kvKey, "1", { metadata: { ...md, r: 1 } });
  return new Response(obj.body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store" } });
};

export const onRequestDelete: PagesFunction<MailEnv> = async ({ request, env }) => {
  const box = await mailboxOf(request, env);
  if (!box) return bad("Not signed in", 401);
  const key = parseKey(new URL(request.url));
  if (!key) return bad("Bad message key");
  const att = await env.MAILBOX.list({ prefix: `${box}/${key.id}/att/` });
  await env.MAILBOX.delete([`${box}/${key.id}.json`, `${box}/${key.id}.eml`, ...att.objects.map((o) => o.key)]);
  await env.MAILKV.delete(`m:${box}:${key.k}`);
  return json({ ok: true });
};
