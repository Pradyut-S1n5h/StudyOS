/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { storage } from './services/storage';
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';
import { DashboardView } from './components/dashboard/DashboardView';
import { LibraryView } from './components/library/LibraryView';
import { PlannerView } from './components/planner/PlannerView';
import { StudyLabView } from './components/studylab/StudyLabView';
import { RevisionView } from './components/revision/RevisionView';
import { AnalyticsView } from './components/analytics/AnalyticsView';
import { StudyTimerModal } from './components/common/StudyTimerModal';
import { AIChatView } from './components/assistant/AIChatView';
import { AISettingsView } from './components/settings/AISettingsView';
import { AuthProvider, useAuth } from './components/auth/AuthContext';
import { Login } from './components/auth/Login';
import { CurriculumPicker, PlatformPortal, PrivacyControls } from './components/portals/PlatformPortal';

export default function App() {
  return <AuthProvider><StudyOSApp /></AuthProvider>;
}

function StudyOSApp() {
  const { user, isLoading, logout } = useAuth();
  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [curriculumOpen, setCurriculumOpen] = useState(false);

  // Navigation payload parameters
  const [navParams, setNavParams] = useState<{
    materialId?: string;
    subTab?: 'notes' | 'explain' | 'ask' | 'quiz';
    concept?: string;
    subjectId?: string;
  }>({});

  // Global Focus Timer state
  const [isTimerModalOpen, setIsTimerModalOpen] = useState(false);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);

  // Background timer ticker
  useEffect(() => {
    let interval: any = null;
    if (isTimerRunning) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isTimerRunning]);

  // Deep navigation handler
  const handleNavigate = (tab: string, params?: any) => {
    setNavParams(params || {});
    setCurrentTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const subjects = storage.getSubjects();

  if (isLoading) {
    return <main className="min-h-screen bg-[#0B0F19] p-8 text-center text-slate-300">Loading your secure StudyOS session…</main>;
  }
  if (!user) return <Login />;
  if (user.role !== 'student' || user.platformAdmin) return <>
    <div className="flex items-center justify-between border-b border-slate-800 bg-[#0B0F19] px-4 py-2 text-sm sm:px-6">
      <span className="text-slate-400">Signed in as {user.name}</span>
      <button type="button" className="rounded border border-slate-700 px-3 py-1 text-slate-300" onClick={() => void logout()}>Sign out</button>
    </div>
    <PlatformPortal user={user} />
  </>;

  return (
    <div className="min-h-screen bg-[#0B0F19] text-slate-100 flex flex-col font-sans selection:bg-cyan-500/20 selection:text-cyan-300">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2 text-sm sm:px-6">
        <span className="text-slate-400">Signed in as {user.name}</span>
        <div className="flex gap-2">
          <button type="button" className="rounded border border-cyan-900 px-3 py-1 text-cyan-300" onClick={() => setCurriculumOpen((open) => !open)}>
            {curriculumOpen ? 'Study workspace' : 'Curriculum'}
          </button>
          <button type="button" className="rounded border border-slate-700 px-3 py-1 text-slate-300" onClick={() => void logout()}>Sign out</button>
        </div>
      </div>
      {/* Top Navbar */}
      <Navbar
        currentTab={currentTab}
        onTabChange={(tab) => handleNavigate(tab)}
        onOpenTimer={() => setIsTimerModalOpen(true)}
        isTimerRunning={isTimerRunning}
        timerSeconds={timerSeconds}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
      />

      <div className="flex-1 flex">
        {/* Left Sidebar */}
        <Sidebar
          currentTab={currentTab}
          onTabChange={(tab) => handleNavigate(tab)}
          mobileMenuOpen={mobileMenuOpen}
          setMobileMenuOpen={setMobileMenuOpen}
        />

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
          {curriculumOpen ? <CurriculumPicker userId={user.id} /> : <>
          {currentTab === 'dashboard' && (
            <DashboardView
              onNavigate={(tab, params) => handleNavigate(tab, params)}
              onOpenTimer={() => setIsTimerModalOpen(true)}
            />
          )}

          {currentTab === 'library' && (
            <LibraryView
              initialSubjectId={navParams.subjectId}
              onNavigateToStudyLab={(materialId, action) =>
                handleNavigate('studylab', {
                  materialId,
                  subTab: action,
                })
              }
            />
          )}

          {currentTab === 'planner' && <PlannerView />}

          {currentTab === 'studylab' && (
            <StudyLabView
              initialMaterialId={navParams.materialId}
              initialSubTab={navParams.subTab || 'notes'}
              initialConcept={navParams.concept}
            />
          )}

          {currentTab === 'revision' && (
            <RevisionView
              initialConcept={navParams.concept}
              onStartRetest={(concept, subjectId, chapterId) =>
                handleNavigate('studylab', {
                  subTab: 'quiz',
                  concept,
                  materialId: storage.getMaterials().find((material) =>
                    material.subjectId === subjectId && (!chapterId || material.chapterId === chapterId)
                  )?.id || storage.getMaterials().find((material) => material.subjectId === subjectId)?.id,
                })
              }
            />
          )}

          {currentTab === 'analytics' && <AnalyticsView />}

          {currentTab === 'assistant' && <AIChatView onOpenSettings={() => handleNavigate('settings')} />}

          {currentTab === 'settings' && <AISettingsView />}
          </>}
          {!curriculumOpen && <div className="mt-8"><PrivacyControls isStudent /></div>}
        </main>
      </div>

      {/* Focus Timer Modal */}
      <StudyTimerModal
        isOpen={isTimerModalOpen}
        onClose={() => setIsTimerModalOpen(false)}
        isTimerRunning={isTimerRunning}
        setIsTimerRunning={setIsTimerRunning}
        timerSeconds={timerSeconds}
        setTimerSeconds={setTimerSeconds}
        subjects={subjects}
      />
    </div>
  );
}
