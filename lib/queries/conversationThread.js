import sql from "@/lib/db";

export async function getConversationAccess(conversationId, userId) {
  try {
    const [conversation] = await sql`
      SELECT c.id, c.order_id, c.buyer_id, s.vendor_id, s.name AS shop_name
      FROM conversations c
      JOIN shops s ON s.id = c.shop_id
      WHERE c.id = ${conversationId}
    `;
    if (!conversation) return null;
    const isBuyer = String(conversation.buyer_id) === String(userId);
    const isVendor = String(conversation.vendor_id) === String(userId);
    if (!isBuyer && !isVendor) return null;
    return { conversation, role: isBuyer ? "buyer" : "vendor" };
  } catch (error) {
    console.error("[conversationThread] access check failed:", error?.message || error);
    return null;
  }
}

export async function getConversationThread(conversationId, userId) {
  try {
    const access = await getConversationAccess(conversationId, userId);
    if (!access?.role || !access.conversation) return null;

    const rows = await sql`
      SELECT id, sender_id, sender_role, body, image_url, created_at
      FROM messages
      WHERE conversation_id = ${conversationId}
      ORDER BY created_at ASC
    `;
    const messages = rows.map((message) => ({
      ...message,
      image_url: typeof message.image_url === "string" && message.image_url.startsWith("private:")
        ? `/api/conversations/${conversationId}/attachments/${message.id}`
        : message.image_url,
    }));

    const otherRole = access.role === "buyer" ? "vendor" : "buyer";
    await sql`
      UPDATE messages SET read_at = NOW()
      WHERE conversation_id = ${conversationId} AND sender_role = ${otherRole} AND read_at IS NULL
    `;

    return {
      messages,
      myRole: access.role,
      shopName: access.conversation.shop_name,
      orderId: access.conversation.order_id,
    };
  } catch (error) {
    console.error("[conversationThread] load failed:", error?.message || error);
    return null;
  }
}
