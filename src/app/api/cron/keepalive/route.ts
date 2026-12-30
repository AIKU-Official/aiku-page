import { UpkeepRepository } from "@/lib/admin/upkeep-repository";

/**
 * Daily job (see vercel.json). Supabase pauses free-plan projects after about
 * a week without database activity, and the public pages are served from the
 * ISR cache, so this touches the database once a day. It also prunes old
 * login attempts. Vercel sends CRON_SECRET as a Bearer token.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const upkeep = new UpkeepRepository();
    await Promise.all([upkeep.touch(), upkeep.pruneLoginAttempts()]);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("[cron/keepalive]", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}
