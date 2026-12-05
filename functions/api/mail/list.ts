// GET /api/mail/list?cursor=...  -> newest-first inbox page for the signed-in mailbox
import { type MailEnv, bad, json, mailboxOf } from "./_mail";

export const onRequestGet: PagesFunction<MailEnv> = async ({ request, env }) => {
  const box = await mailboxOf(request, env);
  if (!box) return bad("Not signed in", 401);
  const cursor = new URL(request.url).searchParams.get("cursor") || undefined;
  const r = await env.MAILKV.list<{ f: string; t: string; s: string; p: string; d: number; z: number; a: number; r?: number }>({ prefix: `m:${box}:`, limit: 50, cursor });
  return json({
    mailbox: box,
    messages: r.keys.map((k) => ({ k: k.name.slice(`m:${box}:`.length), ...(k.metadata as object), unread: !(k.metadata as { r?: number } | null)?.r })),
    next: r.list_complete ? null : r.cursor,
  });
};
