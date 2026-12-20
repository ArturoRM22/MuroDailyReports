import { useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import {
  createOrder,
  deleteOrder,
  getOrders,
  updateOrder,
} from "../api/reports";
import type { Order, OrderPayload, Report } from "../api/reports";

const DEBOUNCE_MS = 500;
const inputClass =
  "w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 " +
  "disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-300";

const EMPTY_ROW = {
  customer_name: "",
  delivery_date: "",
  kg: "",
  address: "",
  delivery_time: "",
  cost: "",
};

type Props = {
  reportId: number;
  disabled: boolean;
  onReport: (report: Report) => void;
};

export function OrdersSection({ reportId, disabled, onReport }: Props) {
  const [rows, setRows] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [newRow, setNewRow] = useState(EMPTY_ROW);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const timers = useRef<Map<number, number>>(new Map());
  const controllers = useRef<Map<number, AbortController>>(new Map());

  useEffect(() => {
    let alive = true;
    getOrders(reportId)
      .then((list) => {
        if (alive) setRows(list);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "No se pudieron cargar los pedidos.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [reportId]);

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

  function payloadFrom(row: Order): OrderPayload {
    return {
      customer_name: row.customer_name,
      delivery_date: row.delivery_date || null,
      kg: row.kg.trim() === "" ? "0" : row.kg,
      address: row.address,
      delivery_time: row.delivery_time,
      cost: row.cost.trim() === "" ? "0" : row.cost,
    };
  }

  function scheduleSave(row: Order) {
    for (const [field, value] of [["kg", row.kg], ["cost", row.cost]] as const) {
      const raw = value.trim();
      if (raw !== "" && !Number.isFinite(Number(raw))) {
        setRowErrors((prev) => ({ ...prev, [row.id]: `Valor numérico inválido (${field}).` }));
        return;
      }
    }
    if (row.customer_name.trim() === "") {
      setRowErrors((prev) => ({ ...prev, [row.id]: "El nombre es obligatorio." }));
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
        controllers.current.get(row.id)?.abort();
        const ctrl = new AbortController();
        controllers.current.set(row.id, ctrl);
        updateOrder(reportId, row.id, payloadFrom(row), ctrl.signal)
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

  function changeRow(id: number, patch: Partial<Order>) {
    const next = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
    setRows(next);
    const updated = next.find((r) => r.id === id);
    if (updated) scheduleSave(updated);
  }

  async function handleAdd() {
    setAddError(null);
    const kg = newRow.kg.trim();
    const cost = newRow.cost.trim();
    if (newRow.customer_name.trim() === "") {
      setAddError("El nombre del cliente es obligatorio.");
      return;
    }
    if ((kg !== "" && !Number.isFinite(Number(kg))) || (cost !== "" && !Number.isFinite(Number(cost)))) {
      setAddError("Kilos y costo deben ser números.");
      return;
    }
    setAdding(true);
    try {
      const res = await createOrder(reportId, {
        customer_name: newRow.customer_name,
        delivery_date: newRow.delivery_date || null,
        kg: kg === "" ? "0" : kg,
        address: newRow.address,
        delivery_time: newRow.delivery_time,
        cost: cost === "" ? "0" : cost,
      });
      setRows((prev) => [...prev, res.order]);
      onReport(res.report);
      setNewRow(EMPTY_ROW);
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : "No se pudo agregar el pedido.");
    } finally {
      setAdding(false);
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    try {
      const res = await deleteOrder(reportId, id);
      setRows((prev) => prev.filter((r) => r.id !== id));
      onReport(res.report);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo eliminar el pedido.");
    }
  }

  function renderNewRow() {
    return (
      <tr className="border-t border-slate-200 bg-orange-50/40">
        <td className="py-2 pr-2">
          <input
            className={inputClass}
            placeholder="Nombre"
            value={newRow.customer_name}
            onChange={(e) => setNewRow({ ...newRow, customer_name: e.target.value })}
          />
        </td>
        <td className="py-2 pr-2">
          <input
            type="date"
            className={inputClass}
            value={newRow.delivery_date}
            onChange={(e) => setNewRow({ ...newRow, delivery_date: e.target.value })}
          />
        </td>
        <td className="py-2 pr-2">
          <input
            className={inputClass}
            inputMode="decimal"
            placeholder="0"
            value={newRow.kg}
            onChange={(e) => setNewRow({ ...newRow, kg: e.target.value })}
          />
        </td>
        <td className="py-2 pr-2">
          <input
            className={inputClass}
            placeholder="Domicilio"
            value={newRow.address}
            onChange={(e) => setNewRow({ ...newRow, address: e.target.value })}
          />
        </td>
        <td className="py-2 pr-2">
          <input
            className={inputClass}
            placeholder="Horario"
            value={newRow.delivery_time}
            onChange={(e) => setNewRow({ ...newRow, delivery_time: e.target.value })}
          />
        </td>
        <td className="py-2 pr-2">
          <input
            className={inputClass}
            inputMode="decimal"
            placeholder="Costo"
            value={newRow.cost}
            onChange={(e) => setNewRow({ ...newRow, cost: e.target.value })}
          />
        </td>
        <td className="py-2 text-right">
          <button
            type="button"
            className="rounded bg-orange-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-800 disabled:opacity-60"
            disabled={adding}
            onClick={() => void handleAdd()}
          >
            {adding ? "Agregando…" : "Agregar"}
          </button>
        </td>
      </tr>
    );
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-base font-semibold text-slate-800">Pedidos</h2>
      {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
      {addError && <p className="mb-2 text-sm text-red-700">{addError}</p>}
      {loading ? (
        <p className="text-sm text-slate-500">Cargando pedidos…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="pb-2 pr-2 font-medium">Nombre</th>
                <th className="pb-2 pr-2 font-medium">Fecha</th>
                <th className="pb-2 pr-2 font-medium">Kilos</th>
                <th className="pb-2 pr-2 font-medium">Domicilio</th>
                <th className="pb-2 pr-2 font-medium">Horario</th>
                <th className="pb-2 pr-2 font-medium">Costo</th>
                <th className="pb-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-slate-100 align-top">
                  <td className="py-2 pr-2">
                    <input
                      className={inputClass}
                      value={row.customer_name}
                      disabled={disabled}
                      onChange={(e) => changeRow(row.id, { customer_name: e.target.value })}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      type="date"
                      className={inputClass}
                      value={row.delivery_date ?? ""}
                      disabled={disabled}
                      onChange={(e) => changeRow(row.id, { delivery_date: e.target.value || null })}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className={inputClass}
                      inputMode="decimal"
                      value={row.kg}
                      disabled={disabled}
                      onChange={(e) => changeRow(row.id, { kg: e.target.value })}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className={inputClass}
                      value={row.address}
                      disabled={disabled}
                      onChange={(e) => changeRow(row.id, { address: e.target.value })}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className={inputClass}
                      value={row.delivery_time}
                      disabled={disabled}
                      onChange={(e) => changeRow(row.id, { delivery_time: e.target.value })}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <input
                      className={inputClass}
                      inputMode="decimal"
                      value={row.cost}
                      disabled={disabled}
                      onChange={(e) => changeRow(row.id, { cost: e.target.value })}
                    />
                    {rowErrors[row.id] && (
                      <small className="text-xs text-red-700">{rowErrors[row.id]}</small>
                    )}
                  </td>
                  <td className="py-2 text-right">
                    {!disabled && (
                      <button
                        type="button"
                        className="whitespace-nowrap text-xs font-medium text-red-600 hover:text-red-800"
                        onClick={() => void handleDelete(row.id)}
                      >
                        Eliminar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && !disabled && (
                <tr>
                  <td colSpan={7} className="py-2 text-sm text-slate-500">
                    Sin pedidos registrados.
                  </td>
                </tr>
              )}
              {rows.length === 0 && disabled && (
                <tr>
                  <td colSpan={7} className="py-2 text-sm text-slate-500">
                    Sin pedidos registrados.
                  </td>
                </tr>
              )}
              {!disabled && renderNewRow()}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
