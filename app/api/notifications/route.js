import sql from "@/lib/db";

function getProxyUserId(request) {
  const rawId = request.headers.get("x-user-id");
  if (!rawId || !/^[1-9]\d*$/.test(rawId)) return null;

  const userId = Number(rawId);
  return Number.isSafeInteger(userId) ? userId : null;
}

export async function GET(request) {
  const userId = getProxyUserId(request);
  if (!userId) return Response.json({ error: "Non autorisé" }, { status: 401 });

  const url = new URL(request.url);
  const requestedLimit = Number(url.searchParams.get("limit") || 20);
  const requestedOffset = Number(url.searchParams.get("offset") || 0);
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0
    ? Math.min(50, requestedLimit)
    : 20;
  const offset = Number.isInteger(requestedOffset) && requestedOffset >= 0
    ? requestedOffset
    : 0;

  const [result] = await sql`
    WITH notification_page AS (
      SELECT id, type, title, body, link, data, created_at, read_at
      FROM notifications
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT ${limit} OFFSET ${offset}
    ),
    unread_count AS (
      SELECT COUNT(*)::int AS count
      FROM notifications
      WHERE user_id = ${userId} AND read_at IS NULL
    )
    SELECT
      COALESCE(
        (SELECT json_agg(notification_page ORDER BY notification_page.created_at DESC)
         FROM notification_page),
        '[]'::json
      ) AS notifications,
      COALESCE((SELECT count FROM unread_count), 0)::int AS unread
  `;

  return Response.json({
    notifications: (result?.notifications || []).map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      link: r.link,
      data: typeof r.data === "string" ? JSON.parse(r.data) : r.data ?? null,
      createdAt: r.created_at,
      readAt: r.read_at,
    })),
    unread: result?.unread || 0,
  });
}

export async function PATCH(request) {
  const userId = getProxyUserId(request);
  if (!userId) return Response.json({ error: "Non autorisé" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const { id, all } = body;

  if (all) {
    await sql`UPDATE notifications SET read_at = NOW() WHERE user_id = ${userId} AND read_at IS NULL`;
  } else if (Number.isInteger(Number(id))) {
    await sql`UPDATE notifications SET read_at = NOW() WHERE id = ${Number(id)} AND user_id = ${userId}`;
  } else {
    return Response.json({ error: "id ou all requis" }, { status: 400 });
  }
  return Response.json({ ok: true });
}
