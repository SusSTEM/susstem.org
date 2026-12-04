// Supabase Edge Function: public-signup
//
// Verifies a Cloudflare Turnstile token, then saves a newsletter, volunteer or
// partner sign-up with the service role. Deploy with JWT verification off
// (the captcha is the gate):  supabase functions deploy public-signup --no-verify-jwt
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets):
//   TURNSTILE_SECRET_KEY   required, from the Cloudflare Turnstile dashboard
//   ALLOWED_ORIGINS        optional, comma-separated, e.g. https://susstem.org,https://www.susstem.org
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

function corsHeaders(origin: string | null) {
  const allowOrigin =
    allowedOrigins.length === 0 ? "*" : origin && allowedOrigins.includes(origin) ? origin : allowedOrigins[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function reply(origin: string | null, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;
const optionalText = (value: unknown, max: number) =>
  value == null || value === "" ? "" : typeof value === "string" && value.length <= max ? value.trim() : null;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function verifyTurnstile(token: string, ip: string | null) {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (!secret) return false;
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  }).then((response) => response.json()).catch(() => null);
  return Boolean(result?.success);
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (request.method !== "POST") return reply(origin, 405, { ok: false });
  if (allowedOrigins.length > 0 && origin && !allowedOrigins.includes(origin)) {
    return reply(origin, 403, { ok: false });
  }

  const payload = await request.json().catch(() => null);
  const kind = payload?.kind;
  const data = payload?.data ?? {};
  const token = typeof payload?.captchaToken === "string" ? payload.captchaToken.slice(0, 2048) : "";

  if (!token) return reply(origin, 400, { ok: false, message: "Please complete the security check." });
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0] ?? null;
  if (!(await verifyTurnstile(token, ip))) {
    return reply(origin, 400, { ok: false, message: "The security check expired. Please try again." });
  }

  const email = text(data.email, 320)?.toLowerCase();
  if (!email || !emailPattern.test(email)) {
    return reply(origin, 400, { ok: false, message: "Please enter a valid email address." });
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  if (kind === "newsletter") {
    const fullName = text(data.fullName, 200);
    if (!fullName) return reply(origin, 400, { ok: false, message: "Please enter your full name." });
    const { error } = await supabase.from("newsletter_subscribers").insert({ email, full_name: fullName });
    // 23505 = already subscribed; report success so the form doesn't reveal who is on the list.
    if (error && error.code !== "23505") {
      console.error("newsletter insert failed", error.code);
      return reply(origin, 500, { ok: false });
    }
    return reply(origin, 200, { ok: true });
  }

  if (kind === "volunteer" || kind === "partner") {
    const name = text(data.name, 200);
    const country = optionalText(data.country, 100);
    const otherCountry = optionalText(data.otherCountry, 100);
    const applicantType = optionalText(data.applicantType, 100);
    const message = optionalText(data.message, 5000);
    const interests = Array.isArray(data.interests)
      ? data.interests.filter((item: unknown) => typeof item === "string" && item.length <= 100).slice(0, 20)
      : [];
    if (!name || country === null || otherCountry === null || applicantType === null || message === null) {
      return reply(origin, 400, { ok: false, message: "Please check the form and try again." });
    }
    const { error } = await supabase.from(kind === "volunteer" ? "volunteer_submissions" : "partner_submissions").insert({
      name,
      email,
      country,
      other_country: country === "Other" ? otherCountry : null,
      applicant_type: applicantType,
      interests,
      message,
    });
    if (error) {
      console.error(`${kind} insert failed`, error.code);
      return reply(origin, 500, { ok: false });
    }
    return reply(origin, 200, { ok: true });
  }

  return reply(origin, 400, { ok: false });
});
