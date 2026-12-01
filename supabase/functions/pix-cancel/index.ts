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
    const { data: payment, error } = await admin.from("pix_payments").select("status").eq("id", paymentId).maybeSingle();
    if (error) throw error;
    if (!payment) return json({ error: "Cobrança não encontrada." }, 404);
    if (payment.status === "approved" || payment.status === "finalized") {
      return json({ error: "Um pagamento aprovado não pode ser cancelado." }, 409);
    }
    const { accessToken } = mpConfig();
    await mpFetch(`/v1/payments/${encodeURIComponent(paymentId)}`, accessToken, {
      method: "PUT",
      body: JSON.stringify({ status: "cancelled" }),
    });
    await admin.from("pix_payments").update({
      status: "cancelled", cancelled_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq("id", paymentId);
    return json({ success: true, status: "cancelled" });
  } catch (error) {
    console.error("pix-cancel:", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível cancelar o PIX." }, 500);
  }
});
