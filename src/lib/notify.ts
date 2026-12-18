export async function notify(event: string, payload: Record<string, unknown>) {
  const url = process.env.NOTIFY_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event, payload, at: new Date().toISOString() }),
    });
  } catch {
    // Уведомление не должно срывать заявку.
  }
}
