import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { getBranches } from "../api/branches";
import { parseApiError } from "../api/errors";
import { createUser, getUsers, updateUser } from "../api/users";
import type { UserRecord } from "../api/users";
import { useAuth } from "../auth/AuthContext";
import type { Branch, Role } from "../types";

const inputClass =
  "w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 " +
  "focus:outline-none focus:ring-2 focus:ring-orange-300 disabled:bg-slate-100";

const EMPTY_FORM = {
  username: "",
  first_name: "",
  last_name: "",
  email: "",
  role: "employee" as Role,
  branch: "",
  password: "",
  is_active: true,
};

export function UsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rowBusy, setRowBusy] = useState<number | null>(null);

  async function load() {
    try {
      const [userList, branchList] = await Promise.all([getUsers(), getBranches()]);
      setUsers(userList);
      setBranches(branchList);
      setError(null);
    } catch (err) {
      setError(parseApiError(err).message ?? "No se pudieron cargar los usuarios.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function branchName(id: number | null): string {
    if (id === null) return "Todas";
    return branches.find((b) => b.id === id)?.name ?? `#${id}`;
  }

  function openNew() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFieldErrors({});
    setFormMessage(null);
    setFormOpen(true);
  }

  function openEdit(u: UserRecord) {
    setForm({
      username: u.username,
      first_name: u.first_name,
      last_name: u.last_name,
      email: u.email,
      role: u.role,
      branch: u.branch === null ? "" : String(u.branch),
      password: "",
      is_active: u.is_active,
    });
    setEditingId(u.id);
    setFieldErrors({});
    setFormMessage(null);
    setFormOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    setFormMessage(null);
    if (form.role === "employee" && form.branch === "") {
      setFieldErrors({ branch: "Selecciona una sucursal para el empleado." });
      return;
    }
    if (editingId === null && form.password === "") {
      setFieldErrors({ password: "La contraseña es obligatoria al crear un usuario." });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        username: form.username.trim(),
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
        role: form.role,
        branch: form.role === "employee" ? Number(form.branch) : null,
        ...(form.password !== "" ? { password: form.password } : {}),
        ...(editingId !== null ? { is_active: form.is_active } : {}),
      };
      if (editingId === null) {
        await createUser(payload);
      } else {
        await updateUser(editingId, payload);
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      const parsed = parseApiError(err);
      setFieldErrors(parsed.fields);
      setFormMessage(parsed.message ?? "No se pudo guardar el usuario.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u: UserRecord) {
    setRowBusy(u.id);
    setError(null);
    try {
      const updated = await updateUser(u.id, { is_active: !u.is_active });
      setUsers((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
    } catch (err) {
      setError(parseApiError(err).message ?? "No se pudo actualizar el usuario.");
    } finally {
      setRowBusy(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-800">Usuarios</h1>
        <button
          type="button"
          onClick={openNew}
          className="rounded bg-orange-700 px-4 py-2 text-sm font-medium text-white hover:bg-orange-800"
        >
          Nuevo usuario
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 className="mb-3 text-base font-semibold text-slate-800">
            {editingId === null ? "Nuevo usuario" : "Editar usuario"}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs text-slate-500">
              <span>Usuario</span>
              <input
                className={inputClass}
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                required
              />
              {fieldErrors.username && <small className="text-xs text-red-700">{fieldErrors.username}</small>}
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-500">
              <span>Nombre</span>
              <input
                className={inputClass}
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-500">
              <span>Apellido</span>
              <input
                className={inputClass}
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-500">
              <span>Correo</span>
              <input
                type="email"
                className={inputClass}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              {fieldErrors.email && <small className="text-xs text-red-700">{fieldErrors.email}</small>}
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-500">
              <span>Rol</span>
              <select
                className={inputClass}
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
              >
                <option value="employee">Empleado</option>
                <option value="owner">Dueño</option>
              </select>
            </label>
            {form.role === "employee" && (
              <label className="flex flex-col gap-1 text-xs text-slate-500">
                <span>Sucursal</span>
                <select
                  className={inputClass}
                  value={form.branch}
                  onChange={(e) => setForm({ ...form, branch: e.target.value })}
                >
                  <option value="">Selecciona…</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}{b.is_active ? "" : " (inactiva)"}
                    </option>
                  ))}
                </select>
                {fieldErrors.branch && <small className="text-xs text-red-700">{fieldErrors.branch}</small>}
              </label>
            )}
            <label className="flex flex-col gap-1 text-xs text-slate-500">
              <span>{editingId === null ? "Contraseña" : "Nueva contraseña (opcional)"}</span>
              <input
                type="password"
                className={inputClass}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                autoComplete="new-password"
              />
              {fieldErrors.password && <small className="text-xs text-red-700">{fieldErrors.password}</small>}
            </label>
            {editingId !== null && (
              <label className="flex items-center gap-2 self-end pb-1 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                />
                Activo
              </label>
            )}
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
              onClick={() => setFormOpen(false)}
              className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <p className="p-4 text-sm text-slate-500">Cargando usuarios…</p>
        ) : (
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Usuario</th>
                <th className="px-4 py-2.5 font-medium">Nombre</th>
                <th className="px-4 py-2.5 font-medium">Rol</th>
                <th className="px-4 py-2.5 font-medium">Sucursal</th>
                <th className="px-4 py-2.5 font-medium">Estado</th>
                <th className="px-4 py-2.5 font-medium" />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr
                  key={u.id}
                  className={`border-b border-slate-100 last:border-0 ${u.is_active ? "" : "bg-slate-50 text-slate-400"}`}
                >
                  <td className="px-4 py-2.5 font-medium">{u.username}</td>
                  <td className="px-4 py-2.5">{[u.first_name, u.last_name].filter(Boolean).join(" ") || "—"}</td>
                  <td className="px-4 py-2.5">{u.role === "owner" ? "Dueño" : "Empleado"}</td>
                  <td className="px-4 py-2.5">{branchName(u.branch)}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        u.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {u.is_active ? "Activo" : "Inactivo"}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="flex justify-end gap-3">
                      <button
                        type="button"
                        className="text-xs font-medium text-orange-700 hover:text-orange-900"
                        onClick={() => openEdit(u)}
                      >
                        Editar
                      </button>
                      {u.id !== me?.id && (
                        <button
                          type="button"
                          disabled={rowBusy === u.id}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
                          onClick={() => void toggleActive(u)}
                        >
                          {u.is_active ? "Desactivar" : "Reactivar"}
                        </button>
                      )}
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
