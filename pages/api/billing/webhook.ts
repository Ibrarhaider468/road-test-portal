import type { NextApiRequest, NextApiResponse } from "next";
import { buffer } from "micro";
import { getPaymentProvider } from "@/lib/payments/stripeProvider";
import { applySubscriptionEvent } from "@/lib/payments/applySubscriptionEvent";
import { isStripeMockMode } from "@/lib/payments/types";

export const config = {
  api: {
    bodyParser: false,
  },
};

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const rawBody = (await buffer(req)).toString("utf8");
  const signature = req.headers["stripe-signature"];

  try {
    const provider = getPaymentProvider();

    // In mock mode, allow unsigned JSON bodies for local/simulated webhooks
    if (isStripeMockMode() && !signature) {
      const event = await provider.parseWebhook(rawBody, "mock");
      const result = await applySubscriptionEvent(event, "STRIPE");
      if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
      return res.status(200).json({ ok: true, data: { received: true, mock: true, result } });
    }

    const event = await provider.parseWebhook(rawBody, signature);
    const result = await applySubscriptionEvent(event, "STRIPE");
    if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
    return res.status(200).json({ ok: true, data: { received: true } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Webhook error";
    console.error("billing webhook", message);
    return res.status(400).json({ ok: false, error: message });
  }
}

export default handler;
