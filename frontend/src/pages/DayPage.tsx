import { useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { getBranches } from "../api/branches";
import {
  createReport,
  findReport,
  patchReport,
  previewReport,
  resultsFromReport,
} from "../api/reports";
import { getBranchSettings } from "../api/settings";
import type { Report, ReportResults } from "../api/reports";
import { useAuth } from "../auth/AuthContext";
import { DayForm } from "../components/DayForm";
import { ExpensesSection } from "../components/ExpensesSection";
import { OrdersSection } from "../components/OrdersSection";
import { ResultsPanel } from "../components/ResultsPanel";
import { ALL_DAY_FIELDS, PRICE_DEFAULTS } from "../reports/fields";
import type { Branch } from "../types";

type Mode = "loading" | "error" | "not_started" | "open" | "closed";

const FIELD_NAMES = new Set(ALL_DAY_FIELDS);
const DEBOUNCE_MS = 400;

// Local calendar date, not UTC: at 6 pm in Mexico toISOString() would already
// be tomorrow.
function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

// Blank is valid (= 0); anything not parseable as a finite number is not.
function invalidFields(values: Record<string, string>): Record<string, string> {
  const invalid: Record<string, string> = {};
  for (const name of ALL_DAY_FIELDS) {
    const raw = (values[name] ?? "").trim();
    if (raw === "") continue;
    if (!Number.isFinite(Number(raw))) invalid[name] = "Valor numérico inválido.";
  }
  return invalid;
}

// DRF rejects "" on DecimalFields, so blank becomes "0" (the Excel convention).
function sanitizeValues(values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of ALL_DAY_FIELDS) {
    const raw = (values[name] ?? "").trim();
    out[name] = raw === "" ? "0" : raw;
  }
  return out;
}

export function DayPage() {
  const { user } = useAuth();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState<number | null>(user?.branch ?? null);
  const [date, setDate] = useState(todayIso());

  const [mode, setMode] = useState<Mode>("loading");
  const [report, setReport] = useState<Report | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [results, setResults] = useState<ReportResults | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const timerRef = useRef<number | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  function cancelTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function abortPending() {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }

  function applyError(err: unknown) {
    if (!(err instanceof ApiError)) {
      setMessage("Ocurrió un error inesperado.");
      return;
    }
    const data = (err.data && typeof err.data === "object" ? err.data : {}) as Record<string, unknown>;
    const fe: Record<string, string> = {};
    let msg: string | null = null;

    if (typeof data.detail === "string") msg = data.detail;
    if (Array.isArray(data.errors)) {
      const list = data.errors.map(String).join(" ");
      msg = msg ? `${msg} ${list}` : list;
    }
    for (const [key, value] of Object.entries(data)) {
      if (key === "detail" || key === "errors") continue;
      const text = Array.isArray(value)
        ? value.map(String).join(" ")
        : typeof value === "string" ? value : "";
      if (!text) continue;
      if (FIELD_NAMES.has(key)) fe[key] = text;
      else msg = msg ? `${msg} ${text}` : text;
    }
    setFieldErrors(fe);
    if (!msg && Object.keys(fe).length === 0) msg = err.message;
    setMessage(msg);
  }

  function applyReport(r: Report) {
    const next: Record<string, string> = {};
    for (const name of ALL_DAY_FIELDS) {
      const raw = r[name];
      next[name] = raw === null || raw === undefined ? "" : String(raw);
    }
    setReport(r);
    setValues(next);
    setResults(resultsFromReport(r));
    setWarnings(r.warnings ?? []);
    setFieldErrors({});
    setMessage(null);
    setMode(r.status === "closed" ? "closed" : "open");
  }

  async function loadPriceDefaults(bid: number, day: string): Promise<Record<string, string>> {
    const rows = await getBranchSettings();
    const applicable = rows
      .filter((r) => r.branch === bid && r.effective_from <= day)
      .sort((a, b) => (a.effective_from > b.effective_from ? -1 : 1));
    const row = applicable[0];
    const out: Record<string, string> = {};
    if (!row) return out;
    for (const [field, setting] of Object.entries(PRICE_DEFAULTS)) {
      const val = row[setting];
      if (val !== undefined && val !== null && String(val) !== "") out[field] = String(val);
    }
    return out;
  }

  async function runPreview(next: Record<string, string>, seq: number) {
    if (branchId === null) return;
    abortPending();
    const ctrl = new AbortController();
    controllerRef.current = ctrl;
    try {
      const res = await previewReport(
        { branch: branchId, report_date: date, ...next },
        ctrl.signal,
      );
      if (seq !== seqRef.current || ctrl.signal.aborted) return;
      setResults(res);
      setWarnings(res.warnings ?? []);
      setFieldErrors({});
      setMessage(null);
    } catch (err) {
      if (!isAbortError(err) && seq === seqRef.current) applyError(err);
    }
  }

  async function syncOpen(reportId: number, next: Record<string, string>) {
    const invalid = invalidFields(next);
    if (Object.keys(invalid).length > 0) {
      setFieldErrors(invalid);
      setMessage(null);
      return;
    }
    abortPending();
    const ctrl = new AbortController();
    controllerRef.current = ctrl;
    try {
      const updated = await patchReport(reportId, sanitizeValues(next), ctrl.signal);
      if (ctrl.signal.aborted) return;
      setReport(updated);
      setResults(resultsFromReport(updated));
      setFieldErrors({});
      setMessage(null);
    } catch (err) {
      if (!isAbortError(err)) applyError(err);
    }
  }

  // Load branches (owner gets all, employee just theirs) and default the picker.
  useEffect(() => {
    let alive = true;
    getBranches()
      .then((list) => {
        if (!alive) return;
        setBranches(list);
        if (user?.role === "owner") {
          setBranchId((prev) => prev ?? list[0]?.id ?? null);
        }
      })
      .catch((err) => {
        if (alive) applyError(err);
      });
    return () => {
      alive = false;
    };
  }, [user]);

  // Resolve which mode the selected day is in.
  useEffect(() => {
    if (branchId === null) return;
    const seq = ++seqRef.current;
    cancelTimer();
    abortPending();
    setMode("loading");
    setReport(null);
    setValues({});
    setResults(null);
    setWarnings([]);
    setFieldErrors({});
    setMessage(null);

    let cancelled = false;
    (async () => {
      try {
        const list = await findReport(branchId, date);
        if (cancelled || seq !== seqRef.current) return;
        if (list.length > 0) {
          applyReport(list[0]);
          return;
        }
        const defaults = await loadPriceDefaults(branchId, date);
        if (cancelled || seq !== seqRef.current) return;
        setValues(defaults);
        setMode("not_started");
        void runPreview(defaults, seq);
      } catch (err) {
        if (cancelled || seq !== seqRef.current) return;
        setMode("error");
        applyError(err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId, date]);

  // Clean up pending timers/requests when leaving the page.
  useEffect(() => {
    return () => {
      cancelTimer();
      abortPending();
    };
  }, []);

  function handleChange(name: string, value: string) {
    const next = { ...values, [name]: value };
    setValues(next);
    cancelTimer();
    if (mode === "not_started") {
      timerRef.current = window.setTimeout(() => {
        void runPreview(next, seqRef.current);
      }, DEBOUNCE_MS);
    } else if (mode === "open" && report) {
      const reportId = report.id;
      timerRef.current = window.setTimeout(() => {
        void syncOpen(reportId, next);
      }, DEBOUNCE_MS);
    }
  }

  async function handleStart() {
    if (branchId === null) return;
    const invalid = invalidFields(values);
    if (Object.keys(invalid).length > 0) {
      setFieldErrors(invalid);
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const picked: Record<string, string> = {};
      for (const [key, val] of Object.entries(values)) {
        if (val.trim() !== "") picked[key] = val;
      }
      const created = await createReport({ branch: branchId, report_date: date, ...picked });
      applyReport(created);
    } catch (err) {
      // Someone may have started the day in another tab: just load theirs.
      try {
        const list = await findReport(branchId, date);
        if (list.length > 0) {
          applyReport(list[0]);
          return;
        }
      } catch {
        // fall through to the original error
      }
      applyError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleClose() {
    if (!report) return;
    const invalid = invalidFields(values);
    if (Object.keys(invalid).length > 0) {
      setFieldErrors(invalid);
      return;
    }
    cancelTimer();
    abortPending();
    setBusy(true);
    setMessage(null);
    try {
      // Send the form values with the status flip so the close gate validates
      // what the employee sees and nothing pending is lost.
      const updated = await patchReport(report.id, {
        ...sanitizeValues(values),
        status: "closed",
      });
      applyReport(updated);
    } catch (err) {
      applyError(err);
    } finally {
      setBusy(false);
    }
  }

  // Child mutations return the freshly recalculated report: update the
  // results panel without touching the form values the user is typing.
  function handleChildReport(updated: Report) {
    setReport(updated);
    setResults(resultsFromReport(updated));
  }

  async function handleReopen() {
    if (!report) return;
    setBusy(true);
    setMessage(null);
    try {
      const updated = await patchReport(report.id, { status: "open" });
      applyReport(updated);
    } catch (err) {
      applyError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!user) return null;
  const branchName = branches.find((b) => b.id === branchId)?.name;
  const isOwner = user.role === "owner";
  const editable = mode === "not_started" || mode === "open";
  const statusLabel =
    mode === "closed" ? "Cerrado" : mode === "open" ? "Abierto"
      : mode === "not_started" ? "Sin iniciar" : "";
  const statusClass =
    mode === "closed"
      ? "bg-slate-200 text-slate-700"
      : mode === "open"
        ? "bg-emerald-100 text-emerald-800"
        : "bg-amber-100 text-amber-800";

  const dateInputClass =
    "rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-300";

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          <span>Fecha</span>
          <input
            type="date"
            value={date}
            onChange={(e) => { if (e.target.value) setDate(e.target.value); }}
            className={dateInputClass}
          />
        </label>
        {isOwner ? (
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            <span>Sucursal</span>
            <select
              value={branchId ?? ""}
              onChange={(e) => setBranchId(Number(e.target.value))}
              className={dateInputClass}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </label>
        ) : (
          <div className="flex flex-col gap-1 text-xs text-slate-500">
            <span>Sucursal</span>
            <strong className="py-1.5 text-sm text-slate-800">{branchName ?? `#${branchId}`}</strong>
          </div>
        )}
        {statusLabel && (
          <span className={`mb-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusClass}`}>
            {statusLabel}
          </span>
        )}
      </div>

      {message && (
        <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {message}
        </p>
      )}

      {mode === "loading" && <p className="text-sm text-slate-500">Cargando día…</p>}

      {(mode === "not_started" || mode === "open" || mode === "closed") && (
        <div className="flex flex-wrap items-center gap-3">
          {mode === "not_started" && (
            <>
              <button
                type="button"
                onClick={() => void handleStart()}
                disabled={busy}
                className="rounded bg-orange-700 px-4 py-2 text-sm font-medium text-white hover:bg-orange-800 disabled:opacity-60"
              >
                {busy ? "Iniciando…" : "Iniciar día"}
              </button>
              <p className="text-sm text-slate-500">Nada se guarda hasta que inicies el día.</p>
            </>
          )}
          {mode === "open" && (
            <>
              <button
                type="button"
                onClick={() => void handleClose()}
                disabled={busy}
                className="rounded bg-orange-700 px-4 py-2 text-sm font-medium text-white hover:bg-orange-800 disabled:opacity-60"
              >
                {busy ? "Cerrando…" : "Cerrar reporte"}
              </button>
              <p className="text-sm text-slate-500">Los cambios se guardan automáticamente.</p>
            </>
          )}
          {mode === "closed" && (
            <>
              <p className="text-sm text-slate-500">
                Día cerrado
                {report?.closed_at ? ` el ${new Date(report.closed_at).toLocaleString("es-MX")}` : ""}.
              </p>
              {isOwner ? (
                <button
                  type="button"
                  onClick={() => void handleReopen()}
                  disabled={busy}
                  className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {busy ? "Reabriendo…" : "Reabrir"}
                </button>
              ) : (
                <p className="text-sm text-slate-500">Solo el admnistrador puede reabrir este reporte.</p>
              )}
            </>
          )}
        </div>
      )}

      {(mode === "not_started" || mode === "open" || mode === "closed") && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-4">
            <DayForm
              values={values}
              errors={fieldErrors}
              onChange={handleChange}
              disabled={!editable}
            />
            {report && (
              <>
                <ExpensesSection
                  key={`expenses-${report.id}`}
                  reportId={report.id}
                  disabled={mode === "closed"}
                  onReport={handleChildReport}
                />
                <OrdersSection
                  key={`orders-${report.id}`}
                  reportId={report.id}
                  disabled={mode === "closed"}
                  onReport={handleChildReport}
                />
              </>
            )}
          </div>
          <ResultsPanel results={results} warnings={warnings} />
        </div>
      )}
    </section>
  );
}
