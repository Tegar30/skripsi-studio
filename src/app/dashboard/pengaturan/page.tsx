"use client";

import { useEffect, useState } from "react";
import {
  User, Key, BookOpen, Shield, Plus, Trash2, ArrowUp, ArrowDown,
  Loader2, Check, AlertCircle, PlugZap, Save,
} from "lucide-react";
import { createClient, authFetch } from "@/lib/supabase";
import {
  CITATION_STYLES, PROVIDER_PRESETS,
  type ApiProvider, type ProviderModel, type AccountSettings,
} from "@/lib/account";

type TabKey = "profil" | "api" | "preferensi" | "keamanan";

const TABS: { id: TabKey; label: string; icon: typeof User }[] = [
  { id: "profil", label: "Profil Akademik", icon: User },
  { id: "api", label: "Kunci API & Model AI", icon: Key },
  { id: "preferensi", label: "Preferensi Penulisan", icon: BookOpen },
  { id: "keamanan", label: "Keamanan Akun", icon: Shield },
];

const inputCls = "min-h-11 w-full rounded-md border border-line bg-paper px-3.5 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/10";
const labelCls = "mb-1.5 block text-sm font-medium text-ink";

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<TabKey>("profil");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const supabase = createClient();

  const [profile, setProfile] = useState<AccountSettings>({
    full_name: "", nim: "", university_name: "", faculty: "", major: "", citation_style: "APA 7",
  });

  const [providers, setProviders] = useState<ApiProvider[]>([]);
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, { ok: boolean; msg: string }>>({});

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (auth.user?.email) setEmail(auth.user.email);
        const res = await authFetch("/api/account/settings");
        if (res.ok) {
          const data = await res.json();
          if (data.settings) setProfile((p) => ({ ...p, ...data.settings }));
        }
        const pRes = await authFetch("/api/account/providers");
        if (pRes.ok) {
          const pData = await pRes.json();
          setProviders(pData.providers || []);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flash = (type: "success" | "error", msg: string) => {
    setNotice({ type, msg });
    setTimeout(() => setNotice(null), 5000);
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const res = await authFetch("/api/account/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      if (!res.ok) throw new Error();
      flash("success", "Profil akademik disimpan.");
    } catch {
      flash("error", "Gagal menyimpan profil.");
    } finally {
      setSaving(false);
    }
  };

  const addProvider = async (presetId: string) => {
    const preset = PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSaving(true);
    try {
      const res = await authFetch("/api/account/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: preset.label,
          provider_type: preset.providerType,
          preset: preset.id,
          base_url: preset.baseUrl || undefined,
          api_key: "",
          models: preset.models.map((id) => ({ id, enabled: true })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menambah penyedia");
      setProviders((prev) => [...prev, data.provider]);
      flash("success", `Penyedia ${preset.label} ditambahkan. Masukkan kunci API untuk mulai menggunakannya.`);
    } catch (e) {
      flash("error", (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const updateProvider = async (id: string, patch: Partial<ApiProvider>) => {
    setProviders((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    try {
      const res = await authFetch("/api/account/providers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        flash("error", data.error || "Gagal memperbarui penyedia.");
      }
    } catch {
      flash("error", "Gagal memperbarui penyedia.");
    }
  };

  const deleteProvider = async (id: string) => {
    if (!confirm("Hapus penyedia API ini?")) return;
    const prev = providers;
    setProviders((p) => p.filter((x) => x.id !== id));
    try {
      const res = await authFetch(`/api/account/providers?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
    } catch {
      setProviders(prev);
      flash("error", "Gagal menghapus penyedia.");
    }
  };

  const moveProvider = async (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= providers.length) return;
    const next = [...providers];
    [next[index], next[j]] = [next[j], next[index]];
    const reordered = next.map((p, i) => ({ ...p, priority: i }));
    setProviders(reordered);
    for (const p of reordered) {
      await authFetch("/api/account/providers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p.id, priority: p.priority }),
      });
    }
  };

  const testProvider = async (p: ApiProvider) => {
    setTesting(p.id);
    try {
      const res = await authFetch("/api/ai/test-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerType: p.provider_type,
          baseUrl: p.base_url || undefined,
          apiKey: p.api_key,
          model: p.models.find((m) => m.enabled)?.id || p.models[0]?.id,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setTestResult((r) => ({ ...r, [p.id]: { ok: true, msg: `Berhasil (${data.usedModel || data.model})` } }));
      } else {
        setTestResult((r) => ({ ...r, [p.id]: { ok: false, msg: data.error || "Gagal" } }));
      }
    } catch {
      setTestResult((r) => ({ ...r, [p.id]: { ok: false, msg: "Kesalahan jaringan" } }));
    } finally {
      setTesting(null);
    }
  };

  const updatePassword = async () => {
    if (newPassword.length < 6) { flash("error", "Kata sandi minimal 6 karakter."); return; }
    if (newPassword !== confirmPassword) { flash("error", "Konfirmasi kata sandi tidak cocok."); return; }
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      flash("success", "Kata sandi diperbarui.");
    } catch (e) {
      flash("error", (e as Error).message || "Gagal memperbarui kata sandi.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Memuat pengaturan...
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <header className="mb-8 border-b border-line pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Pengaturan Akun</h1>
        <p className="mt-2 text-sm leading-6 text-muted">Kelola profil, kunci API, preferensi penulisan, dan keamanan akun Anda.</p>
      </header>

      {notice && (
        <div
          role="status"
          className={`mb-6 flex items-center gap-2 rounded-md border px-4 py-3 text-sm ${
            notice.type === "success" ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {notice.type === "success" ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          {notice.msg}
        </div>
      )}

      <div className="flex flex-col gap-8 lg:flex-row">
        <nav className="flex shrink-0 flex-row gap-1 overflow-x-auto lg:w-56 lg:flex-col" aria-label="Tab pengaturan">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-11 items-center gap-3 whitespace-nowrap rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  active ? "bg-accent-soft text-ink" : "text-muted hover:bg-paper hover:text-ink"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : ""}`} />
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 flex-1">
          {activeTab === "profil" && (
            <section className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-ink">Profil Akademik</h2>
                <p className="mt-1 text-sm text-muted">Data ini otomatis mengisi formulir saat Anda membuat proyek baru.</p>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="full_name" className={labelCls}>Nama lengkap</label>
                  <input id="full_name" className={inputCls} value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} placeholder="Nama lengkap mahasiswa" />
                </div>
                <div>
                  <label htmlFor="nim" className={labelCls}>NIM</label>
                  <input id="nim" className={inputCls} value={profile.nim} onChange={(e) => setProfile({ ...profile, nim: e.target.value })} placeholder="Nomor Induk Mahasiswa" />
                </div>
                <div>
                  <label htmlFor="university_name" className={labelCls}>Perguruan tinggi</label>
                  <input id="university_name" className={inputCls} value={profile.university_name} onChange={(e) => setProfile({ ...profile, university_name: e.target.value })} placeholder="Nama universitas" />
                </div>
                <div>
                  <label htmlFor="faculty" className={labelCls}>Fakultas</label>
                  <input id="faculty" className={inputCls} value={profile.faculty} onChange={(e) => setProfile({ ...profile, faculty: e.target.value })} placeholder="Nama fakultas" />
                </div>
                <div>
                  <label htmlFor="major" className={labelCls}>Program studi</label>
                  <input id="major" className={inputCls} value={profile.major} onChange={(e) => setProfile({ ...profile, major: e.target.value })} placeholder="Nama program studi" />
                </div>
              </div>
              <button onClick={saveProfile} disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Simpan profil
              </button>
            </section>
          )}

          {activeTab === "api" && (
            <section className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-ink">Kunci API & Model AI</h2>
                <p className="mt-1 text-sm text-muted">Sistem memakai urutan prioritas dan otomatis beralih ke model berikutnya jika gagal (429, 404, 401, 503).</p>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Tambah penyedia cepat</p>
                <div className="flex flex-wrap gap-2">
                  {PROVIDER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => addProvider(preset.id)}
                      disabled={saving}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                {providers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-line bg-paper p-8 text-center">
                    <Key className="mx-auto h-6 w-6 text-muted/60" />
                    <p className="mt-3 text-sm font-medium text-ink">Belum ada penyedia API</p>
                    <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted">Tanpa kunci pribadi, sistem memakai kunci bawaan server (Google Gemini) dengan rotasi model otomatis.</p>
                  </div>
                ) : (
                  providers.map((p, idx) => (
                    <div key={p.id} className="rounded-lg border border-line bg-paper p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-ink">{p.label}</span>
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${p.provider_type === "gemini" ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700"}`}>
                              {p.provider_type === "gemini" ? "Gemini" : "OpenAI"}
                            </span>
                            {!p.is_active && <span className="text-[10px] font-medium text-muted">(Nonaktif)</span>}
                          </div>
                          <p className="mt-0.5 text-xs text-muted">Prioritas #{idx + 1}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => moveProvider(idx, -1)} disabled={idx === 0} className="rounded p-1.5 text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-30" aria-label="Naikkan prioritas"><ArrowUp className="h-4 w-4" /></button>
                          <button onClick={() => moveProvider(idx, 1)} disabled={idx === providers.length - 1} className="rounded p-1.5 text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-30" aria-label="Turunkan prioritas"><ArrowDown className="h-4 w-4" /></button>
                          <button onClick={() => deleteProvider(p.id)} className="rounded p-1.5 text-muted hover:bg-red-50 hover:text-red-700" aria-label="Hapus penyedia"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className={labelCls}>Kunci API</label>
                          <input
                            type="password"
                            className={inputCls}
                            value={p.api_key}
                            onChange={(e) => updateProvider(p.id, { api_key: e.target.value })}
                            placeholder="Masukkan kunci API"
                          />
                          <p className="mt-1 text-[11px] text-muted">
                            {p.api_key ? `Tersimpan: ${p.api_key.slice(0, 4)}...${p.api_key.slice(-4)}` : "Belum ada kunci"}
                          </p>
                        </div>
                        <div>
                          <label className={labelCls}>Base URL {p.provider_type === "gemini" ? "(opsional)" : ""}</label>
                          <input
                            className={inputCls}
                            value={p.base_url || ""}
                            onChange={(e) => updateProvider(p.id, { base_url: e.target.value })}
                            placeholder={p.provider_type === "gemini" ? "Kosongkan untuk default Google" : "https://api.example.com/v1"}
                          />
                        </div>
                      </div>

                      <div className="mt-4">
                        <label className={labelCls}>Model (satu per baris, akhiri <code className="rounded bg-canvas px-1">#off</code> untuk nonaktif)</label>
                        <textarea
                          className={`${inputCls} min-h-[88px] py-2.5 font-mono text-xs leading-6`}
                          value={p.models.map((m) => `${m.id}${m.enabled ? "" : " #off"}`).join("\n")}
                          onChange={(e) => {
                            const lines = e.target.value.split("\n").map((l) => l.trim()).filter(Boolean);
                            const models: ProviderModel[] = lines.map((line) => {
                              const off = line.endsWith("#off");
                              const id = off ? line.replace(/\s*#off$/, "").trim() : line;
                              return { id, enabled: !off };
                            });
                            updateProvider(p.id, { models });
                          }}
                          placeholder={"gemini-3.5-flash-lite\ngemini-3.5-flash"}
                        />
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 text-sm text-ink">
                          <input
                            type="checkbox"
                            checked={p.is_active}
                            onChange={(e) => updateProvider(p.id, { is_active: e.target.checked })}
                            className="h-4 w-4 rounded border-line text-accent focus:ring-accent"
                          />
                          Aktif
                        </label>
                        <button
                          onClick={() => testProvider(p)}
                          disabled={testing === p.id || !p.api_key}
                          className="inline-flex min-h-9 items-center gap-2 rounded-md border border-line bg-paper px-3 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
                        >
                          {testing === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
                          Tes Koneksi
                        </button>
                        {testResult[p.id] && (
                          <span className={`text-xs ${testResult[p.id].ok ? "text-green-700" : "text-red-700"}`}>
                            {testResult[p.id].msg}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {activeTab === "preferensi" && (
            <section className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-ink">Preferensi Penulisan</h2>
                <p className="mt-1 text-sm text-muted">Gaya sitasi bawaan otomatis terpilih saat membuat proyek baru.</p>
              </div>
              <div className="max-w-sm">
                <label htmlFor="citation_style" className={labelCls}>Gaya sitasi bawaan</label>
                <select
                  id="citation_style"
                  className={inputCls}
                  value={profile.citation_style}
                  onChange={(e) => setProfile({ ...profile, citation_style: e.target.value })}
                >
                  {CITATION_STYLES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <button onClick={saveProfile} disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Simpan preferensi
              </button>
            </section>
          )}

          {activeTab === "keamanan" && (
            <section className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-ink">Keamanan Akun</h2>
                <p className="mt-1 text-sm text-muted">Email aktif dan pembaruan kata sandi.</p>
              </div>
              <div className="max-w-md space-y-4">
                <div>
                  <label className={labelCls}>Email akun</label>
                  <input className={`${inputCls} bg-canvas text-muted`} value={email} disabled readOnly />
                </div>
                <div className="border-t border-line pt-4">
                  <p className="mb-4 text-sm font-medium text-ink">Perbarui kata sandi</p>
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="new_password" className={labelCls}>Kata sandi baru</label>
                      <input id="new_password" type="password" className={inputCls} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Minimal 6 karakter" />
                    </div>
                    <div>
                      <label htmlFor="confirm_password" className={labelCls}>Konfirmasi kata sandi baru</label>
                      <input id="confirm_password" type="password" className={inputCls} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Ulangi kata sandi baru" />
                    </div>
                  </div>
                </div>
              </div>
              <button onClick={updatePassword} disabled={saving || !newPassword} className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
                Perbarui kata sandi
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
