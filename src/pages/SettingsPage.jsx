import React, { useState } from 'react';
import { Settings, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../api';

export default function SettingsPage({ user, aiStatus, onUserUpdated, lang, onLangChange, theme, onThemeChange }) {
  const [form, setForm] = useState({
    name: user?.name || '',
    university: user?.university || '',
    major: user?.major || '',
    daily_hours: user?.daily_hours || 4,
    sleep_hours: user?.sleep_hours || 7.5,
    ai_provider: user?.ai_provider || 'gemini',
    ai_model: user?.ai_model || '',
    ai_base_url: user?.ai_base_url || '',
    ai_api_key: ''
  });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const payload = { ...form };
      if (!payload.ai_api_key) delete payload.ai_api_key;
      const res = await api('/settings', { method: 'PUT', body: JSON.stringify(payload) });
      onUserUpdated(res.user, res.ai_status);
      setForm(f => ({ ...f, ai_api_key: '' }));
      setMsg('تم حفظ الإعدادات بنجاح.');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setSaving(false);
    }
  }

  async function clearKey() {
    const res = await api('/settings', { method: 'PUT', body: JSON.stringify({ ai_api_key: '__CLEAR__' }) });
    onUserUpdated(res.user, res.ai_status);
    setMsg('تم حذف مفتاح API الخاص بحسابك.');
  }

  async function testAi() {
    setTesting(true);
    setMsg('');
    setErr('');
    try {
      const res = await api('/settings/test-ai', { method: 'POST' });
      setMsg(`نجح الاتصال بـ ${res.provider} (${res.model}): ${res.reply}`);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1>الإعدادات والربط الذكي (API)</h1>
          <p>إدارة الحساب، تفضيلات المذاكرة، اللغة، المظهر، ومفتاح نموذج الذكاء الاصطناعي.</p>
        </div>
      </div>

      {msg && <div className="alert alert-success"><CheckCircle2 size={17} /> {msg}</div>}
      {err && <div className="alert alert-danger"><AlertCircle size={17} /> {err}</div>}

      <form onSubmit={save} className="stack" style={{ gap: 18 }}>
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: 14 }}><Settings size={18} color="var(--primary)" /> الملف الأكاديمي والتفضيلات</h2>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">الاسم الكامل</label>
              <input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">الجامعة</label>
              <input className="input" value={form.university} onChange={e => setForm({ ...form, university: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">ساعات المذاكرة اليومية</label>
              <input className="input" type="number" min="1" max="14" step="0.5" value={form.daily_hours} onChange={e => setForm({ ...form, daily_hours: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">ساعات النوم اليومية</label>
              <input className="input" type="number" min="4" max="12" step="0.5" value={form.sleep_hours} onChange={e => setForm({ ...form, sleep_hours: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">اللغة الافتراضية</label>
              <select className="select" value={lang} onChange={e => onLangChange(e.target.value)}>
                <option value="ar">العربية (RTL — افتراضي)</option>
                <option value="en">English (LTR)</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">المظهر</label>
              <select className="select" value={theme} onChange={e => onThemeChange(e.target.value)}>
                <option value="light">الوضع النهاري</option>
                <option value="dark">الوضع الليلي</option>
              </select>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="row-between" style={{ marginBottom: 14 }}>
            <h2 className="card-title"><KeyRound size={18} color="var(--primary)" /> ربط نموذج الذكاء الاصطناعي (AI API)</h2>
            <span className={`badge ${aiStatus?.configured ? 'badge-success' : 'badge-warning'}`}>
              {aiStatus?.configured ? `متصل (${aiStatus.provider})` : 'غير مضبوط'}
            </span>
          </div>
          <div className="alert alert-info" style={{ marginBottom: 14 }}>
            <div>
              <strong>الخدمات الخارجية الاختيارية:</strong> يعمل استخراج الملفات، البحث (RAG)، الاستراتيجية الأكاديمية، خطة المذاكرة، المراجعة المتباعدة، ودفتر الأخطاء محليًا بالكامل. ولتفعيل <strong>المدرس الذكي</strong>، <strong>OCR للصور</strong>، <strong>توليد الامتحانات</strong>، و<strong>التحليل العميق</strong>، أدخل مفتاح Gemini API أو OpenAI API أدناه (أو في ملف <code>.env</code>).
            </div>
          </div>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">مزود الذكاء الاصطناعي</label>
              <select className="select" value={form.ai_provider} onChange={e => setForm({ ...form, ai_provider: e.target.value })}>
                <option value="gemini">Google Gemini (موصى به)</option>
                <option value="openai">OpenAI / متوافق مع OpenAI</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">النموذج (Model — اختياري)</label>
              <input className="input" dir="ltr" placeholder={form.ai_provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'} value={form.ai_model} onChange={e => setForm({ ...form, ai_model: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">مفتاح API {user?.has_user_api_key ? '(محفوظ — اتركه فارغًا للإبقاء عليه)' : ''}</label>
              <input className="input" type="password" dir="ltr" placeholder="AIza... أو sk-..." value={form.ai_api_key} onChange={e => setForm({ ...form, ai_api_key: e.target.value })} />
            </div>
            {form.ai_provider === 'openai' && (
              <div className="form-group">
                <label className="form-label">Base URL (اختياري)</label>
                <input className="input" dir="ltr" placeholder="https://api.openai.com/v1" value={form.ai_base_url} onChange={e => setForm({ ...form, ai_base_url: e.target.value })} />
              </div>
            )}
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</button>
            <button type="button" className="btn btn-secondary" disabled={testing} onClick={testAi}>{testing ? 'جاري الاختبار...' : 'اختبار الاتصال الذكي'}</button>
            {user?.has_user_api_key && (
              <button type="button" className="btn btn-danger-soft" onClick={clearKey}>حذف المفتاح</button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
