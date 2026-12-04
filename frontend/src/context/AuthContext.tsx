import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  hasPermission,
  type AuthSession,
  type Permission,
  type UserProfile,
} from '@school-access/shared';
import {
  api,
  clearStoredSession,
  getStoredToken,
  setStoredSession,
} from '../lib/api';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  schoolName: string;
  login: (email: string, password: string) => Promise<UserProfile>;
  applySession: (session: AuthSession) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshSchoolName: () => Promise<void>;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [schoolName, setSchoolName] = useState('Portaria Escolar');

  const refreshSchoolName = useCallback(async () => {
    try {
      const { settings } = await api.getSettings();
      if (settings.school_name) {
        setSchoolName(settings.school_name);
      }
    } catch {
      // ignora silenciosamente se offline/não configurado
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const { user: fresh } = await api.me();
      setUser(fresh);
    } catch {
      clearStoredSession();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await Promise.all([refreshUser(), refreshSchoolName()]);
      setLoading(false);
    })();
  }, [refreshUser, refreshSchoolName]);

  const applySession = useCallback((session: AuthSession) => {
    setStoredSession(session.accessToken, session.refreshToken);
    setUser(session.user);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const session = await api.login(email, password);
      applySession(session);
      await refreshSchoolName();
      return session.user;
    },
    [applySession, refreshSchoolName],
  );

  const logout = useCallback(() => {
    clearStoredSession();
    setUser(null);
  }, []);

  const can = useCallback(
    (permission: Permission) => {
      if (!user) return false;
      return hasPermission(user.role, permission);
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      schoolName,
      login,
      applySession,
      logout,
      refreshUser,
      refreshSchoolName,
      can,
    }),
    [user, loading, schoolName, login, applySession, logout, refreshUser, refreshSchoolName, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return ctx;
}
