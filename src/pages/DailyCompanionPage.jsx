import React, { useEffect, useState } from 'react';
import { Play, Pause, Square, CheckCircle2, Circle, AlertTriangle, Sun } from 'lucide-react';
import { api } from '../api';

export default function DailyCompanionPage({ onNavigate }) {
  const [dash, setDash] = useState(null);
  const [selectedTask, setSelectedTask] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState('');

  async function load() {
    const res = await api('/dashboard');
    setDash(res);
    const firstPending = res.today_tasks.find(t => t.status === 'pending');
    if (firstPending && !selectedTask) setSelectedTask(firstPending);
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  async function saveSession() {
    const mins = Math.max(1, Math.round(seconds / 60));
    await api('/sessions', {
      method: 'POST',
      body: JSON.stringify({
        course_id: selectedTask?.course_id || null,
        task_id: selectedTask?.id || null,
        duration_minutes: mins,
        focus_mode: 1,
        notes: selectedTask?.title || 'جلسة مذاكرة يومية'
      })
    });
    setRunning(false);
    setSeconds(0);
    setNotice(`تم تسجيل جلسة مذاكرة لمدة ${mins} دقيقة بنجاح.`);
    load();
  }

  async function toggleTask(t) {
    await api(`/plan/tasks/${t.id}`, { method: 'PUT', body: JSON.stringify({ status: t.status === 'completed' ? 'pending' : 'completed' }) });
    load();
  }

  if (!dash) return <div className="empty-state">جاري تحميل الرفيق اليومي...</div>;

  const hh = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const mm = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  const completionPct = dash.task_stats.total > 0 ? Math.round((dash.task_stats.completed / dash.task_stats.total) * 100) : 0;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>الرفيق اليومي</h1>
          <p>نقطة البداية المقترحة، تسجيل وقت المذاكرة، متابعة الإنجاز، واكتشاف التأخر مبكرًا.</p>
        </div>
      </div>

      {notice && <div className="alert alert-success">{notice}</div>}
      {dash.overdue_tasks.length > 0 && (
        <div className="alert alert-warning row-between">
          <div className="row"><AlertTriangle size={18} /> <strong>تنبيه مبكر:</strong> لديك {dash.overdue_tasks.length} مهام متأخرة تحتاج إعادة توزيع.</div>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('plan')}>إعادة موازنة الخطة</button>
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title"><Sun size={18} color="var(--warning)" /> نقطة البداية المقترحة الآن</h2>
          </div>
          {selectedTask ? (
            <div className="stack">
              <div style={{ padding: 14, borderRadius: 12, background: 'var(--primary-soft)' }}>
                <div style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 700 }}>{selectedTask.course_name || 'مهمة اليوم'}</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{selectedTask.title}</div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>المدة المقترحة: {selectedTask.estimated_minutes} دقيقة</div>
              </div>
              <div style={{ textAlign: 'center', padding: '12px 0' }}>
                <div style={{ fontSize: 40, fontWeight: 800, fontVariantNumeric: 'tabular-nums', letterSpacing: 1 }} dir="ltr">
                  {hh}:{mm}:{ss}
                </div>
                <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
                  <button className="btn btn-primary" onClick={() => setRunning(!running)}>
                    {running ? <><Pause size={16} /> إيقاف مؤقت</> : <><Play size={16} /> {seconds > 0 ? 'استكمال' : 'بدء الجلسة'}</>}
                  </button>
                  {seconds > 0 && (
                    <button className="btn btn-secondary" onClick={saveSession}><Square size={16} /> إنهاء وتسجيل الوقت</button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-state" style={{ padding: 20 }}>
              أنجزت كل مهام اليوم أو لم تولّد خطة بعد!
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">التقرير اليومي المباشر</h2>
            <span className="badge badge-primary">{completionPct}% إنجاز</span>
          </div>
          <div className="progress-track" style={{ marginBottom: 14 }}>
            <div className="progress-fill" style={{ width: `${completionPct}%` }} />
          </div>
          <div className="grid-2" style={{ gap: 10 }}>
            <div className="stat-card">
              <div className="stat-label">وقت مذاكرة اليوم</div>
              <div className="stat-value">{dash.study_stats.today_minutes} د</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">المهام المنجزة</div>
              <div className="stat-value">{dash.task_stats.completed}/{dash.task_stats.total}</div>
            </div>
          </div>
          <div className="alert alert-info" style={{ marginTop: 14 }}>
            <strong>اقتراح للغد:</strong> {dash.weak_topics.length > 0
              ? `ابدأ بمراجعة «${dash.weak_topics[0].title}» في مادة ${dash.weak_topics[0].course_name} أولاً.`
              : 'حافظ على وتيرة المذاكرة الحالية وأضف جلسة محاكاة امتحان قصيرة.'}
          </div>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 12 }}>مهام اليوم</h2>
        <div className="stack" style={{ gap: 8 }}>
          {dash.today_tasks.map(t => (
            <div key={t.id} className={`list-item ${t.status === 'completed' ? 'done' : ''}`}>
              <div className="row" style={{ flex: 1 }}>
                <button onClick={() => toggleTask(t)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: t.status === 'completed' ? 'var(--success)' : 'var(--text-muted)', display: 'grid' }}>
                  {t.status === 'completed' ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                </button>
                <div>
                  <strong>{t.title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.course_name || 'عام'} • {t.estimated_minutes} دقيقة</div>
                </div>
              </div>
              {t.status === 'pending' && (
                <button className="btn btn-secondary btn-sm" onClick={() => setSelectedTask(t)}>ابدأ بهذه</button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
