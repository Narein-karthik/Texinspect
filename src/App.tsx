import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';

import { useStore } from './store';
import { Layout } from './components/layout/Layout';

const CreateInspection = lazy(() => import('./pages/CreateInspection').then(m => ({ default: m.CreateInspection })));
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const InspectionDetail = lazy(() => import('./pages/InspectionDetail').then(m => ({ default: m.InspectionDetail })));
const ProfileView = lazy(() => import('./pages/ProfileView'));
const ReportView = lazy(() => import('./pages/ReportView').then(m => ({ default: m.ReportView })));
const ReportsView = lazy(() => import('./pages/ReportsView').then(m => ({ default: m.ReportsView })));

import { AnimatePresence, motion } from 'motion/react';

function RecordPage({ report = false }: { report?: boolean }) {
  const { id } = useParams();
  const user = useStore(state => state.currentUser);
  const record = useStore(state => state.inspections.find(item => item.id === id));
  if (['ADMIN','MANAGER'].includes(user.role) && !report) return <Navigate to={`/reports/${id}`} replace />;
  if (!record || (user.role === 'INSPECTOR' && user.id !== record.inspectorId)) {
    return (
      <div className="p-8 text-center">
        <p role="alert" className="mb-4 font-semibold">This inspection is unavailable.</p>
        <Link to="/reports" replace className="font-bold text-blue-700">Back to Reports</Link>
      </div>
    );
  }
  return report ? <ReportView /> : <InspectionDetail />;
}

function AppRoutes() {

  const location = useLocation();
  const role = useStore(state => state.currentUser?.role);

  return (

    <AnimatePresence mode="wait">

      <Routes location={location}>

        {/* DASHBOARD */}
        <Route
          path="/"
          element={
            <motion.div
              key="dash"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              {role === "MANAGER" ? <Navigate to="/reports" replace /> : <Dashboard />}
            </motion.div>
          }
        />

        {/* NEW INSPECTION */}
        <Route
          path="/new"
          element={
            <motion.div
              key="new"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              {role === 'INSPECTOR' ? <CreateInspection /> : <Navigate to="/" replace />}
            </motion.div>
          }
        />

        {/* PROFILE */}
        <Route
          path="/profile"
          element={<ProfileView />}
        />

        {/* REPORTS LIST */}
        <Route
          path="/reports"
          element={
            <motion.div
              key="reports"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              <ReportsView />
            </motion.div>
          }
        />

        {/* INSPECTION DETAIL */}
        <Route
          path="/inspection/:id"
          element={
            <motion.div
              key="detail"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              <RecordPage />
            </motion.div>
          }
        />

        {/* SINGLE REPORT */}
        <Route
          path="/reports/:id"
          element={
            <motion.div
              key="report"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              <RecordPage report />
            </motion.div>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

    </AnimatePresence>
  );
}

export default function App() {

  return (
    <BrowserRouter>

      <Layout>
        <Suspense fallback={<p role="status" className="p-8 text-center">Loading...</p>}>
          <AppRoutes />
        </Suspense>
      </Layout>

    </BrowserRouter>
  );
}
