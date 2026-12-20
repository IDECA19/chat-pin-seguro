import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PROOF_SECRET = Deno.env.get("DELETE_PROOF_SECRET") ?? SERVICE_ROLE_KEY;

type Body = {
  action?: "challenge" | "delete";
  pin?: string;
  contactoPin?: string;
  ids?: number[];
  before?: string;
  scope?: "chat" | "ids" | "older_than";
  token?: string;
  exp?: number;
  nonce?: string;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

function b64uEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function b64uDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64StdEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function hmacSign(message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(PROOF_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return b64uEncode(new Uint8Array(sig));
}

async function hmacVerify(message: string, sig: string): Promise<boolean> {
  const expected = await hmacSign(message);
  if (expected.length !== sig.length) return false;
  // constant-time-ish compare
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

function pemToSpki(pem: string): Uint8Array {
  const clean = pem.replace(/-----BEGIN PUBLIC KEY-----/g, "").replace(/-----END PUBLIC KEY-----/g, "").replace(/[\r\n\s]+/g, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function encryptChallenge(publicKeyPem: string, nonce: string): Promise<string> {
  const spki = pemToSpki(publicKeyPem);
  const key = await crypto.subtle.importKey("spki", spki, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  const ct = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, key, new TextEncoder().encode(nonce));
  return b64StdEncode(new Uint8Array(ct));
}

function isValidPin(pin: string | undefined): pin is string {
  return !!pin && /^[0-9A-F]{8}$/.test(pin);
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return json({ error: "Missing server configuration" }, 500);

    const body = (await req.json().catch(() => ({}))) as Body;
    const pin = String(body.pin || "").toUpperCase();
    if (!isValidPin(pin)) return json({ error: "PIN inválido" }, 400);

    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    if (body.action === "challenge") {
      const { data: user, error } = await supabase.from("usuarios").select("pin, clave_publica").eq("pin", pin).maybeSingle();
      if (error || !user?.clave_publica) return json({ error: "Usuario no encontrado" }, 404);
      const nonce = b64uEncode(crypto.getRandomValues(new Uint8Array(24)));
      const exp = Date.now() + 2 * 60 * 1000; // 2 min
      const token = await hmacSign(`${pin}|${nonce}|${exp}`);
      const encryptedNonce = await encryptChallenge(user.clave_publica, nonce);
      return json({ encryptedNonce, token, exp });
    }

    if (body.action === "delete") {
      const nonce = String(body.nonce || "");
      const token = String(body.token || "");
      const exp = Number(body.exp || 0);
      if (!nonce || !token || !exp) return json({ error: "Prueba incompleta" }, 400);
      if (Date.now() > exp) return json({ error: "Prueba expirada" }, 401);
      const ok = await hmacVerify(`${pin}|${nonce}|${exp}`, token);
      if (!ok) return json({ error: "Prueba inválida" }, 401);

      let query = supabase.from("mensajes").delete().select("id");
      // Scoping estricto: solo mensajes donde participa el PIN autenticado por prueba.
      if (body.scope === "ids") {
        const ids = Array.isArray(body.ids) ? body.ids.filter((n) => Number.isFinite(Number(n))).map(Number) : [];
        if (!ids.length) return json({ ok: true, deleted: 0 });
        // Limitar a mensajes del PIN; no confiar en ids sueltos.
        query = query.in("id", ids).or(`pin_remitente.eq.${pin},pin_destinatario.eq.${pin}`);
      } else if (body.scope === "older_than") {
        const contactoPin = String(body.contactoPin || "").toUpperCase();
        const before = String(body.before || "");
        if (!isValidPin(contactoPin) || !before) return json({ error: "Parámetros inválidos" }, 400);
        query = query.lt("enviado_en", before)
          .or(`and(pin_remitente.eq.${pin},pin_destinatario.eq.${contactoPin}),and(pin_remitente.eq.${contactoPin},pin_destinatario.eq.${pin})`);
      } else {
        // chat completo (default)
        const contactoPin = String(body.contactoPin || "").toUpperCase();
        if (!isValidPin(contactoPin)) return json({ error: "Contacto inválido" }, 400);
        query = query.or(`and(pin_remitente.eq.${pin},pin_destinatario.eq.${contactoPin}),and(pin_remitente.eq.${contactoPin},pin_destinatario.eq.${pin})`);
      }

      const { data, error } = await query;
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true, deleted: (data || []).length });
    }

    return json({ error: "Acción inválida" }, 400);
  } catch (err) {
    console.error(err);
    return json({ error: String(err) }, 500);
  }
});
