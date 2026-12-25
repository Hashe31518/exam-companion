import React, { useEffect, useState } from 'react';
import { Siren, Clock, ShieldAlert } from 'lucide-react';
import { api } from '../api';

export default function EmergencyPage({ onNavigate }) {
  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState('');
  const [hours, setHours] = useState(6);
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api('/courses').then(res => {
      setCourses(res.courses);
      if (res.courses.length > 0) setCourseId(res.courses[0].id);
    });
  }, []);

  async function buildRescue() {
    if (!courseId) return;
    setLoading(true);
    try {
      const res = await api('/emergency', {
        method: 'POST',
        body: JSON.stringify({ course_id: Number(courseId), hours_available: Number(hours) })
      });
      setPlan(res.plan);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--danger)' }}>
            <Siren size={26} /> وضع الطوارئ (Emergency Mode)
          </h1>
          <p>عند ضيق الوقت واقتراب الامتحان: يرتب أهم الموضوعات ويقلل التفاصيل الأقل أولوية وينشئ خطة إنقاذ واقعية بالساعات.</p>
        </div>
      </div>

      <div className="card">
        <div className="grid-3" style={{ alignItems: 'end' }}>
          <div className="form-group">
            <label className="form-label">المادة العاجلة</label>
            <select className="select" value={courseId} onChange={e => setCourseId(e.target.value)}>
              {courses.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.days_left !== null ? `(متبقي ${c.days_left} يوم)` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">الساعات المتاحة فعليًا قبل الامتحان</label>
            <input className="input" type="number" min="1" max="36" value={hours} onChange={e => setHours(e.target.value)} />
          </div>
          <button className="btn btn-danger" disabled={loading || !courseId} onClick={buildRescue}>
            {loading ? 'جاري بناء خطة الإنقاذ...' : 'تفعيل وضع الطوارئ'}
          </button>
        </div>
      </div>

      {plan && (
        <div className="stack" style={{ gap: 16 }}>
          <div className="alert alert-danger row-between">
            <div>
              <strong>خطة الإنقاذ جاهزة لمادة «{plan.course_name}» ({plan.hours_available} ساعات)</strong>
              <div style={{ fontSize: 13 }}>تم حفظها تلقائيًا ضمن مهام اليوم في خطة المذاكرة مع حجز {plan.reserved_breaks_minutes} دقيقة للراحة.</div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('daily')}>ابدأ التنفيذ الآن</button>
          </div>

          <div className="card">
            <h2 className="card-title" style={{ marginBottom: 12 }}>الجدول الساعي للإنقاذ</h2>
            <div className="stack" style={{ gap: 10 }}>
              {plan.blocks.map(b => (
                <div key={b.step} className="list-item">
                  <div>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="badge badge-danger">خطوة {b.step}</span>
                      <strong>{b.title}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>{b.reason}</div>
                  </div>
                  <span className="badge badge-neutral"><Clock size={12} /> {b.duration_minutes} د</span>
                </div>
              ))}
            </div>
          </div>

          {plan.trimmed_topics?.length > 0 && (
            <div className="card">
              <h2 className="card-title" style={{ marginBottom: 8 }}><ShieldAlert size={18} color="var(--warning)" /> موضوعات مؤجلة لتقليل التشتيت</h2>
              <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--text-secondary)' }}>هذه الموضوعات متقنة بالفعل أو أقل أولوية حاليًا، ارجع لها فقط إذا أنهيت خطة الإنقاذ:</p>
              <div className="row" style={{ gap: 6 }}>
                {plan.trimmed_topics.map((t, i) => <span key={i} className="badge badge-neutral">{t}</span>)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
