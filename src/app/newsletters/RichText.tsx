import type { ReactNode } from "react";

// A tiny, safe formatter for newsletter text. The text is stored as plain text with a few
// simple marks and turned into React elements (never raw HTML), so nothing typed in the
// editor can inject scripts into the page.
//
//   ## Heading          ### Smaller heading
//   - bullet item       1. numbered item       > quote
//   **bold**   *italic*   [link text](https://example.org)
//   A blank line starts a new paragraph.

const INLINE = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\s]+\))/g;

function safeHref(url: string): string | null {
  if (/^(https?:\/\/|mailto:)/i.test(url)) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return null;
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  return text.split(INLINE).map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const href = safeHref(link[2]);
      if (!href) return link[1];
      const external = /^(https?:)/i.test(href);
      return (
        <a
          key={key}
          href={href}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="font-semibold text-[#20593a] underline underline-offset-4 hover:text-[#072d2d]"
        >
          {link[1]}
        </a>
      );
    }
    return part;
  });
}

type Block =
  | { type: "h2" | "h3" | "quote" | "p"; lines: string[] }
  | { type: "ul" | "ol"; items: string[] };

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;

  const flush = () => {
    if (current) blocks.push(current);
    current = null;
  };

  for (const rawLine of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }

    const heading3 = /^###\s+(.*)$/.exec(line);
    const heading2 = /^##\s+(.*)$/.exec(line);
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    const quote = /^>\s?(.*)$/.exec(line);

    if (heading3 || heading2) {
      flush();
      blocks.push({ type: heading3 ? "h3" : "h2", lines: [(heading3 ?? heading2)![1]] });
    } else if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";
      if (!current || current.type !== type) {
        flush();
        current = { type, items: [] };
      }
      (current as { items: string[] }).items.push((bullet ?? numbered)![1]);
    } else if (quote) {
      if (!current || current.type !== "quote") {
        flush();
        current = { type: "quote", lines: [] };
      }
      (current as { lines: string[] }).lines.push(quote[1]);
    } else {
      if (!current || current.type !== "p") {
        flush();
        current = { type: "p", lines: [] };
      }
      (current as { lines: string[] }).lines.push(line);
    }
  }
  flush();
  return blocks;
}

function renderLines(lines: string[], keyPrefix: string): ReactNode[] {
  return lines.flatMap((line, index) => [
    ...(index > 0 ? [<br key={`${keyPrefix}-br-${index}`} />] : []),
    ...renderInline(line, `${keyPrefix}-${index}`),
  ]);
}

export function RichText({ source }: { source: string }) {
  const blocks = parseBlocks(source);

  return (
    <div className="space-y-5 text-base leading-8 text-[#25403b] sm:text-lg">
      {blocks.map((block, index) => {
        const key = `b${index}`;
        switch (block.type) {
          case "h2":
            return (
              <h2 key={key} className="pt-4 text-2xl font-bold leading-tight text-[#072d2d] sm:text-3xl" style={{ fontFamily: "Poppins, sans-serif" }}>
                {renderInline(block.lines[0], key)}
              </h2>
            );
          case "h3":
            return (
              <h3 key={key} className="pt-2 text-xl font-semibold leading-tight text-[#072d2d]" style={{ fontFamily: "Poppins, sans-serif" }}>
                {renderInline(block.lines[0], key)}
              </h3>
            );
          case "quote":
            return (
              <blockquote key={key} className="border-l-4 border-[#a2bb65] pl-5 italic text-[#20593a]">
                {renderLines(block.lines, key)}
              </blockquote>
            );
          case "ul":
            return (
              <ul key={key} className="list-disc space-y-2 pl-6 marker:text-[#a2bb65]">
                {block.items.map((item, i) => <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`)}</li>)}
              </ul>
            );
          case "ol":
            return (
              <ol key={key} className="list-decimal space-y-2 pl-6 marker:font-semibold marker:text-[#20593a]">
                {block.items.map((item, i) => <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`)}</li>)}
              </ol>
            );
          default:
            return <p key={key}>{renderLines(block.lines, key)}</p>;
        }
      })}
    </div>
  );
}
