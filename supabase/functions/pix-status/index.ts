import { cors, json, mpConfig, mpFetch, supabaseAdmin, authenticatePdv } from "../_shared/pix.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  try {
    const admin = supabaseAdmin();
    const user = await authenticatePdv(req, admin);
    if (!user) return json({ error: "Autenticação ou autorização inválida." }, 401);
    const body = await req.json();
    const paymentId = String(body.paymentId ?? "");
    if (!paymentId) return json({ error: "Identificador do pagamento obrigatório." }, 400);
    const { data: payment, error } = await admin.from("pix_payments").select("*").eq("id", paymentId).maybeSingle();
    if (error) throw error;
    if (!payment) return json({ error: "Cobrança não encontrada." }, 404);
    if (payment.status === "finalized") {
      return json({
        success: true,
        status: "approved",
        sale_id: payment.sale_id,
        sale_number: payment.sale_number,
        finalized: true,
      });
    }

    const { accessToken } = mpConfig();
    const mp = await mpFetch(`/v1/payments/${encodeURIComponent(paymentId)}`, accessToken);
    const amountCents = Math.round(Number(mp.transaction_amount) * 100);
    if (String(mp.currency_id).toUpperCase() !== "BRL") return json({ error: "Moeda divergente.", status: "rejected" }, 409);
    if (amountCents !== payment.amount_cents) return json({ error: "Valor da cobrança divergente.", status: "rejected" }, 409);
    if (String(mp.external_reference) !== payment.mp_external_reference) return json({ error: "Cobrança vinculada à venda incorreta.", status: "rejected" }, 409);

    let status = "pending";
    if (mp.status === "approved") status = "approved";
    else if (["cancelled", "rejected"].includes(mp.status)) status = mp.status;
    else if (mp.status === "refunded") status = "refunded";
    if (status === "pending" && payment.expires_at && new Date(payment.expires_at).getTime() <= Date.now()) {
      status = "expired";
    }
    if (status !== "pending") {
      const { error: updateError } = await admin.from("pix_payments").update({
        status: status === "approved" ? "approved" : status,
        mp_status_detail: mp.status_detail || null,
        approved_at: mp.status === "approved" ? (payment.approved_at || mp.date_approved || new Date().toISOString()) : payment.approved_at,
        updated_at: new Date().toISOString(),
      }).eq("id", paymentId);
      if (updateError) throw updateError;
    }
    if (mp.status === "approved") {
      const { error: rpcError } = await admin.rpc("finalize_pix_sale", { p_payment_id: paymentId });
      if (rpcError) throw rpcError;
      const { data: finalized, error: finalizedError } = await admin.from("pix_payments").select("status,sale_number").eq("id", paymentId).maybeSingle();
      if (finalizedError) throw finalizedError;
      return json({ success: true, status: "approved", sale_id: payment.sale_id, sale_number: finalized?.sale_number ?? payment.sale_number, finalized: finalized?.status === "finalized" });
    }
    return json({ success: true, status, sale_id: payment.sale_id, sale_number: payment.sale_number, finalized: false });
  } catch (error) {
    console.error("pix-status:", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível consultar o PIX." }, 500);
  }
});
