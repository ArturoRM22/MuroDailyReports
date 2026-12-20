import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthContext";

// Route guard: anything under this outlet requires a session. The server
// enforces it too; this only avoids flashing protected pages.
export function RequireAuth() {
  const { user, loading } = useAuth();

  if (loading) return <p className="p-6 text-slate-500">Cargando…</p>;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}
