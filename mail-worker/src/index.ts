// PS Rao mail receiver — Cloudflare Email Worker.
// Cloudflare Email Routing hands every message for @psrao.co.in / @psraoassociates.com to this worker.
// It stores the raw .eml in R2 (bucket psrao-mail) and a small index entry in KV (psrao-mail), so the
// webmail at https://psrao.co.in/webmail can list and read it. If storing fails the message is forwarded
// to FALLBACK_FORWARD (a verified destination address) so mail is never silently lost.
import PostalMime from "postal-mime";

interface Env {
  MAILKV: KVNamespace;
  MAILBOX: R2Bucket;
  FALLBACK_FORWARD?: string;
}

// Real mailboxes. Anything else on either domain goes to CATCH_ALL.
const MAILBOXES = ["info", "appointments", "media", "admin", "career", "kvs"];
const CATCH_ALL = "admin";
const MAIN_DOMAIN = "psrao.co.in";

export const mailboxFor = (to: string): string => {
  const local = to.toLowerCase().split("@")[0].split("+")[0];
  return `${MAILBOXES.includes(local) ? local : CATCH_ALL}@${MAIN_DOMAIN}`;
};

const revTs = (t: number) => String(9_999_999_999_999 - t).padStart(13, "0");

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    try {
      const box = mailboxFor(message.to);
      const raw = await new Response(message.raw).arrayBuffer();
      const parsed = await PostalMime.parse(raw);
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      const now = Date.now();
      const text = (parsed.text || parsed.html?.replace(/<[^>]+>/g, " ") || "").replace(/\s+/g, " ").trim();
      await env.MAILBOX.put(`${box}/${id}.eml`, raw, { httpMetadata: { contentType: "message/rfc822" } });
      // Parsed copy for the webmail (attachments stored separately, referenced by index).
      const atts: { n: number; name: string; type: string; size: number }[] = [];
      let n = 0;
      for (const a of parsed.attachments || []) {
        const content = a.content as ArrayBuffer | string;
        const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
        await env.MAILBOX.put(`${box}/${id}/att/${n}`, bytes);
        atts.push({ n, name: a.filename || `attachment-${n}`, type: a.mimeType || "application/octet-stream", size: bytes.byteLength });
        n++;
      }
      await env.MAILBOX.put(
        `${box}/${id}.json`,
        JSON.stringify({
          from: parsed.from, to: parsed.to, cc: parsed.cc, replyTo: parsed.replyTo, subject: parsed.subject,
          date: parsed.date, messageId: parsed.messageId, text: parsed.text, html: parsed.html, attachments: atts,
        }),
        { httpMetadata: { contentType: "application/json" } },
      );
      await env.MAILKV.put(`m:${box}:${revTs(now)}:${id}`, "0", {
        metadata: {
          f: (parsed.from?.name ? `${parsed.from.name} <${parsed.from.address}>` : parsed.from?.address || message.from).slice(0, 120),
          t: message.to.slice(0, 80),
          s: (parsed.subject || "(no subject)").slice(0, 160),
          p: text.slice(0, 120),
          d: now,
          z: message.rawSize,
          a: parsed.attachments?.length || 0,
          r: 0,
        },
      });
    } catch (err) {
      console.error("mail store failed", err);
      if (env.FALLBACK_FORWARD) await message.forward(env.FALLBACK_FORWARD);
      else message.setReject("Temporary storage failure, please retry later");
    }
  },
};
