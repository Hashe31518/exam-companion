import React, { useEffect, useState } from 'react';
import {
  Plus, Upload, FileText, Trash2, Search, Brain, Sigma, BookOpen,
  FileSearch, AlertCircle
} from 'lucide-react';
import { api } from '../api';
import { DOC_CATEGORIES, MASTERY_LABELS } from '../i18n';

const COLORS = ['#0f766e', '#0369a1', '#b45309', '#15803d', '#be123c', '#334155'];

export default function CoursesPage({ selectedCourseId, onSelectCourse, onNavigate }) {
  const [courses, setCourses] = useState([]);
  const [detail, setDetail] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newCourse, setNewCourse] = useState({ name: '', code: '', instructor: '', exam_date: '', difficulty: 3, color: COLORS[0] });
  const [docCategory, setDocCategory] = useState('lecture');
  const [uploading, setUploading] = useState(false);
  const [tab, setTab] = useState('files');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadCourses() {
    const res = await api('/courses');
    setCourses(res.courses);
    if (!selectedCourseId && res.courses.length > 0) {
      onSelectCourse(res.courses[0].id);
    }
  }

  async function loadDetail(id) {
    if (!id) return;
    const res = await api(`/courses/${id}`);
    setDetail(res);
  }

  useEffect(() => { loadCourses(); }, []);
  useEffect(() => { if (selectedCourseId) loadDetail(selectedCourseId); }, [selectedCourseId]);

  async function createCourse(e) {
    e.preventDefault();
    setError('');
    try {
      const res = await api('/courses', { method: 'POST', body: JSON.stringify(newCourse) });
      setShowAdd(false);
      setNewCourse({ name: '', code: '', instructor: '', exam_date: '', difficulty: 3, color: COLORS[(courses.length + 1) % COLORS.length] });
      await loadCourses();
      onSelectCourse(res.course.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteCourse(id) {
    if (!window.confirm('هل أنت متأكد من حذف هذه المادة وكل ملفاتها؟')) return;
    await api(`/courses/${id}`, { method: 'DELETE' });
    setDetail(null);
    onSelectCourse(null);
    loadCourses();
  }

  async function uploadFile(file) {
    if (!file || !selectedCourseId) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('doc_category', docCategory);
      const res = await api(`/courses/${selectedCourseId}/documents`, { method: 'POST', body: fd });
      setNotice(`تم تحليل «${res.document.original_name}» وفهرسة ${res.chunks_indexed} مقطع بنجاح${res.ai_enhanced ? ' (تحليل عميق بالذكاء الاصطناعي)' : ''}.`);
      await loadDetail(selectedCourseId);
      await loadCourses();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function deleteDoc(docId) {
    await api(`/documents/${docId}`, { method: 'DELETE' });
    await loadDetail(selectedCourseId);
    await loadCourses();
  }

  async function runSearch(e) {
    e.preventDefault();
    if (!searchQuery.trim() || !selectedCourseId) return;
    const res = await api(`/courses/${selectedCourseId}/search?q=${encodeURIComponent(searchQuery)}`);
    setSearchResults(res.results);
  }

  async function updateTopicStatus(topicId, mastery_status) {
    await api(`/topics/${topicId}`, { method: 'PUT', body: JSON.stringify({ mastery_status }) });
    loadDetail(selectedCourseId);
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>إدارة المواد والملفات</h1>
          <p>ارفع ملفات PDF و PowerPoint و Word والصور والامتحانات السابقة لاستخراج الموضوعات والقوانين والمصادر.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={17} /> إضافة مادة جديدة</button>
      </div>

      {error && <div className="alert alert-danger"><AlertCircle size={17} /> {error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 290px) 1fr', gap: 18, alignItems: 'start' }} className="courses-layout">
        {/* Course List */}
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10, paddingInline: 4 }}>موادي الدراسية ({courses.length})</div>
          <div className="stack" style={{ gap: 6 }}>
            {courses.map(c => (
              <button
                key={c.id}
                onClick={() => { onSelectCourse(c.id); setSearchResults([]); }}
                style={{
                  textAlign: 'start', width: '100%', padding: '11px 12px', borderRadius: 10, cursor: 'pointer',
                  border: `1px solid ${selectedCourseId === c.id ? 'var(--primary)' : 'var(--border)'}`,
                  background: selectedCourseId === c.id ? 'var(--primary-soft)' : 'var(--bg-subtle)'
                }}
              >
                <div className="row-between">
                  <strong style={{ fontSize: 14 }}>{c.name}</strong>
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: c.color }} />
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                  {c.doc_count} ملف • {c.topic_count} موضوع • استعداد {c.readiness_score}%
                </div>
              </button>
            ))}
            {courses.length === 0 && (
              <div className="empty-state" style={{ padding: '20px 8px', fontSize: 13 }}>
                لا توجد مواد بعد. أضف أول مادة للبدء.
              </div>
            )}
          </div>
        </div>

        {/* Course Workspace */}
        <div>
          {!detail ? (
            <div className="card empty-state">
              <BookOpen size={36} />
              <h3>اختر مادة أو أضف مادة جديدة</h3>
              <p>كل مادة لها مساحة مستقلة للملفات، القوانين، الموضوعات، والمدرس الذكي.</p>
            </div>
          ) : (
            <div className="card">
              <div className="row-between" style={{ marginBottom: 14 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 12, height: 12, borderRadius: '50%', background: detail.course.color }} />
                    {detail.course.name}
                    {detail.course.code && <span className="badge badge-neutral" dir="ltr">{detail.course.code}</span>}
                  </h2>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {detail.course.exam_date ? `موعد الامتحان: ${detail.course.exam_date}` : 'لم يُحدد موعد الامتحان'} • الصعوبة: {detail.course.difficulty}/5
                  </div>
                </div>
                <div className="row">
                  <button className="btn btn-primary btn-sm" onClick={() => onNavigate('tutor')}><Brain size={15} /> المدرس الذكي</button>
                  <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('professor')}><FileSearch size={15} /> تحليل الامتحانات</button>
                  <button className="btn btn-danger-soft btn-sm" onClick={() => deleteCourse(detail.course.id)}><Trash2 size={15} /></button>
                </div>
              </div>

              <div className="tabs">
                <button className={`tab-btn ${tab === 'files' ? 'active' : ''}`} onClick={() => setTab('files')}>الملفات والرفع ({detail.documents.length})</button>
                <button className={`tab-btn ${tab === 'topics' ? 'active' : ''}`} onClick={() => setTab('topics')}>الموضوعات ({detail.topics.length})</button>
                <button className={`tab-btn ${tab === 'formulas' ? 'active' : ''}`} onClick={() => setTab('formulas')}>القوانين ({detail.formulas.length})</button>
                <button className={`tab-btn ${tab === 'search' ? 'active' : ''}`} onClick={() => setTab('search')}>بحث داخل الملفات</button>
              </div>

              {tab === 'files' && (
                <div className="stack">
                  <div className="row-between" style={{ gap: 10 }}>
                    <div className="row">
                      <span style={{ fontSize: 13, fontWeight: 700 }}>نوع الملف:</span>
                      <select className="select" style={{ width: 'auto' }} value={docCategory} onChange={e => setDocCategory(e.target.value)}>
                        {DOC_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.ar}</option>)}
                      </select>
                    </div>
                  </div>
                  <label className="upload-zone">
                    <Upload size={26} color="var(--primary)" />
                    <div style={{ fontWeight: 700, marginTop: 8 }}>
                      {uploading ? 'جاري استخراج النصوص وتحليل الملف...' : 'اضغط لاختيار ملف للرفع والتحليل الفوري'}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      يدعم: PDF, PowerPoint (PPTX), Word (DOCX), TXT, MD, وصور (PNG/JPG مع OCR عند ضبط API)
                    </div>
                    <input type="file" hidden disabled={uploading} accept=".pdf,.pptx,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" onChange={e => { uploadFile(e.target.files[0]); e.target.value = ''; }} />
                  </label>

                  <div className="stack" style={{ gap: 10 }}>
                    {detail.documents.map(doc => (
                      <div key={doc.id} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                        <div className="row-between">
                          <div className="row">
                            <FileText size={18} color="var(--primary)" />
                            <div>
                              <strong style={{ fontSize: 14 }}>{doc.original_name}</strong>
                              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                {DOC_CATEGORIES.find(c => c.id === doc.doc_category)?.ar || doc.doc_category} • {doc.page_count} صفحة/شريحة • {doc.word_count} كلمة
                                {doc.ocr_used ? ' • OCR' : ''}
                              </div>
                            </div>
                          </div>
                          <div className="row">
                            {doc.status === 'needs_ocr_key' ? (
                              <span className="badge badge-warning">يتطلب مفتاح OCR</span>
                            ) : (
                              <span className="badge badge-success">جاهز للبحث</span>
                            )}
                            <button className="btn btn-ghost btn-sm" onClick={() => deleteDoc(doc.id)}><Trash2 size={15} /></button>
                          </div>
                        </div>
                        {doc.error_message && <div className="alert alert-warning" style={{ marginTop: 8, padding: '8px 10px' }}>{doc.error_message}</div>}
                        {doc.analysis && (doc.analysis.definitions?.length > 0 || doc.analysis.keyIdeas?.length > 0 || doc.analysis.exercises?.length > 0) && (
                          <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 12, color: 'var(--text-secondary)', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                            <span>الموضوعات: {doc.analysis.topics?.length || 0}</span>
                            <span>التعريفات: {doc.analysis.definitions?.length || 0}</span>
                            <span>القوانين: {doc.analysis.formulas?.length || 0}</span>
                            <span>التدريبات: {doc.analysis.exercises?.length || 0}</span>
                            <span>الأفكار المهمة: {doc.analysis.keyIdeas?.length || 0}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'topics' && (
                <div className="stack" style={{ gap: 8 }}>
                  {detail.topics.length === 0 ? (
                    <div className="empty-state">تُستخرج الموضوعات تلقائيًا عند رفع ملفات المحاضرات.</div>
                  ) : detail.topics.map(t => (
                    <div key={t.id} className="list-item">
                      <div>
                        <strong style={{ fontSize: 14 }}>{t.title}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>المصدر: {t.source_ref || 'مضاف يدويًا'}</div>
                      </div>
                      <select className="select" style={{ width: 'auto' }} value={t.mastery_status} onChange={e => updateTopicStatus(t.id, e.target.value)}>
                        {Object.entries(MASTERY_LABELS).map(([k, v]) => <option key={k} value={k}>{v.ar}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'formulas' && (
                <div className="stack" style={{ gap: 8 }}>
                  {detail.formulas.length === 0 ? (
                    <div className="empty-state">لا توجد قوانين مستخرجة بعد.</div>
                  ) : detail.formulas.map(f => (
                    <div key={f.id} className="list-item" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                      <div className="row"><Sigma size={16} color="var(--primary)" /><strong>{f.title}</strong></div>
                      <code dir="ltr" style={{ background: 'var(--bg-subtle)', padding: '6px 10px', borderRadius: 6, fontSize: 13 }}>{f.expression}</code>
                      {f.explanation && <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{f.explanation}</div>}
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>المصدر: {f.source_ref}</div>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'search' && (
                <div className="stack">
                  <form onSubmit={runSearch} className="row">
                    <input className="input" style={{ flex: 1 }} placeholder="ابحث عن مصطلح، تعريف، قانون أو موضوع بالعربية أو الإنجليزية..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
                    <button type="submit" className="btn btn-primary"><Search size={16} /> بحث</button>
                  </form>
                  {searchResults.map((r, i) => (
                    <div key={i} className="list-item" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                      <div className="row-between" style={{ width: '100%' }}>
                        <span className="badge badge-primary">{r.source_name} — {r.page_or_slide}</span>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>درجة الصلة: {r.score}</span>
                      </div>
                      <div style={{ fontSize: 13.5, marginTop: 6 }}>{r.content}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add Course Modal */}
      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <h2 style={{ marginTop: 0 }}>إضافة مادة دراسية جديدة</h2>
            <form onSubmit={createCourse} className="stack">
              <div className="form-group">
                <label className="form-label">اسم المادة *</label>
                <input className="input" required value={newCourse.name} onChange={e => setNewCourse({ ...newCourse, name: e.target.value })} placeholder="مثال: قواعد البيانات" />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">كود المادة</label>
                  <input className="input" dir="ltr" value={newCourse.code} onChange={e => setNewCourse({ ...newCourse, code: e.target.value })} placeholder="DB301" />
                </div>
                <div className="form-group">
                  <label className="form-label">اسم الدكتور (اختياري)</label>
                  <input className="input" value={newCourse.instructor} onChange={e => setNewCourse({ ...newCourse, instructor: e.target.value })} />
                </div>
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">موعد الامتحان</label>
                  <input className="input" type="date" value={newCourse.exam_date} onChange={e => setNewCourse({ ...newCourse, exam_date: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">درجة الصعوبة (1-5)</label>
                  <select className="select" value={newCourse.difficulty} onChange={e => setNewCourse({ ...newCourse, difficulty: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} / 5</option>)}
                  </select>
                </div>
              </div>
              <div className="row" style={{ marginTop: 6 }}>
                <button type="submit" className="btn btn-primary">حفظ المادة</button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
