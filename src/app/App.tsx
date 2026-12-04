import { useEffect, useState } from "react";
import { Navbar } from "./components/Navbar";
import { Hero } from "./components/Hero";
import WhatIsSusSTEM from "./components/WhatIsSusSTEM";
import { ImpactStats } from "./components/ImpactStats";
import { GetInvolved } from "./components/GetInvolved";
import { FeaturedProjects } from "./components/FeaturedProjects";
import { CircularGalleryShowcase } from "./pages/CircularGalleryPage";
import { CTASection } from "./components/CTASection";
import { AboutUs } from "./components/MissionVision";
import { Testimonials } from "./components/Testimonials";
import { PartnerShowcase } from "./components/PartnerShowcase";
import { ContactPreview } from "./components/ContactPreview";
import { Footer } from "./components/Footer";
import { NewsletterPopup } from "./components/NewsletterPopup";
import { VolunteerPage } from "./pages/VolunteerPage";
import { ContributePage } from "./pages/ContributePage";
import { PartnerPage } from "./pages/PartnerPage";
import { ExplorerPage } from "./pages/ExplorerPage";
import { CircularGalleryPage } from "./pages/CircularGalleryPage";
// INNOVATOR_REMOVED: restore this import and the route block below if Level 2 Innovator returns.
// import { InnovatorPage } from "./pages/InnovatorPage";
import { ChangemakerPage } from "./pages/ChangemakerPage";
import { ContactPage } from "./pages/ContactPage";
import { NewsletterPage } from "./pages/NewsletterPage";
import { NewsletterIssuePage } from "./pages/NewsletterIssuePage";
import { FAQPage } from "./pages/FAQPage";
import { MediaAdminPage } from "./pages/MediaAdminPage";
import { applyPageMeta } from "./seo";
import { submitSignup } from "../lib/signups";

type PageKey =
  | "home"
  | "volunteer"
  | "contribute"
  | "partner"
  | "explorer"
  | "gallery"
  | "contact"
  | "changemaker"
  | "newsletter"
  | "newsletter-issue"
  | "faq"
  | "media-admin";

const newsletterStorageKey = "susstem-newsletter-subscribed";
const newsletterDismissedKey = "susstem-newsletter-dismissed";

const pagePaths: Record<PageKey, string> = {
  home: "/",
  volunteer: "/volunteer",
  contribute: "/contribute",
  partner: "/partner",
  explorer: "/explorer",
  gallery: "/gallery",
  contact: "/contact",
  changemaker: "/changemaker",
  newsletter: "/newsletter",
  "newsletter-issue": "/newsletter",
  faq: "/faq",
  "media-admin": "/media-admin",
};

const issuePathPattern = /^\/newsletter\/([a-z0-9][a-z0-9-]{0,99})$/;

function getIssueSlugFromPath(pathname: string): string | null {
  const match = issuePathPattern.exec(pathname.replace(/\/$/, ""));
  return match ? match[1] : null;
}

function getPageFromPath(pathname: string): PageKey {
  const normalizedPath = pathname.replace(/\/$/, "") || "/";

  if (getIssueSlugFromPath(normalizedPath)) {
    return "newsletter-issue";
  }

  switch (normalizedPath) {
    case "/volunteer":
      return "volunteer";
    case "/contribute":
      return "contribute";
    case "/partner":
      return "partner";
    case "/explorer":
      return "explorer";
    case "/gallery":
      return "gallery";
    case "/contact":
      return "contact";
    case "/newsletter":
      return "newsletter";
    case "/faq":
      return "faq";
    case "/media-admin":
      return "media-admin";
    case "/updates":
      return "newsletter";
    case "/innovator":
      return "changemaker";
    case "/changemaker":
      return "changemaker";
    default:
      return "home";
  }
}

function getSectionFromHash(hash: string) {
  const section = hash.replace(/^#/, "");
  return ["what-is-susstem", "projects", "impact", "about-us", "get-involved", "gallery", "contact", "founding-story"].includes(section)
    ? section
    : null;
}

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageKey>(() =>
    getPageFromPath(window.location.pathname)
  );
  const [issueSlug, setIssueSlug] = useState<string | null>(() => getIssueSlugFromPath(window.location.pathname));
  const [isNewsletterSubscribed, setIsNewsletterSubscribed] = useState(() =>
    window.localStorage.getItem(newsletterStorageKey) === "true"
  );
  const [newsletterModalOpen, setNewsletterModalOpen] = useState(false);
  const [pendingSection, setPendingSection] = useState<string | null>(() =>
    getPageFromPath(window.location.pathname) === "home"
      ? getSectionFromHash(window.location.hash)
      : null
  );

  useEffect(() => {
    const handlePopState = () => {
      const nextPage = getPageFromPath(window.location.pathname);
      setIssueSlug(getIssueSlugFromPath(window.location.pathname));
      setCurrentPage(nextPage);
      setPendingSection(nextPage === "home" ? getSectionFromHash(window.location.hash) : null);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    applyPageMeta(currentPage === "newsletter-issue" ? "newsletter" : currentPage);
  }, [currentPage]);

  useEffect(() => {
    if (window.location.pathname.replace(/\/$/, "") === "/innovator") {
      window.history.replaceState({}, "", "/changemaker");
    }
  }, []);

  useEffect(() => {
    const storedSubscribed = window.localStorage.getItem(newsletterStorageKey) === "true";
    setIsNewsletterSubscribed(storedSubscribed);
  }, []);

  useEffect(() => {
    if (currentPage !== "home" || isNewsletterSubscribed) {
      return;
    }

    if (window.sessionStorage.getItem(newsletterDismissedKey) === "true") {
      return;
    }

    const delay = 5000 + Math.floor(Math.random() * 5000);
    const timer = window.setTimeout(() => {
      setNewsletterModalOpen(true);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [currentPage, isNewsletterSubscribed]);

  useEffect(() => {
    if (currentPage !== "home" || !pendingSection) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const element = document.getElementById(pendingSection);
      element?.scrollIntoView({ behavior: "smooth" });
      setPendingSection(null);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [currentPage, pendingSection]);

  useEffect(() => {
    if (currentPage === "home" && pendingSection) {
      return;
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [currentPage, pendingSection]);

  const handleNavigate = (page: string) => {
    if (page.startsWith("newsletter/")) {
      const slug = page.slice("newsletter/".length);
      if (issuePathPattern.test(`/newsletter/${slug}`)) {
        setIssueSlug(slug);
        setCurrentPage("newsletter-issue");
        setPendingSection(null);
        window.history.pushState({}, "", `/newsletter/${slug}`);
        return;
      }
    }

    const [pageName, section] = page.split("#");
    const nextPage = (pageName || "home") as PageKey;
    const nextPath = pagePaths[nextPage] ?? "/";

    setCurrentPage(nextPage);

    if (nextPage === "home" && section) {
      setPendingSection(section);
      window.history.pushState({}, "", `${nextPath}#${section}`);
      return;
    }

    setPendingSection(null);
    window.history.pushState({}, "", nextPath);
  };

  const handleNewsletterSubscribe = async (fullName: string, email: string, captchaToken: string | null) => {
    const result = await submitSignup("newsletter", { fullName, email }, captchaToken);
    if (!result.ok) {
      return result;
    }
    window.localStorage.setItem(newsletterStorageKey, "true");
    window.sessionStorage.setItem(newsletterDismissedKey, "true");
    setIsNewsletterSubscribed(true);
    setNewsletterModalOpen(false);
    return result;
  };

  const handleNewsletterDismiss = () => {
    window.sessionStorage.setItem(newsletterDismissedKey, "true");
    setNewsletterModalOpen(false);
  };

  if (currentPage === "volunteer") {
    return (
      <div className="min-h-screen bg-[#eff2e7]">
        <Navbar onNavigate={handleNavigate} />
        <VolunteerPage />
        <Footer onNavigate={handleNavigate} />
      </div>
    );
  }

  if (currentPage === "contribute") {
    return (
      <div className="min-h-screen bg-[#eff2e7]">
        <Navbar onNavigate={handleNavigate} />
        <ContributePage />
        <Footer onNavigate={handleNavigate} />
      </div>
    );
  }

  if (currentPage === "partner") {
    return (
      <div className="min-h-screen bg-[#eff2e7]">
        <Navbar onNavigate={handleNavigate} />
        <PartnerPage />
        <Footer onNavigate={handleNavigate} />
      </div>
    );
  }

  if (currentPage === "explorer") {
    return (
      <div className="min-h-screen bg-white">
        <Navbar onNavigate={handleNavigate} />
        <ExplorerPage onNavigate={handleNavigate} />
        <Footer onNavigate={handleNavigate} />
      </div>
    );
  }

  if (currentPage === "gallery") {
    return <CircularGalleryPage onNavigate={handleNavigate} />;
  }

  if (currentPage === "media-admin") {
    return <MediaAdminPage onNavigate={handleNavigate} />;
  }

  if (currentPage === "newsletter") {
    return (
      <div className="min-h-screen bg-[#eff2e7]">
        <Navbar onNavigate={handleNavigate} />
        <NewsletterPage
          onNavigate={handleNavigate}
          isSubscribed={isNewsletterSubscribed}
          onSubscribe={handleNewsletterSubscribe}
        />
        <Footer onNavigate={handleNavigate} isNewsletterSubscribed={isNewsletterSubscribed} />
      </div>
    );
  }

  if (currentPage === "newsletter-issue" && issueSlug) {
    return (
      <div className="min-h-screen bg-[#eff2e7]">
        <Navbar onNavigate={handleNavigate} />
        <NewsletterIssuePage slug={issueSlug} onNavigate={handleNavigate} />
        <Footer onNavigate={handleNavigate} isNewsletterSubscribed={isNewsletterSubscribed} />
      </div>
    );
  }

  if (currentPage === "faq") {
    return (
      <div className="min-h-screen bg-[#eff2e7]">
        <Navbar onNavigate={handleNavigate} />
        <FAQPage onNavigate={handleNavigate} />
        <Footer onNavigate={handleNavigate} />
      </div>
    );
  }

  if (currentPage === "contact") {
    return (
      <div className="min-h-screen bg-white">
        <Navbar onNavigate={handleNavigate} />
        <ContactPage onNavigate={handleNavigate} />
        <Footer onNavigate={handleNavigate} />
      </div>
    );
  }

  if (currentPage === "changemaker") {
    return (
      <div className="min-h-screen bg-white">
        <Navbar onNavigate={handleNavigate} />
        <ChangemakerPage onNavigate={handleNavigate} />
        <Footer onNavigate={handleNavigate} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <Navbar onNavigate={handleNavigate} />
      <Hero />
      <WhatIsSusSTEM />
      <FeaturedProjects onNavigate={handleNavigate} />
      <ImpactStats />
      
      {/* Join the Movement */}
      <GetInvolved onNavigate={handleNavigate} />
      
      {/* Gallery Section right below Join the Movement */}
      <div id="gallery" className="scroll-mt-32 bg-white px-0 pb-0 pt-4 sm:pt-6">
        <CircularGalleryShowcase />
      </div>

      {/* About Us / Mission & Vision */}
      <AboutUs />

      <CTASection />
      <Testimonials />
      <PartnerShowcase />
      <ContactPreview onNavigate={handleNavigate} />
      <Footer onNavigate={handleNavigate} isNewsletterSubscribed={isNewsletterSubscribed} />
      <NewsletterPopup
        open={newsletterModalOpen}
        onClose={handleNewsletterDismiss}
        onSubscribe={handleNewsletterSubscribe}
      />
    </div>
  );
}