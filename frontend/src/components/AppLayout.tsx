import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `text-sm font-medium transition-colors ${
    isActive ? "text-orange-700" : "text-slate-500 hover:text-slate-800"
  }`;

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null; // RequireAuth already guards this; keeps TS happy too

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <nav className="flex items-center gap-5">
            <NavLink to="/" end className={navLinkClass}>Hoy</NavLink>
            {user.role === "owner" && (
              <>
                <NavLink to="/usuarios" className={navLinkClass}>Usuarios</NavLink>
                <NavLink to="/sucursales" className={navLinkClass}>Sucursales</NavLink>
                <NavLink to="/configuracion" className={navLinkClass}>Configuración</NavLink>
              </>
            )}
          </nav>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            <span>
              {user.username}
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
