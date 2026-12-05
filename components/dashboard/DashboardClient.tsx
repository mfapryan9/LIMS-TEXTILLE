"use client";

import Image from "next/image";
import { BadgeCheck, BarChart3, CalendarDays, FilePlus2, KeyRound, ListChecks, LogOut, RefreshCw, Trash2, Users, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Notif, SessionUser, ViewMode } from "@/lib/roles";
import { REPORT_ROLES, VIEW_DEFAULT_STATUSES } from "@/lib/roles";
import { defaultDueDate, todayJakarta, type SampleStatusKey } from "@/lib/cr";
import type { SampleFormResult, SampleInput } from "@/lib/sample-input";
import { initials, type SampleRow } from "./badges";
import { applyFilters, DEFAULT_FILTERS, FilterBar, MachineGroupTabs, NotificationBell, StatsStrip, type Filters, type MachineGroup } from "./header-parts";
import { PasswordDialog } from "./PasswordDialog";
import { ResultsTable } from "./ResultsTable";
import { ReportPanel } from "./ReportPanel";
import { ExportButton, fileStamp, queueSheets, rowsSheet } from "./ExportButton";
import { UsersPanel, type UserAdmin } from "./UsersPanel";
import type { UserFormResult } from "@/lib/user-input";
import { SampleForm } from "./SampleForm";
import { BulkDeleteDialog, type BulkDeleteActions } from "./BulkDeleteDialog";
import { fmtDate, SampleTable, type SampleActions } from "./SampleTable";

const VIEW_COPY: Record<ViewMode, { title: string; hint: string }> = {
  OPERATOR: { title: "Pengajuan masuk laboratorium", hint: "Daftar pengajuan dari PPIC. Tekan Proses dan pilih grup pelaksana, lalu selesaikan dengan melampirkan foto hasil uji. Pengajuan urgent berada paling atas sesuai urutan yang diatur PPIC, diikuti Critical Ratio terkecil." },
  APPROVER: { title: "Pemantauan pengajuan laboratorium", hint: "Pantau seluruh pengajuan laboratorium." },
  PLANNER: { title: "Pengajuan ke laboratorium", hint: "Ajukan sampel ke laboratorium (tandai urgent apabila mendesak), pantau prosesnya, dan lihat foto hasil uji setelah pengajuan selesai. Perubahan atau penghapusan pengajuan berlaku setelah divalidasi oleh bagian laboratorium." },
  MONITOR: { title: "Pemantauan pengajuan laboratorium", hint: "Pantau seluruh pengajuan laboratorium beserta pelaksana dan hasil ujinya. Kepala PPIC dan Kepala Produksi DF dapat membatalkan status urgent apabila diperlukan." },
};

type Option = { id: string; name: string };

export interface SampleEditor {
  processTypes: Option[];
  processMachine: Record<string, string>; // proses → mesin (kelompok sheet Excel), untuk isi otomatis
  create: (input: SampleInput) => Promise<SampleFormResult>;
  update: (sampleId: string, input: SampleInput) => Promise<SampleFormResult>;
}

const toInput = (r: SampleRow): SampleInput => ({
  orderType: r.orderType, orderNo: r.orderNo ?? "", orderDate: r.orderDate ?? "", spkNo: r.spkNo,
  customerName: r.customerName ?? "", motif: r.motif ?? "", colorDirection: r.colorDirection ?? "", colorCode: r.colorCode ?? "",
  colorName: r.colorName ?? "", parties: r.parties.length ? r.parties : [""], requesterName: r.requesterName ?? "",
  processTypeId: r.processTypeId, machineId: r.machineId, newProcess: "", newMachine: "", newMachineP: "",
  fabricProblem: r.fabricProblem ?? "", problemDescription: r.problemDescription ?? "",
  receivedDate: r.receivedDate, dueDate: r.dueDate, isUrgent: r.isUrgent,
});

export function DashboardClient(props: {
  user: SessionUser;
  rows: SampleRow[]; // sudah di-enrich CR & diurutkan di server (sortByPriority)
  notifs: Notif[];
  machines: MachineGroup[]; // kelompok mesin = sheet Excel, urut A–E
  actions: SampleActions & { markNotificationsSeen: () => Promise<void> };
  editor?: SampleEditor; // tambah / edit SPK (hanya untuk role yang berhak)
  userAdmin?: UserAdmin; // kelola pengguna (hanya Kepala Seksi Laboratorium)
  bulkDelete?: BulkDeleteActions; // hapus massal per rentang tanggal (hanya Kepala PPIC)
  changePassword?: (oldPassword: string, newPassword: string) => Promise<UserFormResult>;
  onLogout?: () => Promise<void>;
}) {
  const { user, rows, notifs, machines, actions, editor, userAdmin, bulkDelete, changePassword, onLogout } = props;
  const [bulkOpen, setBulkOpen] = useState(false);
  const copy = VIEW_COPY[user.viewMode];
  const canEdit = !!editor && user.canEditSample;
  const showResults = user.viewMode !== "OPERATOR";
  const showUsers = !!userAdmin && user.canManageUsers;
  const showReport = REPORT_ROLES.includes(user.roleCode); // seluruh kepala, Kasi/Kaur PPIC, Kasi/Kaur Lab; Admin Lab tidak
  const [tab, setTab] = useState<"queue" | "results" | "report" | "users">("queue");
  const [pwOpen, setPwOpen] = useState(false);
  const pageTitle = tab === "results" ? "Hasil uji selesai" : tab === "report" ? "Laporan kinerja" : tab === "users" ? "Kelola pengguna" : copy.title;
  const router = useRouter();

  // CR dihitung terhadap "hari ini": muat ulang data berkala & saat tab kembali aktif,
  // sehingga CR, sisa hari, dan urutan ikut berubah saat tanggal berganti.
  useEffect(() => {
    const refresh = () => document.visibilityState === "visible" && router.refresh();
    const timer = setInterval(refresh, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  // Tab default per role: operator → antrean aktif, approver → menunggu approval, lainnya → semua
  const defaultStatuses = VIEW_DEFAULT_STATUSES[user.viewMode];
  const [filters, setFilters] = useState<Filters>({
    ...DEFAULT_FILTERS,
    status: defaultStatuses !== "ALL" && defaultStatuses.length === 1 ? (defaultStatuses[0] as SampleStatusKey) : "ALL",
  });
  const [highlight, setHighlight] = useState<string | null>(null);
  const [form, setForm] = useState<null | { mode: "create" } | { mode: "edit"; row: SampleRow }>(null);

  // Kelompok mesin (sheet) yang dipilih: ringkasan status & tabel hanya untuk kelompok itu
  const groupRows = useMemo(() => (filters.machineId === "ALL" ? rows : rows.filter((r) => r.machineId === filters.machineId)), [rows, filters.machineId]);

  // Operator: sembunyikan sampel DISETUJUI dari antrean kecuali dipilih eksplisit
  const scoped = useMemo(() => {
    if (user.viewMode === "OPERATOR" && filters.status === "ALL" && filters.sort !== "SLOWEST_DONE") return rows.filter((r) => r.status !== "DISETUJUI");
    return rows;
  }, [rows, user.viewMode, filters.status, filters.sort]);

  const visible = useMemo(() => applyFilters(scoped, filters), [scoped, filters]);

  useEffect(() => {
    if (!highlight) return;
    document.getElementById(`sample-${highlight}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = setTimeout(() => setHighlight(null), 2500);
    return () => clearTimeout(t);
  }, [highlight]);

  const blank = (): SampleInput => {
    const today = todayJakarta();
    return {
      orderType: "PRODUKSI",
      orderNo: "", orderDate: "", spkNo: "", customerName: "", motif: "", colorDirection: "", colorCode: "",
      colorName: "", parties: [""], requesterName: "",
      processTypeId: "", machineId: "", newProcess: "", newMachine: "", newMachineP: "", fabricProblem: "", problemDescription: "",
      receivedDate: today, dueDate: defaultDueDate(today), isUrgent: false,
    };
  };

  const doneCount = rows.filter((r) => r.status === "DISETUJUI").length;
  const activeCount = rows.length - doneCount;
  const urgentCount = rows.filter((r) => r.isUrgent && r.status !== "DISETUJUI").length;
  const nav = [
    { key: "queue" as const, label: "Pengajuan laboratorium", icon: ListChecks, count: activeCount as number | null },
    ...(showResults ? [{ key: "results" as const, label: "Hasil uji selesai", icon: BadgeCheck, count: doneCount as number | null }] : []),
    ...(showReport ? [{ key: "report" as const, label: "Laporan kinerja", icon: BarChart3, count: null as number | null }] : []),
    ...(showUsers ? [{ key: "users" as const, label: "Kelola pengguna", icon: Users, count: userAdmin!.users.filter((u) => u.isActive).length as number | null }] : []),
  ];
  const roleLabel = user.roleCode.replaceAll("_", " ").toLowerCase();

  return (
    <div className="min-h-screen bg-canvas text-ink xl:pl-64">
      {/* ── Sidebar (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-gradient-to-b from-brand-600 to-brand-700 text-white xl:flex">
        <div className="flex items-center gap-3 px-6 py-5">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
            <Image src="/logo-emblem-white.png" alt="Logo PT Nagasakti Kurnia Textile Mills" width={28} height={28} priority className="h-7 w-7" />
          </span>
          <div className="leading-tight">
            <p className="text-sm font-bold tracking-wide text-white">NAGASAKTI</p>
            <p className="text-xs text-brand-100/80">Kurnia Textile Mills</p>
          </div>
        </div>
        <div aria-hidden className="mx-6 h-0.5 w-10 rounded-full bg-accent" />

        <p className="px-6 pb-2 pt-5 text-sm font-bold tracking-tight text-accent-200">DyeLIMS</p>
        <div role="tablist" aria-label="Menu" aria-orientation="vertical" className="space-y-1 px-3">
          {nav.map(({ key, label, icon: Icon, count }) => {
            const sel = tab === key;
            return (
              <button key={key} type="button" role="tab" aria-selected={sel} onClick={() => setTab(key)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${sel ? "bg-canvas text-brand-700 shadow-[inset_3px_0_0_0_theme(colors.accent.DEFAULT)]" : "text-brand-50/85 hover:bg-white/10 hover:text-white"}`}>
                <Icon className={`h-[18px] w-[18px] ${sel ? "text-brand-400" : ""}`} aria-hidden />
                <span className="flex-1 text-left">{label}</span>
                {count !== null && <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${sel ? "bg-accent-100 text-accent-700" : "bg-white/10 text-brand-50"}`}>{count}</span>}
              </button>
            );
          })}
        </div>

        {urgentCount > 0 && (
          <button type="button" onClick={() => { setTab("queue"); setFilters({ ...DEFAULT_FILTERS, urgency: "URGENT" }); }}
            className="mx-3 mt-6 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-fuchsia-600 to-pink-500 p-4 text-left text-white shadow-[0_10px_30px_-10px_rgba(192,38,211,0.6)] transition hover:brightness-105">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20"><Zap className="h-5 w-5 fill-white" aria-hidden /></span>
            <span className="leading-tight">
              <span className="block text-sm font-bold">{urgentCount} pengajuan urgent</span>
              <span className="block text-xs text-white/80">Lihat dan prioritaskan pengerjaannya</span>
            </span>
          </button>
        )}

        <div className="mt-auto border-t border-white/10 p-4">
          <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
            <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-bold text-brand-900">{initials(user.name)}</span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="line-clamp-2 block text-sm font-semibold text-white">{user.name}</span>
              <span className="block truncate text-xs capitalize text-brand-100/80">{roleLabel}</span>
            </span>
            {changePassword && (
              <button type="button" onClick={() => setPwOpen(true)} aria-label="Ganti password" title="Ganti password" className="rounded-lg p-2 text-brand-100 transition hover:bg-white/15 hover:text-white">
                <KeyRound className="h-[18px] w-[18px]" aria-hidden />
              </button>
            )}
            {onLogout && (
              <form action={onLogout}>
                <button type="submit" aria-label="Keluar" title="Keluar" className="rounded-lg p-2 text-brand-100 transition hover:bg-white/15 hover:text-white">
                  <LogOut className="h-[18px] w-[18px]" aria-hidden />
                </button>
              </form>
            )}
          </div>
        </div>
      </aside>

      {/* ── Top bar */}
      <header className="sticky top-0 z-20 border-b border-line bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[96rem] items-center justify-between gap-3 px-4 py-3 sm:px-6 xl:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Image src="/logo-emblem.png" alt="Logo PT Nagasakti Kurnia Textile Mills" width={36} height={36} priority className="h-9 w-9 shrink-0 xl:hidden" />
            <div className="min-w-0 leading-tight">
              <p className="hidden text-xs font-medium text-ink-soft sm:block">DyeLIMS · PT. Nagasakti Kurnia Textile Mills</p>
              <p className="truncate text-sm font-semibold text-ink sm:text-base">{pageTitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-medium text-ink-muted ring-1 ring-line md:inline-flex">
              <CalendarDays className="h-4 w-4 text-brand-600" aria-hidden /> {todayLabel()}
            </span>
            <NotificationBell
              notifs={notifs}
              onMarkSeen={() => actions.markNotificationsSeen()}
              onOpenSample={(id) => {
                if (!id) return; // pengajuan sudah dihapus
                setFilters(DEFAULT_FILTERS); // pastikan baris tidak tersaring
                setTab("queue");
                setHighlight(id);
              }}
            />
            {canEdit && (
              <button
                type="button"
                onClick={() => setForm({ mode: "create" })}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-glow transition hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">Ajukan ke Lab</span>
                <span className="sm:hidden">Ajukan</span>
              </button>
            )}
            {changePassword && (
              <button type="button" onClick={() => setPwOpen(true)} aria-label="Ganti password" title="Ganti password" className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-ink-muted ring-1 ring-line xl:hidden">
                <KeyRound className="h-[18px] w-[18px]" aria-hidden />
              </button>
            )}
            {onLogout && (
              <form action={onLogout} className="xl:hidden">
                <button type="submit" aria-label="Keluar" className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-ink-muted ring-1 ring-line">
                  <LogOut className="h-[18px] w-[18px]" aria-hidden />
                </button>
              </form>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[96rem] space-y-6 px-4 py-6 sm:px-6 xl:px-8">
        {/* Judul halaman */}
        <div className="animate-fade-up">
          <h1 className="text-2xl font-bold tracking-tight text-brand-700 sm:text-3xl">{pageTitle}</h1>
          <div aria-hidden className="mt-2 h-1 w-12 rounded-full bg-accent" />
          <p className="mt-1 max-w-3xl text-sm text-ink-muted">
            {tab === "results"
              ? "Daftar pengajuan yang telah selesai beserta pelaksana, durasi sejak masuk laboratorium, dan foto hasil uji (resep)."
              : tab === "report"
                ? "Rekapitulasi kinerja laboratorium pada rentang tanggal pengajuan yang dipilih, meliputi jumlah pengajuan, ketepatan waktu, lama menunggu, dan lama proses per grup pelaksana serta kelompok mesin."
              : tab === "users"
                ? "Tambahkan akun baru, ubah nama atau peran, atur ulang password yang terlupa, dan nonaktifkan akun yang tidak lagi digunakan."
                : copy.hint}
          </p>
          {tab === "queue" && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 ring-1 ring-brand-100">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> CR dihitung terhadap hari ini ({fmtDate(todayJakarta())}) dan diperbarui otomatis
            </p>
          )}
        </div>

        {/* Menu tampilan (layar < 1280px; desktop memakai sidebar) */}
        {nav.length > 1 && (
          <div role="tablist" aria-label="Tampilan" className="inline-flex rounded-xl bg-white p-1 shadow-card ring-1 ring-line xl:hidden">
            {nav.map(({ key, label, count }) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition ${tab === key ? "bg-brand-600 text-white" : "text-ink-muted hover:text-ink"}`}>
                {label} {count !== null && <span className="opacity-60">({count})</span>}
              </button>
            ))}
          </div>
        )}

        {tab === "users" && userAdmin ? (
          <UsersPanel admin={userAdmin} meId={user.id} />
        ) : tab === "results" ? (
          <ResultsTable rows={rows} groups={machines} />
        ) : tab === "report" && showReport ? (
          <ReportPanel rows={rows} groups={machines} />
        ) : (
          <>
            <MachineGroupTabs groups={machines} rows={rows} value={filters.machineId} onChange={(machineId) => setFilters((f) => ({ ...f, machineId }))} />

            <StatsStrip rows={groupRows} active={filters.status} onPick={(status) => setFilters((f) => ({ ...f, status }))} />

            <div className="space-y-3">
              <FilterBar value={filters} onChange={setFilters} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-ink-soft" aria-live="polite">
                  Menampilkan {visible.length} dari {groupRows.length} pengajuan
                  {filters.machineId !== "ALL" && ` di ${machines.find((m) => m.id === filters.machineId)?.name ?? "kelompok ini"}`}
                </p>
                <span className="flex flex-wrap items-center gap-2">
                  {bulkDelete && (
                    <button type="button" onClick={() => setBulkOpen(true)}
                      className="inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-50">
                      <Trash2 className="h-4 w-4" aria-hidden /> Hapus data
                    </button>
                  )}
                  <ExportButton build={() => ({ filename: `DyeLIMS-pengajuan-${fileStamp()}`, sheets: showReport ? queueSheets(visible, fmtDate(todayJakarta())) : [rowsSheet("Pengajuan", visible, `Daftar pengajuan laboratorium DyeLIMS · diunduh ${fmtDate(todayJakarta())}`)] })} />
                </span>
              </div>
            </div>

            <SampleTable rows={visible} user={user} actions={actions} highlightId={highlight} canReorder={filters.sort === "PRIORITY"}
              onEdit={canEdit ? (row) => setForm({ mode: "edit", row }) : undefined} />
          </>
        )}
      </main>

      <footer className="mt-6 bg-brand-600 text-brand-50">
        <div className="mx-auto flex max-w-[96rem] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs sm:px-6 xl:px-8">
          <span>© {new Date().getFullYear()} PT. Nagasakti Kurnia Textile Mills</span>
          <span className="inline-flex items-center gap-2"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" /> DyeLIMS · Laboratory Information Management System</span>
        </div>
      </footer>

      {bulkOpen && bulkDelete && <BulkDeleteDialog actions={bulkDelete} onClose={() => setBulkOpen(false)} />}
      {pwOpen && changePassword && <PasswordDialog mode="own" onSubmit={changePassword} onClose={() => setPwOpen(false)} />}
      {form && editor && (
        <SampleForm
          key={form.mode === "edit" ? form.row.id : "create"}
          mode={form.mode}
          initial={form.mode === "edit" ? toInput(form.row) : blank()}
          processTypes={editor.processTypes}
          processMachine={editor.processMachine}
          machines={machines}
          canMarkUrgent={user.canMarkUrgent}
          onSubmit={(input) => (form.mode === "edit" ? editor.update(form.row.id, input) : editor.create(input))}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}

const dayFmt = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
const todayLabel = () => dayFmt.format(new Date());