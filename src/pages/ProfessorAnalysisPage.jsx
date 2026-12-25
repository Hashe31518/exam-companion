import React, { useEffect, useState } from 'react';
import { FileSearch, Sparkles, AlertTriangle } from 'lucide-react';
import { api } from '../api';

export default function ProfessorAnalysisPage({ selectedCourseId, onSelectCourse }) {
  const [courses, setCourses] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/courses').then(res => {
      setCourses(res.courses);
      if (!selectedCourseId && res.courses.length > 0) onSelectCourse(res.courses[0].id);
    });
  }, []);

  useEffect(() => {
    if (!selectedCourseId) return;
    setError('');
    api(`/courses/${selectedCourseId}/professor-analysis`).then(res => setAnalysis(res.analysis));
  }, [selectedCourseId]);

  async function runAnalysis() {
    if (!selectedCourseId) return;
    setLoading(true);
    setError('');
    try {
      const res = await api(`/courses/${selectedCourseId}/professor-analysis`, { method: 'POST' });
      setAnalysis(res.analysis);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>تحليل الدكتور والامتحانات السابقة</h1>
          <p>استخراج الموضوعات المتكررة، أنماط الأسئلة، مستوى الصعوبة، والتوقعات المدعومة بالأدلة.</p>
        </div>
        <div className="row">
          <select className="select" style={{ width: 'auto' }} value={selectedCourseId || ''} onChange={e => onSelectCourse(Number(e.target.value))}>
            <option value="" disabled>اختر المادة...</option>
            {courses.map(c => <option key={c.id} value={c.id}>{c.name} ({c.past_exam_count} امتحانات)</option>)}
          </select>
          <button className="btn btn-primary" disabled={loading || !selectedCourseId} onClick={runAnalysis}>
            <Sparkles size={16} /> {loading ? 'جاري التحليل...' : 'تشغيل التحليل'}
          </button>
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {!analysis ? (
        <div className="card empty-state">
          <FileSearch size={38} />
          <h3>لا يوجد تقرير تحليل لهذه المادة بعد</h3>
          <p>تأكد من رفع امتحان سابق واحد على الأقل داخل المادة بالتصنيف «امتحان سابق»، ثم اضغط «تشغيل التحليل».</p>
        </div>
      ) : (
        <div className="stack" style={{ gap: 18 }}>
          <div className="alert alert-warning">
            <AlertTriangle size={18} style={{ flexShrink: 0 }} />
            <div>{analysis.disclaimer}</div>
          </div>

          <div className="grid-3">
            <div className="stat-card">
              <div className="stat-label">الامتحانات المحللة</div>
              <div className="stat-value">{analysis.exams_analyzed}</div>
              <div className="stat-meta">{(analysis.exam_names || []).join('، ')}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">تقدير مستوى الصعوبة</div>
              <div className="stat-value" style={{ fontSize: 22 }}>{analysis.difficulty_estimate}</div>
              <div className="stat-meta">{analysis.ai_powered ? 'تحليل معزز بالذكاء الاصطناعي' : 'تحليل إحصائي مباشر'}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">أسلوب صياغة الأسئلة</div>
              <div style={{ fontSize: 14, marginTop: 8 }}>{analysis.phrasing_style}</div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h2 className="card-title" style={{ marginBottom: 12 }}>الموضوعات الأكثر تكرارًا</h2>
              {(analysis.recurring_topics || []).length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>لم يتم رصد تكرار واضح بعد.</div>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {analysis.recurring_topics.map((r, i) => (
                    <div key={i} className="list-item">
                      <div>
                        <strong>{r.topic}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>تكرار: {r.hits} • المصدر: {r.source}</div>
                      </div>
                      <span className={`badge ${r.likelihood === 'مرتفع' ? 'badge-danger' : 'badge-warning'}`}>{r.likelihood}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <h2 className="card-title" style={{ marginBottom: 12 }}>أنماط الأسئلة</h2>
              {(analysis.question_patterns || []).length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>لا توجد أنماط مرصودة.</div>
              ) : (
                <div className="stack" style={{ gap: 10 }}>
                  {analysis.question_patterns.map((p, i) => (
                    <div key={i} className="list-item">
                      <strong>{p.type}</strong>
                      <span className="badge badge-primary">{p.count} مؤشر</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {(analysis.predictions || []).length > 0 && (
            <div className="card">
              <h2 className="card-title" style={{ marginBottom: 12 }}>التوقعات المحتملة وأدلتها</h2>
              <div className="stack" style={{ gap: 8 }}>
                {analysis.predictions.map((pr, i) => (
                  <div key={i} className="list-item" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                    <div className="row-between" style={{ width: '100%' }}>
                      <strong>{pr.topic}</strong>
                      <span className="badge badge-info">احتمال {pr.confidence}</span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>{pr.evidence}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
