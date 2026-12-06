# Correção do Webhook Pix — Zoom Tech PDV

## O que foi ajustado

- `GET` e `HEAD` agora retornam `200` como verificação de disponibilidade; isso evita a resposta `405` em verificações simples de URL.
- Notificações reais continuam sendo processadas somente por `POST`.
- A validação HMAC utiliza primeiro `data.id` da query string, conforme o formato documentado pelo Mercado Pago, com fallback para o ID do corpo.
- O simulador que envia o ID fictício `123456` em modo de teste recebe confirmação `200` após validar a assinatura, sem consultar a API nem alterar vendas.
- A aprovação real continua dependendo da consulta do pagamento na API do Mercado Pago e da conferência de moeda, valor e referência externa antes de finalizar a venda.

## Publicação no Supabase

No terminal, na pasta raiz do projeto, execute:

```bash
npx supabase functions deploy pix-webhook --project-ref kuzrklgzprqxhyxyvaji
```

Se o projeto Supabase vinculado for outro, substitua o `project-ref` pelo identificador correto.

Confira se os secrets estão cadastrados no projeto Supabase (não coloque os valores no código):

```bash
npx supabase secrets list --project-ref kuzrklgzprqxhyxyvaji
```

Os secrets necessários são:

- `MP_ACCESS_TOKEN`
- `MP_WEBHOOK_SECRET`

Se estiverem ausentes, cadastre-os pelo painel Supabase em Edge Functions / Secrets ou pelo comando `npx supabase secrets set`.

## URL que deve ficar no Mercado Pago

Use a URL da Edge Function, sem apontar para o site estático do Cloudflare Pages:

```text
https://kuzrklgzprqxhyxyvaji.supabase.co/functions/v1/pix-webhook
```

O `pix-create` já monta a `notification_url` usando `SUPABASE_URL` e o caminho `/functions/v1/pix-webhook`.

## Testes

1. Abra a URL acima no navegador. Ela deve responder `200` com a mensagem de endpoint ativo (não é o teste de pagamento; é apenas health check).
2. No painel Mercado Pago, simule um evento `payment.updated` usando o ID de teste `123456`. O teste deve receber `200` se a assinatura estiver configurada corretamente.
3. Faça um Pix de teste real e confirme que a notificação POST atualiza a cobrança e finaliza a venda somente depois da consulta e validação na API.

Se a simulação responder `401`, confira se `MP_WEBHOOK_SECRET` é exatamente a chave secreta gerada para a mesma aplicação/ambiente do Mercado Pago. Se responder `503`, o secret não está configurado. Se responder `500`, consulte os logs da Edge Function no Supabase.
