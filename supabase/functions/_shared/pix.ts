import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-signature, x-request-id",
  "Access-Control-Allow-Methods": "POST, GET, PATCH, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export function supabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Configuração do Supabase incompleta.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function mpConfig() {
  const accessToken = Deno.env.get("MP_ACCESS_TOKEN");
  if (!accessToken) throw new Error("MP_ACCESS_TOKEN não configurado.");
  return { accessToken, webhookSecret: Deno.env.get("MP_WEBHOOK_SECRET") ?? "" };
}

export async function mpFetch(path: string, accessToken: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  const response = await fetch(`https://api.mercadopago.com${path}`, { ...init, headers });
  const text = await response.text();
  let body: any = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
  if (!response.ok) {
    throw new Error(body?.message || body?.error || `Mercado Pago respondeu HTTP ${response.status}`);
  }
  return body;
}

export async function authenticatePdv(req: Request, admin: ReturnType<typeof supabaseAdmin>) {
  const bearer = req.headers.get("Authorization") ?? "";
  const jwt = bearer.replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data.user) return null;
  let claims: Record<string, unknown> = {};
  try { claims = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return null; }
  if (claims.sub !== data.user.id || claims.aal !== "aal2") return null;
  const { data: access } = await admin.from("pdv_user_access").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!access) return null;
  return data.user;
}

export function centsFromFloat(value: number) {
  return Math.round((Number(value) + Number.EPSILON) * 100);
}

export async function validateMpSignature(req: Request, rawBody: string, secret: string) {
  if (!secret) return false;
  const signature = req.headers.get("x-signature") ?? "";
  const requestId = req.headers.get("x-request-id") ?? "";
  const parts = Object.fromEntries(signature.split(",").map((part) => {
    const index = part.indexOf("=");
    return index < 0 ? ["", ""] : [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }));
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1 || !requestId) return false;
  const manifest = `id:${extractWebhookPaymentId(rawBody)};request_id:${requestId};ts:${ts};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest)));
  const expected = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return expected === v1.toLowerCase();
}

export function extractWebhookPaymentId(rawBody: string) {
  try {
    const body = JSON.parse(rawBody);
    return String(body?.data?.id ?? body?.id ?? "");
  } catch {
    return "";
  }
}
