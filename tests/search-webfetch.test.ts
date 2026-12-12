import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchPageExcerpt,
  extractMainText,
  type WebfetchDeps,
} from "../src/lib/search/webfetch";

const PUBLIC_DNS: WebfetchDeps = {
  lookup: async () => [{ address: "93.184.216.34" }],
};

function html(body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  });
}

test("fetchPageExcerpt menolak protokol selain http dan https", async () => {
  for (const url of [
    "ftp://example.com/file",
    "file:///etc/passwd",
    "data:text/html,test",
    "javascript:alert(1)",
    "not-a-url",
  ]) {
    assert.equal(await fetchPageExcerpt(url, 100, PUBLIC_DNS), null);
  }
});

test("fetchPageExcerpt menolak localhost dan IP privat tanpa fetch", async () => {
  const urls = [
    "https://localhost/admin",
    "https://127.0.0.1/",
    "https://10.0.0.1/",
    "https://100.64.0.1/",
    "https://169.254.169.254/latest/meta-data",
    "https://172.31.0.1/",
    "https://192.168.1.1/",
    "https://192.0.2.1/",
    "https://198.18.0.1/",
    "https://224.0.0.1/",
    "https://240.0.0.1/",
    "https://[::1]/",
    "https://[fe80::1]/",
    "https://[fc00::1]/",
    "https://[ff02::1]/",
    "https://[2001:db8::1]/",
  ];
  for (const url of urls) {
    let called = false;
    const deps: WebfetchDeps = {
      ...PUBLIC_DNS,
      fetch: async () => {
        called = true;
        return html("terlarang");
      },
    };
    assert.equal(await fetchPageExcerpt(url, 100, deps), null, url);
    assert.equal(called, false, url);
  }
});

test("fetchPageExcerpt menolak DNS yang mengarah ke IP privat", async () => {
  let called = false;
  const deps: WebfetchDeps = {
    lookup: async () => [{ address: "10.20.30.40" }],
    fetch: async () => {
      called = true;
      return html("terlarang");
    },
  };
  assert.equal(
    await fetchPageExcerpt("https://public.example/article", 100, deps),
    null
  );
  assert.equal(called, false);
});

test("fetchPageExcerpt mengambil teks HTML publik", async () => {
  const calls: string[] = [];
  const deps: WebfetchDeps = {
    ...PUBLIC_DNS,
    fetch: async (input) => {
      calls.push(String(input));
      return html("<main><h1>Judul</h1><p>Isi artikel.</p></main>");
    },
  };
  assert.equal(
    await fetchPageExcerpt("https://public.example/article", 500, deps),
    "Judul Isi artikel."
  );
  assert.equal(
    await fetchPageExcerpt("http://public.example/artikel", 500, deps),
    "Judul Isi artikel."
  );
  assert.deepEqual(calls, [
    "https://public.example/article",
    "http://public.example/artikel",
  ]);
});

test("fetchPageExcerpt mengikuti maksimal 3 redirect dan memvalidasi setiap hop", async () => {
  const calls: string[] = [];
  const deps: WebfetchDeps = {
    ...PUBLIC_DNS,
    fetch: async (input) => {
      calls.push(String(input));
      const path = new URL(String(input)).pathname;
      if (path === "/") {
        return new Response(null, {
          status: 302,
          headers: { location: "/satu" },
        });
      }
      if (path === "/satu") {
        return new Response(null, {
          status: 307,
          headers: { location: "https://public.example/dua" },
        });
      }
      if (path === "/dua") {
        return new Response(null, {
          status: 308,
          headers: { location: "/akhir" },
        });
      }
      return html("<p>Berhasil</p>");
    },
  };
  assert.equal(
    await fetchPageExcerpt("https://public.example/", 1_000, deps),
    "Berhasil"
  );
  assert.equal(calls.length, 4);

  const limited: string[] = [];
  assert.equal(
    await fetchPageExcerpt("https://public.example/", 1_000, {
      ...PUBLIC_DNS,
      fetch: async (input) => {
        limited.push(String(input));
        return new Response(null, {
          status: 302,
          headers: { location: "/lagi" },
        });
      },
    }),
    null
  );
  assert.equal(limited.length, 4);
});

test("fetchPageExcerpt menolak redirect ke host privat", async () => {
  let calls = 0;
  const deps: WebfetchDeps = {
    ...PUBLIC_DNS,
    fetch: async () => {
      calls += 1;
      return new Response(null, {
        status: 301,
        headers: { location: "https://127.0.0.1/rahasia" },
      });
    },
  };
  assert.equal(
    await fetchPageExcerpt("https://public.example/", 500, deps),
    null
  );
  assert.equal(calls, 1);
});

test("fetchPageExcerpt menolak status HTTP gagal termasuk 403", async () => {
  for (const status of [403, 404, 500]) {
    assert.equal(
      await fetchPageExcerpt("https://public.example/", 500, {
        ...PUBLIC_DNS,
        fetch: async () => new Response("gagal", { status }),
      }),
      null
    );
  }
});

test("fetchPageExcerpt menolak respons non-HTML", async () => {
  for (const contentType of [
    "application/json",
    "application/pdf",
    "text/plain",
  ]) {
    assert.equal(
      await fetchPageExcerpt("https://public.example/file", 500, {
        ...PUBLIC_DNS,
        fetch: async () =>
          new Response("{}", { headers: { "content-type": contentType } }),
      }),
      null
    );
  }
});

test("fetchPageExcerpt menolak Content-Length dan stream di atas 500 KB", async () => {
  assert.equal(
    await fetchPageExcerpt("https://public.example/besar", 500, {
      ...PUBLIC_DNS,
      fetch: async () =>
        html("kecil", { "content-length": String(500 * 1024 + 1) }),
    }),
    null
  );

  assert.equal(
    await fetchPageExcerpt("https://public.example/besar", 1_000, {
      ...PUBLIC_DNS,
      fetch: async () => html("x".repeat(500 * 1024 + 1)),
    }),
    null
  );
});

test("fetchPageExcerpt berhenti saat timeout tanpa melempar error", async () => {
  const deps: WebfetchDeps = {
    ...PUBLIC_DNS,
    fetch: async (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      }),
  };
  assert.equal(
    await fetchPageExcerpt("https://public.example/lambat", 25, deps),
    null
  );
});

test("extractMainText membuang tag wajib, entity, whitespace, dan membatasi 2.500 karakter", () => {
  const source = `
    <html><head><title>Buang</title><style>.x{color:red}</style></head>
    <body>
      <header>Header</header><nav>Nav</nav><aside>Aside</aside>
      <main><h1> Judul &amp; Isi </h1><p>Paragraf&nbsp;pertama.</p></main>
      <svg><text>SVG</text></svg><script>alert("x")</script>
      <noscript>No JS</noscript><footer>Footer</footer>
    </body></html>`;
  assert.equal(extractMainText(source), "Judul & Isi Paragraf pertama.");
  assert.equal(extractMainText("x".repeat(3_000)).length, 2_500);
  assert.equal(
    extractMainText("<p>A &lt; B &#62; C &#x41;</p>"),
    "A < B > C A"
  );
});
