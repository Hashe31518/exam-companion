import React, { useEffect, useState } from 'react';
import { Layers, Plus, Trash2, RotateCw } from 'lucide-react';
import { api } from '../api';

export default function RevisionPage() {
  const [cards, setCards] = useState([]);
  const [courses, setCourses] = useState([]);
  const [dueOnly, setDueOnly] = useState(true);
  const [studyIndex, setStudyIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ course_id: '', front: '', back: '', card_type: 'definition' });

  async function load() {
    const [f, c] = await Promise.all([api(`/flashcards${dueOnly ? '?due=1' : ''}`), api('/courses')]);
    setCards(f.flashcards);
    setCourses(c.courses);
    setStudyIndex(0);
    setFlipped(false);
    if (!form.course_id && c.courses.length > 0) setForm(prev => ({ ...prev, course_id: c.courses[0].id }));
  }

  useEffect(() => { load(); }, [dueOnly]);

  async function rateCard(rating) {
    const card = cards[studyIndex];
    if (!card) return;
    await api(`/flashcards/${card.id}/review`, { method: 'POST', body: JSON.stringify({ rating }) });
    load();
  }

  async function createCard(e) {
    e.preventDefault();
    await api('/flashcards', { method: 'POST', body: JSON.stringify(form) });
    setShowAdd(false);
    setForm(prev => ({ ...prev, front: '', back: '' }));
    load();
  }

  async function removeCard(id) {
    await api(`/flashcards/${id}`, { method: 'DELETE' });
    load();
  }

  const current = cards[studyIndex];

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>المراجعة الذكية (SM-2)</h1>
          <p>نظام مراجعة متباعدة يحدد تلقائيًا ماذا تراجع ومتى لتثبيت التعريفات والقوانين والمفاهيم.</p>
        </div>
        <div className="row">
          <button className={`btn btn-sm ${dueOnly ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setDueOnly(true)}>المستحقة اليوم</button>
          <button className={`btn btn-sm ${!dueOnly ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setDueOnly(false)}>كل البطاقات</button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowAdd(true)}><Plus size={15} /> بطاقة جديدة</button>
        </div>
      </div>

      {current ? (
        <div className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <span className="badge badge-primary">{current.course_name}</span>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>بطاقة {studyIndex + 1} من {cards.length}</span>
          </div>
          <div className="flashcard-stage" onClick={() => setFlipped(!flipped)}>
            <span className="badge badge-neutral">{flipped ? 'الإجابة' : 'السؤال — اضغط لإظهار الإجابة'}</span>
            <h3>{flipped ? current.back : current.front}</h3>
            <div style={{ marginTop: 14, fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <RotateCw size={14} /> اضغط لقلب البطاقة
            </div>
          </div>
          {flipped && (
            <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
              <button className="btn btn-danger-soft" onClick={() => rateCard('again')}>نسيتها (غدًا)</button>
              <button className="btn btn-secondary" onClick={() => rateCard('hard')}>صعبة</button>
              <button className="btn btn-primary" onClick={() => rateCard('good')}>جيدة</button>
              <button className="btn btn-secondary" onClick={() => rateCard('easy')}>سهلة جدًا</button>
            </div>
          )}
        </div>
      ) : (
        <div className="card empty-state">
          <Layers size={38} />
          <h3>{dueOnly ? 'رائع! أنجزت كل المراجعات المستحقة اليوم' : 'لا توجد بطاقات حفظ بعد'}</h3>
          <p>تُنشأ بطاقات التعريفات تلقائيًا عند رفع ملفات المحاضرات، ويمكنك إضافة بطاقاتك يدويًا.</p>
        </div>
      )}

      {cards.length > 0 && (
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 12 }}>قائمة البطاقات ({cards.length})</h2>
          <div className="stack" style={{ gap: 8 }}>
            {cards.map(c => (
              <div key={c.id} className="list-item">
                <div>
                  <strong>{c.front}</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.course_name} • المراجعة القادمة: {c.next_review_date}</div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => removeCard(c.id)}><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>إضافة بطاقة حفظ (Flashcard)</h2>
            <form onSubmit={createCard} className="stack">
              <div className="form-group">
                <label className="form-label">المادة</label>
                <select className="select" value={form.course_id} onChange={e => setForm({ ...form, course_id: Number(e.target.value) })}>
                  {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">الوجه الأمامي (السؤال / المصطلح)</label>
                <input className="input" required value={form.front} onChange={e => setForm({ ...form, front: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">الوجه الخلفي (الإجابة / التعريف)</label>
                <textarea className="textarea" required value={form.back} onChange={e => setForm({ ...form, back: e.target.value })} />
              </div>
              <div className="row">
                <button type="submit" className="btn btn-primary">حفظ البطاقة</button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
