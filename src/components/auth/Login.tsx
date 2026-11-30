import React, { useState } from 'react';
import { useAuth } from './AuthContext';
import { Button, Input, Label } from '../ui';

export const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const { login, isLoading } = useAuth();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login(email, password);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0B0F19] p-4">
      <div className="w-full max-w-md space-y-6">
        <h2 className="text-2xl font-bold text-white text-center">StudyOS</h2>
        <p className="text-sm text-slate-400 text-center">Sign in to continue studying</p>

        {error && (
          <div className="bg-amber-950/50 border border-amber-800/50 rounded-lg p-4 mb-4">
            <p className="text-amber-300 text-sm">{error}</p>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4" disabled={isLoading}>
          <div>
            <Label htmlFor="email">Email Address</Label>
            <Input
              id="email"
              type={"showPassword" ? "text" : "email"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@school.edu"
              disabled={isLoading}
            />
            {showPassword ? (
              <button
                type="button"
                onClick={() => setShowPassword(false)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-300"
              >
                <span>Hide</span>
              </button>
              ) : (
              <button
                type="button"
                onClick={() => setShowPassword(true)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-300"
              >
                <span>Show</span>
              </button>
            )}
          </div>

          <div>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type={"showPassword" ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              disabled={isLoading}
            />
          </div>

          <div className="flex items-center justify-between">
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium transition-colors disabled:opacity-50"
              disabled={isLoading}
            >
              {isLoading ? 'Signing in...' : 'Sign In'}
            </button>
          </div>

          <div className="text-center text-sm text-slate-400">
            <p>
              Don't have an account?{' '}
              <a href="#" onClick={() => window.location.href = '#register'}
                className="text-cyan-400 hover underline">Register</a>
            </p>
          </div>
        </form>

        <div className="mt-6 text-center text-sm text-slate-400">
          <p>Or continue with a demo account</p>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('loginAsDemo', { detail: 'biology' }))}
            className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors"
          >
            Biology Demo
          </button>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('loginAsDemo', { detail: 'chemistry' }))}
            className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors mt-2"
          >
            Chemistry Demo
          </button>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('loginAsDemo', { detail: 'cs' }))}
            className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors mt-2"
          >
            CS Demo
          </button>
        </div>
      </div>
    </div>
  );
};
