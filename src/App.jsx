import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, BookOpen, Brain, FileSearch, Compass, CalendarDays,
  SunMedium, BrainCircuit, ClipboardCheck, Layers, BookX, Siren,
  Wrench, BarChart3, Settings, LogOut, Moon, Sun, Globe, Menu, X
} from 'lucide-react';
import { api, setStoredToken } from './api';
import { NAV_LABELS, label } from './i18n';

import AuthPage from './pages/AuthPage';
import OnboardingPage from './pages/OnboardingPage';
import DashboardPage from './pages/DashboardPage';
import CoursesPage from './pages/CoursesPage';
import TutorPage from './pages/TutorPage';
import ProfessorAnalysisPage from './pages/ProfessorAnalysisPage';
import StrategyPage from './pages/StrategyPage';
import StudyPlanPage from './pages/StudyPlanPage';
import DailyCompanionPage from './pages/DailyCompanionPage';
import MemoryPage from './pages/MemoryPage';
import ExamSimulatorPage from './pages/ExamSimulatorPage';
import RevisionPage from './pages/RevisionPage';
import MistakesPage from './pages/MistakesPage';
import EmergencyPage from './pages/EmergencyPage';
import ToolsPage from './pages/ToolsPage';
import AnalyticsPage from './pages/AnalyticsPage';
import SettingsPage from './pages/SettingsPage';

const NAV_GROUPS = [
  {
    titleAr: 'الأساسية',
    titleEn: 'Core',
    items: [
      { id: 'dashboard', icon: LayoutDashboard },
      { id: 'courses', icon: BookOpen },
      { id: 'tutor', icon: Brain },
      { id: 'professor', icon: FileSearch }
    ]
  },
  {
    titleAr: 'التخطيط والمتابعة',
    titleEn: 'Planning',
    items: [
      { id: 'strategy', icon: Compass },
      { id: 'plan', icon: CalendarDays },
      { id: 'daily', icon: SunMedium },
      { id: 'emergency', icon: Siren, danger: true }
    ]
  },
  {
    titleAr: 'الفهم والتدريب',
    titleEn: 'Mastery & Exams',
    items: [
      { id: 'memory', icon: BrainCircuit },
      { id: 'exams', icon: ClipboardCheck },
      { id: 'revision', icon: Layers },
      { id: 'mistakes', icon: BookX }
    ]
  },
  {
    titleAr: 'الأدوات والتحليلات',
    titleEn: 'Tools & Insights',
    items: [
      { id: 'tools', icon: Wrench },
      { id: 'analytics', icon: BarChart3 },
      { id: 'settings', icon: Settings }
    ]
  }
];

export default function App() {
  const [user, setUser] = useState(null);
  const [aiStatus, setAiStatus] = useState({ configured: false });
  const [checking, setChecking] = useState(true);
  const [page, setPage] = useState('dashboard');
  const [selectedCourseId, setSelectedCourseId] = useState(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  const [theme, setTheme] = useState(() => localStorage.getItem('ec_theme') || 'light');
  const [lang, setLang] = useState(() => localStorage.getItem('ec_lang') || 'ar');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ec_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang);
    document.documentElement.setAttribute('dir', lang === 'en' ? 'ltr' : 'rtl');
    localStorage.setItem('ec_lang', lang);
  }, [lang]);

  useEffect(() => {
    api('/auth/me')
      .then(res => {
        setUser(res.user);
        setAiStatus(res.ai_status || { configured: false });
        if (res.user?.preferred_lang) setLang(res.user.preferred_lang);
        if (res.user?.theme) setTheme(res.user.theme);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setChecking(false));
  }, []);

  async function handleLogout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setStoredToken('');
    setUser(null);
    setPage('dashboard');
  }

  function navigate(target) {
    setPage(target);
    setMobileMenu(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (checking) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-secondary)' }}>
        جاري تحميل Exam Companion...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage onAuth={(u, ai) => { setUser(u); setAiStatus(ai || { configured: false }); }} />
    );
  }

  if (!user.onboarding_completed) {
    return (
      <OnboardingPage user={user} onComplete={(updated) => { setUser(updated); setPage('dashboard'); }} />
    );
  }

  const pageContent = (() => {
    switch (page) {
      case 'dashboard': return <DashboardPage onNavigate={navigate} onSelectCourse={setSelectedCourseId} />;
      case 'courses': return <CoursesPage selectedCourseId={selectedCourseId} onSelectCourse={setSelectedCourseId} onNavigate={navigate} />;
      case 'tutor': return <TutorPage selectedCourseId={selectedCourseId} onSelectCourse={setSelectedCourseId} />;
      case 'professor': return <ProfessorAnalysisPage selectedCourseId={selectedCourseId} onSelectCourse={setSelectedCourseId} />;
      case 'strategy': return <StrategyPage onNavigate={navigate} />;
      case 'plan': return <StudyPlanPage />;
      case 'daily': return <DailyCompanionPage onNavigate={navigate} />;
      case 'memory': return <MemoryPage />;
      case 'exams': return <ExamSimulatorPage onNavigate={navigate} />;
      case 'revision': return <RevisionPage />;
      case 'mistakes': return <MistakesPage />;
      case 'emergency': return <EmergencyPage onNavigate={navigate} />;
      case 'tools': return <ToolsPage />;
      case 'analytics': return <AnalyticsPage />;
      case 'settings': return (
        <SettingsPage
          user={user}
          aiStatus={aiStatus}
          onUserUpdated={(u, ai) => { setUser(u); setAiStatus(ai); }}
          lang={lang}
          onLangChange={setLang}
          theme={theme}
          onThemeChange={setTheme}
        />
      );
      default: return <DashboardPage onNavigate={navigate} onSelectCourse={setSelectedCourseId} />;
    }
  })();

  return (
    <div className="app-shell">
      <div className={`sidebar-backdrop ${mobileMenu ? 'open' : ''}`} onClick={() => setMobileMenu(false)} />
      <aside className={`sidebar ${mobileMenu ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">EC</div>
          <div>
            <div className="brand-title">Exam Companion</div>
            <div className="brand-sub">{lang === 'ar' ? 'رفيقك الأكاديمي الذكي' : 'Smart Academic Companion'}</div>
          </div>
          <button className="btn btn-ghost btn-icon mobile-menu-btn" style={{ marginInlineStart: 'auto' }} onClick={() => setMobileMenu(false)}>
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAV_GROUPS.map(group => (
            <div key={group.titleAr}>
              <div className="nav-group-label">{lang === 'en' ? group.titleEn : group.titleAr}</div>
              {group.items.map(item => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    className={`nav-item ${page === item.id ? 'active' : ''} ${item.danger ? 'danger-item' : ''}`}
                    onClick={() => navigate(item.id)}
                  >
                    <Icon size={18} />
                    <span>{label(NAV_LABELS[item.id], lang)}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontSize: 13, fontWeight: 700, paddingInline: 6 }}>{user.name}</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', paddingInline: 6, marginBottom: 8 }}>{user.email}</div>
          <button className="nav-item" onClick={handleLogout}>
            <LogOut size={17} />
            <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="btn btn-ghost btn-icon mobile-menu-btn" onClick={() => setMobileMenu(true)}>
              <Menu size={20} />
            </button>
            <div className="page-title-bar">{label(NAV_LABELS[page], lang)}</div>
          </div>
          <div className="topbar-right">
            <span className={`badge ${aiStatus?.configured ? 'badge-success' : 'badge-warning'}`} style={{ cursor: 'pointer' }} onClick={() => navigate('settings')}>
              {aiStatus?.configured ? (lang === 'ar' ? 'AI متصل' : 'AI Ready') : (lang === 'ar' ? 'إعداد AI' : 'Setup AI')}
            </span>
            <button className="btn btn-ghost btn-icon" title="تبديل اللغة" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
              <Globe size={18} />
            </button>
            <button className="btn btn-ghost btn-icon" title="تبديل المظهر" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
          </div>
        </header>

        <main className="page-content">
          {pageContent}
        </main>
      </div>
    </div>
  );
}
