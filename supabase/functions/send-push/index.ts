// Supabase Edge Function: send-push
// Envía Web Push a las suscripciones del destinatario cuando llega un mensaje nuevo.
// Despliegue:
//   supabase functions deploy send-push --no-verify-jwt
// Secrets requeridos:
//   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:tu-correo@ejemplo.com
//
// Trigger recomendado (Database Webhook): POST a esta función en INSERT sobre public.mensajes.

import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com";

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

type MensajeRecord = {
  pin_remitente?: string;
  pin_destinatario?: string;
  tipo_mensaje?: string;
  mensaje_cifrado?: string;
};

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }

    if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
      return new Response(JSON.stringify({ error: "Missing server configuration" }), { status: 500 });
    }

    const body = await req.json().catch(() => ({}));
    // Soporta webhook de Supabase (record) o llamada directa ({ record } / { destinatario, ... })
    const record: MensajeRecord = body.record ?? body;
    const destinatario = record.pin_destinatario;
    const remitente = record.pin_remitente ?? "Alguien";

    if (!destinatario) {
      return new Response(JSON.stringify({ ok: true, skipped: "no destinatario" }), { status: 200 });
    }

    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    const { data: subs, error } = await supabase
      .from("push_subscriptions")
      .select("endpoint, subscription")
      .eq("pin", destinatario);

    if (error) {
      console.error("Error leyendo suscripciones:", error);
      return new Response(JSON.stringify({ error: error.message }), { status: 500 });
    }

    if (!subs || subs.length === 0) {
      return new Response(JSON.stringify({ ok: true, sent: 0 }), { status: 200 });
    }

    const payload = JSON.stringify({
      title: "Kerix Secure",
      body: record.tipo_mensaje === "file-e2ee" ? "📎 Nuevo archivo cifrado" : "🔒 Nuevo mensaje cifrado",
      tag: "kerix-msg-" + remitente,
      url: "./",
      pin_remitente: remitente
    });

    let sent = 0;
    const stale: string[] = [];

    await Promise.all(subs.map(async (row: any) => {
      try {
        await webpush.sendNotification(row.subscription, payload);
        sent++;
      } catch (err: any) {
        const status = err?.statusCode || err?.status;
        console.warn("Push falló:", status, err?.body || err?.message || err);
        // 404/410 = suscripción expirada
        if (status === 404 || status === 410) stale.push(row.endpoint);
      }
    }));

    if (stale.length > 0) {
      await supabase.from("push_subscriptions").delete().in("endpoint", stale);
    }

    return new Response(JSON.stringify({ ok: true, sent, stale: stale.length }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
});
