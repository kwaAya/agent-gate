/**
 * Agent Gate — pushover.ts
 * Sends push notifications to your phone via Pushover.
 * https://pushover.net/api
 */

import { CONFIG } from "./config.ts";

export async function sendPushNotification(opts: {
  title: string;
  message: string;
  priority?: number;  // -2 lowest, -1 low, 0 normal, 1 high, 2 emergency
  url?: string;
  url_title?: string;
}): Promise<boolean> {
  if (!CONFIG.PUSHOVER_TOKEN || !CONFIG.PUSHOVER_USER) {
    console.log("[Pushover] No credentials configured — skipping notification");
    return false;
  }

  try {
    const body = new URLSearchParams({
      token:     CONFIG.PUSHOVER_TOKEN,
      user:      CONFIG.PUSHOVER_USER,
      title:     opts.title,
      message:   opts.message,
      priority:  String(opts.priority ?? 0),
      sound:     "intermission",
      ...(opts.url       ? { url:       opts.url       } : {}),
      ...(opts.url_title ? { url_title: opts.url_title } : {}),
    });

    const res = await fetch("https://api.pushover.net/1/messages.json", {
      method: "POST",
      body,
    });

    const data = await res.json() as { status: number; errors?: string[] };
    if (data.status === 1) {
      console.log("[Pushover] Notification sent successfully");
      return true;
    } else {
      console.error("[Pushover] Error:", data.errors);
      return false;
    }
  } catch (err) {
    console.error("[Pushover] Failed to send notification:", err);
    return false;
  }
}
