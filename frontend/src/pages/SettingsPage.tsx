import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { getBranches } from "../api/branches";
import { parseApiError } from "../api/errors";
import {
  createBranchSettings,
  getBranchSettings,
  SETTINGS_DEFAULTS,
  SETTINGS_FIELDS,
} from "../api/settings";
import type { BranchSettingsRow } from "../api/settings";
import type { Branch } from "../types";

const inputClass =
  "w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 " +
  "focus:outline-none focus:ring-2 focus:ring-orange-300";

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function SettingsPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [rows, setRows] = useState<BranchSettingsRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [branchId, setBranchId] = useState<number | null>(null);

  const [panelOpen, setPanelOpen] = useState(false);
  const [effectiveFrom, setEffectiveFrom] = useState(todayIso());
  const [form, setForm] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([getBranches(), getBranchSettings()])
      .then(([branchList, settingsList]) => {
        if (!alive) return;
        setBranches(branchList);
        setRows(settingsList);
        if (branchList.length > 0) {
          setBranchId((branchList.find((b) => b.is_active) ?? branchList[0]).id);
        }
      })
      .catch((err) => {
        if (alive) setError(parseApiError(err).message ?? "No se pudo cargar la configuración.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Newest first: the first row is the one in effect going forward.
  const branchRows = useMemo(
    () =>
      rows
        .filter((r) => r.branch === branchId)
        .sort((a, b) => (a.effective_from > b.effective_from ? -1 : 1)),
    [rows, branchId],
  );

  useEffect(() => {
    setPanelOpen(false);
    setFieldErrors({});
    setFormMessage(null);
  }, [branchId]);

  function openNew() {
    if (branchId === null) return;
    const latest = branchRows[0];
    const next: Record<string, string> = {};
    for (const field of SETTINGS_FIELDS) {
      const fromLatest = latest ? latest[field.name] : undefined;
      next[field.name] = fromLatest !== undefined && fromLatest !== null
        ? String(fromLatest)
        : (SETTINGS_DEFAULTS[field.name] ?? "");
    }
    setForm(next);
    setEffectiveFrom(todayIso());
    setFieldErrors({});
    setFormMessage(null);
    setPanelOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (branchId === null) return;
    setFieldErrors({});
    setFormMessage(null);

    const invalid: Record<string, string> = {};
    for (const field of SETTINGS_FIELDS) {
      const raw = (form[field.name] ?? "").trim();
      if (raw === "" || !Number.isFinite(Number(raw))) {
        invalid[field.name] = "Valor numérico inválido.";
      }
    }
    if (Object.keys(invalid).length > 0) {
      setFieldErrors(invalid);
      return;
    }
    if (!effectiveFrom) {
      setFieldErrors({ effective_from: "La fecha es obligatoria." });
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        branch: branchId,
        effective_from: effectiveFrom,
      };
      for (const field of SETTINGS_FIELDS) payload[field.name] = form[field.name].trim();
      const created = await createBranchSettings(payload);
      setRows((prev) => [...prev, created]);
      setPanelOpen(false);
    } catch (err) {
      const parsed = parseApiError(err);
      setFieldErrors(parsed.fields);
      setFormMessage(parsed.message ?? "No se pudo guardar la configuración.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-slate-500">Cargando configuración…</p>;

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-800">Configuración</h1>

      {error && (
        <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          <span>Sucursal</span>
          <select
            className={inputClass}
            value={branchId ?? ""}
            onChange={(e) => setBranchId(Number(e.target.value))}
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}{b.is_active ? "" : " (inactiva)"}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={openNew}
          disabled={branchId === null || panelOpen}
          className="rounded bg-orange-700 px-4 py-2 text-sm font-medium text-white hover:bg-orange-800 disabled:opacity-60"
        >
          Nueva configuración
        </button>
        <p className="mb-1 text-sm text-slate-500">
          Las versiones no se editan: los días pasados conservan los valores con los que se calcularon.
        </p>
      </div>

      {panelOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 className="mb-3 text-base font-semibold text-slate-800">Nueva configuración</h2>
          <label className="mb-3 flex max-w-xs flex-col gap-1 text-xs text-slate-500">
            <span>Vigente desde</span>
            <input
              type="date"
              className={inputClass}
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              required
            />
            {fieldErrors.effective_from && (
              <small className="text-xs text-red-700">{fieldErrors.effective_from}</small>
            )}
          </label>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {SETTINGS_FIELDS.map((field) => {
              const fieldError = fieldErrors[field.name];
              return (
                <label key={field.name} className="flex flex-col gap-1 text-xs text-slate-500">
                  <span>{field.label}</span>
                  <input
                    className={`${inputClass} ${fieldError ? "border-red-500" : ""}`}
                    inputMode="decimal"
                    value={form[field.name] ?? ""}
                    onChange={(e) => setForm({ ...form, [field.name]: e.target.value })}
                  />
                  {fieldError && <small className="text-xs text-red-700">{fieldError}</small>}
                </label>
              );
            })}
          </div>
          {formMessage && <p className="mt-3 text-sm text-red-700">{formMessage}</p>}
          <div className="mt-4 flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded bg-orange-700 px-4 py-2 text-sm font-medium text-white hover:bg-orange-800 disabled:opacity-60"
            >
              {saving ? "Guardando…" : "Guardar"}
            </button>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        {branchRows.length === 0 ? (
          <p className="p-4 text-sm text-slate-500">
            Esta sucursal no tiene configuración. Crea una para poder iniciar días.
          </p>
        ) : (
          <table className="w-full min-w-[1100px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2.5 font-medium">Desde</th>
                {SETTINGS_FIELDS.map((f) => (
                  <th key={f.name} className="px-3 py-2.5 font-medium">{f.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {branchRows.map((row, idx) => (
                <tr key={row.id} className="border-b border-slate-100 last:border-0">
                  <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-800">
                    {row.effective_from}
                    {idx === 0 && (
                      <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        Más reciente
                      </span>
                    )}
                  </td>
                  {SETTINGS_FIELDS.map((f) => (
                    <td key={f.name} className="px-3 py-2.5 tabular-nums text-slate-700">
                      {String(row[f.name] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
