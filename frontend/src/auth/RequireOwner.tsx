import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthContext";

// UI convenience only: the backend rejects non-owners everywhere, so a
// typed URL can't bypass this.
export function RequireOwner() {
  const { user } = useAuth();
  if (!user || user.role !== "owner") return <Navigate to="/" replace />;
  return <Outlet />;
}
