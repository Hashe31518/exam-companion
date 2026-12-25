import React, { useEffect, useState } from 'react';
import { BrainCircuit, Plus, Trash2 } from 'lucide-react';
import { api } from '../api';
import { MASTERY_LABELS } from '../i18n';

export default function MemoryPage() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ course_id: '', title: '', mastery_status: 'not_studied', difficulty: 3 });

  async function load() {
    const res = await api('/memory');
    setData(res);
    if (!form.course_id && res.courses.length > 0) setForm(f => ({ ...f, course_id: res.courses[0].id }));
  }

  useEffect(() => { load(); }, []);

  async function updateStatus(id, mastery_status) {
    await api(`/topics/${id}`, { method: 'PUT', body: JSON.stringify({ mastery_status }) });
    load();
  }

  async function addTopic(e) {
    e.preventDefault();
    await api('/topics', { method: 'POST', body: JSON.stringify(form) });
    setShowAdd(false);
    setForm(f => ({ ...f, title: '' }));
    load();
  }

  async function deleteTopic(id) {
    await api(`/topics/${id}`, { method: 'DELETE' });
    load();
  }

  if (!data) return <div className="empty-state">جاري تحميل الذاكرة الأكاديمية...</div>;

  const filtered = filter === 'all' ? data.topics : data.topics.filter(t => t.mastery_status === filter);
  const counts = Object.keys(MASTERY_LABELS).reduce((acc, k) => {
    acc[k] = data.topics.filter(t => t.mastery_status === k).length;
    return acc;
  }, {});

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>الذاكرة الأكاديمية ونقاط الضعف</h1>
          <p>يتذكر النظام مستواك في كل موضوع وأخطاءك المتكررة لتخصيص الشرح والخطة تلقائيًا.</p>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => setShowAdd(true)}><Plus size={15} /> إضافة موضوع</button>
      </div>

      <div className="row" style={{ gap: 8 }}>
        <button className={`btn btn-sm ${filter === 'all' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter('all')}>الكل ({data.topics.length})</button>
        {Object.entries(MASTERY_LABELS).map(([k, v]) => (
          <button key={k} className={`btn btn-sm ${filter === k ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter(k)}>
            {v.ar} ({counts[k] || 0})
          </button>
        ))}
      </div>

      <div className="card">
        {filtered.length === 0 ? (
          <div className="empty-state"><BrainCircuit size={36} /><p>لا توجد موضوعات في هذا التصنيف بعد.</p></div>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {filtered.map(t => (
              <div key={t.id} className="list-item">
                <div>
                  <div className="row" style={{ gap: 8 }}>
                    <strong>{t.title}</strong>
                    <span className={`badge ${MASTERY_LABELS[t.mastery_status]?.badge}`}>{MASTERY_LABELS[t.mastery_status]?.ar}</span>
                    {t.mistake_count > 0 && <span className="badge badge-danger">{t.mistake_count} أخطاء</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                    {t.course_name} • {t.source_ref || 'مضاف يدويًا'}
                  </div>
                </div>
                <div className="row">
                  <select className="select" style={{ width: 'auto' }} value={t.mastery_status} onChange={e => updateStatus(t.id, e.target.value)}>
                    {Object.entries(MASTERY_LABELS).map(([k, v]) => <option key={k} value={k}>{v.ar}</option>)}
                  </select>
                  <button className="btn btn-ghost btn-sm" onClick={() => deleteTopic(t.id)}><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>إضافة موضوع للذاكرة الأكاديمية</h2>
            <form onSubmit={addTopic} className="stack">
              <div className="form-group">
                <label className="form-label">المادة</label>
                <select className="select" value={form.course_id} onChange={e => setForm({ ...form, course_id: Number(e.target.value) })}>
                  {data.courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">عنوان الموضوع</label>
                <input className="input" required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">مستوى الإتقان الحالي</label>
                <select className="select" value={form.mastery_status} onChange={e => setForm({ ...form, mastery_status: e.target.value })}>
                  {Object.entries(MASTERY_LABELS).map(([k, v]) => <option key={k} value={k}>{v.ar}</option>)}
                </select>
              </div>
              <div className="row">
                <button type="submit" className="btn btn-primary">حفظ</button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
