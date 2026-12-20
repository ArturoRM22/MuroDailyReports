import { useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import {
  createExpense,
  deleteExpense,
  getExpenses,
  updateExpense,
} from "../api/reports";
import type { Expense, ExpensePayload, Report } from "../api/reports";

const CATEGORIES: { value: Expense["category"]; label: string }[] = [
  { value: "limpieza", label: "Limpieza" },
  { value: "gasolina", label: "Gasolina" },
  { value: "aceite", label: "Aceite" },
  { value: "agua", label: "Agua" },
  { value: "bolsa", label: "Bolsa" },
  { value: "harina", label: "Harina" },
  { value: "otros", label: "Otros" },
];

const DEBOUNCE_MS = 500;
const inputClass =
  "w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 " +
  "disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-300";

type Props = {
  reportId: number;
  disabled: boolean;
  onReport: (report: Report) => void;
};

export function ExpensesSection({ reportId, disabled, onReport }: Props) {
  const [rows, setRows] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [newRow, setNewRow] = useState({ category: "agua", amount: "", note: "" });
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const timers = useRef<Map<number, number>>(new Map());
  const controllers = useRef<Map<number, AbortController>>(new Map());

  useEffect(() => {
    let alive = true;
    getExpenses(reportId)
      .then((list) => {
        if (alive) setRows(list);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "No se pudieron cargar los gastos.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [reportId]);

  // Stop pending edits when the report becomes read-only or the page unmounts.
  useEffect(() => {
    const pendingTimers = timers.current;
    const pendingControllers = controllers.current;
    return () => {
      for (const t of pendingTimers.values()) window.clearTimeout(t);
      for (const c of pendingControllers.values()) c.abort();
    };
  }, []);

  useEffect(() => {
    if (!disabled) return;
    for (const t of timers.current.values()) window.clearTimeout(t);
    timers.current.clear();
  }, [disabled]);

  function scheduleSave(row: Expense) {
    const amount = row.amount.trim();
    if (amount === "" || !Number.isFinite(Number(amount))) {
      setRowErrors((prev) => ({ ...prev, [row.id]: "Valor numérico inválido." }));
      return;
    }
    setRowErrors((prev) => {
      if (!(row.id in prev)) return prev;
      const next = { ...prev };
      delete next[row.id];
      return next;
    });
    const existing = timers.current.get(row.id);
    if (existing !== undefined) window.clearTimeout(existing);
    timers.current.set(
      row.id,
      window.setTimeout(() => {
        timers.current.delete(row.id);
        const payload: ExpensePayload = {
          category: row.category,
          amount: row.amount,
          note: row.note,
        };
        controllers.current.get(row.id)?.abort();
        const ctrl = new AbortController();
        controllers.current.set(row.id, ctrl);
        updateExpense(reportId, row.id, payload, ctrl.signal)
          .then((res) => {
            if (ctrl.signal.aborted) return;
            onReport(res.report);
          })
          .catch((err) => {
            if (ctrl.signal.aborted) return;
            setRowErrors((prev) => ({
              ...prev,
              [row.id]: err instanceof ApiError ? err.message : "No se pudo guardar.",
            }));
          });
      }, DEBOUNCE_MS),
    );
  }

  function changeRow(id: number, patch: Partial<Expense>) {
    const next = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
    setRows(next);
    const updated = next.find((r) => r.id === id);
    if (updated) scheduleSave(updated);
  }

  async function handleAdd() {
    setAddError(null);
    const amount = newRow.amount.trim();
    if (amount === "" || !Number.isFinite(Number(amount))) {
      setAddError("Ingresa un monto numérico.");
      return;
    }
    setAdding(true);
    try {
      const res = await createExpense(reportId, {
        category: newRow.category,
        amount,
        note: newRow.note,
      });
      setRows((prev) => [...prev, res.expense]);
      onReport(res.report);
      setNewRow({ category: newRow.category, amount: "", note: "" });
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : "No se pudo agregar el gasto.");
    } finally {
      setAdding(false);
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    try {
      const res = await deleteExpense(reportId, id);
      setRows((prev) => prev.filter((r) => r.id !== id));
      onReport(res.report);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo eliminar el gasto.");
    }
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-base font-semibold text-slate-800">Gastos</h2>
      {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
      {loading ? (
        <p className="text-sm text-slate-500">Cargando gastos…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="pb-2 pr-2 font-medium">Categoría</th>
                <th className="pb-2 pr-2 font-medium">Monto</th>
                <th className="pb-2 pr-2 font-medium">Nota</th>
                <th className="pb-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-slate-100">
                  <td className="py-2 pr-2">
                    <select
                      className={inputClass}
                      value={row.category}
                      disabled={disabled}
                      onChange={(e) => changeRow(row.id, { category: e.target.value as Expense["category"] })}
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 pr-2 align-top">
                    <input
                      className={inputClass}
                      inputMode="decimal"
                      value={row.amount}
                      disabled={disabled}
                      onChange={(e) => changeRow(row.id, { amount: e.target.value })}
                    />
                    {rowErrors[row.id] && (
                      <small className="text-xs text-red-700">{rowErrors[row.id]}</small>
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className={inputClass}
                      value={row.note}
                      disabled={disabled}
                      onChange={(e) => changeRow(row.id, { note: e.target.value })}
                    />
                  </td>
                  <td className="py-2 text-right">
                    {!disabled && (
                      <button
                        type="button"
                        className="text-xs font-medium text-red-600 hover:text-red-800"
                        onClick={() => void handleDelete(row.id)}
                      >
                        Eliminar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-2 text-sm text-slate-500">Sin gastos registrados.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {!disabled && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-36">
              <label className="mb-1 block text-xs text-slate-500">Categoría</label>
              <select
                className={inputClass}
                value={newRow.category}
                onChange={(e) => setNewRow({ ...newRow, category: e.target.value })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div className="w-28">
              <label className="mb-1 block text-xs text-slate-500">Monto</label>
              <input
                className={inputClass}
                inputMode="decimal"
                value={newRow.amount}
                onChange={(e) => setNewRow({ ...newRow, amount: e.target.value })}
              />
            </div>
            <div className="min-w-[150px] flex-1">
              <label className="mb-1 block text-xs text-slate-500">Nota</label>
              <input
                className={inputClass}
                value={newRow.note}
                onChange={(e) => setNewRow({ ...newRow, note: e.target.value })}
              />
            </div>
            <button
              type="button"
              className="rounded bg-orange-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-orange-800 disabled:opacity-60"
              disabled={adding}
              onClick={() => void handleAdd()}
            >
              {adding ? "Agregando…" : "Agregar gasto"}
            </button>
          </div>
          {addError && <p className="mt-1 text-sm text-red-700">{addError}</p>}
        </div>
      )}
    </section>
  );
}
