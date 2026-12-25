import React, { useEffect, useState } from 'react';
import { CalendarDays, RefreshCw, Plus, CheckCircle2, Circle, Trash2 } from 'lucide-react';
import { api } from '../api';

export default function StudyPlanPage() {
  const [tasks, setTasks] = useState([]);
  const [courses, setCourses] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [newTask, setNewTask] = useState({ title: '', course_id: '', scheduled_date: new Date().toISOString().slice(0, 10), estimated_minutes: 45 });
  const [showAdd, setShowAdd] = useState(false);
  const [notice, setNotice] = useState('');

  async function load() {
    const [p, c] = await Promise.all([api('/plan'), api('/courses')]);
    setTasks(p.tasks);
    setCourses(c.courses);
  }

  useEffect(() => { load(); }, []);

  async function rebalance() {
    setGenerating(true);
    setNotice('');
    try {
      const res = await api('/plan/generate', { method: 'POST', body: JSON.stringify({ days: 7, preserve_completed: true }) });
      setNotice(`تم إعادة موازنة الخطة وإنشاء ${res.tasks_created} مهمة ذكية للأيام السبعة القادمة مع مراعاة الراحة والنوم.`);
      load();
    } finally {
      setGenerating(false);
    }
  }

  async function toggle(task) {
    const status = task.status === 'completed' ? 'pending' : 'completed';
    await api(`/plan/tasks/${task.id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    load();
  }

  async function remove(id) {
    await api(`/plan/tasks/${id}`, { method: 'DELETE' });
    load();
  }

  async function addCustom(e) {
    e.preventDefault();
    await api('/plan/tasks', { method: 'POST', body: JSON.stringify(newTask) });
    setShowAdd(false);
    setNewTask({ title: '', course_id: '', scheduled_date: new Date().toISOString().slice(0, 10), estimated_minutes: 45 });
    load();
  }

  const grouped = tasks.reduce((acc, t) => {
    (acc[t.scheduled_date] = acc[t.scheduled_date] || []).push(t);
    return acc;
  }, {});

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>خطة المذاكرة الذكية</h1>
          <p>خطة يومية وأسبوعية متكيفة تتغير تلقائيًا عند التأخر أو ضعف الأداء أو تغيّر الوقت المتاح.</p>
        </div>
        <div className="row">
          <button className="btn btn-secondary btn-sm" onClick={() => setShowAdd(true)}><Plus size={15} /> مهمة مخصصة</button>
          <button className="btn btn-primary btn-sm" disabled={generating} onClick={rebalance}>
            <RefreshCw size={15} /> {generating ? 'جاري إعادة التوازن...' : 'إعادة التوازن التلقائي'}
          </button>
        </div>
      </div>

      {notice && <div className="alert alert-success">{notice}</div>}

      {Object.keys(grouped).length === 0 ? (
        <div className="card empty-state">
          <CalendarDays size={38} />
          <h3>لا توجد مهام مجدولة حاليًا</h3>
          <p>اضغط «إعادة التوازن التلقائي» لتوليد خطة أسبوعية ذكية مبنية على موادك ونقاط ضعفك.</p>
          <button className="btn btn-primary" onClick={rebalance}>توليد الخطة الآن</button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          {Object.entries(grouped).map(([date, dayTasks]) => {
            const totalMins = dayTasks.reduce((s, t) => s + t.estimated_minutes, 0);
            return (
              <div key={date} className="card">
                <div className="card-header">
                  <h2 className="card-title"><CalendarDays size={17} color="var(--primary)" /> {date}</h2>
                  <span className="badge badge-neutral">{dayTasks.length} مهام • {(totalMins / 60).toFixed(1)} ساعة</span>
                </div>
                <div className="stack" style={{ gap: 8 }}>
                  {dayTasks.map(t => (
                    <div key={t.id} className={`list-item ${t.status === 'completed' ? 'done' : ''}`}>
                      <div className="row" style={{ flex: 1 }}>
                        <button onClick={() => toggle(t)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: t.status === 'completed' ? 'var(--success)' : 'var(--text-muted)', display: 'grid' }}>
                          {t.status === 'completed' ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                        </button>
                        <div>
                          <strong style={{ fontSize: 14 }}>{t.title}</strong>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {t.course_name || 'عام'} • {t.estimated_minutes} دقيقة {t.notes ? `• ${t.notes}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="row">
                        {t.is_emergency ? <span className="badge badge-danger">طوارئ</span> : t.priority === 1 ? <span className="badge badge-warning">أولوية عالية</span> : null}
                        <button className="btn btn-ghost btn-sm" onClick={() => remove(t.id)}><Trash2 size={15} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>إضافة مهمة مذاكرة</h2>
            <form onSubmit={addCustom} className="stack">
              <div className="form-group">
                <label className="form-label">عنوان المهمة</label>
                <input className="input" required value={newTask.title} onChange={e => setNewTask({ ...newTask, title: e.target.value })} />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">المادة</label>
                  <select className="select" value={newTask.course_id} onChange={e => setNewTask({ ...newTask, course_id: e.target.value })}>
                    <option value="">عامة</option>
                    {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">التاريخ</label>
                  <input className="input" type="date" value={newTask.scheduled_date} onChange={e => setNewTask({ ...newTask, scheduled_date: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">الوقت المتوقع (بالدقائق)</label>
                <input className="input" type="number" min="10" max="240" value={newTask.estimated_minutes} onChange={e => setNewTask({ ...newTask, estimated_minutes: Number(e.target.value) })} />
              </div>
              <div className="row">
                <button type="submit" className="btn btn-primary">إضافة</button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
