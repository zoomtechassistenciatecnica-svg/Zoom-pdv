import { cors, json, mpConfig, mpFetch, supabaseAdmin, validateMpSignature } from "../_shared/pix.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  try {
    const rawBody = await req.text();
    const { accessToken, webhookSecret } = mpConfig();
    if (!webhookSecret) {
      console.error("pix-webhook: MP_WEBHOOK_SECRET não configurado.");
      return json({ error: "Webhook não configurado." }, 503);
    }
    if (!await validateMpSignature(req, rawBody, webhookSecret)) {
      return json({ error: "Assinatura inválida." }, 401);
    }
    let body: any = {};
    try { body = JSON.parse(rawBody); } catch { return json({ error: "Corpo inválido." }, 400); }
    const paymentId = String(body?.data?.id ?? body?.id ?? "");
    if (!paymentId) return json({ error: "Identificador ausente." }, 400);

    const mp = await mpFetch(`/v1/payments/${encodeURIComponent(paymentId)}`, accessToken);
    const admin = supabaseAdmin();
    const { data: payment, error } = await admin.from("pix_payments").select("*").eq("id", paymentId).maybeSingle();
    if (error) throw error;
    if (!payment) return json({ error: "Cobrança desconhecida." }, 404);

    const amountCents = Math.round(Number(mp.transaction_amount) * 100);
    if (String(mp.currency_id).toUpperCase() !== "BRL") return json({ error: "Moeda divergente." }, 409);
    if (amountCents !== payment.amount_cents) return json({ error: "Valor divergente." }, 409);
    if (String(mp.external_reference) !== payment.mp_external_reference) return json({ error: "Referência externa divergente." }, 409);

    if (mp.status === "approved") {
      const { error: updateError } = await admin.from("pix_payments").update({
        status: "approved",
        mp_status_detail: mp.status_detail || null,
        approved_at: payment.approved_at || mp.date_approved || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", paymentId);
      if (updateError) throw updateError;
      const { data: rpcResult, error: rpcError } = await admin.rpc("finalize_pix_sale", { p_payment_id: paymentId });
      if (rpcError) throw rpcError;
      return json({ success: true, finalized: true, result: rpcResult });
    }

    if (["cancelled", "rejected", "refunded"].includes(mp.status)) {
      await admin.from("pix_payments").update({
        status: mp.status,
        mp_status_detail: mp.status_detail || null,
        cancelled_at: mp.status === "cancelled" ? new Date().toISOString() : payment.cancelled_at,
        updated_at: new Date().toISOString(),
      }).eq("id", paymentId);
    }
    return json({ success: true, status: mp.status });
  } catch (error) {
    console.error("pix-webhook:", error);
    return json({ error: error instanceof Error ? error.message : "Erro interno." }, 500);
  }
});
