import React, { useState } from 'react';
import { BookOpenCheck, Brain, CalendarClock, FileSearch, ShieldCheck } from 'lucide-react';
import { api, setStoredToken } from '../api';

export default function AuthPage({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', university: '', major: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const data = await api(endpoint, { method: 'POST', body: JSON.stringify(form) });
      setStoredToken(data.token);
      onAuth(data.user, data.ai_status);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-screen">
      <section className="auth-hero">
        <div>
          <div className="row" style={{ gap: 12 }}>
            <div className="brand-mark" style={{ background: '#14b8a6', color: '#062522' }}>EC</div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 18 }}>Exam Companion</div>
              <div style={{ fontSize: 12, color: '#9cd0c7' }}>رفيقك الأكاديمي الذكي</div>
            </div>
          </div>
          <h1>استعد لامتحاناتك بذكاء، لا بمجرد حفظ الجداول.</h1>
          <p>
            نظام أكاديمي متكامل يفهم محاضراتك وامتحاناتك السابقة، يكتشف نقاط ضعفك، يشرح لك من الصفر مع مصدر كل معلومة، ويعيد تنظيم خطتك تلقائيًا حتى يوم الامتحان.
          </p>
          <div className="auth-feature-list">
            <div className="auth-feature"><FileSearch size={19} /> تحليل ملفات PDF و PowerPoint و Word والامتحانات السابقة</div>
            <div className="auth-feature"><Brain size={19} /> مدرس ذكي متخصص لكل مادة مرتبط بالذاكرة الأكاديمية</div>
            <div className="auth-feature"><CalendarClock size={19} /> خطة مذاكرة متكيفة ووضع طوارئ واقعي بالساعات</div>
            <div className="auth-feature"><BookOpenCheck size={19} /> محاكي امتحانات ومراجعة متباعدة (SM-2) ودفتر أخطاء</div>
            <div className="auth-feature"><ShieldCheck size={19} /> حساب مستقل وبيانات محمية لكل طالب</div>
          </div>
        </div>
        <div style={{ fontSize: 13, color: '#9cd0c7' }}>
          واجهة عربية كاملة (RTL) مع دعم اللغة الإنجليزية والمصطلحات الأكاديمية.
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-box">
          <div style={{ marginBottom: 22 }}>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>
              {mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب طالب جديد'}
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--text-secondary)' }}>
              {mode === 'login' ? 'أهلاً بعودتك إلى مساحتك الأكاديمية.' : 'ابدأ رحلتك نحو استعداد أكاديمي منظم ودقيق.'}
            </p>
          </div>

          {error && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{error}</div>}

          <form onSubmit={handleSubmit} className="stack">
            {mode === 'register' && (
              <div className="form-group">
                <label className="form-label">الاسم الكامل</label>
                <input
                  className="input"
                  required
                  placeholder="مثال: أحمد محمد"
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                />
              </div>
            )}
            <div className="form-group">
              <label className="form-label">البريد الإلكتروني</label>
              <input
                className="input"
                type="email"
                required
                dir="ltr"
                placeholder="student@university.edu"
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">كلمة المرور</label>
              <input
                className="input"
                type="password"
                required
                minLength={6}
                placeholder="••••••••"
                value={form.password}
                onChange={e => setForm({ ...form, password: e.target.value })}
              />
            </div>
            {mode === 'register' && (
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="form-group">
                  <label className="form-label">الجامعة (اختياري)</label>
                  <input className="input" value={form.university} onChange={e => setForm({ ...form, university: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">التخصص (اختياري)</label>
                  <input className="input" value={form.major} onChange={e => setForm({ ...form, major: e.target.value })} />
                </div>
              </div>
            )}
            <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: '100%', padding: '11px' }}>
              {loading ? 'جاري التحقق...' : mode === 'login' ? 'دخول إلى Exam Companion' : 'إنشاء الحساب والبدء'}
            </button>
          </form>

          <div style={{ marginTop: 18, textAlign: 'center', fontSize: 14, color: 'var(--text-secondary)' }}>
            {mode === 'login' ? 'ليس لديك حساب؟ ' : 'لديك حساب بالفعل؟ '}
            <button
              type="button"
              className="btn-ghost"
              style={{ border: 'none', background: 'none', color: 'var(--primary)', fontWeight: 700, cursor: 'pointer', padding: 0 }}
              onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}
            >
              {mode === 'login' ? 'أنشئ حسابًا جديدًا' : 'سجّل الدخول'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
