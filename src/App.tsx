
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense, useEffect, type ReactElement } from "react";
import { Loader2 } from "lucide-react";
import Login from "./pages/Login";

// Every page except Login is its own chunk, downloaded when it is first opened,
// so the sign-in page no longer waits for the whole application (the OCR
// evaluation page, the admin panel and their export libraries) to download.
const loadRegister = () => import("./pages/Register");
const loadOCREvaluation = () => import("./pages/OCREvaluation");
const loadSuperAdminDashboard = () => import("./pages/SuperAdminDashboard");
const loadSubjectDashboard = () => import("./pages/SubjectDashboard");
const Register = lazy(loadRegister);
const OCREvaluation = lazy(loadOCREvaluation);
const SuperAdminDashboard = lazy(loadSuperAdminDashboard);
const SubjectDashboard = lazy(loadSubjectDashboard);
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

/**
 * Keeps the protected pages behind a signed-in session. A deactivated
 * (active="0") account never gets a session written, so this is what stops it
 * reaching a dashboard by typing the URL directly.
 */
const RequireAuth = ({ children }: { children: ReactElement }) => {
  const isLoggedIn = sessionStorage.getItem('isLogin') === 'true';
  return isLoggedIn ? children : <Navigate to="/login" replace />;
};

/** Shown for the moment a page's code is still downloading. */
const PageLoading = () => (
  <div className="flex min-h-screen items-center justify-center gap-2 bg-slate-50 text-sm text-slate-500" role="status">
    <Loader2 className="h-5 w-5 animate-spin text-teal-600" aria-hidden="true" />
    Loading...
  </div>
);

/**
 * Once the first page has rendered and the browser is idle, the dashboards are
 * fetched in the background, so moving on from sign-in (or between pages)
 * does not wait for a download. Failures are ignored - the page then simply
 * loads when it is opened.
 */
const usePrefetchPages = () => {
  useEffect(() => {
    const prefetch = () => {
      [loadSubjectDashboard, loadOCREvaluation, loadSuperAdminDashboard].forEach(load => {
        load().catch(() => { /* loaded on demand instead */ });
      });
    };
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) {
      const id = idle(prefetch, { timeout: 4000 });
      return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 1500);
    return () => window.clearTimeout(timer);
  }, []);
};

const App = () => {
  usePrefetchPages();
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/" element={<Login />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/ocr-evaluation" element={<RequireAuth><OCREvaluation /></RequireAuth>} />
              <Route path="/subject-dashboard" element={<RequireAuth><SubjectDashboard /></RequireAuth>} />
              <Route path="/superadmin-dashboard" element={<RequireAuth><SuperAdminDashboard /></RequireAuth>} />
              {/* Old OCR-only entry point. Its page was a popup (open /
                  onClose / segments), so this route only ever showed a blank page;
                  OCR-only now runs from the subject dashboard like every workflow. */}
              <Route path="/standalone-ocr" element={<Navigate to="/subject-dashboard" replace />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
