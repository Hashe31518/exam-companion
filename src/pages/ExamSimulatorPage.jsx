import React, { useEffect, useState } from 'react';
import { ClipboardCheck, Sparkles, Timer, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../api';

export default function ExamSimulatorPage({ onNavigate }) {
  const [courses, setCourses] = useState([]);
  const [exams, setExams] = useState([]);
  const [courseId, setCourseId] = useState('');
  const [count, setCount] = useState(6);
  const [duration, setDuration] = useState(20);
  const [activeExam, setActiveExam] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    const [c, e] = await Promise.all([api('/courses'), api('/exams')]);
    setCourses(c.courses);
    setExams(e.exams);
    if (!courseId && c.courses.length > 0) setCourseId(c.courses[0].id);
  }

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!activeExam || result || timeLeft <= 0) return;
    const id = setInterval(() => setTimeLeft(t => Math.max(0, t - 1)), 1000);
    return () => clearInterval(id);
  }, [activeExam, result, timeLeft]);

  async function generateExam() {
    if (!courseId) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await api('/exams/generate', {
        method: 'POST',
        body: JSON.stringify({ course_id: Number(courseId), question_count: Number(count), duration_minutes: Number(duration) })
      });
      setActiveExam(res.exam);
      setAnswers({});
      setTimeLeft((res.exam.duration_minutes || 20) * 60);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function submitExam() {
    const res = await api(`/exams/${activeExam.id}/submit`, { method: 'POST', body: JSON.stringify({ answers }) });
    setResult(res.result);
    load();
  }

  async function openExam(id) {
    const res = await api(`/exams/${id}`);
    setActiveExam(res.exam);
    setAnswers(res.exam.answers || {});
    setResult(res.exam.status === 'graded' ? res.exam.result : null);
    setTimeLeft((res.exam.duration_minutes || 20) * 60);
  }

  const mm = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const ss = String(timeLeft % 60).padStart(2, '0');

  if (activeExam) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <div className="row-between">
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>{activeExam.title}</h1>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>{activeExam.questions?.length || 0} أسئلة</p>
          </div>
          <div className="row">
            {!result && <span className="badge badge-warning" style={{ fontSize: 14, padding: '6px 12px' }}><Timer size={15} /> {mm}:{ss}</span>}
            <button className="btn btn-secondary btn-sm" onClick={() => { setActiveExam(null); setResult(null); }}>العودة للقائمة</button>
          </div>
        </div>

        {result && (
          <div className={`alert ${result.percent >= 70 ? 'alert-success' : 'alert-warning'}`}>
            <div>
              <strong>النتيجة النهائية: {result.earned} / {result.total} ({result.percent}%)</strong>
              <div style={{ fontSize: 13 }}>تم ترحيل الأخطاء تلقائيًا إلى «دفتر الأخطاء» وتحديث نسبة الاستعداد للمادة.</div>
            </div>
          </div>
        )}

        <div className="stack" style={{ gap: 12 }}>
          {(activeExam.questions || []).map((q, idx) => {
            const graded = result?.breakdown?.find(b => b.id === q.id);
            return (
              <div key={q.id} className="card">
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <strong>سؤال {idx + 1}: {q.question}</strong>
                  <span className="badge badge-neutral">{q.type} • {q.points || 2} درجات</span>
                </div>
                {q.type === 'mcq' && Array.isArray(q.options) ? (
                  <div className="stack" style={{ gap: 6 }}>
                    {q.options.map((opt, i) => (
                      <label key={i} className="list-item" style={{ cursor: result ? 'default' : 'pointer' }}>
                        <div className="row">
                          <input type="radio" name={q.id} disabled={!!result} checked={answers[q.id] === opt} onChange={() => setAnswers({ ...answers, [q.id]: opt })} />
                          <span>{opt}</span>
                        </div>
                      </label>
                    ))}
                  </div>
                ) : q.type === 'true_false' ? (
                  <div className="row">
                    {['صح', 'خطأ'].map(opt => (
                      <button key={opt} disabled={!!result} className={`btn ${answers[q.id] === opt ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAnswers({ ...answers, [q.id]: opt })}>{opt}</button>
                    ))}
                  </div>
                ) : (
                  <textarea className="textarea" disabled={!!result} placeholder="اكتب إجابتك هنا..." value={answers[q.id] || ''} onChange={e => setAnswers({ ...answers, [q.id]: e.target.value })} />
                )}

                {graded && (
                  <div className={`alert ${graded.is_correct ? 'alert-success' : 'alert-danger'}`} style={{ marginTop: 10 }}>
                    {graded.is_correct ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                    <div>
                      <strong>{graded.is_correct ? 'إجابة صحيحة' : `إجابة خاطئة — الإجابة الصحيحة: ${graded.correct_answer}`}</strong>
                      {graded.explanation && <div style={{ fontSize: 13 }}>{graded.explanation}</div>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!result && (
          <div>
            <button className="btn btn-primary" onClick={submitExam}>تسليم الامتحان والتصحيح الفوري</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>محاكي الامتحانات</h1>
          <p>أنشئ امتحانات تدريبية من محاضراتك مع مؤقت، تصحيح تلقائي، وتحليل نقاط الضعف.</p>
        </div>
      </div>

      {error && (
        <div className="alert alert-warning row-between">
          <span>{error}</span>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('settings')}>إعداد مفتاح AI</button>
        </div>
      )}

      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 14 }}>إنشاء امتحان تدريبي جديد</h2>
        <div className="grid-3">
          <div className="form-group">
            <label className="form-label">المادة</label>
            <select className="select" value={courseId} onChange={e => setCourseId(e.target.value)}>
              {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">عدد الأسئلة</label>
            <input className="input" type="number" min="3" max="15" value={count} onChange={e => setCount(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">المدة (دقيقة)</label>
            <input className="input" type="number" min="5" max="120" value={duration} onChange={e => setDuration(e.target.value)} />
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <button className="btn btn-primary" disabled={loading || !courseId} onClick={generateExam}>
            <Sparkles size={16} /> {loading ? 'جاري توليد الأسئلة من ملفات المادة...' : 'توليد وبدء الامتحان'}
          </button>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 12 }}>سجل الامتحانات السابقة</h2>
        {exams.length === 0 ? (
          <div className="empty-state" style={{ padding: 20 }}><ClipboardCheck size={34} /><p>لم تجرِ أي امتحان تدريبي بعد.</p></div>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {exams.map(e => (
              <div key={e.id} className="list-item">
                <div>
                  <strong>{e.title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{e.course_name} • {e.duration_minutes} دقيقة</div>
                </div>
                <div className="row">
                  {e.status === 'graded' ? (
                    <span className="badge badge-primary">{e.score}/{e.total_points} ({Math.round((e.score / e.total_points) * 100)}%)</span>
                  ) : (
                    <span className="badge badge-warning">قيد الحل</span>
                  )}
                  <button className="btn btn-secondary btn-sm" onClick={() => openExam(e.id)}>{e.status === 'graded' ? 'مراجعة الحل' : 'استكمال'}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
