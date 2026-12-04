import { useState } from "react";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { TurnstileWidget } from "../../lib/turnstile";
import type { SignupResult } from "../../lib/signups";

interface NewsletterSignupFormProps {
  onSubscribe: (fullName: string, email: string, captchaToken: string | null) => Promise<SignupResult>;
  submitLabel?: string;
  compact?: boolean;
}

export function NewsletterSignupForm({ onSubscribe, submitLabel = "Sign up", compact = false }: NewsletterSignupFormProps) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [receiveUpdates, setReceiveUpdates] = useState(true);
  const [honeypot, setHoneypot] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError("Please enter your full name.");
      return;
    }

    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }

    if (!receiveUpdates) {
      setError("Please tick the box to confirm you want updates from SusSTEM.");
      return;
    }

    // Bots fill hidden fields; quietly drop the submission.
    if (honeypot) {
      return;
    }

    setIsSubmitting(true);
    const result = await onSubscribe(fullName.trim(), email.trim(), captchaToken);
    setIsSubmitting(false);
    // Captcha tokens are single-use, so always get a fresh one.
    setCaptchaResetKey((key) => key + 1);

    if (!result.ok) {
      setError(result.message);
      return;
    }

    setFullName("");
    setEmail("");
  };

  return (
    <form onSubmit={handleSubmit} className={compact ? "space-y-5" : "space-y-6"}>
      <div className="space-y-2">
        <Label htmlFor="newsletter-full-name" className="text-[#072d2d] text-base font-medium">
          Full name
        </Label>
        <Input
          id="newsletter-full-name"
          name="full-name"
          type="text"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          placeholder="Your full name"
          autoComplete="name"
          className="h-14 border-0 border-b border-[#d6ddd3] bg-transparent px-0 text-[#072d2d] shadow-none focus-visible:ring-0 focus-visible:border-[#20593A]"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="newsletter-email" className="text-[#072d2d] text-base font-medium">
          Email Address
        </Label>
        <Input
          id="newsletter-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@example.com"
          className="h-14 border-0 border-b border-[#d6ddd3] bg-transparent px-0 text-[#072d2d] shadow-none focus-visible:ring-0 focus-visible:border-[#20593A]"
        />
      </div>

      <div className="space-y-4 pt-2">
        <label className="flex items-start gap-3 text-[#072d2d] cursor-pointer">
          <Checkbox
            checked={receiveUpdates}
            onCheckedChange={(checked) => setReceiveUpdates(Boolean(checked))}
            className="mt-1 border-[#c9d2c4] data-[state=checked]:bg-[#20593A] data-[state=checked]:border-[#20593A]"
          />
          <span className="text-sm leading-6 sm:text-base">
            Yes, I&apos;d like to receive updates from SusSTEM.
          </span>
        </label>
      </div>


      <TurnstileWidget onToken={setCaptchaToken} resetKey={captchaResetKey} action="newsletter" />

      <input
        aria-hidden="true"
        tabIndex={-1}
        autoComplete="off"
        className="sr-only"
        name="newsletter-website"
        type="text"
        value={honeypot}
        onChange={(event) => setHoneypot(event.target.value)}
      />

      {error ? (
        <p role="alert" className="rounded-xl bg-[#fff1ea] px-4 py-3 text-sm leading-6 text-[#8a3b12]">
          {error}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={isSubmitting}
        className={`w-full rounded-full px-8 py-6 text-lg font-semibold shadow-none transition-colors ${
          compact
            ? "bg-[#20593A] text-white hover:bg-[#072d2d]"
            : "bg-[#20593a] text-white hover:bg-[#072d2d] focus-visible:ring-2 focus-visible:ring-[#20593A] focus-visible:ring-offset-2"
        }`}
      >
        {isSubmitting ? "Signing you up..." : submitLabel}
      </Button>
    </form>
  );
}