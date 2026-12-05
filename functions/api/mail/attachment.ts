// GET /api/mail/attachment?id=<id>&n=<index>&name=<filename>&type=<mime>  -> download (never rendered inline)
import { type MailEnv, bad, mailboxOf } from "./_mail";

export const onRequestGet: PagesFunction<MailEnv> = async ({ request, env }) => {
  const box = await mailboxOf(request, env);
  if (!box) return bad("Not signed in", 401);
  const u = new URL(request.url);
  const id = u.searchParams.get("id") || "";
  const n = u.searchParams.get("n") || "";
  if (!/^[a-f0-9]{16}$/.test(id) || !/^\d{1,3}$/.test(n)) return bad("Bad request");
  const obj = await env.MAILBOX.get(`${box}/${id}/att/${n}`);
  if (!obj) return bad("Not found", 404);
  const name = (u.searchParams.get("name") || `attachment-${n}`).replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  return new Response(obj.body, {
    headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
  });
};
