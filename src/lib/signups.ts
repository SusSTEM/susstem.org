import { supabase } from "./supabase";
import { isCaptchaEnabled } from "./turnstile";

export type SignupKind = "newsletter" | "volunteer" | "partner";

export interface NewsletterSignup {
  fullName: string;
  email: string;
}

export interface ApplicationSignup {
  name: string;
  email: string;
  country: string;
  otherCountry: string;
  applicantType: string;
  interests: string[];
  message: string;
}

export type SignupResult = { ok: true } | { ok: false; message: string };

const GENERIC_ERROR = "Sorry, that didn't go through. Please try again, or email hello@susstem.org.";

/**
 * Saves a public sign-up.
 *
 * With a Turnstile site key configured (VITE_TURNSTILE_SITE_KEY), the data and the
 * captcha token go to the `public-signup` edge function, which checks the token
 * with Cloudflare before saving. Without one, it falls back to a direct insert
 * (allowed by the existing "Public can ..." insert policies).
 */
export async function submitSignup(
  kind: "newsletter",
  data: NewsletterSignup,
  captchaToken: string | null
): Promise<SignupResult>;
export async function submitSignup(
  kind: "volunteer" | "partner",
  data: ApplicationSignup,
  captchaToken: string | null
): Promise<SignupResult>;
export async function submitSignup(
  kind: SignupKind,
  data: NewsletterSignup | ApplicationSignup,
  captchaToken: string | null
): Promise<SignupResult> {
  if (!supabase) {
    return { ok: false, message: GENERIC_ERROR };
  }

  if (isCaptchaEnabled) {
    if (!captchaToken) {
      return { ok: false, message: "Please complete the security check above the button." };
    }
    const { data: response, error } = await supabase.functions.invoke("public-signup", {
      body: { kind, data, captchaToken },
    });
    if (error || !response?.ok) {
      // Non-2xx replies arrive as an error whose context is the raw Response.
      const body = error && "context" in error ? await (error.context as Response).json().catch(() => null) : response;
      return { ok: false, message: body?.message || GENERIC_ERROR };
    }
    return { ok: true };
  }

  if (kind === "newsletter") {
    const { fullName, email } = data as NewsletterSignup;
    const row = { email: email.trim().toLowerCase(), full_name: fullName.trim() };
    let { error } = await supabase.from("newsletter_subscribers").insert(row);
    // The full_name column is optional until the SQL in the launch notes is run.
    if (error && (error.code === "PGRST204" || error.code === "42703")) {
      ({ error } = await supabase.from("newsletter_subscribers").insert({ email: row.email }));
    }
    // Already subscribed: treat as success without revealing anything else.
    if (!error || error.code === "23505") return { ok: true };
    return { ok: false, message: GENERIC_ERROR };
  }

  const application = data as ApplicationSignup;
  const { error } = await supabase.from(kind === "volunteer" ? "volunteer_submissions" : "partner_submissions").insert({
    name: application.name.trim(),
    email: application.email.trim().toLowerCase(),
    country: application.country,
    other_country: application.country === "Other" ? application.otherCountry.trim() : null,
    applicant_type: application.applicantType,
    interests: application.interests,
    message: application.message.trim(),
  });
  return error ? { ok: false, message: GENERIC_ERROR } : { ok: true };
}
