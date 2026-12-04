import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getDefaultRouteForRole } from '@school-access/shared';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AccessLogsPage } from './pages/AccessLogsPage';
import { DashboardPage } from './pages/DashboardPage';
import { GateTerminalPage } from './pages/GateTerminalPage';
import { LoginPage } from './pages/LoginPage';
import { MyProfilePage } from './pages/MyProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { UsersAdminPage } from './pages/UsersAdminPage';

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getDefaultRouteForRole(user.role)} replace />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<HomeRedirect />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute requiredPermission="logs:view_all">
                <Layout>
                  <DashboardPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/portaria"
            element={
              <ProtectedRoute requiredPermission="gate:operate">
                <Layout>
                  <GateTerminalPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/acessos"
            element={
              <ProtectedRoute requiredPermission="logs:view_self">
                <Layout>
                  <AccessLogsPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/usuarios"
            element={
              <ProtectedRoute requiredPermission="users:list">
                <Layout>
                  <UsersAdminPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/meu-cadastro"
            element={
              <ProtectedRoute requiredPermission="users:edit_self">
                <Layout>
                  <MyProfilePage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/configuracoes"
            element={
              <ProtectedRoute requiredPermission="settings:manage">
                <Layout>
                  <SettingsPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
export default App;
