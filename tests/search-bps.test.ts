import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBpsUrl,
  parseBpsResponse,
  type BpsOptions,
} from "../src/lib/search/bps";

test("buildBpsUrl mengembalikan null bila apiKey tidak ada", () => {
  assert.equal(buildBpsUrl("inflasi", {}), null);
  assert.equal(buildBpsUrl("inflasi", { apiKey: "" }), null);
  assert.equal(buildBpsUrl("inflasi", { apiKey: "  " }), null);
});

test("buildBpsUrl membangun URL dengan parameter baku BPS", () => {
  const url = buildBpsUrl("inflasi 2024", {
    apiKey: "kunci-bps",
    regionCode: "31.71.01",
    limit: 10,
  });
  assert.ok(url);
  assert.match(url, /^https:\/\/webapi\.bps\.go\.id/);
  assert.match(url, /key=kunci-bps/);
  assert.match(url, /region=31\.71\.01/);
  assert.match(url, /limit=10/);
  assert.match(url, /q=inflasi(\+|%20)2024/);
});

test("parseBpsResponse menangani response kosong/malformed", () => {
  assert.deepEqual(parseBpsResponse({}), []);
  assert.deepEqual(parseBpsResponse({ data: null }), []);
  assert.deepEqual(parseBpsResponse({ data: "bukan array" }), []);
  assert.deepEqual(parseBpsResponse({ data: [] }), []);
});

test("parseBpsResponse memetakan ke NormalizedSource", () => {
  const resp = {
    data: [
      {
        title: "Statistik Inflasi 2024",
        link: "https://bps.go.id/statistik/123",
        pubDate: "2024-06-15",
        description: "Data inflasi...",
      },
    ],
  };
  const result = parseBpsResponse(resp, "31.71.01");
  assert.equal(result.length, 1);
  assert.equal(result[0].category, "bps");
  assert.equal(result[0].sourceName, "Badan Pusat Statistik");
  assert.equal(result[0].regionCode, "31.71.01");
  assert.ok(result[0].year === 2024);
  assert.ok(result[0].url?.includes("bps.go.id"));
});
