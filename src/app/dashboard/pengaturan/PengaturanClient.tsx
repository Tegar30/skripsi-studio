"use client";

import { useEffect, useRef, useState } from "react";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useRouter } from "next/navigation";
import {
  User,
  Key,
  Shield,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Loader2,
  Check,
  AlertCircle,
  PlugZap,
  Save,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Monitor,
} from "lucide-react";
import {
  createClient,
  authFetch,
  linkGuestAccount,
  deleteAccount,
} from "@/lib/supabase";
import { isAnonymousUser, validateGuestLink } from "@/lib/auth-recovery";
import { clearLocalProjectCache } from "@/lib/project-store";
import {
  applyTheme,
  getStoredTheme,
  THEME_EVENT_NAME,
  type ThemeMode,
} from "@/lib/theme";
import {
  PROVIDER_PRESETS,
  type ApiProvider,
  type ProviderModel,
  type AccountSettings,
} from "@/lib/account";

type TabKey = "profil" | "api" | "keamanan";
type UiProvider = Omit<ApiProvider, "api_key"> & {
  api_key?: string;
  api_key_masked?: string;
  has_api_key?: boolean;
};

const TABS: { id: TabKey; label: string; icon: typeof User }[] = [
  { id: "profil", label: "Profil Akademik", icon: User },
  { id: "api", label: "Kunci API & Model AI", icon: Key },
  { id: "keamanan", label: "Keamanan Akun", icon: Shield },
];

const inputCls =
  "min-h-11 w-full rounded-md border border-line bg-paper px-3.5 text-sm text-ink placeholder:text-muted/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/10";
const labelCls = "mb-1.5 block text-sm font-semibold text-ink";

export default function SettingsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("profil");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    msg: string;
  } | null>(null);
  const supabase = createClient();

  const [profile, setProfile] = useState<AccountSettings>({
    full_name: "",
    nim: "",
    university_name: "",
    faculty: "",
    major: "",
    citation_style: "APA 7th",
  });

  const [providers, setProviders] = useState<UiProvider[]>([]);
  const [modelDrafts, setModelDrafts] = useState<Record<string, string>>({});
  const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<
    Record<string, { ok: boolean; msg: string }>
  >({});

  const [email, setEmail] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [pendingDeleteAccount, setPendingDeleteAccount] = useState(false);
  const [linkEmail, setLinkEmail] = useState("");
  const [linkPassword, setLinkPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [themeMode, setThemeMode] = useState<ThemeMode>("system");

  useEffect(() => {
    const syncTheme = () => setThemeMode(getStoredTheme());
    syncTheme();
    window.addEventListener(THEME_EVENT_NAME, syncTheme);
    return () => window.removeEventListener(THEME_EVENT_NAME, syncTheme);
  }, []);

  const redirectToLogin = () => {
    router.replace("/login?redirect=%2Fdashboard%2Fpengaturan");
  };

  const [browsingProviderId, setBrowsingProviderId] = useState<string | null>(
    null
  );
  const [layoutPrefs, setLayoutPrefs] = useState<Record<string, unknown>>({});
  const [campusCity, setCampusCity] = useState("");

  const toggleBrowsingProvider = async (
    providerId: string,
    checked: boolean
  ) => {
    const prevId = browsingProviderId;
    const prevLayout = layoutPrefs;
    const nextId = checked ? providerId : null;
    const nextLayout = { ...layoutPrefs, browsing_provider_id: nextId };
    setBrowsingProviderId(nextId);
    setLayoutPrefs(nextLayout);
    try {
      const res = await authFetch("/api/account/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout_preferences: nextLayout }),
      });
      if (!res.ok) throw new Error("Gagal menyimpan");
    } catch {
      setBrowsingProviderId(prevId);
      setLayoutPrefs(prevLayout);
      flash("error", "Gagal menyimpan pilihan API browsing.");
    }
  };

  useEffect(() => {
    let redirected = false;
    const load = async () => {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError || !auth.user) {
          redirected = true;
          redirectToLogin();
          return;
        }
        if (auth.user.email) setEmail(auth.user.email);
        setIsAnonymous(isAnonymousUser(auth.user));
        const res = await authFetch("/api/account/settings");
        if (res.status === 401) {
          redirected = true;
          redirectToLogin();
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (data.settings) {
            setProfile((p) => ({ ...p, ...data.settings }));
            const lp =
              (data.settings.layout_preferences as Record<string, unknown>) ||
              {};
            setLayoutPrefs(lp);
            setBrowsingProviderId(
              typeof lp.browsing_provider_id === "string"
                ? lp.browsing_provider_id
                : null
            );
            setCampusCity(
              typeof lp.campus_city === "string" ? lp.campus_city : ""
            );
          }
        }
        const pRes = await authFetch("/api/account/providers");
        if (pRes.status === 401) {
          redirected = true;
          redirectToLogin();
          return;
        }
        if (pRes.ok) {
          const pData = await pRes.json();
          const list: UiProvider[] = (pData.providers || []).map(
            (p: UiProvider) => ({
              ...p,
              api_key: "",
            })
          );
          setProviders(list);
        }
      } finally {
        if (!redirected) setLoading(false);
      }
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const flash = (type: "success" | "error", msg: string) => {
    setNotice({ type, msg });
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setNotice(null), 5000);
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const res = await authFetch("/api/account/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...profile,
          layout_preferences: {
            ...layoutPrefs,
            campus_city: campusCity.trim(),
          },
        }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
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
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menambah penyedia");
      setProviders((prev) => [...prev, data.provider]);
      flash(
        "success",
        `Penyedia ${preset.label} ditambahkan. Masukkan kunci API untuk mulai menggunakannya.`
      );
    } catch (e) {
      flash("error", (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const patchLocalProvider = (id: string, patch: Partial<UiProvider>) => {
    setProviders((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
  };

  const updateProvider = async (id: string, patch: Partial<UiProvider>) => {
    const prevProviders = providers;
    patchLocalProvider(id, patch);
    try {
      const res = await authFetch("/api/account/providers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProviders(prevProviders);
        flash("error", data.error || "Gagal memperbarui penyedia.");
        return;
      }
      if (data.provider) {
        setProviders((prev) =>
          prev.map((p) => (p.id === id ? { ...data.provider, api_key: "" } : p))
        );
      }
    } catch {
      setProviders(prevProviders);
      flash("error", "Gagal memperbarui penyedia.");
    }
  };

  const [pendingDeleteProviderId, setPendingDeleteProviderId] = useState<
    string | null
  >(null);

  const deleteProvider = (id: string) => {
    setPendingDeleteProviderId(id);
  };

  const confirmDeleteProvider = async () => {
    const id = pendingDeleteProviderId;
    setPendingDeleteProviderId(null);
    if (!id) return;
    const prev = providers;
    setProviders((p) => p.filter((x) => x.id !== id));
    try {
      const res = await authFetch(
        `/api/account/providers?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) throw new Error();
    } catch {
      setProviders(prev);
      flash("error", "Gagal menghapus penyedia.");
    }
  };

  const moveProvider = async (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= providers.length) return;
    const prevProviders = providers;
    const next = [...providers];
    [next[index], next[j]] = [next[j], next[index]];
    const reordered = next.map((p, i) => ({ ...p, priority: i }));
    setProviders(reordered);
    try {
      for (const p of reordered) {
        const res = await authFetch("/api/account/providers", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: p.id, priority: p.priority }),
        });
        if (res.status === 401) {
          redirectToLogin();
          return;
        }
        if (!res.ok) {
          setProviders(prevProviders);
          flash("error", "Gagal mengubah urutan penyedia.");
          return;
        }
      }
    } catch {
      setProviders(prevProviders);
      flash("error", "Gagal mengubah urutan penyedia.");
    }
  };

  const testProvider = async (p: UiProvider) => {
    setTesting(p.id);
    const enabledModels = p.models.filter((m) => m.enabled).map((m) => m.id);
    const models =
      enabledModels.length > 0
        ? enabledModels
        : p.models[0]?.id
          ? [p.models[0].id]
          : [];
    try {
      const res = await authFetch("/api/ai/test-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId: p.id,
          providerType: p.provider_type,
          baseUrl: p.base_url || undefined,
          apiKey: p.api_key?.trim() || undefined,
          model: models[0],
          models,
        }),
      });
      const data = await res.json();
      const results = Array.isArray(data.results)
        ? (data.results as Array<{
            model: string;
            ok: boolean;
            error?: string;
          }>)
        : null;
      if (results && results.length > 0) {
        const summary = results
          .map((r) => (r.ok ? `✓ ${r.model}` : `✗ ${r.model}`))
          .join(" · ");
        setTestResult((r) => ({
          ...r,
          [p.id]: { ok: Boolean(data.ok), msg: summary },
        }));
      } else if (res.ok) {
        setTestResult((r) => ({
          ...r,
          [p.id]: {
            ok: true,
            msg: `Berhasil (${data.usedModel || data.model})`,
          },
        }));
      } else {
        setTestResult((r) => ({
          ...r,
          [p.id]: { ok: false, msg: data.error || "Gagal" },
        }));
      }
    } catch {
      setTestResult((r) => ({
        ...r,
        [p.id]: { ok: false, msg: "Kesalahan jaringan" },
      }));
    } finally {
      setTesting(null);
    }
  };

  const updatePassword = async () => {
    if (newPassword.length < 6) {
      flash("error", "Kata sandi minimal 6 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      flash("error", "Konfirmasi kata sandi tidak cocok.");
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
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

  const handleLinkGuest = async () => {
    const invalid = validateGuestLink(linkEmail, linkPassword);
    if (invalid) {
      flash("error", invalid);
      return;
    }
    setSaving(true);
    try {
      const { error } = await linkGuestAccount(linkEmail, linkPassword);
      if (error) throw error;
      setEmail(linkEmail.trim());
      setIsAnonymous(false);
      setLinkPassword("");
      flash(
        "success",
        "Akun tamu ditautkan. Periksa email untuk verifikasi bila diminta."
      );
    } catch (e) {
      flash("error", (e as Error).message || "Gagal menautkan akun tamu.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    setPendingDeleteAccount(false);
    setSaving(true);
    try {
      const res = await deleteAccount();
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menghapus akun");
      clearLocalProjectCache();
      await supabase.auth.signOut();
      router.refresh();
      router.push("/login");
    } catch (e) {
      flash("error", (e as Error).message || "Gagal menghapus akun.");
    } finally {
      setSaving(false);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown")
      nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp")
      nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const nextTab = TABS[nextIdx];
      setActiveTab(nextTab.id);
      document.getElementById(`tab-${nextTab.id}`)?.focus();
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-muted"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat
        pengaturan…
      </div>
    );
  }

  return (
    <div className="w-full">
      <header className="mb-5 border-b border-line pb-4">
        <h1 className="text-balance text-3xl font-bold leading-tight tracking-[-0.03em] text-ink sm:text-4xl">
          Pengaturan Akun
        </h1>
        <p className="mt-1.5 text-base text-muted">
          Kelola profil, tema tampilan, kunci API, preferensi penulisan, dan
          keamanan akun Anda.
        </p>
      </header>

      {notice && (
        <div
          role={notice.type === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`mb-5 flex items-center gap-2 rounded-md border px-4 py-3 text-sm ${
            notice.type === "success"
              ? "border-green-200 bg-green-50 text-green-800 dark:border-green-800/60 dark:bg-green-950/40 dark:text-green-300"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300"
          }`}
        >
          {notice.type === "success" ? (
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          {notice.msg}
        </div>
      )}

      <div className="flex flex-col gap-6 lg:flex-row">
        <div
          role="tablist"
          className="flex shrink-0 flex-row gap-1 overflow-x-auto pb-1 lg:w-60 lg:flex-col lg:pb-0"
          aria-label="Tab pengaturan"
        >
          {TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`flex min-h-11 items-center gap-3 whitespace-nowrap rounded-md px-3 py-2.5 text-left text-sm transition-colors ${
                  active
                    ? "bg-accent-soft font-bold text-ink"
                    : "font-semibold text-muted hover:bg-paper hover:text-ink"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? "text-accent" : ""}`}
                  aria-hidden="true"
                />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="min-w-0 flex-1">
          {activeTab === "profil" && (
            <section
              role="tabpanel"
              id="panel-profil"
              aria-labelledby="tab-profil"
              className="space-y-6"
            >
              <div>
                <h2 className="text-lg font-bold text-ink">Profil Akademik</h2>
                <p className="mt-1 text-sm text-muted">
                  Data ini otomatis mengisi formulir saat Anda membuat proyek
                  baru.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="full_name" className={labelCls}>
                    Nama Lengkap
                  </label>
                  <input
                    id="full_name"
                    autoComplete="name"
                    className={inputCls}
                    value={profile.full_name}
                    onChange={(e) =>
                      setProfile({ ...profile, full_name: e.target.value })
                    }
                    placeholder="Nama lengkap mahasiswa"
                  />
                </div>
                <div>
                  <label htmlFor="nim" className={labelCls}>
                    NIM
                  </label>
                  <input
                    id="nim"
                    autoComplete="off"
                    spellCheck={false}
                    className={inputCls}
                    value={profile.nim}
                    onChange={(e) =>
                      setProfile({ ...profile, nim: e.target.value })
                    }
                    placeholder="Nomor Induk Mahasiswa"
                  />
                </div>
                <div>
                  <label htmlFor="university_name" className={labelCls}>
                    Perguruan Tinggi
                  </label>
                  <input
                    id="university_name"
                    autoComplete="organization"
                    className={inputCls}
                    value={profile.university_name}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        university_name: e.target.value,
                      })
                    }
                    placeholder="Nama universitas"
                  />
                </div>
                <div>
                  <label htmlFor="faculty" className={labelCls}>
                    Fakultas
                  </label>
                  <input
                    id="faculty"
                    autoComplete="off"
                    className={inputCls}
                    value={profile.faculty}
                    onChange={(e) =>
                      setProfile({ ...profile, faculty: e.target.value })
                    }
                    placeholder="Nama fakultas"
                  />
                </div>
                <div>
                  <label htmlFor="major" className={labelCls}>
                    Program Studi
                  </label>
                  <input
                    id="major"
                    autoComplete="off"
                    className={inputCls}
                    value={profile.major}
                    onChange={(e) =>
                      setProfile({ ...profile, major: e.target.value })
                    }
                    placeholder="Nama program studi"
                  />
                </div>
                <div>
                  <label htmlFor="campus_city" className={labelCls}>
                    Kota
                  </label>
                  <input
                    id="campus_city"
                    autoComplete="off"
                    className={inputCls}
                    value={campusCity}
                    onChange={(e) => setCampusCity(e.target.value)}
                    placeholder="Contoh: Pekanbaru"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={saveProfile}
                disabled={saving}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-bold text-white hover:bg-accent disabled:opacity-50"
              >
                {saving ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                Simpan Profil
              </button>

              <div className="border-t border-line pt-6">
                <h2 className="text-lg font-bold text-ink">Tema Tampilan</h2>
                <p className="mt-1 text-sm text-muted">
                  Pilih tampilan terang, gelap, atau ikuti pengaturan sistem
                  perangkat Anda.
                </p>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {(
                    [
                      {
                        id: "light",
                        label: "Terang",
                        desc: "Latar bersih untuk siang hari",
                        icon: Sun,
                      },
                      {
                        id: "dark",
                        label: "Gelap",
                        desc: "Nyaman di ruang redup",
                        icon: Moon,
                      },
                      {
                        id: "system",
                        label: "Ikuti Sistem",
                        desc: "Otomatis sesuai perangkat",
                        icon: Monitor,
                      },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => applyTheme(opt.id)}
                        aria-pressed={active}
                        className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                          active
                            ? "border-accent bg-accent-soft text-ink"
                            : "border-line bg-paper text-ink hover:border-accent/60"
                        }`}
                      >
                        <Icon
                          className={`mt-0.5 h-4 w-4 shrink-0 ${active ? "text-accent" : "text-muted"}`}
                          aria-hidden="true"
                        />
                        <span>
                          <span className="block text-sm font-bold">
                            {opt.label}
                          </span>
                          <span className="mt-0.5 block text-xs text-muted">
                            {opt.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {activeTab === "api" && (
            <section
              role="tabpanel"
              id="panel-api"
              aria-labelledby="tab-api"
              className="space-y-6"
            >
              <div>
                <h2 className="text-lg font-bold text-ink">
                  Kunci API & Model AI
                </h2>
                <p className="mt-1 text-sm text-muted">
                  Sistem menggunakan penyedia AI berdasarkan urutan prioritas di
                  bawah ini, lalu beralih otomatis ke penyedia berikutnya jika
                  gagal. Untuk Google Gemini, model bawaan gratis:
                  gemini-4-hydrogen, gemini-3.8-flash, gemini-3.5-flash-lite.
                </p>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  Tambah penyedia cepat
                </p>
                <div className="flex flex-wrap gap-2">
                  {PROVIDER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => addProvider(preset.id)}
                      disabled={saving}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                {providers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-line bg-paper p-8 text-center">
                    <Key
                      className="mx-auto h-6 w-6 text-muted/60"
                      aria-hidden="true"
                    />
                    <p className="mt-3 text-sm font-medium text-ink">
                      Belum ada penyedia API
                    </p>
                    <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted">
                      Tambahkan penyedia AI di atas agar fitur penulisan dan
                      brainstorming dapat berjalan.
                    </p>
                  </div>
                ) : (
                  providers.map((p, idx) => (
                    <div
                      key={p.id}
                      className="rounded-lg border border-line bg-paper p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-ink">
                              {p.label}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${p.provider_type === "gemini" ? "bg-accent-soft text-accent" : "bg-amber-50 text-amber-800"}`}
                            >
                              {p.provider_type === "gemini"
                                ? "Gemini"
                                : "OpenAI"}
                            </span>
                            {!p.is_active && (
                              <span className="text-[11px] font-medium text-muted">
                                (Nonaktif)
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs tabular-nums text-muted">
                            Prioritas #{idx + 1}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveProvider(idx, -1)}
                            disabled={idx === 0}
                            className="rounded p-1.5 text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-30"
                            aria-label={`Naikkan prioritas ${p.label}`}
                          >
                            <ArrowUp className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveProvider(idx, 1)}
                            disabled={idx === providers.length - 1}
                            className="rounded p-1.5 text-muted hover:bg-accent-soft hover:text-ink disabled:opacity-30"
                            aria-label={`Turunkan prioritas ${p.label}`}
                          >
                            <ArrowDown className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteProvider(p.id)}
                            className="rounded p-1.5 text-muted hover:bg-red-50 hover:text-red-700"
                            aria-label={`Hapus penyedia ${p.label}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor={`api-key-${p.id}`}
                            className={labelCls}
                          >
                            Kunci API
                          </label>
                          <div className="relative">
                            <input
                              id={`api-key-${p.id}`}
                              type={visibleKeys[p.id] ? "text" : "password"}
                              autoComplete="off"
                              spellCheck={false}
                              className={`${inputCls} pr-11`}
                              value={p.api_key ?? ""}
                              onChange={(e) => {
                                patchLocalProvider(p.id, {
                                  api_key: e.target.value,
                                });
                              }}
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                if (val) updateProvider(p.id, { api_key: val });
                              }}
                              placeholder={
                                p.has_api_key
                                  ? "Isi untuk mengganti kunci tersimpan…"
                                  : "Masukkan kunci API…"
                              }
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setVisibleKeys((prev) => ({
                                  ...prev,
                                  [p.id]: !prev[p.id],
                                }))
                              }
                              aria-label={
                                visibleKeys[p.id]
                                  ? `Sembunyikan kunci ${p.label}`
                                  : `Tampilkan kunci ${p.label}`
                              }
                              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted hover:bg-accent-soft hover:text-ink"
                            >
                              {visibleKeys[p.id] ? (
                                <EyeOff
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          <p className="mt-1 text-xs text-muted">
                            {p.has_api_key
                              ? `Tersimpan: ${p.api_key_masked || "••••••••"}`
                              : "Belum ada kunci"}
                          </p>
                        </div>
                        <div>
                          <label
                            htmlFor={`base-url-${p.id}`}
                            className={labelCls}
                          >
                            Base URL{" "}
                            {p.provider_type === "gemini" ? "(opsional)" : ""}
                          </label>
                          <input
                            id={`base-url-${p.id}`}
                            type="url"
                            inputMode="url"
                            autoComplete="off"
                            spellCheck={false}
                            className={inputCls}
                            value={p.base_url || ""}
                            onChange={(e) =>
                              patchLocalProvider(p.id, {
                                base_url: e.target.value,
                              })
                            }
                            onBlur={(e) =>
                              updateProvider(p.id, {
                                base_url: e.target.value.trim() || null,
                              })
                            }
                            placeholder={
                              p.provider_type === "gemini"
                                ? "Kosongkan untuk default Google"
                                : "https://api.example.com/v1"
                            }
                          />
                        </div>
                      </div>

                      <div className="mt-4">
                        <label htmlFor={`models-${p.id}`} className={labelCls}>
                          Model (satu per baris, akhiri{" "}
                          <code className="rounded bg-canvas px-1">#off</code>{" "}
                          untuk nonaktif)
                        </label>
                        <textarea
                          id={`models-${p.id}`}
                          autoComplete="off"
                          spellCheck={false}
                          className={`${inputCls} min-h-[88px] py-2.5 font-mono text-xs leading-6`}
                          value={
                            modelDrafts[p.id] ??
                            p.models
                              .map((m) => `${m.id}${m.enabled ? "" : " #off"}`)
                              .join("\n")
                          }
                          onChange={(e) => {
                            const raw = e.target.value;
                            setModelDrafts((prev) => ({
                              ...prev,
                              [p.id]: raw,
                            }));
                          }}
                          onBlur={(e) => {
                            const lines = e.target.value
                              .split("\n")
                              .map((l) => l.trim())
                              .filter(Boolean);
                            const models: ProviderModel[] = lines.map(
                              (line) => {
                                const off = line.endsWith("#off");
                                const id = off
                                  ? line.replace(/\s*#off$/, "").trim()
                                  : line;
                                return { id, enabled: !off };
                              }
                            );
                            setModelDrafts((prev) => {
                              const next = { ...prev };
                              delete next[p.id];
                              return next;
                            });
                            patchLocalProvider(p.id, { models });
                            updateProvider(p.id, { models });
                          }}
                          placeholder={
                            "gemini-4-hydrogen\ngemini-3.8-flash\ngemini-3.5-flash-lite"
                          }
                        />
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 text-sm text-ink">
                          <input
                            type="checkbox"
                            checked={p.is_active}
                            onChange={(e) =>
                              updateProvider(p.id, {
                                is_active: e.target.checked,
                              })
                            }
                            className="h-4 w-4 rounded border-line text-accent focus-visible:ring-accent"
                          />
                          Aktif
                        </label>
                        <label
                          className="inline-flex items-center gap-2 text-sm text-ink"
                          title="Pakai API key Gemini ini khusus untuk browsing Google Search Grounding; saat menulis naskah otomatis beralih ke API key lain."
                        >
                          <input
                            type="checkbox"
                            checked={browsingProviderId === p.id}
                            onChange={(e) =>
                              void toggleBrowsingProvider(
                                p.id,
                                e.target.checked
                              )
                            }
                            className="h-4 w-4 rounded border-line text-accent focus-visible:ring-accent"
                          />
                          Khusus Browsing Google
                        </label>
                        <button
                          type="button"
                          onClick={() => testProvider(p)}
                          disabled={
                            testing === p.id ||
                            (!p.api_key?.trim() && !p.has_api_key)
                          }
                          className="inline-flex min-h-9 items-center gap-2 rounded-md border border-line bg-paper px-3 text-xs font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
                        >
                          {testing === p.id ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <PlugZap
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          )}
                          Tes Koneksi
                        </button>
                        {testResult[p.id] && (
                          <span
                            role="status"
                            aria-live="polite"
                            className={`text-xs ${testResult[p.id].ok ? "text-green-700" : "text-red-700"}`}
                          >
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

          {activeTab === "keamanan" && (
            <section
              role="tabpanel"
              id="panel-keamanan"
              aria-labelledby="tab-keamanan"
              className="space-y-6"
            >
              <div>
                <h2 className="text-lg font-semibold text-ink">
                  Keamanan Akun
                </h2>
                <p className="mt-1 text-sm text-muted">
                  Email aktif dan pembaruan kata sandi.
                </p>
              </div>
              <div className="max-w-md space-y-4">
                <div>
                  <label htmlFor="account_email" className={labelCls}>
                    Email akun
                  </label>
                  <input
                    id="account_email"
                    type="email"
                    className={`${inputCls} bg-canvas text-muted`}
                    value={email}
                    disabled
                    readOnly
                  />
                </div>
                <div className="border-t border-line pt-4">
                  <p className="mb-4 text-sm font-medium text-ink">
                    Perbarui kata sandi
                  </p>
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="new_password" className={labelCls}>
                        Kata sandi baru
                      </label>
                      <input
                        id="new_password"
                        type="password"
                        autoComplete="new-password"
                        spellCheck={false}
                        className={inputCls}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                      />
                    </div>
                    <div>
                      <label htmlFor="confirm_password" className={labelCls}>
                        Konfirmasi kata sandi baru
                      </label>
                      <input
                        id="confirm_password"
                        type="password"
                        autoComplete="new-password"
                        spellCheck={false}
                        className={inputCls}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi kata sandi baru"
                      />
                    </div>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={updatePassword}
                disabled={saving || !newPassword}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
              >
                {saving ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Shield className="h-4 w-4" aria-hidden="true" />
                )}
                Perbarui kata sandi
              </button>

              {isAnonymous ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4">
                  <p className="text-sm font-semibold text-ink">
                    Anda masuk sebagai tamu
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    Tautkan email dan kata sandi agar proyek tetap tersimpan
                    setelah keluar atau berganti perangkat.
                  </p>
                  <div className="mt-3 space-y-3">
                    <div>
                      <label htmlFor="link_email" className={labelCls}>
                        Email
                      </label>
                      <input
                        id="link_email"
                        type="email"
                        autoComplete="email"
                        spellCheck={false}
                        className={inputCls}
                        value={linkEmail}
                        onChange={(e) => setLinkEmail(e.target.value)}
                        placeholder="nama@email.com"
                      />
                    </div>
                    <div>
                      <label htmlFor="link_password" className={labelCls}>
                        Kata sandi
                      </label>
                      <input
                        id="link_password"
                        type="password"
                        autoComplete="new-password"
                        spellCheck={false}
                        className={inputCls}
                        value={linkPassword}
                        onChange={(e) => setLinkPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleLinkGuest}
                      disabled={saving || !linkEmail || !linkPassword}
                      className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-5 text-sm font-semibold text-white hover:bg-accent disabled:opacity-50"
                    >
                      {saving ? (
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <User className="h-4 w-4" aria-hidden="true" />
                      )}
                      Tautkan akun tamu
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="rounded-lg border border-red-200 p-4">
                <p className="text-sm font-semibold text-ink">Hapus akun</p>
                <p className="mt-1 text-xs leading-5 text-muted">
                  Menghapus seluruh proyek, referensi, dan pengaturan secara
                  permanen. Tindakan ini tidak dapat dibatalkan.
                </p>
                <button
                  type="button"
                  onClick={() => setPendingDeleteAccount(true)}
                  disabled={saving}
                  className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-md border border-red-300 bg-paper px-5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Hapus akun saya
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={pendingDeleteAccount}
        title="Hapus Akun"
        message="Seluruh proyek, referensi, dan pengaturan akan dihapus permanen. Lanjutkan?"
        confirmLabel="Hapus akun"
        onConfirm={() => void handleDeleteAccount()}
        onCancel={() => setPendingDeleteAccount(false)}
      />
      <ConfirmDialog
        open={pendingDeleteProviderId !== null}
        title="Hapus Penyedia API"
        message="Yakin ingin menghapus penyedia API ini? Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Hapus"
        onConfirm={() => void confirmDeleteProvider()}
        onCancel={() => setPendingDeleteProviderId(null)}
      />
    </div>
  );
}
