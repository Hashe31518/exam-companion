import React, { useEffect, useState } from 'react';
import { Timer, StickyNote, Sigma, Plus, Trash2, Play, Pause, RotateCcw, CalendarClock } from 'lucide-react';
import { api } from '../api';

export default function ToolsPage() {
  const [tab, setTab] = useState('pomodoro');
  const [courses, setCourses] = useState([]);
  const [notes, setNotes] = useState([]);
  const [formulas, setFormulas] = useState([]);
  const [noteForm, setNoteForm] = useState({ title: '', content: '', course_id: '' });
  const [formulaForm, setFormulaForm] = useState({ title: '', expression: '', explanation: '', course_id: '' });

  // Pomodoro
  const [workMins, setWorkMins] = useState(25);
  const [secsLeft, setSecsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  async function load() {
    const [c, n, f] = await Promise.all([api('/courses'), api('/notes'), api('/formulas')]);
    setCourses(c.courses);
    setNotes(n.notes);
    setFormulas(f.formulas);
    if (!noteForm.course_id && c.courses.length > 0) {
      setNoteForm(p => ({ ...p, course_id: c.courses[0].id }));
      setFormulaForm(p => ({ ...p, course_id: c.courses[0].id }));
    }
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecsLeft(s => {
        if (s <= 1) {
          setRunning(false);
          api('/sessions', { method: 'POST', body: JSON.stringify({ duration_minutes: workMins, focus_mode: 1, notes: 'جلسة بومودورو' }) });
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, workMins]);

  async function addNote(e) {
    e.preventDefault();
    await api('/notes', { method: 'POST', body: JSON.stringify(noteForm) });
    setNoteForm(p => ({ ...p, title: '', content: '' }));
    load();
  }

  async function addFormula(e) {
    e.preventDefault();
    await api('/formulas', { method: 'POST', body: JSON.stringify(formulaForm) });
    setFormulaForm(p => ({ ...p, title: '', expression: '', explanation: '' }));
    load();
  }

  const mm = String(Math.floor(secsLeft / 60)).padStart(2, '0');
  const ss = String(secsLeft % 60).padStart(2, '0');

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>أدوات المذاكرة</h1>
          <p>مؤقت بومودورو ووضع التركيز، ملاحظات سريعة، بنك القوانين، وعدّاد الامتحانات.</p>
        </div>
      </div>

      <div className="tabs">
        <button className={`tab-btn ${tab === 'pomodoro' ? 'active' : ''}`} onClick={() => setTab('pomodoro')}><Timer size={15} /> مؤقت التركيز</button>
        <button className={`tab-btn ${tab === 'notes' ? 'active' : ''}`} onClick={() => setTab('notes')}><StickyNote size={15} /> الملاحظات السريعة ({notes.length})</button>
        <button className={`tab-btn ${tab === 'formulas' ? 'active' : ''}`} onClick={() => setTab('formulas')}><Sigma size={15} /> بنك القوانين ({formulas.length})</button>
        <button className={`tab-btn ${tab === 'countdown' ? 'active' : ''}`} onClick={() => setTab('countdown')}><CalendarClock size={15} /> عدّاد الامتحانات</button>
      </div>

      {tab === 'pomodoro' && (
        <div className="card" style={{ textAlign: 'center', padding: 36 }}>
          <div className="row" style={{ justifyContent: 'center', marginBottom: 16 }}>
            {[25, 45, 60].map(m => (
              <button key={m} className={`btn btn-sm ${workMins === m ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setWorkMins(m); setSecsLeft(m * 60); setRunning(false); }}>
                {m} دقيقة
              </button>
            ))}
          </div>
          <div style={{ fontSize: 64, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }} dir="ltr">{mm}:{ss}</div>
          <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
            <button className="btn btn-primary" onClick={() => setRunning(!running)}>
              {running ? <><Pause size={17} /> إيقاف مؤقت</> : <><Play size={17} /> ابدأ التركيز</>}
            </button>
            <button className="btn btn-secondary" onClick={() => { setRunning(false); setSecsLeft(workMins * 60); }}>
              <RotateCcw size={17} /> إعادة الضبط
            </button>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 14 }}>تُسجل الجلسة المكتملة تلقائيًا في إحصائيات المذاكرة.</p>
        </div>
      )}

      {tab === 'notes' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <div className="card">
            <h2 className="card-title" style={{ marginBottom: 12 }}>ملاحظة جديدة</h2>
            <form onSubmit={addNote} className="stack">
              <select className="select" value={noteForm.course_id} onChange={e => setNoteForm({ ...noteForm, course_id: e.target.value })}>
                <option value="">عامة</option>
                {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input className="input" required placeholder="عنوان الملاحظة" value={noteForm.title} onChange={e => setNoteForm({ ...noteForm, title: e.target.value })} />
              <textarea className="textarea" required placeholder="اكتب ملاحظتك أو ملخصك السريع..." value={noteForm.content} onChange={e => setNoteForm({ ...noteForm, content: e.target.value })} />
              <button type="submit" className="btn btn-primary"><Plus size={15} /> حفظ الملاحظة</button>
            </form>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {notes.map(n => (
              <div key={n.id} className="card">
                <div className="row-between">
                  <strong>{n.title}</strong>
                  <button className="btn btn-ghost btn-sm" onClick={async () => { await api(`/notes/${n.id}`, { method: 'DELETE' }); load(); }}><Trash2 size={14} /></button>
                </div>
                <div style={{ fontSize: 13.5, marginTop: 6, whiteSpace: 'pre-wrap' }}>{n.content}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'formulas' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <div className="card">
            <h2 className="card-title" style={{ marginBottom: 12 }}>إضافة قانون / معادلة</h2>
            <form onSubmit={addFormula} className="stack">
              <select className="select" value={formulaForm.course_id} onChange={e => setFormulaForm({ ...formulaForm, course_id: e.target.value })}>
                {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input className="input" placeholder="اسم القانون" value={formulaForm.title} onChange={e => setFormulaForm({ ...formulaForm, title: e.target.value })} />
              <input className="input" dir="ltr" required placeholder="F = m * a" value={formulaForm.expression} onChange={e => setFormulaForm({ ...formulaForm, expression: e.target.value })} />
              <input className="input" placeholder="شرح مختصر لاستخدام القانون" value={formulaForm.explanation} onChange={e => setFormulaForm({ ...formulaForm, explanation: e.target.value })} />
              <button type="submit" className="btn btn-primary"><Plus size={15} /> إضافة لبنك القوانين</button>
            </form>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {formulas.map(f => (
              <div key={f.id} className="card">
                <div className="row-between">
                  <strong>{f.title}</strong>
                  <button className="btn btn-ghost btn-sm" onClick={async () => { await api(`/formulas/${f.id}`, { method: 'DELETE' }); load(); }}><Trash2 size={14} /></button>
                </div>
                <code dir="ltr" style={{ display: 'block', background: 'var(--bg-subtle)', padding: '8px 10px', borderRadius: 6, marginTop: 8 }}>{f.expression}</code>
                {f.explanation && <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 6 }}>{f.explanation}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'countdown' && (
        <div className="grid-3">
          {courses.filter(c => c.exam_date).map(c => (
            <div key={c.id} className="card" style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{c.exam_date}</div>
              <h3 style={{ margin: '8px 0' }}>{c.name}</h3>
              <div style={{ fontSize: 40, fontWeight: 800, color: c.days_left <= 3 ? 'var(--danger)' : 'var(--primary)' }}>
                {c.days_left}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>يوم متبقي</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
