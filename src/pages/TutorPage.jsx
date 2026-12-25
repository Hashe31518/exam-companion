import React, { useEffect, useRef, useState } from 'react';
import { Send, Trash2, FileText, Brain } from 'lucide-react';
import { api } from '../api';

const MODES = [
  { id: 'explain', label: 'شرح من الصفر' },
  { id: 'simplify', label: 'تبسيط الفكرة' },
  { id: 'solve', label: 'حل مسألة خطوة بخطوة' },
  { id: 'translate_explain', label: 'شرح سؤال إنجليزي' },
  { id: 'similar_practice', label: 'تدريب مشابه' },
  { id: 'quiz_me', label: 'اختبرني بدون إجابة' },
  { id: 'review', label: 'مراجعة سريعة' }
];

export default function TutorPage({ selectedCourseId, onSelectCourse }) {
  const [courses, setCourses] = useState([]);
  const [messages, setMessages] = useState([]);
  const [mode, setMode] = useState('explain');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    api('/courses').then(res => {
      setCourses(res.courses);
      if (!selectedCourseId && res.courses.length > 0) onSelectCourse(res.courses[0].id);
    });
  }, []);

  useEffect(() => {
    if (!selectedCourseId) return;
    api(`/courses/${selectedCourseId}/tutor/messages`).then(res => setMessages(res.messages));
  }, [selectedCourseId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function sendMessage(e) {
    e.preventDefault();
    if (!input.trim() || !selectedCourseId || sending) return;
    const text = input.trim();
    setInput('');
    setMessages(prev => [...prev, { id: Date.now(), role: 'user', mode, content: text, citations: [] }]);
    setSending(true);
    try {
      const res = await api(`/courses/${selectedCourseId}/tutor/chat`, {
        method: 'POST',
        body: JSON.stringify({ message: text, mode })
      });
      setMessages(prev => [...prev, {
        id: Date.now() + 1,
        role: 'assistant',
        mode,
        content: res.reply,
        citations: res.citations || [],
        ai_powered: res.ai_powered
      }]);
    } catch (err) {
      setMessages(prev => [...prev, { id: Date.now() + 1, role: 'assistant', content: `حدث خطأ: ${err.message}`, citations: [] }]);
    } finally {
      setSending(false);
    }
  }

  async function clearChat() {
    if (!selectedCourseId) return;
    await api(`/courses/${selectedCourseId}/tutor/messages`, { method: 'DELETE' });
    setMessages([]);
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row-between">
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>المدرس الذكي (AI Subject Tutor)</h1>
          <p style={{ margin: '2px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
            مساعد متخصص يستند إلى ملفات المادة المرفوعة ويوضح مصدر كل إجابة برقم الصفحة أو الشريحة.
          </p>
        </div>
        <div className="row">
          <select className="select" style={{ width: 'auto', minWidth: 180 }} value={selectedCourseId || ''} onChange={e => onSelectCourse(Number(e.target.value))}>
            <option value="" disabled>اختر المادة...</option>
            {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="btn btn-secondary btn-sm" onClick={clearChat}><Trash2 size={15} /> مسح المحادثة</button>
        </div>
      </div>

      {/* Mode chips */}
      <div className="row" style={{ gap: 6 }}>
        {MODES.map(m => (
          <button
            key={m.id}
            className={`btn btn-sm ${mode === m.id ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="chat-container">
        <div className="chat-messages">
          {messages.length === 0 ? (
            <div className="empty-state" style={{ margin: 'auto' }}>
              <Brain size={40} color="var(--primary)" />
              <h3>ابدأ محادثة مع المدرس الذكي</h3>
              <p>اسأل عن أي موضوع أو مسألة أو سؤال إنجليزي من محاضراتك.</p>
            </div>
          ) : messages.map(msg => (
            <div key={msg.id} className={`chat-bubble ${msg.role}`}>
              <div>{msg.content}</div>
              {msg.citations && msg.citations.length > 0 && (
                <div className="citation-chips">
                  {msg.citations.map((c, idx) => (
                    <span key={idx} className="badge badge-info" title={c.excerpt}>
                      <FileText size={12} /> {c.source_name} — {c.page_or_slide}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
          {sending && <div className="chat-bubble assistant">جاري البحث في ملفات المادة وصياغة الإجابة...</div>}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={sendMessage} className="chat-composer">
          <input
            className="input"
            placeholder="اكتب سؤالك هنا (مثال: اشرح لي الفرق بين Primary Key و Foreign Key من المحاضرة)..."
            value={input}
            onChange={e => setInput(e.target.value)}
            disabled={!selectedCourseId || sending}
          />
          <button type="submit" className="btn btn-primary" disabled={!selectedCourseId || sending}>
            <Send size={16} /> إرسال
          </button>
        </form>
      </div>
    </div>
  );
}
