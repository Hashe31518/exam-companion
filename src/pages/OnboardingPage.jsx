import React, { useState } from 'react';
import { BookOpen, Calendar, Clock, Upload, CheckCircle2, ArrowLeft, Trash2 } from 'lucide-react';
import { api } from '../api';

const COLORS = ['#0f766e', '#0369a1', '#b45309', '#15803d', '#be123c', '#334155'];

export default function OnboardingPage({ user, onComplete }) {
  const [step, setStep] = useState(1);
  const [courses, setCourses] = useState([]);
  const [newCourse, setNewCourse] = useState({ name: '', code: '', exam_date: '', difficulty: 3 });
  const [prefs, setPrefs] = useState({
    daily_hours: user?.daily_hours || 4,
    sleep_hours: user?.sleep_hours || 7.5,
    university: user?.university || '',
    major: user?.major || '',
    year: user?.year || ''
  });
  const [uploading, setUploading] = useState(false);
  const [uploadedInfo, setUploadedInfo] = useState([]);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState('');

  async function addCourse() {
    if (!newCourse.name.trim()) return;
    setError('');
    try {
      const color = COLORS[courses.length % COLORS.length];
      const res = await api('/courses', { method: 'POST', body: JSON.stringify({ ...newCourse, color }) });
      setCourses([...courses, res.course]);
      setNewCourse({ name: '', code: '', exam_date: '', difficulty: 3 });
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeCourse(id) {
    await api(`/courses/${id}`, { method: 'DELETE' });
    setCourses(courses.filter(c => c.id !== id));
  }

  async function handleFileUpload(courseId, category, file) {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('doc_category', category);
      const res = await api(`/courses/${courseId}/documents`, { method: 'POST', body: fd });
      setUploadedInfo(prev => [...prev, `${res.document.original_name} (${res.chunks_indexed} مقطع مفهرس)`]);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function finishSetup() {
    setFinishing(true);
    setError('');
    try {
      const res = await api('/onboarding/complete', { method: 'POST', body: JSON.stringify(prefs) });
      onComplete(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setFinishing(false);
    }
  }

  const steps = [
    { n: 1, title: 'المواد الدراسية', icon: BookOpen },
    { n: 2, title: 'مواعيد الامتحانات', icon: Calendar },
    { n: 3, title: 'الوقت المتاح', icon: Clock },
    { n: 4, title: 'رفع الملفات', icon: Upload }
  ];

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div className="card" style={{ width: '100%', maxWidth: 760, padding: 30 }}>
        <div className="row-between" style={{ marginBottom: 20 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>أهلاً {user?.name} 👋 لنُعدّ خطتك الأكاديمية</h1>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 14 }}>أربع خطوات سريعة لينشئ لك Exam Companion استراتيجيتك وخطة مذاكرتك الشخصية.</p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={finishSetup}>تخطي مؤقتًا</button>
        </div>

        <div className="grid-4" style={{ gap: 8, marginBottom: 24 }}>
          {steps.map(s => {
            const Icon = s.icon;
            const active = step === s.n;
            const done = step > s.n;
            return (
              <div key={s.n} style={{
                padding: '10px 12px', borderRadius: 10, border: `1px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
                background: active ? 'var(--primary-soft)' : done ? 'var(--success-soft)' : 'var(--bg-subtle)',
                display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700,
                color: active ? 'var(--primary)' : done ? 'var(--success)' : 'var(--text-secondary)'
              }}>
                {done ? <CheckCircle2 size={16} /> : <Icon size={16} />}
                {s.n}. {s.title}
              </div>
            );
          })}
        </div>

        {error && <div className="alert alert-danger" style={{ marginBottom: 14 }}>{error}</div>}

        {step === 1 && (
          <div className="stack">
            <div className="grid-3" style={{ gap: 10 }}>
              <div className="form-group">
                <label className="form-label">اسم المادة</label>
                <input className="input" placeholder="مثال: هياكل البيانات" value={newCourse.name} onChange={e => setNewCourse({ ...newCourse, name: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">كود المادة (اختياري)</label>
                <input className="input" dir="ltr" placeholder="CS201" value={newCourse.code} onChange={e => setNewCourse({ ...newCourse, code: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">الصعوبة (1-5)</label>
                <select className="select" value={newCourse.difficulty} onChange={e => setNewCourse({ ...newCourse, difficulty: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} / 5</option>)}
                </select>
              </div>
            </div>
            <div>
              <button type="button" className="btn btn-secondary" onClick={addCourse}>+ إضافة المادة</button>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              {courses.map(c => (
                <div key={c.id} className="list-item">
                  <div className="row">
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: c.color }} />
                    <strong>{c.name}</strong>
                    {c.code && <span className="badge badge-neutral" dir="ltr">{c.code}</span>}
                    <span className="badge badge-info">صعوبة {c.difficulty}/5</span>
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => removeCourse(c.id)}><Trash2 size={15} /></button>
                </div>
              ))}
              {courses.length === 0 && <div className="alert alert-info">أضف مادة واحدة على الأقل أو يمكنك إضافتها لاحقًا من صفحة المواد.</div>}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="stack">
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>حدد مواعيد الامتحانات ليحسب النظام الأولويات والعد التنازلي لكل مادة:</p>
            {courses.length === 0 ? (
              <div className="alert alert-warning">لم تضف مواد بعد. ارجع للخطوة السابقة لإضافة مادة.</div>
            ) : (
              courses.map(c => (
                <div key={c.id} className="list-item">
                  <strong>{c.name}</strong>
                  <input
                    type="date"
                    className="input"
                    style={{ maxWidth: 200 }}
                    value={c.exam_date || ''}
                    onChange={async e => {
                      const val = e.target.value;
                      await api(`/courses/${c.id}`, { method: 'PUT', body: JSON.stringify({ exam_date: val }) });
                      setCourses(courses.map(x => x.id === c.id ? { ...x, exam_date: val } : x));
                    }}
                  />
                </div>
              ))
            )}
          </div>
        )}

        {step === 3 && (
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">ساعات المذاكرة المتاحة يوميًا</label>
              <input className="input" type="number" min="1" max="14" step="0.5" value={prefs.daily_hours} onChange={e => setPrefs({ ...prefs, daily_hours: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">ساعات النوم المفضلة يوميًا</label>
              <input className="input" type="number" min="4" max="12" step="0.5" value={prefs.sleep_hours} onChange={e => setPrefs({ ...prefs, sleep_hours: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">الجامعة</label>
              <input className="input" value={prefs.university} onChange={e => setPrefs({ ...prefs, university: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">التخصص / الفرقة</label>
              <input className="input" value={prefs.major} onChange={e => setPrefs({ ...prefs, major: e.target.value })} />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="stack">
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>ارفع محاضراتك أو امتحانات السنوات السابقة (PDF, PPTX, DOCX, TXT, صور). سيحللها النظام فورًا ويفهرسها للمدرس الذكي.</p>
            {courses.map(c => (
              <div key={c.id} className="list-item" style={{ flexWrap: 'wrap' }}>
                <strong>{c.name}</strong>
                <div className="row">
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    {uploading ? 'جاري التحليل...' : 'رفع محاضرة'}
                    <input type="file" hidden accept=".pdf,.pptx,.docx,.txt,.md,.png,.jpg,.jpeg" onChange={e => handleFileUpload(c.id, 'lecture', e.target.files[0])} />
                  </label>
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    رفع امتحان سابق
                    <input type="file" hidden accept=".pdf,.pptx,.docx,.txt,.md,.png,.jpg,.jpeg" onChange={e => handleFileUpload(c.id, 'past_exam', e.target.files[0])} />
                  </label>
                </div>
              </div>
            ))}
            {uploadedInfo.length > 0 && (
              <div className="alert alert-success" style={{ flexDirection: 'column', gap: 4 }}>
                <strong>تم تحليل الملفات بنجاح:</strong>
                {uploadedInfo.map((info, i) => <div key={i}>• {info}</div>)}
              </div>
            )}
          </div>
        )}

        <div className="row-between" style={{ marginTop: 28, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
          <button className="btn btn-secondary" disabled={step === 1} onClick={() => setStep(step - 1)}>السابق</button>
          {step < 4 ? (
            <button className="btn btn-primary" onClick={() => setStep(step + 1)}>
              التالي <ArrowLeft size={16} />
            </button>
          ) : (
            <button className="btn btn-primary" disabled={finishing} onClick={finishSetup}>
              {finishing ? 'جاري بناء الخطة...' : 'إنشاء الاستراتيجية وخطة المذاكرة'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
