import React, { useEffect, useState } from 'react';
import { Compass, RefreshCw } from 'lucide-react';
import { api } from '../api';

export default function StrategyPage({ onNavigate }) {
  const [strategy, setStrategy] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await api('/strategy');
      setStrategy(res.strategy);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  if (loading || !strategy) return <div className="empty-state">جاري حساب الاستراتيجية الأكاديمية...</div>;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>التحليل الأكاديمي الذكي</h1>
          <p>ترتيب أولويات المواد قبل بناء جدول المذاكرة بناءً على مواعيد الامتحانات، الحجم، الصعوبة، ونقاط الضعف.</p>
        </div>
        <div className="row">
          <button className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={15} /> إعادة التحليل</button>
          <button className="btn btn-primary btn-sm" onClick={() => onNavigate('plan')}>توليد خطة المذاكرة</button>
        </div>
      </div>

      <div className="alert alert-info">
        <Compass size={19} style={{ flexShrink: 0 }} />
        <div><strong>الخلاصة الاستراتيجية:</strong> {strategy.summary}</div>
      </div>

      <div className="grid-3">
        <div className="stat-card">
          <div className="stat-label">ساعات المذاكرة اليومية</div>
          <div className="stat-value">{strategy.daily_hours} س</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">ساعات النوم المحمية</div>
          <div className="stat-value">{strategy.sleep_hours} س</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">المواد / الموضوعات المحللة</div>
          <div className="stat-value">{strategy.total_courses} / {strategy.total_topics}</div>
        </div>
      </div>

      <div className="stack" style={{ gap: 12 }}>
        {strategy.ranked_courses.map((c, idx) => (
          <div key={c.course_id} className="card">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div className="row">
                <span className={`badge ${c.priority_level === 'critical' ? 'badge-danger' : c.priority_level === 'high' ? 'badge-warning' : 'badge-primary'}`}>
                  الأولوية #{idx + 1}
                </span>
                <strong style={{ fontSize: 17 }}>{c.course_name}</strong>
              </div>
              <span className="badge badge-neutral">درجة الأولوية: {c.priority_score}/100</span>
            </div>
            <div className="progress-track" style={{ marginBottom: 12 }}>
              <div className="progress-fill" style={{ width: `${c.priority_score}%`, background: c.priority_level === 'critical' ? 'var(--danger)' : c.color }} />
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 8 }}>
              الاستعداد: <strong>{c.readiness_score}%</strong> • متبقي: <strong>{c.days_left} يوم</strong> • موضوعات ضعيفة: <strong>{c.weak_topics}</strong> • أخطاء مفتوحة: <strong>{c.open_mistakes}</strong>
            </div>
            <div style={{ fontSize: 13.5 }}>
              <strong>سبب الترتيب:</strong>
              <ul style={{ margin: '6px 0 0', paddingInlineStart: 20 }}>
                {c.reasons.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
