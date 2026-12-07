import test from "node:test";
import assert from "node:assert/strict";
import {
  buildProjectInsertPayload,
  buildProjectUpdatePayload,
} from "../src/lib/project-payload";

test("buildProjectInsertPayload keeps research_blueprint, sanitizes stage/logo, and strips legacy fields", () => {
  const blueprint = { rumusanMasalah: ["Bagaimana pengaruh X terhadap Y?"] };
  const payload = buildProjectInsertPayload("user-123", {
    guideline_id: "11111111-1111-4111-8111-111111111111",
    title: "Analisis X terhadap Y",
    research_type: "Skripsi S1",
    method: "kuantitatif",
    stage: "invalid_stage",
    logo_url: "http://localhost:3000/logo.png",
    research_blueprint: blueprint,
    tahap_pengerjaan: "full",
    data_awal: "legacy",
    sumber_referensi: ["Umum"],
    pedoman_snapshot: { foo: "bar" },
  });

  assert.equal(payload.user_id, "user-123");
  assert.equal(payload.guideline_id, "11111111-1111-4111-8111-111111111111");
  assert.equal(payload.stage, "proposal");
  assert.equal(payload.logo_url, null);
  assert.deepEqual(payload.research_blueprint, blueprint);
  assert.equal("tahap_pengerjaan" in payload, false);
  assert.equal("data_awal" in payload, false);
  assert.equal("sumber_referensi" in payload, false);
  assert.equal("pedoman_snapshot" in payload, false);
});

test("buildProjectInsertPayload drops invalid guideline_id UUID and allows valid data URI logo", () => {
  const payload = buildProjectInsertPayload("user-123", {
    guideline_id: "not-a-uuid",
    title: "Judul",
    research_type: "Skripsi S1",
    method: "kualitatif",
    stage: "full",
    logo_url: "data:image/png;base64,AAAA",
  });

  assert.equal(payload.guideline_id, null);
  assert.equal(payload.stage, "full");
  assert.equal(payload.logo_url, "data:image/png;base64,AAAA");
});

test("buildProjectUpdatePayload preserves research_blueprint and strips legacy fields", () => {
  const blueprint = { fokusPenelitian: "Evaluasi sistem" };
  const payload = buildProjectUpdatePayload({
    title: "Judul Baru",
    research_type: "Skripsi S1",
    method: "rnd",
    stage: "pra_proposal",
    logo_url: "https://example.com/logo.png",
    research_blueprint: blueprint,
    tahap_pengerjaan: "full",
    data_awal: "legacy",
  });

  assert.equal(payload.stage, "pra_proposal");
  assert.equal(payload.logo_url, "https://example.com/logo.png");
  assert.deepEqual(payload.research_blueprint, blueprint);
  assert.equal("tahap_pengerjaan" in payload, false);
  assert.equal("data_awal" in payload, false);
});
