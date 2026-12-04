import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { RichText } from "../newsletters/RichText";
import { fetchNewsletterBySlug, type Newsletter } from "../newsletters/newsletterRepository";
import { applyPageMeta } from "../seo";

interface NewsletterIssuePageProps {
  slug: string;
  onNavigate?: (page: string) => void;
}

function formatDate(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
}

export function NewsletterIssuePage({ slug, onNavigate }: NewsletterIssuePageProps) {
  const [state, setState] = useState<{ status: "loading" } | { status: "error" } | { status: "missing" } | { status: "ready"; issue: Newsletter }>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    fetchNewsletterBySlug(slug)
      .then((issue) => {
        if (cancelled) return;
        if (!issue) {
          setState({ status: "missing" });
          return;
        }
        setState({ status: "ready", issue });
        applyPageMeta("newsletter", {
          title: `${issue.title} | SusSTEM`,
          description: issue.excerpt || "An issue of SusSTEM Insider Updates.",
          path: `/newsletter/${issue.slug}`,
        });
      })
      .catch((error) => {
        console.error("Unable to load newsletter:", error);
        if (!cancelled) setState({ status: "error" });
      });
    return () => { cancelled = true; };
  }, [slug]);

  const backButton = (
    <button
      type="button"
      onClick={() => onNavigate?.("newsletter")}
      className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[#a4ff7b] hover:text-white"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All Insider Updates
    </button>
  );

  if (state.status !== "ready") {
    return (
      <main className="bg-[#eff2e7] text-[#072d2d]">
        <section className="bg-[#072d2d] text-white">
          <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 sm:py-16">
            {backButton}
            <h1 className="mt-4 text-3xl font-bold sm:text-4xl" style={{ fontFamily: "Poppins, sans-serif" }}>
              {state.status === "loading" ? "Loading..." : state.status === "missing" ? "We couldn't find that issue" : "This issue didn't load"}
            </h1>
            {state.status !== "loading" ? (
              <p className="mt-3 text-white/80">
                {state.status === "missing" ? "It may have been moved or isn't published yet." : "Please check your connection and refresh the page."}
              </p>
            ) : null}
          </div>
        </section>
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6" />
      </main>
    );
  }

  const { issue } = state;

  return (
    <main className="bg-[#eff2e7] text-[#072d2d]">
      <section className="bg-[#072d2d] text-white">
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          {backButton}
          <p className="mt-4 text-sm uppercase tracking-[0.2em] text-[#a4ff7b] sm:text-base">
            SusSTEM Insider Updates · {formatDate(issue.publishedAt)}
          </p>
          <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl md:text-5xl" style={{ fontFamily: "Poppins, sans-serif" }}>
            {issue.title}
          </h1>
          {issue.excerpt ? <p className="mt-4 max-w-2xl text-base text-white/80 sm:text-lg">{issue.excerpt}</p> : null}
        </div>
      </section>

      <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        {issue.cover ? (
          <img src={issue.cover.url} alt={issue.cover.alt} className="mb-8 aspect-[16/9] w-full rounded-[1.5rem] border border-[#dce5d8] object-cover" />
        ) : null}
        <div className="rounded-[1.5rem] border border-[#dce5d8] bg-white p-6 sm:p-10">
          <RichText source={issue.body} />
        </div>

        <div className="mt-12 rounded-[1.75rem] bg-[#20593a] px-6 py-8 text-center text-white sm:px-10">
          <h2 className="text-2xl font-bold">Want the next issue in your inbox?</h2>
          <p className="mx-auto mt-2 max-w-xl text-white/80">Sign up once and we'll send each new issue to you.</p>
          <button
            type="button"
            onClick={() => onNavigate?.("newsletter")}
            className="mt-6 min-h-[44px] rounded-full bg-[#a4ff7b] px-6 py-3 text-sm font-bold text-[#072d2d] transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a4ff7b]"
          >
            Subscribe
          </button>
        </div>
      </article>
    </main>
  );
}
