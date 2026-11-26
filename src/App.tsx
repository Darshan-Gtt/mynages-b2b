import { useEffect } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useDb } from './lib/store';
import { useCurrentUser } from './lib/session';
import { syncReminders } from './lib/actions';
import { AppShell } from './components/layout/AppShell';
import { EditorProvider } from './components/editors/Editors';
import { Empty } from './components/ui/Misc';
import { LoginPage } from './pages/Login';
import { OnboardingPage } from './pages/Onboarding';
import { DashboardPage } from './pages/Dashboard';
import { AssetsPage } from './pages/assets/AssetsPage';
import { Asset360Page } from './pages/assets/Asset360';
import { AssetPrintPage } from './pages/assets/AssetPrint';
import { DocumentsPage } from './pages/Documents';
import { RenewalsPage } from './pages/Renewals';
import { TasksPage } from './pages/Tasks';
import { ContactsPage } from './pages/Contacts';
import { OrganisationPage } from './pages/Organisation';
import { CustodyPage } from './pages/Custody';
import { RequestsPage } from './pages/Requests';
import { MaintenancePage } from './pages/Maintenance';
import { CoveragePage } from './pages/Coverage';
import { LabelsPage } from './pages/Labels';
import { CompliancePage } from './pages/Compliance';
import { FinancePage } from './pages/Finance';
import { VendorsPage } from './pages/Vendors';
import { ReportsPage } from './pages/Reports';
import { SettingsPage } from './pages/Settings';
import { AccountPage } from './pages/Account';

function NotFound() {
  return <div className="card"><Empty icon={<Compass size={22} />} title="Page not found"><p className="small">The link may be wrong or the page has moved.</p><Link className="btn btn-sm" to="/">Go to dashboard</Link></Empty></div>;
}

export default function App() {
  const db = useDb();
  const user = useCurrentUser();
  useEffect(() => { if (user) syncReminders(); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) return <LoginPage />;
  if (!db.settings.onboardingCompleted && user.role === 'owner') return <OnboardingPage />;

  return (
    <EditorProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="assets" element={<AssetsPage />} />
          <Route path="assets/categories" element={<AssetsPage />} />
          <Route path="assets/items" element={<AssetsPage />} />
          <Route path="assets/archived" element={<AssetsPage />} />
          <Route path="assets/:id" element={<Asset360Page />} />
          <Route path="assets/:id/print" element={<AssetPrintPage />} />
          <Route path="documents/:tab?" element={<DocumentsPage />} />
          <Route path="renewals" element={<RenewalsPage />} />
          <Route path="tasks/:tab?" element={<TasksPage />} />
          <Route path="contacts" element={<ContactsPage />} />
          <Route path="organisation" element={<Navigate to="/organisation/branches" replace />} />
          <Route path="organisation/:tab" element={<OrganisationPage />} />
          <Route path="custody" element={<CustodyPage />} />
          <Route path="custody/:tab" element={<CustodyPage />} />
          <Route path="requests/:tab?" element={<RequestsPage />} />
          <Route path="maintenance" element={<Navigate to="/maintenance/schedules" replace />} />
          <Route path="maintenance/:tab" element={<MaintenancePage />} />
          <Route path="warranties" element={<CoveragePage key="w" kind="warranties" />} />
          <Route path="insurance" element={<CoveragePage key="i" kind="insurance" />} />
          <Route path="labels" element={<Navigate to="/labels/print" replace />} />
          <Route path="labels/:tab/:sub?" element={<LabelsPage />} />
          <Route path="compliance" element={<CompliancePage />} />
          <Route path="finance" element={<Navigate to="/finance/schedule" replace />} />
          <Route path="finance/:tab" element={<FinancePage />} />
          <Route path="vendors" element={<Navigate to="/vendors/vendors" replace />} />
          <Route path="vendors/:tab" element={<VendorsPage />} />
          <Route path="reports" element={<Navigate to="/reports/audit" replace />} />
          <Route path="reports/:tab/:sub?" element={<ReportsPage />} />
          <Route path="settings" element={<Navigate to="/settings/profile" replace />} />
          <Route path="settings/:tab" element={<SettingsPage />} />
          <Route path="account/:tab?" element={<AccountPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </EditorProvider>
  );
}
