import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidBmkgRegionCode,
  buildBmkgUrl,
  parseBmkgResponse,
} from "../src/lib/search/bmkg";

test("isValidBmkgRegionCode menerima kode adm4 4 segmen (14.71.01.1001)", () => {
  assert.equal(isValidBmkgRegionCode("14.71.01.1001"), true);
  assert.equal(isValidBmkgRegionCode("31.71.01.2002"), true);
  assert.equal(isValidBmkgRegionCode("11.01.01.0001"), true);
});

test("isValidBmkgRegionCode menolak kode BPS default 0000 dan adm3 (31.71.01)", () => {
  assert.equal(isValidBmkgRegionCode("0000"), false);
  assert.equal(isValidBmkgRegionCode("00.00.00"), false);
  assert.equal(isValidBmkgRegionCode("31.71.01"), false);
});

test("isValidBmkgRegionCode menolak format tidak valid", () => {
  assert.equal(isValidBmkgRegionCode(""), false);
  assert.equal(isValidBmkgRegionCode("31"), false);
  assert.equal(isValidBmkgRegionCode("31.71"), false);
  assert.equal(isValidBmkgRegionCode("abc.def.ghi"), false);
  assert.equal(isValidBmkgRegionCode("31.71.01.02"), false);
});

test("buildBmkgUrl mengembalikan null bila regionCode tidak valid", () => {
  assert.equal(buildBmkgUrl("gempa", { regionCode: "0000" }), null);
  assert.equal(buildBmkgUrl("gempa", { regionCode: "invalid" }), null);
});

test("buildBmkgUrl membangun URL dengan parameter baku BMKG", () => {
  const url = buildBmkgUrl("gempa bumi", {
    regionCode: "31.71.01.1001",
    limit: 10,
  });
  assert.ok(url);
  assert.match(url, /^https:\/\/api\.bmkg\.go\.id/);
  assert.match(url, /adm4=31\.71\.01\.1001/);
  assert.match(url, /limit=10/);
  assert.match(url, /q=gempa(\+|%20)bumi/);
});

test("parseBmkgResponse menangani array kosong dan malformed", () => {
  assert.deepEqual(parseBmkgResponse({}), []);
  assert.deepEqual(parseBmkgResponse({ data: null }), []);
  assert.deepEqual(parseBmkgResponse({ data: "bukan array" }), []);
});

test("parseBmkgResponse memetakan item ke NormalizedSource", () => {
  const resp = {
    data: [
      {
        title: "Info Gempa Mag:5.2 SR",
        link: "https://bmkg.go.id/gempa/123",
        pubDate: "2026-12-11T04:00:00Z",
        description: "Gempa di kawasan...",
      },
    ],
  };
  const result = parseBmkgResponse(resp, "31.71.01.1001");
  assert.equal(result.length, 1);
  assert.equal(result[0].category, "bmkg");
  assert.equal(result[0].sourceName, "BMKG");
  assert.equal(result[0].regionCode, "31.71.01.1001");
  assert.ok(result[0].year === 2026);
  assert.ok(result[0].url?.includes("bmkg.go.id"));
});
