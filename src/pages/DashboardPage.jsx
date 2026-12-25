import React, { useEffect, useState } from 'react';
import {
  CalendarClock, CheckCircle2, Circle, AlertTriangle, ArrowUpLeft,
  Flame, BookOpen, Brain, Sparkles, Clock, RefreshCw
} from 'lucide-react';
import { api } from '../api';
import { MASTERY_LABELS } from '../i18n';

export default function DashboardPage({ onNavigate, onSelectCourse }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await api('/dashboard');
      setData(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function toggleTask(task) {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    await api(`/plan/tasks/${task.id}`, { method: 'PUT', body: JSON.stringify({ status: nextStatus }) });
    load();
  }

  if (loading || !data) {
    return <div className="empty-state">جاري تحميل لوحة التحكم...</div>;
  }

  const { upcoming_exams, courses, today_tasks, task_stats, weak_topics, strong_topics, study_stats, recommendations, ai_status } = data;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>لوحة التحكم الأكاديمية</h1>
          <p>ملخص حي لاستعدادك، مهام اليوم، الامتحانات القادمة، وتوصيات الرفيق الذكي.</p>
        </div>
        <div className="row">
          <button className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={15} /> تحديث</button>
          <button className="btn btn-primary btn-sm" onClick={() => onNavigate('tutor')}><Brain size={15} /> اسأل المدرس الذكي</button>
        </div>
      </div>

      {!ai_status?.configured && (
        <div className="alert alert-warning row-between">
          <div>
            <strong>الربط الذكي (AI API) غير مضبوط بعد:</strong> يمكنك إدارة المواد ورفع الملفات والبحث فيها والمذاكرة الآن، ولتفعيل الشرح التوليدي وتوليد الامتحانات أضف مفتاح Gemini أو OpenAI.
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('settings')}>إعداد المفتاح</button>
        </div>
      )}

      {/* Top KPI Stats */}
      <div className="grid-4">
        <div className="stat-card">
          <div className="stat-label">مهام اليوم المكتملة</div>
          <div className="stat-value">{task_stats.completed} / {task_stats.total}</div>
          <div className="stat-meta">{task_stats.remaining} متبقية اليوم</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">ساعات المذاكرة (آخر 7 أيام)</div>
          <div className="stat-value">{study_stats.week_hours} س</div>
          <div className="stat-meta">{study_stats.today_minutes} دقيقة اليوم</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">مراجعات متباعدة مستحقة</div>
          <div className="stat-value">{study_stats.due_cards}</div>
          <div className="stat-meta">بطاقات وتعريفات جاهزة للمراجعة</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">أخطاء مفتوحة للمعالجة</div>
          <div className="stat-value">{study_stats.open_mistakes}</div>
          <div className="stat-meta">في دفتر الأخطاء</div>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* Today's Plan */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title"><Clock size={18} color="var(--primary)" /> خطة مذاكرة اليوم</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('plan')}>عرض الخطة الكاملة</button>
          </div>
          {today_tasks.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <p>لا توجد مهام مجدولة لليوم بعد.</p>
              <button className="btn btn-primary btn-sm" onClick={() => onNavigate('plan')}>أنشئ خطة المذاكرة الذكية</button>
            </div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {today_tasks.map(task => (
                <div key={task.id} className={`list-item ${task.status === 'completed' ? 'done' : ''}`}>
                  <div className="row" style={{ flex: 1, minWidth: 0 }}>
                    <button
                      onClick={() => toggleTask(task)}
                      style={{ border: 'none', background: 'none', cursor: 'pointer', color: task.status === 'completed' ? 'var(--success)' : 'var(--text-muted)', display: 'grid' }}
                    >
                      {task.status === 'completed' ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                    </button>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{task.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {task.course_name || 'عام'} • {task.estimated_minutes} دقيقة
                      </div>
                    </div>
                  </div>
                  {task.is_emergency ? <span className="badge badge-danger">طوارئ</span> : task.priority === 1 ? <span className="badge badge-warning">عاجل</span> : null}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Exams */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title"><CalendarClock size={18} color="var(--primary)" /> الامتحانات القادمة والوقت المتبقي</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('courses')}>إدارة المواد</button>
          </div>
          {upcoming_exams.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <p>لم تحدد مواعيد امتحانات بعد.</p>
              <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('courses')}>أضف مادة وموعد امتحان</button>
            </div>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {upcoming_exams.map(c => (
                <div key={c.id} className="list-item">
                  <div className="row">
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: c.color }} />
                    <div>
                      <div style={{ fontWeight: 700 }}>{c.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.exam_date}</div>
                    </div>
                  </div>
                  <span className={`badge ${c.days_left <= 3 ? 'badge-danger' : c.days_left <= 10 ? 'badge-warning' : 'badge-primary'}`}>
                    {c.days_left === 0 ? 'اليوم!' : `متبقي ${c.days_left} يوم`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Course Readiness Grid */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title"><BookOpen size={18} color="var(--primary)" /> نسبة الاستعداد لكل مادة</h2>
          <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('analytics')}>لوحة التحليلات</button>
        </div>
        {courses.length === 0 ? (
          <div className="empty-state" style={{ padding: 20 }}>أضف موادك الدراسية لبدء تتبع نسبة الاستعداد الفعلي.</div>
        ) : (
          <div className="grid-3">
            {courses.map(c => (
              <div
                key={c.id}
                onClick={() => { onSelectCourse(c.id); onNavigate('courses'); }}
                style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)', cursor: 'pointer', background: 'var(--bg-subtle)' }}
              >
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <strong style={{ fontSize: 15 }}>{c.name}</strong>
                  <span className="badge badge-primary">{c.readiness_score || 0}%</span>
                </div>
                <div className="progress-track" style={{ marginBottom: 8 }}>
                  <div className="progress-fill" style={{ width: `${c.readiness_score || 0}%`, background: c.color }} />
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {c.doc_count} ملف • {c.topic_count} موضوع • {c.weak_count} نقاط ضعف
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recommendations + Strengths/Weaknesses */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title"><Sparkles size={18} color="var(--primary)" /> توصيات الرفيق الذكي</h2>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {recommendations.map((rec, i) => (
              <div key={i} className={`alert ${rec.type === 'urgent' ? 'alert-danger' : rec.type === 'warning' ? 'alert-warning' : 'alert-info'} row-between`}>
                <div>
                  <div style={{ fontWeight: 700 }}>{rec.title}</div>
                  <div style={{ fontSize: 13 }}>{rec.action}</div>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => onNavigate(rec.target)}>
                  افتح <ArrowUpLeft size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title"><Flame size={18} color="var(--warning)" /> نقاط القوة والضعف</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('memory')}>الذاكرة الأكاديمية</button>
          </div>
          <div className="grid-2" style={{ gap: 12 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--danger)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
                <AlertTriangle size={14} /> تحتاج تركيزًا ({weak_topics.length})
              </div>
              {weak_topics.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>لا توجد نقاط ضعف مسجلة حاليًا.</div>
              ) : (
                <div className="stack" style={{ gap: 6 }}>
                  {weak_topics.map(t => (
                    <div key={t.id} style={{ fontSize: 13, padding: '7px 10px', borderRadius: 8, background: 'var(--danger-soft)', color: 'var(--danger)' }}>
                      <strong>{t.title}</strong>
                      <div style={{ fontSize: 11 }}>{t.course_name} • {MASTERY_LABELS[t.mastery_status]?.ar}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--success)', marginBottom: 8 }}>نقاط القوة ({strong_topics.length})</div>
              {strong_topics.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>تُضاف تلقائيًا عند إتقان الموضوعات والاختبارات.</div>
              ) : (
                <div className="stack" style={{ gap: 6 }}>
                  {strong_topics.map(t => (
                    <div key={t.id} style={{ fontSize: 13, padding: '7px 10px', borderRadius: 8, background: 'var(--success-soft)', color: 'var(--success)' }}>
                      <strong>{t.title}</strong>
                      <div style={{ fontSize: 11 }}>{t.course_name}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
