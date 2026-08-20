import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthProvider";

function AuthRouteLoading() {
  return (
    <div className="forge-panel mx-auto max-w-xl p-6 text-center">
      <p className="text-sm font-semibold uppercase tracking-widest text-forge-ember">
        Checking access
      </p>
      <p className="mt-3 text-forge-steel">Preparing your forge session...</p>
    </div>
  );
}

export function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthRouteLoading />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthRouteLoading />;
  }

  if (isAuthenticated) {
    const destination =
      (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? "/dashboard";
    return <Navigate to={destination} replace />;
  }

  return <Outlet />;
}
