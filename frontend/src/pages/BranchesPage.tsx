import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  createBranch,
  deactivateBranch,
  getBranches,
  updateBranch,
} from "../api/branches";
import { parseApiError } from "../api/errors";
import type { Branch } from "../types";

const inputClass =
  "rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 " +
  "focus:outline-none focus:ring-2 focus:ring-orange-300";

export function BranchesPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [rowBusy, setRowBusy] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    getBranches()
      .then((list) => {
        if (alive) setBranches(list);
      })
      .catch((err) => {
        if (alive) setError(parseApiError(err).message ?? "No se pudieron cargar las sucursales.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setAddError(null);
    const name = newName.trim();
    if (name === "") {
      setAddError("El nombre es obligatorio.");
      return;
    }
    setAdding(true);
    try {
      const created = await createBranch({ name });
      setBranches((prev) => [...prev, created]);
      setNewName("");
    } catch (err) {
      setAddError(parseApiError(err).message ?? "No se pudo crear la sucursal.");
    } finally {
      setAdding(false);
    }
  }

  async function saveEdit(id: number) {
    setError(null);
    const name = editingName.trim();
    if (name === "") {
      setError("El nombre es obligatorio.");
      return;
    }
    setRowBusy(id);
    try {
      const updated = await updateBranch(id, { name });
      setBranches((prev) => prev.map((b) => (b.id === id ? updated : b)));
      setEditingId(null);
    } catch (err) {
      setError(parseApiError(err).message ?? "No se pudo renombrar la sucursal.");
    } finally {
      setRowBusy(null);
    }
  }

  async function toggleActive(branch: Branch) {
    setError(null);
    setRowBusy(branch.id);
    try {
      if (branch.is_active) {
        await deactivateBranch(branch.id);
        setBranches((prev) =>
          prev.map((b) => (b.id === branch.id ? { ...b, is_active: false } : b)),
        );
      } else {
        const updated = await updateBranch(branch.id, { is_active: true });
        setBranches((prev) => prev.map((b) => (b.id === branch.id ? updated : b)));
      }
    } catch (err) {
      setError(parseApiError(err).message ?? "No se pudo actualizar la sucursal.");
    } finally {
      setRowBusy(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-800">Sucursales</h1>

      {error && (
        <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <form
        onSubmit={handleAdd}
        className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
      >
        <label className="flex flex-col gap-1 text-xs text-slate-500">
          <span>Nueva sucursal</span>
          <input
            className={inputClass}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nombre"
          />
        </label>
        <button
          type="submit"
          disabled={adding}
          className="rounded bg-orange-700 px-4 py-2 text-sm font-medium text-white hover:bg-orange-800 disabled:opacity-60"
        >
          {adding ? "Agregando…" : "Agregar"}
        </button>
        {addError && <p className="w-full text-sm text-red-700">{addError}</p>}
      </form>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <p className="p-4 text-sm text-slate-500">Cargando sucursales…</p>
        ) : (
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Nombre</th>
                <th className="px-4 py-2.5 font-medium">Estado</th>
                <th className="px-4 py-2.5 font-medium">Creada</th>
                <th className="px-4 py-2.5 font-medium" />
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => (
                <tr
                  key={b.id}
                  className={`border-b border-slate-100 last:border-0 ${b.is_active ? "" : "bg-slate-50 text-slate-400"}`}
                >
                  <td className="px-4 py-2.5">
                    {editingId === b.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          className={inputClass}
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={rowBusy === b.id}
                          className="text-xs font-medium text-orange-700 hover:text-orange-900 disabled:opacity-50"
                          onClick={() => void saveEdit(b.id)}
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          className="text-xs font-medium text-slate-500 hover:text-slate-800"
                          onClick={() => setEditingId(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <span className="font-medium">{b.name}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        b.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {b.is_active ? "Activa" : "Inactiva"}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">
                    {new Date(b.created_at).toLocaleDateString("es-MX")}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="flex justify-end gap-3">
                      <button
                        type="button"
                        className="text-xs font-medium text-orange-700 hover:text-orange-900"
                        onClick={() => {
                          setEditingId(b.id);
                          setEditingName(b.name);
                        }}
                      >
                        Renombrar
                      </button>
                      <button
                        type="button"
                        disabled={rowBusy === b.id}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
                        onClick={() => void toggleActive(b)}
                      >
                        {b.is_active ? "Desactivar" : "Reactivar"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
