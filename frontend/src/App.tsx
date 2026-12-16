import { AuthProvider, useAuth } from "./auth/AuthContext";
import { LoginPage } from "./pages/LoginPage";

function Gate() {
  const { user, loading, logout } = useAuth();

  if (loading) return <p>Cargando…</p>;
  if (!user) return <LoginPage />;

  return (
    <div>
      <h1>Hola, {user.username}</h1>
      <p>Rol: {user.role === "owner" ? "Dueño" : "Empleado"} · Sucursal: {user.branch ?? "todas"}</p>
      <button onClick={() => void logout()}>Cerrar sesión</button>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}