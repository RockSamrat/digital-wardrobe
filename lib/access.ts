import { createHash, timingSafeEqual } from "node:crypto";

export function cloudEnabled() { return Boolean(process.env.SUPABASE_DB_URL); }

export function accessError(request: Request): Response | undefined {
  if (!cloudEnabled() && !process.env.VERCEL) return;
  if (!cloudEnabled() || !process.env.WARDROBE_PASSWORD) {
    return Response.json({ error: "Set SUPABASE_DB_URL and WARDROBE_PASSWORD in the deployment settings." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const supplied = request.headers.get("authorization") ?? "";
  const expected = `Basic ${Buffer.from(`vestis:${process.env.WARDROBE_PASSWORD}`).toString("base64")}`;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(supplied), digest(expected))) {
    return new Response("Sign in to your private wardrobe.", { status: 401, headers: {
      "WWW-Authenticate": 'Basic realm="Vestis", charset="UTF-8"', "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8",
    } });
  }
}
