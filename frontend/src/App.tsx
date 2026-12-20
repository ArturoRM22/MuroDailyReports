import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { RequireAuth } from "./auth/RequireAuth";
import { RequireOwner } from "./auth/RequireOwner";
import { AppLayout } from "./components/AppLayout";
import { BranchesPage } from "./pages/BranchesPage";
import { DayPage } from "./pages/DayPage";
import { LoginPage } from "./pages/LoginPage";
import { SettingsPage } from "./pages/SettingsPage";
import { UsersPage } from "./pages/UsersPage";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<DayPage />} />
              <Route element={<RequireOwner />}>
                <Route path="/usuarios" element={<UsersPage />} />
                <Route path="/sucursales" element={<BranchesPage />} />
                <Route path="/configuracion" element={<SettingsPage />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
