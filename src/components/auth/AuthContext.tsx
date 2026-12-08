import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { platformRequest } from '../../services/api';
import { storage } from '../../services/storage';

export type UserRole = 'student' | 'parent' | 'teacher' | 'school_admin' | 'school_owner';
export type Portal = 'student' | 'parent' | 'school';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  platformAdmin?: boolean;
}

interface StudentRegistration {
  type: 'student';
  name: string;
  email: string;
  password: string;
  ageBand: 'under_13' | '13_15' | '16_17' | '18_plus';
  guardianEmail?: string;
}

interface ParentRegistration {
  type: 'parent';
  name: string;
  email: string;
  password: string;
}

interface SchoolRegistration {
  type: 'school';
  schoolName: string;
  countryCode: string;
  address: string;
  institutionalEmail: string;
  adminName: string;
  adminEmail: string;
  password: string;
  boardId: string;
  website?: string;
  registrationDetails?: string;
}

type Registration = StudentRegistration | ParentRegistration | SchoolRegistration;

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (registration: Registration) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void platformRequest<{ user: AuthUser; platformAdmin: boolean }>('/api/auth/me')
      .then(({ user: currentUser, platformAdmin }) => {
        if (active) {
          currentUser.platformAdmin = platformAdmin;
          storage.setCurrentUserId(currentUser.id);
          setUser(currentUser);
        }
      })
      .catch(() => {
        if (active) {
          storage.setCurrentUserId(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const result = await platformRequest<{ user: AuthUser; platformAdmin: boolean }>('/api/auth/login', 'POST', { email, password });
      result.user.platformAdmin = result.platformAdmin;
      storage.setCurrentUserId(result.user.id);
      setUser(result.user);
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (registration: Registration) => {
    const endpoint = registration.type === 'school'
      ? '/api/auth/register/school'
      : `/api/auth/register/${registration.type}`;
    const { type: _type, ...body } = registration;
    await platformRequest(endpoint, 'POST', body);
  };

  const logout = async () => {
    try {
      await platformRequest('/api/auth/logout', 'POST', {});
    } finally {
      storage.setCurrentUserId(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
