// Reversements automatiques désactivés par politique financière KIMOXA.
// Cette route reste volontairement inactive afin qu'une ancienne configuration
// Cron ou un appel manuel ne puisse déclencher de transfert automatique.
export const runtime = "nodejs";

export async function GET() {
  return Response.json({ error: "Reversements automatiques désactivés." }, { status: 404 });
}
