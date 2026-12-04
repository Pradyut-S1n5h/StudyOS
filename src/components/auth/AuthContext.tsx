import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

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
  role: 'student' | 'parent' | 'teacher' | 'school_admin';
  isDemo: boolean;
  createdAt: string;
}

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, role: 'student' | 'parent' | 'teacher' | 'school_admin', profile?: any) => Promise<void>;
  logout: () => void;
  selectPortal: (portal: 'student' | 'parent' | 'school') => void;
  loginAsDemo: (demoType: 'biology' | 'chemistry' | 'cs') => Promise<void>;
}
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
// Demo accounts for initial access
const DEMO_ACCOUNTS = {
  biology: {
    email: 'bio-student@studyos.edu',
    password: 'demo123',
    role: 'student' as const,
    name: 'AP Biology Student',
  },
  chemistry: {
    email: 'chem-student@studyos.edu',
    password: 'demo123',
    role: 'student' as const,
    name: 'Chemistry Student',
  },
  cs: {
    email: 'cs-student@studyos.edu',
    password: 'demo123',
    role: 'student' as const,
    name: 'Computer Science Student',
  },
  parent: {
    email: 'parent@studyos.edu',
    password: 'parent123',
// Check for existing session
useEffect(() => {
  const checkSession = () => {
    const savedUser = localStorage.getItem('studyos_user');
    if (savedUser) {
      try {
        const parsedUser: AuthUser = JSON.parse(savedUser);
        if (parsedUser.id && parsedUser.email && parsedUser.role) {
          setUser(parsedUser);
          // Map user role to portal
          const portal = SESSION_ROLE_PORTAL_MAP[parsedUser.role];
          if (portal) {
            setSelectedPortal(portal);
          }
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
    role: 'parent' as const,
    name: 'Parent Account',
  },
  school_admin: {
    email: 'principal@studyos.edu',
    password: 'school123',
    role: 'school_admin' as const,
    name: 'School Principal',
  },
  teacher: {
const login = async (email: string, password: string) => {
    setIsLoading(true);

    // Check demo accounts first
    for (const [role, account] of Object.entries(DEMO_ACCOUNTS)) {
      if (account.email === email && account.password === password) {
        const user: AuthUser = {
          id: 'demo-' + Date.now(),
          email: account.email,
          name: account.name,
          role: account.role,
          isDemo: true,
          createdAt: new Date().toISOString(),
        };

        localStorage.setItem('studyos_user', JSON.stringify(user));
        setUser(user);
        setSelectedPortal(SESSION_ROLE_PORTAL_MAP[account.role]);
        setIsLoading(false);
        return;
      }
    }

    // Check school demo accounts
    for (const [key, account] of Object.entries(SCHOOL_DEMO)) {
      if (account.email === email && account.password === password) {
        const isAdmin = key === 'admin';
        const user: AuthUser = {
          id: 'school-demo-' + Date.now(),
          email: account.email,
          name: isAdmin ? 'Principal' : 'Teacher',
          role: key,
          isDemo: true,
          createdAt: new Date().toISOString(),
        };
const logout = () => {
    localStorage.removeItem('studyos_user');
    localStorage.removeItem('studyos_pending_invitation');
    setUser(null);
    setSelectedPortal('student');
  };

        localStorage.setItem('studyos_user', JSON.stringify(user));
        setUser(user);
        setSelectedPortal(SESSION_ROLE_PORTAL_MAP[key]);
        setIsLoading(false);
        return;
      }
    }

const loginAsDemo = (demoType: 'biology' | 'chemistry' | 'cs') => {
    setIsLoading(true);
    setSelectedPortal('student');

    const demoUsers: Record<'biology' | 'chemistry' | 'cs', { name: string; email: string; role: 'student' }> = {
      biology: {
        name: 'AP Biology Student',
        email: 'bio-student@studyos.edu',
        role: 'student',
      },
      chemistry: {
        name: 'Chemistry Student',
        email: 'chem-student@studyos.edu',
        role: 'student',
      },
      cs: {
        name: 'Computer Science Student',
        email: 'cs-student@studyos.edu',
        role: 'student',
      },
    };

    const demo = demoUsers[demoType];
    const newUserId = Date.now().toString();
    const newUser: AuthUser = {
      id: newUserId,
      email: demo.email,
      name: demo.name,
      role: demo.role,
      isDemo: true,
      createdAt: new Date().toISOString(),
    };

    localStorage.setItem('studyos_user', JSON.stringify(newUser));
    setUser(newUser);
    setIsLoading(false);
  };
    // In production, authenticate with backend
    // const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    // if (data.user) {
    //   const user: AuthUser = {
    //     id: data.user.id,
    //     email: data.user.email,
    //     name: data.user.email,
    //     role: data.user.role || 'student',
    //     isDemo: false,
    //     createdAt: new Date().toISOString(),
    //   };
    //   localStorage.setItem('studyos_user', JSON.stringify(user));
    //   setUser(user);
    //   setSelectedPortal(data.user.role === 'school_admin' ? 'school' : data.user.role);
    // }

    throw new Error('Invalid email or password. Use demo accounts: biology/chemistry/cs (student), parent, school_admin, or teacher');
  };
    email: 'teacher@studyos.edu',
    password: 'teacher123',
    role: 'teacher' as const,
    name: 'Teacher',
  },
};

// Session role mapping - determines which portal to show on login
const SESSION_ROLE_PORTAL_MAP: Record<'student' | 'parent' | 'teacher' | 'school_admin', 'student' | 'parent' | 'school'> = {
  student: 'student',
  parent: 'parent',
  teacher: 'teacher',
  school_admin: 'school',
};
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
// Supabase authentication client - will be initialized with project URL/anon key from env
// In production, add to your Vite config:
// vite.config.ts: defineEnvPlugin(['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'])
// Then use: const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)

// Mock users for fallback when Supabase not configured
const MOCK_USERS: Record<string, { password: string; user: AuthUser }> = {
  'bio-student@studyos.edu': {
    password: 'demo123',
    user: {
      id: 'demo-bio-1',
      email: 'bio-student@studyos.edu',
      name: 'AP Biology Student',
      profile: {
        id: 'demo-bio-1',
        name: 'AP Biology Student',
        email: 'bio-student@studyos.edu',
        classGrade: '11-12',
        goals: 'Score 5 on AP Biology Exam',
        examDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        dailyStudyTime: 90,
        areasOfNeed: 'Photosynthesis, Cellular Respiration, Genetics',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      isDemo: true,
      createdAt: new Date().toISOString(),
    },
  },
  'chem-student@studyos.edu': {
    password: 'demo123',
    user: {
      id: 'demo-chem-1',
      email: 'chem-student@studyos.edu',
      name: 'Chemistry Student',
      profile: {
        id: 'demo-chem-1',
        name: 'Chemistry Student',
        email: 'chem-student@studyos.edu',
        classGrade: '11-12',
        goals: 'Master Organic Chemistry Mechanisms',
        examDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        dailyStudyTime: 120,
        areasOfNeed: 'Organic Chemistry, Equilibrium, Thermodynamics',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      isDemo: true,
      createdAt: new Date().toISOString(),
    },
  },
  'cs-student@studyos.edu': {
    password: 'demo123',
    user: {
      id: 'demo-cs-1',
      email: 'cs-student@studyos.edu',
      name: 'Computer Science Student',
      profile: {
        id: 'demo-cs-1',
        name: 'Computer Science Student',
        email: 'cs-student@studyos.edu',
        classGrade: '10-11',
        goals: 'Master Data Structures and Algorithms',
        examDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        dailyStudyTime: 80,
        areasOfNeed: 'Algorithms, Databases, Web Development',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      isDemo: true,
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
