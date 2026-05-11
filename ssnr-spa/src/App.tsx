import { Routes, Route, Link, useLocation } from "react-router-dom";
import IndexRoute from "./routes/index";
import LoginRoute from "./routes/login";
import StaffRoute from "./routes/staff";
import ManualRoute from "./routes/manual";
import RecordsRoute from "./routes/records";
import ExportRoute from "./routes/export";
import SettingsRoute from "./routes/settings";

function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold">Page not found</h2>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  useLocation(); // ensure re-render on nav
  return (
    <Routes>
      <Route path="/" element={<IndexRoute />} />
      <Route path="/login" element={<LoginRoute />} />
      <Route path="/staff" element={<StaffRoute />} />
      <Route path="/manual" element={<ManualRoute />} />
      <Route path="/records" element={<RecordsRoute />} />
      <Route path="/export" element={<ExportRoute />} />
      <Route path="/settings" element={<SettingsRoute />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
