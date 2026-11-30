import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { storage } from '../services/storage';

// Auth types
interface UserProfile {
  id: string;
  name: string;
  email: string;
  classGrade?: string;
  goals?: string;
  examDate?: string;
  dailyStudyTime?: number;
  areasOfNeed?: string;
  createdAt: string;
  updatedAt: string;
}

interface AuthUser {
  id: string;
  email: string;
  name: string;
  profile: UserProfile;
  isDemo: boolean;
  createdAt: string;
}

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, profile: Partial<UserProfile>) => Promise<void>;
  logout: () => void;
  loginAsDemo: (demoType: 'biology' | 'chemistry' | 'cs') => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [demoType, setDemoType] = useState<'biology' | 'chemistry' | 'cs' | null>(null);

  // Check for existing session
  useEffect(() => {
    const checkSession = () => {
      const savedUser = localStorage.getItem('studyos_user');
      if (savedUser) {
        try {
          const user: AuthUser = JSON.parse(savedUser);
          // Verify user data exists
          if (user.id && user.email) {
            setUser(user);
          } else {
            localStorage.removeItem('studyos_user');
          }
        } catch {
          localStorage.removeItem('studyos_user');
        }
      }
      setIsLoading(false);
    };
    checkSession();
  }, []);

  const login = async (email: string, password: string) => {
    setIsLoading(true);
    // Simulate auth - in production, this would call a real auth API
    // For now, we'll validate credentials and create a user
    const users = JSON.parse(localStorage.getItem('studyos_users') || '{}');
    const userKey = email.toLowerCase();
    
    if (users[userKey] && users[userKey].password === password) {
      const userData = users[userKey];
      const newUser: AuthUser = {
        id: userData.id || Date.now().toString(),
        email: userData.email,
        name: userData.name,
        profile: userData.profile || {
          id: userData.id || Date.now().toString(),
          name: userData.name,
          email: userData.email,
          classGrade: userData.classGrade,
          goals: userData.goals,
          examDate: userData.examDate,
          dailyStudyTime: userData.dailyStudyTime,
          areasOfNeed: userData.areasOfNeed,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        isDemo: userData.isDemo || false,
        createdAt: new Date().toISOString(),
      };
      localStorage.setItem('studyos_user', JSON.stringify(newUser));
      setUser(newUser);
    } else {
      throw new Error('Invalid email or password');
    }
    setIsLoading(false);
  };

  const register = async (name: string, email: string, password: string, profile: Partial<UserProfile>) => {
    setIsLoading(true);
    const users = JSON.parse(localStorage.getItem('studyos_users') || '{}');
    const userKey = email.toLowerCase();
    
    // Check if user already exists
    if (users[userKey]) {
      throw new Error('Account already exists with this email');
    }
    
    const newUserId = Date.now().toString();
    const newUserProfile: UserProfile = {
      id: newUserId,
      name: name,
      email: email,
      classGrade: profile.classGrade,
      goals: profile.goals,
      examDate: profile.examDate,
      dailyStudyTime: profile.dailyStudyTime,
      areasOfNeed: profile.areasOfNeed,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    
    const newUserData = {
      id: newUserId,
      name: name,
      email: email,
      password: password, // In production, hash this!
      profile: newUserProfile,
      isDemo: false,
    };
    
    users[userKey] = newUserData;
    localStorage.setItem('studyos_users', JSON.stringify(users));
    
    const newUser: AuthUser = {
      id: newUserId,
      email: email,
      name: name,
      profile: newUserProfile,
      isDemo: false,
      createdAt: new Date().toISOString(),
    };
    
    localStorage.setItem('studyos_user', JSON.stringify(newUser));
    setUser(newUser);
    setIsLoading(false);
  };

  const logout = () => {
    localStorage.removeItem('studyos_user');
    localStorage.removeItem('studyos_users');
    setUser(null);
  };

  const loginAsDemo = (type: 'biology' | 'chemistry' | 'cs') => {
    setIsLoading(true);
    setDemoType(type);
    
    // Create demo user based on type
    const demoUsers: Record<'biology' | 'chemistry' | 'cs', { name: string; email: string; profile: UserProfile }> = {
      biology: {
        name: 'AP Biology Student',
        email: 'bio-student@studyos.edu',
        profile: {
          id: 'demo-bio-1',
          name: 'AP Biology Student',
          email: 'bio-student@studyos.edu',
          classGrade: '11-12',
          goals: 'Score 5 on AP Biology Exam',
          examDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          dailyStudyTime: 90,
          areasOfNeed: 'Photosynthesis, Cellular Respiration, Genetics',
        },
      },
      chemistry: {
        name: 'Chemistry Student',
        email: 'chem-student@studyos.edu',
        profile: {
          id: 'demo-chem-1',
          name: 'Chemistry Student',
          email: 'chem-student@studyos.edu',
          classGrade: '11-12',
          goals: 'Master Organic Chemistry Mechanisms',
          examDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          dailyStudyTime: 120,
          areasOfNeed: 'Organic Chemistry, Equilibrium, Thermodynamics',
        },
      },
      cs: {
        name: 'Computer Science Student',
        email: 'cs-student@studyos.edu',
        profile: {
          id: 'demo-cs-1',
          name: 'Computer Science Student',
          email: 'cs-student@studyos.edu',
          classGrade: '10-11',
          goals: 'Master Data Structures and Algorithms',
          examDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          dailyStudyTime: 80,
          areasOfNeed: 'Algorithms, Databases, Web Development',
        },
      },
    };
    
    const demo = demoUsers[type];
    const newUserId = Date.now().toString();
    const newUserProfile: UserProfile = {
      id: demo.profile.id,
      name: demo.profile.name,
      email: demo.profile.email,
      classGrade: demo.profile.classGrade,
      goals: demo.profile.goals,
      examDate: demo.profile.examDate,
      dailyStudyTime: demo.profile.dailyStudyTime,
      areasOfNeed: demo.profile.areasOfNeed,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    
    const newUserData = {
      id: newUserId,
      name: demo.profile.name,
      email: demo.profile.email,
      password: 'demo123', // Demo password
      profile: newUserProfile,
      isDemo: true,
    };
    
    users[demo.profile.email] = newUserData;
    localStorage.setItem('studyos_users', JSON.stringify(users));
    
    const newUser: AuthUser = {
      id: newUserId,
      email: demo.profile.email,
      name: demo.profile.name,
      profile: newUserProfile,
      isDemo: true,
      createdAt: new Date().toISOString(),
    };
    
    localStorage.setItem('studyos_user', JSON.stringify(newUser));
    setUser(newUser);
    setIsLoading(false);
  };

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center">Authenticating...</div>;
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout, loginAsDemo }}>
      {children}
    </AuthContext.Provider>
  );
};
