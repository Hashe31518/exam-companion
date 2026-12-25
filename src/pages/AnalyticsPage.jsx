import React, { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { api } from '../api';

export default function AnalyticsPage() {
  const [data, setData] = useState(null);

  useEffect(() => {
    api('/analytics').then(setData);
  }, []);

  if (!data) return <div className="empty-state">جاري تحميل التحليلات...</div>;

  const maxMinutes = Math.max(30, ...data.study_trend.map(s => s.minutes));

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>تتبع الأداء والاستعداد</h1>
          <p>مؤشر استعداد فعلي مبني على إتقان الموضوعات، نتائج الاختبارات، وساعات المذاكرة الحقيقية.</p>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 14 }}><BarChart3 size={18} color="var(--primary)" /> مؤشر الاستعداد والإنجاز لكل مادة</h2>
        {data.course_breakdown.length === 0 ? (
          <div className="empty-state">لا توجد بيانات كافية بعد.</div>
        ) : (
          <div className="stack" style={{ gap: 14 }}>
            {data.course_breakdown.map(c => (
              <div key={c.id} style={{ padding: 14, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg-subtle)' }}>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <strong>{c.name}</strong>
                  <div className="row">
                    <span className="badge badge-primary">الاستعداد: {c.readiness}%</span>
                    <span className="badge badge-neutral">إتقان الموضوعات: {c.completion_pct}%</span>
                  </div>
                </div>
                <div className="progress-track" style={{ marginBottom: 8 }}>
                  <div className="progress-fill" style={{ width: `${c.readiness}%`, background: c.color }} />
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  الموضوعات المتقنة: {c.mastered_topics}/{c.total_topics} • متوسط الاختبارات: {c.avg_exam_score}% • ساعات المذاكرة: {c.study_hours} س
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid-2">
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 14 }}>ساعات المذاكرة (آخر 14 يومًا)</h2>
          {data.study_trend.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>سجّل جلسات مذاكرة من الرفيق اليومي أو مؤقت التركيز لتظهر هنا.</div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 180, paddingTop: 10 }}>
              {data.study_trend.map((s, i) => (
                <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.minutes}د</div>
                  <div style={{ width: '100%', maxWidth: 36, height: `${Math.max(10, (s.minutes / maxMinutes) * 120)}px`, background: 'var(--primary)', borderRadius: '6px 6px 0 0' }} />
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{s.day.slice(5)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 14 }}>نتائج الامتحانات التدريبية</h2>
          {data.exam_history.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>لم تُسجل امتحانات مصححة بعد.</div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {data.exam_history.map(e => (
                <div key={e.id} className="list-item">
                  <div>
                    <strong>{e.title}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.course_name}</div>
                  </div>
                  <span className={`badge ${e.percent >= 70 ? 'badge-success' : 'badge-warning'}`}>{e.percent}%</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
