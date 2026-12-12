import test from "node:test";
import assert from "node:assert/strict";
import * as bmkg from "../src/lib/search/bmkg";
import {
  isValidBmkgRegionCode,
  buildBmkgUrl,
  parseBmkgResponse,
  searchBmkg,
} from "../src/lib/search/bmkg";

const DDG_BMKG = `<div id="links"><a class="result__a" href="https://bmkg.go.id/cuaca/jakarta">Prakiraan Cuaca Jakarta 2026</a><div class="result__snippet">Informasi cuaca resmi BMKG.</div></div>`;
const FORECAST = {
  data: [
    {
      lokasi: {
        desa: "Gambir",
        kecamatan: "Gambir",
        kotkab: "Kota Adm. Jakarta Pusat",
      },
      cuaca: [
        [
          {
            local_datetime: "2026-12-11 19:00:00",
            weather_desc: "Cerah Berawan",
            t: 29,
            hu: 75,
          },
        ],
      ],
    },
  ],
};

async function withMockFetch(
  mock: (input: string | URL | Request) => Promise<Response>,
  run: (calls: string[]) => Promise<void>
) {
  const originalFetch = globalThis.fetch;
  const previousBase = process.env.SEARXNG_BASE_URL;
  delete process.env.SEARXNG_BASE_URL;
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    calls.push(String(input));
    return mock(input);
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousBase === undefined) delete process.env.SEARXNG_BASE_URL;
    else process.env.SEARXNG_BASE_URL = previousBase;
  }
}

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

test("resolveBmkgRegion memetakan seluruh ibu kota provinsi ke adm4 terverifikasi", () => {
  const capitals = {
    "Banda Aceh": "11.71.01.2001",
    Medan: "12.71.01.1001",
    Padang: "13.71.01.1001",
    Pekanbaru: "14.71.01.1002",
    Tanjungpinang: "21.72.01.1001",
    Jambi: "15.71.01.1001",
    Palembang: "16.71.01.1001",
    Bengkulu: "17.71.01.1001",
    "Bandar Lampung": "18.71.01.1003",
    Pangkalpinang: "19.71.01.1004",
    Serang: "36.73.01.1001",
    Jakarta: "31.71.01.1001",
    Bandung: "32.73.01.1001",
    Semarang: "33.74.01.1001",
    Yogyakarta: "34.71.01.1001",
    Surabaya: "35.78.01.1001",
    Denpasar: "51.71.01.1001",
    Mataram: "52.71.01.1004",
    Kupang: "53.71.01.1001",
    Pontianak: "61.71.01.1002",
    Palangkaraya: "62.71.01.1001",
    Banjarbaru: "63.72.03.1001",
    Samarinda: "64.72.01.1001",
    "Tanjung Selor": "65.01.05.1001",
    Manado: "71.71.01.1001",
    Gorontalo: "75.71.01.1001",
    Palu: "72.71.01.1004",
    Mamuju: "76.02.02.1001",
    Makassar: "73.71.01.1001",
    Kendari: "74.71.01.1005",
    Ambon: "81.71.01.1006",
    Sofifi: "82.72.06.1001",
    Jayapura: "91.71.01.1001",
    Manokwari: "92.02.12.1004",
    Sorong: "96.71.01.1001",
    Nabire: "94.01.01.1001",
    Wamena: "95.01.01.1001",
    Merauke: "93.01.01.1002",
  };
  assert.equal(Object.keys(capitals).length, 38);
  for (const [name, adm4] of Object.entries(capitals)) {
    assert.deepEqual(bmkg.resolveBmkgRegion(name), { name, adm4 });
  }
});

test("resolveBmkgRegion mendukung kota besar dan alias tanpa menebak kode", () => {
  const cities = {
    Batam: "21.71.02.1001",
    Depok: "32.76.03.1001",
    Bekasi: "32.75.01.1001",
    Tangerang: "36.71.01.1001",
    "Tangerang Selatan": "36.74.01.1001",
    Bogor: "32.71.01.1001",
    Surakarta: "33.72.01.1001",
    Banjarmasin: "63.71.01.1001",
    Balikpapan: "64.71.01.1001",
  };
  for (const [name, adm4] of Object.entries(cities)) {
    assert.deepEqual(bmkg.resolveBmkgRegion(name), { name, adm4 });
  }
  assert.equal(bmkg.resolveBmkgRegion("DKI Jakarta")?.name, "Jakarta");
  assert.equal(
    bmkg.resolveBmkgRegion("Kota Bandar Lampung")?.name,
    "Bandar Lampung"
  );
  assert.equal(bmkg.resolveBmkgRegion("Tanjung Pinang")?.name, "Tanjungpinang");
  assert.equal(bmkg.resolveBmkgRegion("Palangka Raya")?.name, "Palangkaraya");
  assert.equal(bmkg.resolveBmkgRegion("Solo")?.name, "Surakarta");
  assert.equal(bmkg.resolveBmkgRegion("Bandung Barat"), null);
});

test("resolveBmkgRegion hanya menerima petunjuk kode milik peta dan mendahulukan location", () => {
  assert.deepEqual(bmkg.resolveBmkgRegion(undefined, "31.71.01.1001"), {
    name: "Jakarta",
    adm4: "31.71.01.1001",
  });
  assert.equal(bmkg.resolveBmkgRegion(undefined, "31.71.01.9999"), null);
  assert.equal(
    bmkg.resolveBmkgRegion("Bandung", "31.71.01.1001")?.name,
    "Bandung"
  );
  assert.equal(bmkg.resolveBmkgRegion("Kota Tidak Dikenal"), null);
});

test("BMKG wilayah tak dikenal atau kode tak dikenal langsung fallback web", async () => {
  await withMockFetch(
    async () => new Response(DDG_BMKG),
    async (calls) => {
      assert.equal(
        (await searchBmkg("cuaca", { location: "Atlantis" })).status,
        "ok"
      );
      assert.equal(
        (await searchBmkg("cuaca", { regionCode: "31.71.01.9999" })).status,
        "ok"
      );
      assert.equal(calls.length, 2);
      assert.ok(calls.every((call) => call.includes("html.duckduckgo.com")));
      assert.ok(
        calls.every((call) =>
          decodeURIComponent(call).includes("site:bmkg.go.id")
        )
      );
    }
  );
});

test("BMKG mengubah prakiraan resmi menjadi sumber tanpa fallback", async () => {
  await withMockFetch(
    async () => Response.json(FORECAST),
    async (calls) => {
      const outcome = await searchBmkg("cuaca", { location: "Jakarta" });
      assert.equal(outcome.status, "ok");
      assert.equal(outcome.sources.length, 1);
      assert.match(outcome.sources[0].title, /Gambir/);
      assert.match(outcome.sources[0].snippet ?? "", /Cerah Berawan/);
      assert.match(outcome.sources[0].snippet ?? "", /29°C/);
      assert.equal(outcome.sources[0].year, 2026);
      assert.equal(outcome.sources[0].regionCode, "31.71.01.1001");
      assert.match(
        calls[0],
        /api\.bmkg\.go\.id\/publik\/prakiraan-cuaca\?adm4=31\.71\.01\.1001/
      );
    }
  );
});

for (const scenario of [
  { name: "API gagal", primary: new Response("down", { status: 503 }) },
  { name: "API valid empty", primary: Response.json({ data: [] }) },
]) {
  test(`BMKG ${scenario.name} mencoba fallback situs resmi`, async () => {
    await withMockFetch(
      async (input) =>
        String(input).includes("api.bmkg.go.id")
          ? scenario.primary.clone()
          : new Response(DDG_BMKG),
      async (calls) => {
        const outcome = await searchBmkg("cuaca", { location: "Jakarta" });
        assert.equal(outcome.status, "ok");
        assert.equal(calls.length, 2);
        assert.match(decodeURIComponent(calls[1]), /site:bmkg\.go\.id/);
      }
    );
  });
}

test("BMKG mempertahankan rate limit bila API dan fallback dibatasi", async () => {
  await withMockFetch(
    async () => new Response("limited", { status: 429 }),
    async () => {
      const outcome = await searchBmkg("cuaca", { location: "Jakarta" });
      assert.equal(outcome.status, "rate_limited");
      assert.deepEqual(outcome.sources, []);
    }
  );
});
