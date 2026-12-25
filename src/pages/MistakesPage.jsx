import React, { useEffect, useState } from 'react';
import { BookX, Plus, CheckCircle2, RotateCcw, Trash2 } from 'lucide-react';
import { api } from '../api';

export default function MistakesPage() {
  const [mistakes, setMistakes] = useState([]);
  const [courses, setCourses] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ course_id: '', question: '', student_answer: '', correct_answer: '', reason: '', prevention_tip: '' });

  async function load() {
    const [m, c] = await Promise.all([api('/mistakes'), api('/courses')]);
    setMistakes(m.mistakes);
    setCourses(c.courses);
    if (!form.course_id && c.courses.length > 0) setForm(prev => ({ ...prev, course_id: c.courses[0].id }));
  }

  useEffect(() => { load(); }, []);

  async function retest(id, mastered) {
    await api(`/mistakes/${id}/retest`, { method: 'POST', body: JSON.stringify({ mastered }) });
    load();
  }

  async function addMistake(e) {
    e.preventDefault();
    await api('/mistakes', { method: 'POST', body: JSON.stringify(form) });
    setShowAdd(false);
    setForm(prev => ({ ...prev, question: '', student_answer: '', correct_answer: '', reason: '', prevention_tip: '' }));
    load();
  }

  async function remove(id) {
    await api(`/mistakes/${id}`, { method: 'DELETE' });
    load();
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>دفتر الأخطاء (Mistake Notebook)</h1>
          <p>يسجل الأسئلة التي أخطأت فيها وسبب الخطأ وكيف تتجنبه مستقبلًا مع إعادة الاختبار.</p>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => setShowAdd(true)}><Plus size={15} /> تسجيل خطأ يدويًا</button>
      </div>

      {mistakes.length === 0 ? (
        <div className="card empty-state">
          <BookX size={38} />
          <h3>دفتر الأخطاء فارغ حاليًا</h3>
          <p>تُضاف الأخطاء تلقائيًا بعد تصحيح الامتحانات في محاكي الامتحانات، أو يمكنك إضافتها يدويًا.</p>
        </div>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          {mistakes.map(m => (
            <div key={m.id} className="card">
              <div className="row-between" style={{ marginBottom: 8 }}>
                <div className="row">
                  <span className="badge badge-neutral">{m.course_name}</span>
                  <span className={`badge ${m.status === 'resolved' ? 'badge-success' : 'badge-danger'}`}>
                    {m.status === 'resolved' ? 'تم إتقانه' : 'يحتاج مراجعة'}
                  </span>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => remove(m.id)}><Trash2 size={15} /></button>
              </div>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 8 }}>{m.question}</div>
              <div className="grid-2" style={{ gap: 10, fontSize: 13 }}>
                <div style={{ padding: 10, borderRadius: 8, background: 'var(--danger-soft)', color: 'var(--danger)' }}>
                  <strong>إجابتك:</strong> {m.student_answer || '—'}
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: 'var(--success-soft)', color: 'var(--success)' }}>
                  <strong>الإجابة الصحيحة:</strong> {m.correct_answer}
                </div>
              </div>
              {(m.reason || m.prevention_tip) && (
                <div style={{ marginTop: 10, fontSize: 13, color: 'var(--text-secondary)' }}>
                  {m.reason && <div><strong>سبب الخطأ:</strong> {m.reason}</div>}
                  {m.prevention_tip && <div><strong>كيف تتجنبه:</strong> {m.prevention_tip}</div>}
                </div>
              )}
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn btn-primary btn-sm" onClick={() => retest(m.id, true)}><CheckCircle2 size={14} /> أتقنته الآن</button>
                <button className="btn btn-secondary btn-sm" onClick={() => retest(m.id, false)}><RotateCcw size={14} /> أحتاج إعادة المحاولة</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>تسجيل خطأ جديد</h2>
            <form onSubmit={addMistake} className="stack">
              <div className="form-group">
                <label className="form-label">المادة</label>
                <select className="select" value={form.course_id} onChange={e => setForm({ ...form, course_id: Number(e.target.value) })}>
                  {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">السؤال</label>
                <textarea className="textarea" required value={form.question} onChange={e => setForm({ ...form, question: e.target.value })} />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">إجابتك</label>
                  <input className="input" value={form.student_answer} onChange={e => setForm({ ...form, student_answer: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">الإجابة الصحيحة</label>
                  <input className="input" required value={form.correct_answer} onChange={e => setForm({ ...form, correct_answer: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">سبب الخطأ / ملاحظة للتجنب</label>
                <input className="input" value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} />
              </div>
              <div className="row">
                <button type="submit" className="btn btn-primary">حفظ في الدفتر</button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
