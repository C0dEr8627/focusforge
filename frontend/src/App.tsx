import { Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute, PublicOnlyRoute } from "./auth/AuthRoutes";
import { AppShell } from "./components/AppShell";
import { AuthPage } from "./routes/AuthPage";
import { DashboardPage } from "./routes/DashboardPage";
import { FocusPage } from "./routes/FocusPage";
import { ReportPage } from "./routes/ReportPage";
import { ThemeProvider } from "./theme/ThemeProvider";

export default function App() {
  return (
    <ThemeProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route element={<PublicOnlyRoute />}>
            <Route path="/auth" element={<AuthPage />} />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/focus" element={<FocusPage />} />
            <Route path="/report" element={<ReportPage />} />
          </Route>
        </Route>
      </Routes>
    </ThemeProvider>
  );
}
