/**
 * Parser RSS ringan tanpa dependency eksternal.
 * Menangani CDATA, HTML entities (named & numerik), tag <source url=...>,
 * dan menandai tautan redirect news.google.com.
 *
 * ponytail: tidak mendukung namespace Atom (feed/entry); tambah saat sumber
 * non-RSS 2.0 diperlukan.
 */

import type { RssItem } from "./types";

export type { RssItem } from "./types";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  copy: "\u00a9",
  reg: "\u00ae",
  hellip: "\u2026",
  mdash: "\u2014",
  ndash: "\u2013",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  trade: "\u2122",
};

function decodeEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const cp = parseInt(body.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    if (body.startsWith("#")) {
      const cp = parseInt(body.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    return NAMED_ENTITIES[body] ?? m;
  });
}

function stripCdata(s: string): string {
  const m = s.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/);
  return m ? m[1] : s;
}

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Ambil teks dalam tag pertama yang cocok, mendukung CDATA + entities. */
function tagContent(
  xml: string,
  tag: string
): { text: string; attrs: string } | null {
  const re = new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
  const m = xml.match(re);
  if (!m) return null;
  return { attrs: m[1] ?? "", text: decodeEntities(stripCdata(m[2].trim())) };
}

/** Ambil atribut `url` dari blok <source url="...">. */
function sourceUrlAttr(attrs: string): string | undefined {
  const m = attrs.match(/url\s*=\s*"([^"]*)"/i);
  return m ? decodeEntities(m[1]) : undefined;
}

const GOOGLE_NEWS_REDIRECT_RE =
  /^https?:\/\/news\.google\.com\/rss\/articles\//i;

function markRedirect(
  link: string
): Pick<RssItem, "isGoogleNewsRedirect" | "redirectNote"> {
  if (GOOGLE_NEWS_REDIRECT_RE.test(link)) {
    return {
      isGoogleNewsRedirect: true,
      redirectNote:
        "Tautan ini adalah redirect news.google.com. Verifikasi URL asli sumber berita sebelum mengutip atau mengekspor DOCX.",
    };
  }
  return { isGoogleNewsRedirect: false };
}

/** Parse satu blok <item> menjadi RssItem. */
export function parseRssItem(itemXml: string): RssItem | null {
  const rawTitle = tagContent(itemXml, "title")?.text;
  const link = tagContent(itemXml, "link")?.text;
  if (!rawTitle || !link) return null;

  const title = stripHtml(rawTitle);
  if (!title) return null;

  const sourceBlock = tagContent(itemXml, "source");
  const description = tagContent(itemXml, "description")?.text ?? "";
  const pubDateRaw = tagContent(itemXml, "pubDate")?.text;
  const pubDate = pubDateRaw ? new Date(pubDateRaw) : undefined;

  return {
    title,
    link: link.trim(),
    description: description
      ? stripHtml(decodeEntities(stripCdata(description)))
      : "",
    sourceName: sourceBlock?.text || undefined,
    sourceUrl: sourceBlock ? sourceUrlAttr(sourceBlock.attrs) : undefined,
    pubDate: pubDate && !isNaN(pubDate.getTime()) ? pubDate : undefined,
    ...markRedirect(link.trim()),
  };
}

/** Parse seluruh feed RSS 2.0 menjadi daftar RssItem. */
export function parseRss(xml: string): RssItem[] {
  if (!/<rss|<feed/i.test(xml)) {
    throw new Error("XML tidak dikenali sebagai RSS/Atom feed.");
  }
  const items: RssItem[] = [];
  const re = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const item = parseRssItem(m[1]);
    if (item) items.push(item);
  }
  return items;
}
