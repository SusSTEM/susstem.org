import { useEffect, useState } from "react";
import { ArrowRight, Mail, Newspaper } from "lucide-react";
import { NewsletterSignupForm } from "../components/NewsletterSignupForm";
import { fetchPublishedNewsletters, type Newsletter } from "../newsletters/newsletterRepository";
import type { SignupResult } from "../../lib/signups";

function formatDate(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
}

interface NewsletterPageProps {
  onNavigate?: (page: string) => void;
  isSubscribed?: boolean;
  onSubscribe: (fullName: string, email: string, captchaToken: string | null) => Promise<SignupResult>;
}

export function NewsletterPage({ onNavigate, isSubscribed, onSubscribe }: NewsletterPageProps) {
  const [issues, setIssues] = useState<Newsletter[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchPublishedNewsletters()
      .then((result) => { if (!cancelled) setIssues(result); })
      .catch((error) => {
        console.error("Unable to load past issues:", error);
        if (!cancelled) setLoadFailed(true);
      });
    return () => { cancelled = true; };
  }, []);

  return (
    <main className="bg-[#eff2e7] text-[#072d2d]">
      <section className="bg-[#072d2d] text-white">
        <div className="mx-auto grid max-w-7xl items-start gap-10 px-4 py-14 sm:px-6 sm:py-16 md:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
          <div className="max-w-2xl">
            <p className="mb-3 text-sm uppercase tracking-[0.2em] text-[#a4ff7b] sm:text-base">
              SusSTEM Insider Updates
            </p>
            <h1
              className="text-3xl font-bold leading-tight sm:text-4xl md:text-5xl"
              style={{ fontFamily: "Poppins, sans-serif" }}
            >
              Insider Updates
            </h1>
            <p className="mt-4 max-w-xl text-base text-white/80 sm:text-lg">
              A short email a few times a year from the team building SusSTEM: what students made in
              our workshops, the schools we&apos;re working with, and what&apos;s coming next.
            </p>
            <p className="mt-4 max-w-xl text-base text-white/80 sm:text-lg">
              Whether you are a student, a teacher, a volunteer or a parent, it is the easiest way
              to see what your support is making possible. Every issue is short, easy to read on a
              phone, and written with the people doing the work.
            </p>

            <ul className="mt-8 space-y-3 text-sm text-white/80 sm:text-base">
              <li className="flex gap-3">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#ffd459]" aria-hidden="true" />
                Student projects and workshop recaps
              </li>
              <li className="flex gap-3">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#ff9b69]" aria-hidden="true" />
                New schools, partners and volunteer openings
              </li>
              <li className="flex gap-3">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#a2bb65]" aria-hidden="true" />
                Dates for upcoming events
              </li>
            </ul>
          </div>

          <div className="rounded-3xl border border-[#e1e4d9] bg-white p-5 text-[#072d2d] shadow-[0_18px_50px_rgba(0,0,0,0.18)] sm:p-6 md:p-8">
            {isSubscribed ? (
              <div className="space-y-3">
                <h2 className="text-xl font-semibold sm:text-2xl" style={{ fontFamily: "Poppins, sans-serif" }}>
                  You&apos;re on the list
                </h2>
                <p className="text-base leading-7 text-[#4f5f59]">
                  The next issue will land in your inbox. Past issues are below.
                </p>
              </div>
            ) : (
              <>
                <h2 className="text-xl font-semibold sm:text-2xl" style={{ fontFamily: "Poppins, sans-serif" }}>
                  Get the next issue
                </h2>
                <p className="mb-6 mt-1 text-sm text-[#4f5f59] sm:text-base">
                  No spam. Unsubscribe any time by replying to an email.
                </p>
                <NewsletterSignupForm onSubscribe={onSubscribe} submitLabel="Subscribe" compact />
              </>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-16 lg:py-20" id="archive" aria-labelledby="archive-heading">
        <div className="mb-6 max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#20593a]">Archive</p>
          <h2 id="archive-heading" className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">
            Past issues
          </h2>
        </div>

        {issues && issues.length > 0 ? (
          <ol className="divide-y divide-[#dce5d8] overflow-hidden rounded-[1.5rem] border border-[#dce5d8] bg-white">
            {issues.map((issue) => (
              <li key={issue.id}>
                <a
                  href={`/newsletter/${issue.slug}`}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                    event.preventDefault();
                    onNavigate?.(`newsletter/${issue.slug}`);
                  }}
                  className="flex flex-col gap-4 px-5 py-6 transition-colors hover:bg-[#f8faf5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#20593a] sm:flex-row sm:items-center sm:gap-6 sm:px-7"
                >
                  {issue.cover ? (
                    <img src={issue.cover.url} alt={issue.cover.alt} loading="lazy" className="aspect-[16/9] w-full rounded-xl object-cover sm:w-56 sm:shrink-0" />
                  ) : (
                    <span className="flex aspect-[16/9] w-full items-center justify-center rounded-xl bg-[#eff2e7] text-[#a2bb65] sm:w-56 sm:shrink-0" aria-hidden="true">
                      <Newspaper className="h-9 w-9" />
                    </span>
                  )}
                  <span className="flex-1">
                    <span className="block text-sm font-semibold uppercase tracking-[0.14em] text-[#20593a]">{formatDate(issue.publishedAt)}</span>
                    <span className="mt-1 block text-lg font-semibold sm:text-xl">{issue.title}</span>
                    {issue.excerpt ? <span className="mt-2 block text-sm leading-7 text-[#4f5f59] sm:text-base">{issue.excerpt}</span> : null}
                    <span className="mt-3 inline-flex items-center gap-1 font-semibold text-[#20593a]">
                      Read this issue <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        ) : (
          <div className="overflow-hidden rounded-[1.5rem] border border-[#dce5d8] bg-white">
            <div className="flex flex-col items-center gap-5 px-5 py-8 text-center sm:px-7 sm:py-10">
              <div className="flex aspect-[16/9] w-full max-w-md items-center justify-center rounded-xl border border-dashed border-[#c5d3bf] bg-[#eff2e7] text-[#a2bb65]" aria-hidden="true">
                <Newspaper className="h-12 w-12" />
              </div>
              <div>
                <h3 className="text-xl font-semibold sm:text-2xl">
                  {issues === null && !loadFailed ? "Loading..." : "No editions yet"}
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-[#4f5f59] sm:text-base">
                  {loadFailed
                    ? "We couldn't load past issues. Please refresh the page to try again."
                    : isSubscribed
                      ? "Our first issue is on its way, and you'll get it in your inbox."
                      : "Our first issue is on its way. Subscribe above and it will land in your inbox."}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="mt-14 rounded-[1.75rem] bg-[#20593a] px-6 py-8 text-center text-white sm:px-10">
          <h2 className="text-2xl font-bold">Got a story for the next issue?</h2>
          <p className="mx-auto mt-2 max-w-xl text-white/80">
            Students, teachers and volunteers: tell us what you built or what changed at your school.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => onNavigate?.("contact")}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#a4ff7b] px-6 py-3 text-sm font-bold text-[#072d2d] transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a4ff7b]"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              Contact us
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.("gallery")}
              className="min-h-[44px] rounded-full border border-white/40 px-6 py-3 text-sm font-bold text-white transition-colors hover:border-white hover:bg-white/10"
            >
              Browse the Content Library
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
