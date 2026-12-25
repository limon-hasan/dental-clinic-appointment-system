'use client';

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
    type ReactNode,
} from 'react';
import {
    api,
    clearStoredToken,
    getStoredToken,
    setStoredToken,
} from '@/lib/api';
import type { AuthUser } from '@/types/clinic';

interface AuthContextValue {
    user: AuthUser | null;
    loading: boolean;
    login: (email: string, password: string) => Promise<AuthUser>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<AuthUser | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let active = true;

        async function restoreSession() {
            const token = getStoredToken();
            if (!token) {
                if (active) setLoading(false);
                return;
            }

            try {
                const res = await api.auth.me();
                if (active) {
                    setUser(res.user);
                }
            } catch {
                clearStoredToken();
                if (active) {
                    setUser(null);
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        restoreSession();

        return () => {
            active = false;
        };
    }, []);

    const login = useCallback(async (email: string, password: string) => {
        const res = await api.auth.login(email, password);
        setStoredToken(res.accessToken);
        setUser(res.user);
        return res.user;
    }, []);

    const logout = useCallback(() => {
        clearStoredToken();
        setUser(null);
    }, []);

    return (
        <AuthContext.Provider value= {{ user, loading, login, logout }
}>
    { children }
    </AuthContext.Provider>
  );
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) {
        throw new Error('useAuth must be used inside AuthProvider');
    }
    return ctx;
}
