// Per-page title, description, canonical URL and robots tags for the client-side router.
// The defaults for the home page live in index.html; this keeps them in sync on navigation.

const SITE_URL = "https://susstem.org";
const SITE_NAME = "SusSTEM";

type PageMeta = {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
};

export const pageMeta: Record<string, PageMeta> = {
  home: {
    title: "SusSTEM | Sustainability + STEM Education for Students",
    description:
      "SusSTEM is a student-led nonprofit that combines sustainability and STEM education, giving students hands-on kits and projects to solve real-world environmental challenges.",
    path: "/",
  },
  explorer: {
    title: "Explorer Program (Ages 11-14) | SusSTEM",
    description:
      "SusSTEM Explorer helps students aged 11-14 take their first steps building smart, sustainable circuits that tackle real-world environmental problems.",
    path: "/explorer",
  },
  changemaker: {
    title: "Changemaker Program (Ages 14-18) | SusSTEM",
    description:
      "SusSTEM Changemaker guides students aged 14-18 to build STEM solutions for real sustainability challenges in their own communities.",
    path: "/changemaker",
  },
  volunteer: {
    title: "Volunteer With Us | SusSTEM",
    description:
      "Volunteer with SusSTEM and help bring hands-on sustainability and STEM education to students who need it most.",
    path: "/volunteer",
  },
  partner: {
    title: "Partner With Us | SusSTEM",
    description:
      "Partner with SusSTEM to expand sustainability-focused STEM education for schools and communities.",
    path: "/partner",
  },
  contribute: {
    title: "Contribute | SusSTEM",
    description:
      "Support SusSTEM. Your contribution puts sustainability and STEM learning kits in the hands of students who are too often overlooked.",
    path: "/contribute",
  },
  newsletter: {
    title: "Newsletter and Updates | SusSTEM",
    description:
      "Follow SusSTEM's journey: news, project updates, and stories from our sustainability and STEM education programs.",
    path: "/newsletter",
  },
  gallery: {
    title: "Gallery | SusSTEM",
    description:
      "Photos and videos from SusSTEM workshops, student projects, and sustainability and STEM events.",
    path: "/gallery",
  },
  faq: {
    title: "Frequently Asked Questions | SusSTEM",
    description:
      "Answers to common questions about SusSTEM's programs, kits, volunteering, partnerships, and contributions.",
    path: "/faq",
  },
  contact: {
    title: "Contact Us | SusSTEM",
    description:
      "Get in touch with SusSTEM about our sustainability and STEM programs, partnerships, or volunteering.",
    path: "/contact",
  },
  "media-admin": {
    title: "Media Admin | SusSTEM",
    description: "SusSTEM media administration.",
    path: "/media-admin",
    noindex: true,
  },
};

function setMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

export function applyPageMeta(page: string, override?: Partial<PageMeta>) {
  const meta = { ...(pageMeta[page] ?? pageMeta.home), ...override };
  const url = `${SITE_URL}${meta.path === "/" ? "/" : meta.path}`;

  document.title = meta.title;
  setMeta("name", "description", meta.description);
  setMeta("name", "robots", meta.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large");
  setMeta("property", "og:title", meta.title);
  setMeta("property", "og:description", meta.description);
  setMeta("property", "og:url", url);
  setMeta("property", "og:site_name", SITE_NAME);
  setMeta("name", "twitter:title", meta.title);
  setMeta("name", "twitter:description", meta.description);

  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement("link");
    canonical.rel = "canonical";
    document.head.appendChild(canonical);
  }
  canonical.href = url;
}
