import { cors, json, mpConfig, mpFetch, centsFromFloat, supabaseAdmin, authenticatePdv } from "../_shared/pix.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") return json({ ready: true });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  try {
    const admin = supabaseAdmin();
    const user = await authenticatePdv(req, admin);
    if (!user) return json({ error: "Autenticação ou autorização inválida." }, 401);
    const body = await req.json();
    const saleId = String(body.saleId ?? "").trim();
    const customerId = String(body.customerId ?? "").trim() || null;
    const discount = Number(body.discount);
    const warrantyDays = Number(body.warrantyDays) === 90 ? 90 : 0;
    const requestedItems = Array.isArray(body.items) ? body.items : [];
    if (!saleId || requestedItems.length === 0) return json({ error: "Itens da venda inválidos." }, 400);
    if (!Number.isFinite(discount) || discount < 0) return json({ error: "Desconto inválido." }, 400);

    const storePromise = admin.from("pdv_data").select("data").eq("id", "main-store").single()
      .then(({ data, error }) => ({ data, error }), (error) => ({ data: null, error }));
    const { data: existingPayment, error: existingError } = await admin
      .from("pix_payments")
      .select("id,sale_id,sale_number,amount_cents,status,qr_code,qr_code_base64,ticket_url,expires_at")
      .eq("sale_id", saleId)
      .in("status", ["pending", "approved"])
      .maybeSingle();
    if (existingError) throw existingError;
    if (existingPayment) {
      if (existingPayment.expires_at && new Date(existingPayment.expires_at).getTime() <= Date.now()) {
        const { error: expireError } = await admin.from("pix_payments").update({
          status: "expired",
          updated_at: new Date().toISOString(),
        }).eq("id", existingPayment.id);
        if (expireError) throw expireError;
      } else {
        return json({
          success: true,
          sale_id: existingPayment.sale_id,
          sale_number: existingPayment.sale_number,
          payment_id: existingPayment.id,
          amount: existingPayment.amount_cents / 100,
          qr_code: existingPayment.qr_code || "",
          qr_code_base64: existingPayment.qr_code_base64 || "",
          ticket_url: existingPayment.ticket_url || null,
          status: existingPayment.status,
          expires_at: existingPayment.expires_at,
        });
      }
    }

    const { data: store, error: storeError } = await storePromise;
    if (storeError) throw storeError;
    const products = Array.isArray(store.data?.products) ? store.data.products : [];
    const customers = Array.isArray(store.data?.customers) ? store.data.customers : [];
    const itemRows: any[] = [];
    let subtotalCents = 0;
    for (const requested of requestedItems) {
      const productId = String(requested.productId ?? "");
      if (!/^[a-f0-9-]{36}$/i.test(productId) && !/^[^\s]+$/.test(productId)) {
        return json({ error: "Item inválido." }, 400);
      }
      const quantity = Number(requested.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) return json({ error: "Quantidade inválida." }, 400);
      if (requested.isCustom === true) {
        const name = String(requested.name ?? "").trim();
        const price = Number(requested.price);
        const priceCents = centsFromFloat(price);
        if (!name || name.length > 100 || !Number.isFinite(price) || !Number.isInteger(priceCents) || priceCents <= 0) {
          return json({ error: "Descrição ou preço inválido para o item avulso." }, 400);
        }
        subtotalCents += priceCents * quantity;
        itemRows.push({
          productId,
          name,
          quantity,
          price: priceCents / 100,
          isCustom: true,
        });
        continue;
      }
      const product = products.find((candidate: any) => String(candidate.id) === productId);
      if (!product) return json({ error: "Um produto da venda não existe mais." }, 404);
      if (product.kind !== "service" && (Number(product.stock) < quantity)) {
        return json({ error: `Estoque insuficiente para ${product.name}.` }, 409);
      }
      const priceCents = centsFromFloat(Number(product.price));
      if (!Number.isInteger(priceCents) || priceCents <= 0) return json({ error: "Preço inválido no catálogo." }, 400);
      subtotalCents += priceCents * quantity;
      itemRows.push({
        productId,
        name: String(product.name),
        quantity,
        price: priceCents / 100,
      });
    }
    const discountCents = Math.min(centsFromFloat(discount), subtotalCents);
    const amountCents = subtotalCents - discountCents;
    if (amountCents <= 0) return json({ error: "O valor da venda deve ser maior que zero." }, 400);
    const customer = customers.find((candidate: any) => String(candidate.id) === customerId);
    const candidateNumbers = (Array.isArray(store.data?.sales) ? store.data.sales : [])
      .map((sale: any) => Number(sale.number) || 0);
    const saleNumber = Math.max(Number(store.data?.nextSaleNumber) || 1, ...candidateNumbers.map((n: number) => n + 1));
    const salePayload = {
      id: saleId,
      number: saleNumber,
      customerId: customer?.id || null,
      customerName: customer?.name || "Consumidor final",
      payment: "Pix",
      subtotal: subtotalCents / 100,
      discount: discountCents / 100,
      total: amountCents / 100,
      warrantyDays,
      items: itemRows,
    };

    const { accessToken } = mpConfig();
    const externalReference = `zoomtech-sale-${saleId}`;
    // O Mercado Pago exige o objeto payer. Use o e-mail do cliente quando
    // disponível; para consumidor final, utilize o e-mail da conta autenticada.
    const payerEmail = String(customer?.email || user.email || "").trim();
    if (!payerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail)) {
      return json({ error: "Para gerar o PIX, cadastre um e-mail válido no cliente ou na conta de acesso." }, 400);
    }
    const mpPayment = await mpFetch("/v1/payments", accessToken, {
      method: "POST",
      // O Mercado Pago exige uma chave UUID V4 para evitar cobranças duplicadas.
      headers: { "X-Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({
        transaction_amount: amountCents / 100,
        description: `Venda Zoom Tech #${saleNumber}`,
        payment_method_id: "pix",
        external_reference: externalReference,
        notification_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/pix-webhook`,
        payer: { email: payerEmail },
        metadata: { platform: "zoom-tech-pdv", sale_id: saleId, sale_number: saleNumber },
        date_of_expiration: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      }),
    });
    const point = mpPayment?.point_of_interaction?.transaction_data;
    const qrCode = String(point?.qr_code ?? "");
    const qrCodeBase64 = String(point?.qr_code_base64 ?? "");
    if (!qrCode) throw new Error("Mercado Pago não retornou o código PIX copia e cola.");
    const mpPaymentId = String(mpPayment.id);
    if (!mpPaymentId) throw new Error("Mercado Pago não retornou o identificador do pagamento.");

    const { error: insertError } = await admin.from("pix_payments").insert({
      id: mpPaymentId,
      sale_id: saleId,
      sale_number: saleNumber,
      mp_payment_id: mpPaymentId,
      mp_external_reference: externalReference,
      amount_cents: amountCents,
      currency: "BRL",
      status: "pending",
      qr_code: qrCode || null,
      qr_code_base64: qrCodeBase64 || null,
      ticket_url: point?.ticket_url || null,
      sale_payload: salePayload,
      mp_status_detail: mpPayment.status_detail || null,
      expires_at: mpPayment.date_of_expiration || new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    });
    if (insertError) throw insertError;

    return json({
      success: true,
      sale_id: saleId,
      sale_number: saleNumber,
      payment_id: mpPaymentId,
      amount: amountCents / 100,
      qr_code: qrCode,
      qr_code_base64: qrCodeBase64,
      ticket_url: point?.ticket_url || null,
      status: mpPayment.status || "pending",
      expires_at: mpPayment.date_of_expiration || null,
    });
  } catch (error) {
    console.error("pix-create:", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível criar o PIX." }, 500);
  }
});
