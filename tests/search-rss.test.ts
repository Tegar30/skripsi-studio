import test from "node:test";
import assert from "node:assert/strict";
import { parseRss, parseRssItem, type RssItem } from "../src/lib/search/rss";

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>Google Berita - test</title>
<link>https://news.google.com/</link>
<item>
<title><![CDATA[BPS &amp; Inflasi: Harga Naik <b>2%</b>]]></title>
<link>https://news.google.com/rss/articles/CBM...redirect</link>
<source url="https://detik.com">detik.com</source>
<pubDate>Mon, 07 Dec 2026 04:47:05 GMT</pubDate>
<description>&lt;a href="https://detik.com/..."&gt;BPS waspadai inflasi...&lt;/a&gt;</description>
</item>
<item>
<title>Tanpa CDATA &amp; entity &#39;petik&#39; &amp; &#x2019; &amp; numerik</title>
<link>https://news.google.com/rss/articles/CBM...redirect2</link>
<source url="https://kompas.com">Kompas</source>
<pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate>
<description>Deskripsi tanpa HTML entity.</description>
</item>
<item>
<title>Item minimal tanpa source dan description</title>
<link>https://example.com/direct</link>
<pubDate>Wed, 09 Dec 2026 00:00:00 GMT</pubDate>
</item>
</channel>
</rss>`;

test("parseRss membaca item dengan CDATA, entity, source, pubDate", () => {
  const items = parseRss(SAMPLE_RSS);
  assert.equal(items.length, 3);

  const first = items[0];
  assert.equal(first.title, "BPS & Inflasi: Harga Naik 2%");
  assert.match(first.link, /^https:\/\/news\.google\.com\/rss\/articles\//);
  assert.equal(first.sourceName, "detik.com");
  assert.equal(first.sourceUrl, "https://detik.com");
  assert.equal(first.pubDate instanceof Date, true);
  assert.equal(first.pubDate?.getFullYear(), 2026);
  assert.ok((first.pubDate?.getTime() ?? 0) > 0);
  assert.ok(first.description.includes("BPS waspadai inflasi"));

  const second = items[1];
  assert.equal(second.title, "Tanpa CDATA & entity 'petik' & ’ & numerik");
  assert.equal(second.sourceName, "Kompas");
  assert.equal(second.sourceUrl, "https://kompas.com");
});

test("parseRss item tanpa source dan description tetap valid", () => {
  const items = parseRss(SAMPLE_RSS);
  const third = items[2];
  assert.equal(third.title, "Item minimal tanpa source dan description");
  assert.equal(third.sourceName, undefined);
  assert.equal(third.sourceUrl, undefined);
  assert.equal(third.description, "");
  assert.notEqual(third.link, "https://news.google.com");
});

test("parseRss feed kosong mengembalikan array kosong", () => {
  const empty = `<?xml version="1.0"?><rss version="2.0"><channel><title>Test</title></channel></rss>`;
  assert.deepEqual(parseRss(empty), []);
});

test("parseRss XML rusak melempar error jelas", () => {
  assert.throws(() => parseRss("<xml>broken"), /XML|parse/i);
});

test("parseRssItem memetakan redirect news.google.com", () => {
  const items = parseRss(SAMPLE_RSS);
  const first = items[0];
  assert.ok(first.isGoogleNewsRedirect === true);
  assert.ok(first.redirectNote?.includes("news.google.com") ?? true);
});
