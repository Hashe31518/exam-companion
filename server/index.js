import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { db, initDatabase, recalculateCourseReadiness, sanitizeUser } from './db.js';
import { hashPassword, verifyPassword, signToken, setAuthCookie, clearAuthCookie, requireAuth } from './auth.js';
import { extractDocumentContent, buildChunks, extractStructuredHeuristic, retrieveRelevantChunks } from './textProcessor.js';
import { resolveAiConfig, callLLM, performImageOCR, safeParseJson } from './ai.js';
import {
  todayISO,
  daysUntil,
  buildAcademicStrategy,
  generateSmartStudyPlan,
  generateEmergencyPlan,
  applySM2,
  analyzePastExamsHeuristic
} from './strategyEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');
const uploadsDir = path.join(rootDir, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

initDatabase();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase().slice(0, 10);
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${safeExt}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024 }
});

/* ======================== HEALTH & AUTH ======================== */

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'Exam Companion API', timestamp: new Date().toISOString() });
});

app.post('/api/auth/register', (req, res) => {
  const { name, email, password, university = '', major = '', year = '' } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password || password.length < 6) {
    return res.status(400).json({ error: 'يرجى إدخال الاسم والبريد الإلكتروني وكلمة مرور لا تقل عن 6 أحرف' });
  }
  const normalizedEmail = email.trim().toLowerCase();
  const exists = db.prepare(`SELECT id FROM users WHERE email = ?`).get(normalizedEmail);
  if (exists) {
    return res.status(409).json({ error: 'هذا البريد الإلكتروني مسجل بالفعل' });
  }
  const passwordHash = hashPassword(password);
  const info = db.prepare(`
    INSERT INTO users (name, email, password_hash, university, major, year)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(name.trim(), normalizedEmail, passwordHash, university.trim(), major.trim(), year.trim());

  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(info.lastInsertRowid);
  const token = signToken(user.id);
  setAuthCookie(res, token);
  res.status(201).json({ user: sanitizeUser(user), token, ai_status: { configured: resolveAiConfig(user).configured, source: resolveAiConfig(user).source, provider: resolveAiConfig(user).provider } });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email?.trim() || !password) {
    return res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور' });
  }
  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email.trim().toLowerCase());
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
  }
  const token = signToken(user.id);
  setAuthCookie(res, token);
  const ai = resolveAiConfig(user);
  res.json({ user: sanitizeUser(user), token, ai_status: { configured: ai.configured, source: ai.source, provider: ai.provider, model: ai.model } });
});

app.post('/api/auth/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const ai = resolveAiConfig(req.user);
  res.json({
    user: req.safeUser,
    ai_status: { configured: ai.configured, source: ai.source, provider: ai.provider, model: ai.model }
  });
});

/* ======================== SETTINGS & ONBOARDING ======================== */

app.put('/api/settings', requireAuth, (req, res) => {
  const {
    name, university, major, year,
    daily_hours, sleep_hours, preferred_lang, theme,
    ai_provider, ai_api_key, ai_model, ai_base_url,
    onboarding_completed
  } = req.body || {};

  const current = req.user;
  const nextApiKey = ai_api_key === undefined ? current.ai_api_key : (ai_api_key === '__CLEAR__' ? '' : ai_api_key.trim());

  db.prepare(`
    UPDATE users SET
      name = ?, university = ?, major = ?, year = ?,
      daily_hours = ?, sleep_hours = ?, preferred_lang = ?, theme = ?,
      ai_provider = ?, ai_api_key = ?, ai_model = ?, ai_base_url = ?,
      onboarding_completed = ?
    WHERE id = ?
  `).run(
    name?.trim() || current.name,
    university ?? current.university,
    major ?? current.major,
    year ?? current.year,
    Number(daily_hours) > 0 ? Number(daily_hours) : current.daily_hours,
    Number(sleep_hours) > 0 ? Number(sleep_hours) : current.sleep_hours,
    preferred_lang || current.preferred_lang,
    theme || current.theme,
    ai_provider ?? current.ai_provider,
    nextApiKey,
    ai_model ?? current.ai_model,
    ai_base_url ?? current.ai_base_url,
    onboarding_completed !== undefined ? (onboarding_completed ? 1 : 0) : current.onboarding_completed,
    current.id
  );

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(current.id);
  const ai = resolveAiConfig(updated);
  res.json({
    user: sanitizeUser(updated),
    ai_status: { configured: ai.configured, source: ai.source, provider: ai.provider, model: ai.model }
  });
});

app.post('/api/settings/test-ai', requireAuth, async (req, res) => {
  try {
    const result = await callLLM({
      user: req.user,
      systemPrompt: 'أجب باختصار شديد.',
      prompt: 'قل: تم الاتصال بنجاح بـ Exam Companion.',
      temperature: 0.1
    });
    res.json({ ok: true, provider: result.provider, model: result.model, reply: result.text.trim() });
  } catch (err) {
    res.status(err.code === 'AI_NOT_CONFIGURED' ? 400 : 502).json({ error: err.message, code: err.code || 'AI_ERROR' });
  }
});

app.post('/api/onboarding/complete', requireAuth, (req, res) => {
  const { daily_hours, sleep_hours, university, major, year } = req.body || {};
  db.prepare(`
    UPDATE users SET
      daily_hours = ?, sleep_hours = ?, university = ?, major = ?, year = ?, onboarding_completed = 1
    WHERE id = ?
  `).run(
    Number(daily_hours) > 0 ? Number(daily_hours) : req.user.daily_hours,
    Number(sleep_hours) > 0 ? Number(sleep_hours) : req.user.sleep_hours,
    university ?? req.user.university,
    major ?? req.user.major,
    year ?? req.user.year,
    req.user.id
  );
  const updatedUser = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id);
  const planResult = generateSmartStudyPlan(updatedUser, { days: 7, preserveCompleted: true });
  res.json({ user: sanitizeUser(updatedUser), ...planResult });
});

/* ======================== DASHBOARD & ANALYTICS ======================== */

app.get('/api/dashboard', requireAuth, (req, res) => {
  const uid = req.user.id;
  const today = todayISO();

  const courses = db.prepare(`SELECT * FROM courses WHERE user_id = ? ORDER BY exam_date ASC, created_at DESC`).all(uid)
    .map(c => ({
      ...c,
      days_left: c.exam_date ? daysUntil(c.exam_date) : null,
      doc_count: db.prepare(`SELECT COUNT(*) as cnt FROM documents WHERE user_id = ? AND course_id = ?`).get(uid, c.id).cnt,
      topic_count: db.prepare(`SELECT COUNT(*) as cnt FROM topics WHERE user_id = ? AND course_id = ?`).get(uid, c.id).cnt,
      weak_count: db.prepare(`SELECT COUNT(*) as cnt FROM topics WHERE user_id = ? AND course_id = ? AND mastery_status = 'weak'`).get(uid, c.id).cnt
    }));

  const todayTasks = db.prepare(`
    SELECT st.*, c.name as course_name, c.color as course_color
    FROM study_tasks st
    LEFT JOIN courses c ON st.course_id = c.id
    WHERE st.user_id = ? AND st.scheduled_date = ?
    ORDER BY st.status ASC, st.priority ASC, st.id ASC
  `).all(uid, today);

  const overdueTasks = db.prepare(`
    SELECT st.*, c.name as course_name, c.color as course_color
    FROM study_tasks st
    LEFT JOIN courses c ON st.course_id = c.id
    WHERE st.user_id = ? AND st.scheduled_date < ? AND st.status = 'pending'
    ORDER BY st.scheduled_date ASC
  `).all(uid, today);

  const allTopics = db.prepare(`SELECT mastery_status, course_id, title, id, mistake_count FROM topics WHERE user_id = ?`).all(uid);
  const masteryBreakdown = { strong: 0, good: 0, needs_review: 0, weak: 0, not_studied: 0 };
  for (const t of allTopics) {
    masteryBreakdown[t.mastery_status] = (masteryBreakdown[t.mastery_status] || 0) + 1;
  }

  const weakTopics = allTopics
    .filter(t => t.mastery_status === 'weak' || t.mastery_status === 'needs_review')
    .slice(0, 6)
    .map(t => {
      const c = courses.find(x => x.id === t.course_id);
      return { ...t, course_name: c?.name || '', course_color: c?.color || '#0f766e' };
    });

  const strongTopics = allTopics
    .filter(t => t.mastery_status === 'strong')
    .slice(0, 6)
    .map(t => {
      const c = courses.find(x => x.id === t.course_id);
      return { ...t, course_name: c?.name || '', course_color: c?.color || '#0f766e' };
    });

  const weekMinutes = db.prepare(`
    SELECT COALESCE(SUM(duration_minutes), 0) as total
    FROM study_sessions
    WHERE user_id = ? AND started_at >= datetime('now', '-7 days')
  `).get(uid).total;

  const todayMinutes = db.prepare(`
    SELECT COALESCE(SUM(duration_minutes), 0) as total
    FROM study_sessions
    WHERE user_id = ? AND date(started_at) = date('now')
  `).get(uid).total;

  const totalHoursAll = db.prepare(`SELECT COALESCE(SUM(duration_minutes), 0) as total FROM study_sessions WHERE user_id = ?`).get(uid).total / 60;
  const dueCardsCount = db.prepare(`SELECT COUNT(*) as cnt FROM flashcards WHERE user_id = ? AND next_review_date <= ?`).get(uid, today).cnt;
  const openMistakesCount = db.prepare(`SELECT COUNT(*) as cnt FROM mistakes WHERE user_id = ? AND status = 'open'`).get(uid).cnt;

  const completedToday = todayTasks.filter(t => t.status === 'completed').length;
  const remainingToday = todayTasks.filter(t => t.status !== 'completed').length;

  const recommendations = [];
  const urgentCourse = courses.find(c => c.days_left !== null && c.days_left <= 4 && c.readiness_score < 70);
  if (urgentCourse) {
    recommendations.push({
      type: 'urgent',
      title: `امتحان «${urgentCourse.name}» بعد ${urgentCourse.days_left} أيام`,
      action: 'افتح وضع الطوارئ لإنشاء خطة إنقاذ واقعية بالساعات.',
      target: 'emergency'
    });
  }
  if (overdueTasks.length > 0) {
    recommendations.push({
      type: 'warning',
      title: `لديك ${overdueTasks.length} مهام متأخرة من أيام سابقة`,
      action: 'أعد موازنة خطة المذاكرة تلقائيًا لتوزيعها بدون ضغط.',
      target: 'plan'
    });
  }
  if (dueCardsCount > 0) {
    recommendations.push({
      type: 'info',
      title: `${dueCardsCount} بطاقات ومراجعات مستحقة اليوم`,
      action: 'ابدأ جلسة المراجعة المتباعدة السريعة الآن لتثبيت الحفظ.',
      target: 'revision'
    });
  }
  if (openMistakesCount > 0) {
    recommendations.push({
      type: 'info',
      title: `${openMistakesCount} أخطاء مفتوحة في دفتر الأخطاء`,
      action: 'أعد اختبارها حتى تتحول نقاط الضعف إلى نقاط قوة.',
      target: 'mistakes'
    });
  }
  if (courses.length === 0) {
    recommendations.push({
      type: 'start',
      title: 'ابدأ بإضافة موادك الدراسية',
      action: 'ارفع محاضراتك والامتحانات السابقة ليبدأ التحليل الذكي.',
      target: 'courses'
    });
  }

  const ai = resolveAiConfig(req.user);

  res.json({
    upcoming_exams: courses.filter(c => c.exam_date).slice(0, 6),
    courses,
    today_tasks: todayTasks,
    overdue_tasks: overdueTasks,
    task_stats: { completed: completedToday, remaining: remainingToday, total: todayTasks.length },
    mastery_breakdown: masteryBreakdown,
    weak_topics: weakTopics,
    strong_topics: strongTopics,
    study_stats: {
      today_minutes: todayMinutes,
      week_hours: Number((weekMinutes / 60).toFixed(1)),
      total_hours: Number(totalHoursAll.toFixed(1)),
      due_cards: dueCardsCount,
      open_mistakes: openMistakesCount
    },
    recommendations,
    ai_status: { configured: ai.configured, source: ai.source, provider: ai.provider, model: ai.model }
  });
});

app.get('/api/analytics', requireAuth, (req, res) => {
  const uid = req.user.id;
  const courses = db.prepare(`SELECT * FROM courses WHERE user_id = ?`).all(uid);
  const exams = db.prepare(`SELECT id, course_id, title, score, total_points, submitted_at FROM exams WHERE user_id = ? AND status = 'graded' ORDER BY submitted_at ASC`).all(uid);
  const topics = db.prepare(`SELECT course_id, mastery_status FROM topics WHERE user_id = ?`).all(uid);
  const sessions = db.prepare(`
    SELECT date(started_at) as day, SUM(duration_minutes) as minutes
    FROM study_sessions
    WHERE user_id = ? AND started_at >= datetime('now', '-14 days')
    GROUP BY date(started_at)
    ORDER BY day ASC
  `).all(uid);

  const courseBreakdown = courses.map(c => {
    const ct = topics.filter(t => t.course_id === c.id);
    const done = ct.filter(t => t.mastery_status === 'strong' || t.mastery_status === 'good').length;
    const cExams = exams.filter(e => e.course_id === c.id && e.total_points > 0);
    const avgScore = cExams.length > 0 ? Math.round(cExams.reduce((s, e) => s + (e.score / e.total_points) * 100, 0) / cExams.length) : 0;
    const minutes = db.prepare(`SELECT COALESCE(SUM(duration_minutes), 0) as m FROM study_sessions WHERE user_id = ? AND course_id = ?`).get(uid, c.id).m;
    return {
      id: c.id,
      name: c.name,
      color: c.color,
      readiness: c.readiness_score || 0,
      completion_pct: ct.length > 0 ? Math.round((done / ct.length) * 100) : 0,
      total_topics: ct.length,
      mastered_topics: done,
      avg_exam_score: avgScore,
      study_hours: Number((minutes / 60).toFixed(1)),
      exam_date: c.exam_date,
      days_left: c.exam_date ? daysUntil(c.exam_date) : null
    };
  });

  res.json({
    course_breakdown: courseBreakdown,
    exam_history: exams.map(e => ({
      ...e,
      percent: e.total_points > 0 ? Math.round((e.score / e.total_points) * 100) : 0,
      course_name: courses.find(c => c.id === e.course_id)?.name || ''
    })),
    study_trend: sessions
  });
});

/* ======================== COURSES ======================== */

app.get('/api/courses', requireAuth, (req, res) => {
  const uid = req.user.id;
  const courses = db.prepare(`SELECT * FROM courses WHERE user_id = ? ORDER BY created_at DESC`).all(uid)
    .map(c => ({
      ...c,
      days_left: c.exam_date ? daysUntil(c.exam_date) : null,
      doc_count: db.prepare(`SELECT COUNT(*) as cnt FROM documents WHERE user_id = ? AND course_id = ?`).get(uid, c.id).cnt,
      topic_count: db.prepare(`SELECT COUNT(*) as cnt FROM topics WHERE user_id = ? AND course_id = ?`).get(uid, c.id).cnt,
      past_exam_count: db.prepare(`SELECT COUNT(*) as cnt FROM documents WHERE user_id = ? AND course_id = ? AND doc_category = 'past_exam'`).get(uid, c.id).cnt
    }));
  res.json({ courses });
});

app.post('/api/courses', requireAuth, (req, res) => {
  const { name, code = '', instructor = '', color = '#0f766e', exam_date = '', difficulty = 3, credit_hours = 3, description = '' } = req.body || {};
  if (!name?.trim()) return res.status(400).json({ error: 'اسم المادة مطلوب' });
  const info = db.prepare(`
    INSERT INTO courses (user_id, name, code, instructor, color, exam_date, difficulty, credit_hours, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, name.trim(), code.trim(), instructor.trim(), color, exam_date, Number(difficulty) || 3, Number(credit_hours) || 3, description.trim());
  const course = db.prepare(`SELECT * FROM courses WHERE id = ?`).get(info.lastInsertRowid);
  res.status(201).json({ course });
});

app.get('/api/courses/:id', requireAuth, (req, res) => {
  const courseId = Number(req.params.id);
  const course = db.prepare(`SELECT * FROM courses WHERE id = ? AND user_id = ?`).get(courseId, req.user.id);
  if (!course) return res.status(404).json({ error: 'المادة غير موجودة' });
  const documents = db.prepare(`SELECT id, course_id, original_name, mime_type, file_size, doc_category, page_count, word_count, ocr_used, status, analysis_json, error_message, created_at FROM documents WHERE course_id = ? AND user_id = ? ORDER BY created_at DESC`).all(courseId, req.user.id)
    .map(d => ({ ...d, analysis: safeParseJson(d.analysis_json, {}) }));
  const topics = db.prepare(`SELECT * FROM topics WHERE course_id = ? AND user_id = ? ORDER BY id ASC`).all(courseId, req.user.id);
  const formulas = db.prepare(`SELECT * FROM formulas WHERE course_id = ? AND user_id = ? ORDER BY id DESC`).all(courseId, req.user.id);
  res.json({ course: { ...course, days_left: course.exam_date ? daysUntil(course.exam_date) : null }, documents, topics, formulas });
});

app.put('/api/courses/:id', requireAuth, (req, res) => {
  const courseId = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM courses WHERE id = ? AND user_id = ?`).get(courseId, req.user.id);
  if (!existing) return res.status(404).json({ error: 'المادة غير موجودة' });
  const { name, code, instructor, color, exam_date, difficulty, credit_hours, description } = req.body || {};
  db.prepare(`
    UPDATE courses SET name = ?, code = ?, instructor = ?, color = ?, exam_date = ?, difficulty = ?, credit_hours = ?, description = ?
    WHERE id = ? AND user_id = ?
  `).run(
    name?.trim() || existing.name,
    code ?? existing.code,
    instructor ?? existing.instructor,
    color ?? existing.color,
    exam_date ?? existing.exam_date,
    Number(difficulty) || existing.difficulty,
    Number(credit_hours) || existing.credit_hours,
    description ?? existing.description,
    courseId,
    req.user.id
  );
  const course = db.prepare(`SELECT * FROM courses WHERE id = ?`).get(courseId);
  res.json({ course });
});

app.delete('/api/courses/:id', requireAuth, (req, res) => {
  const courseId = Number(req.params.id);
  const docs = db.prepare(`SELECT stored_name FROM documents WHERE course_id = ? AND user_id = ?`).all(courseId, req.user.id);
  for (const d of docs) {
    try { fs.unlinkSync(path.join(uploadsDir, d.stored_name)); } catch {}
  }
  db.prepare(`DELETE FROM courses WHERE id = ? AND user_id = ?`).run(courseId, req.user.id);
  res.json({ ok: true });
});

/* ======================== DOCUMENT UPLOAD, OCR & RAG ======================== */

app.post('/api/courses/:id/documents', requireAuth, upload.single('file'), async (req, res) => {
  const courseId = Number(req.params.id);
  const course = db.prepare(`SELECT * FROM courses WHERE id = ? AND user_id = ?`).get(courseId, req.user.id);
  if (!course) return res.status(404).json({ error: 'المادة غير موجودة' });
  if (!req.file) return res.status(400).json({ error: 'لم يتم اختيار ملف' });

  const docCategory = req.body?.doc_category || 'lecture';
  const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8') || req.file.originalname;
  const aiCfg = resolveAiConfig(req.user);

  try {
    const extracted = await extractDocumentContent(
      req.file.path,
      originalName,
      req.file.mimetype,
      aiCfg.configured ? (fp, mt) => performImageOCR(req.user, fp, mt) : null
    );

    let analysis = extractStructuredHeuristic(extracted.sections, originalName);
    let aiEnhanced = false;

    // Optional AI deep extraction when API key is configured & text is non-empty
    if (aiCfg.configured && extracted.fullText.trim().length >= 40) {
      try {
        const snippet = extracted.fullText.slice(0, 14000);
        const aiRes = await callLLM({
          user: req.user,
          systemPrompt: 'أنت محلل مناهج جامعية خبير. استخرج بنية الملف بدقة بصيغة JSON فقط باللغة العربية مع حفظ المصطلحات الإنجليزية المهمة وترجمتها.',
          prompt: `حلل هذا الملف (${originalName}) وأرجع JSON بالمفاتيح التالية:\n{"topics":[{"title":"...","source":"..."}],"definitions":[{"text":"...","source":"..."}],"formulas":[{"expression":"...","explanation":"...","source":"..."}],"keyIdeas":[{"text":"...","source":"..."}],"exercises":[{"text":"...","source":"..."}],"relations":["..."]}\n\nالنص:\n${snippet}`,
          jsonMode: true,
          temperature: 0.2
        });
        const parsed = safeParseJson(aiRes.text);
        if (parsed && Array.isArray(parsed.topics)) {
          analysis = {
            topics: parsed.topics.length ? parsed.topics : analysis.topics,
            definitions: Array.isArray(parsed.definitions) ? parsed.definitions : analysis.definitions,
            formulas: Array.isArray(parsed.formulas) ? parsed.formulas : analysis.formulas,
            keyIdeas: Array.isArray(parsed.keyIdeas) ? parsed.keyIdeas : analysis.keyIdeas,
            exercises: Array.isArray(parsed.exercises) ? parsed.exercises : analysis.exercises,
            relations: Array.isArray(parsed.relations) ? parsed.relations : []
          };
          aiEnhanced = true;
        }
      } catch (e) {
        console.warn('AI deep analysis skipped:', e.message);
      }
    }

    const status = extracted.needsOcr && !extracted.fullText.trim() ? 'needs_ocr_key' : 'ready';
    const docInfo = db.prepare(`
      INSERT INTO documents (user_id, course_id, original_name, stored_name, mime_type, file_size, doc_category, page_count, word_count, ocr_used, status, extracted_text, analysis_json, error_message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user.id, courseId, originalName, req.file.filename, req.file.mimetype || '', req.file.size,
      docCategory, extracted.pageCount || 1, extracted.wordCount || 0, extracted.ocrUsed ? 1 : 0,
      status, extracted.fullText || '', JSON.stringify({ ...analysis, ai_enhanced: aiEnhanced }),
      status === 'needs_ocr_key' ? 'هذا الملف مصوّر (صورة/PDF ممسوح ضوئيًا). أضف مفتاح API في الإعدادات لتفعيل OCR الذكي واستخراج النص تلقائيًا.' : ''
    );

    const documentId = Number(docInfo.lastInsertRowid);

    // Save chunks for RAG retrieval
    const chunks = buildChunks(extracted.sections);
    const insertChunk = db.prepare(`
      INSERT INTO document_chunks (user_id, course_id, document_id, source_name, page_or_slide, chunk_index, content, normalized_content)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const ch of chunks) {
      insertChunk.run(req.user.id, courseId, documentId, originalName, ch.page_or_slide, ch.chunk_index, ch.content, ch.normalized_content);
    }

    // Auto-populate topics into Academic Memory
    const insertTopic = db.prepare(`
      INSERT INTO topics (user_id, course_id, document_id, title, summary, source_ref, difficulty, importance, mastery_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'not_studied')
    `);
    for (const t of (analysis.topics || []).slice(0, 12)) {
      if (!t?.title) continue;
      const exists = db.prepare(`SELECT id FROM topics WHERE user_id = ? AND course_id = ? AND title = ?`).get(req.user.id, courseId, t.title.slice(0, 140));
      if (!exists) {
        insertTopic.run(req.user.id, courseId, documentId, t.title.slice(0, 140), t.summary || '', t.source || originalName, 3, 3);
      }
    }

    // Auto-populate formulas into Formula Bank
    const insertFormula = db.prepare(`
      INSERT INTO formulas (user_id, course_id, document_id, title, expression, explanation, source_ref)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const f of (analysis.formulas || []).slice(0, 10)) {
      const expr = f.expression || f.text || '';
      if (!expr) continue;
      insertFormula.run(req.user.id, courseId, documentId, f.title || expr.slice(0, 45), expr, f.explanation || '', f.source || originalName);
    }

    // Auto-populate definitions into Flashcards
    const insertCard = db.prepare(`
      INSERT INTO flashcards (user_id, course_id, front, back, card_type, source_ref, next_review_date)
      VALUES (?, ?, ?, ?, 'definition', ?, ?)
    `);
    for (const d of (analysis.definitions || []).slice(0, 8)) {
      const txt = d.text || '';
      if (txt.length < 20) continue;
      const parts = txt.split(/[:\-–]|هو|هي|is defined as/i);
      const front = parts[0]?.trim().slice(0, 90) || txt.slice(0, 60);
      insertCard.run(req.user.id, courseId, `ما المقصود بـ: ${front}؟`, txt, d.source || originalName, todayISO());
    }

    recalculateCourseReadiness(req.user.id, courseId);
    const savedDoc = db.prepare(`SELECT id, course_id, original_name, mime_type, file_size, doc_category, page_count, word_count, ocr_used, status, analysis_json, error_message, created_at FROM documents WHERE id = ?`).get(documentId);
    res.status(201).json({
      document: { ...savedDoc, analysis: safeParseJson(savedDoc.analysis_json, {}) },
      chunks_indexed: chunks.length,
      ai_enhanced: aiEnhanced
    });
  } catch (err) {
    try { fs.unlinkSync(req.file.path); } catch {}
    res.status(400).json({ error: err.message || 'تعذر معالجة الملف' });
  }
});

app.delete('/api/documents/:id', requireAuth, (req, res) => {
  const doc = db.prepare(`SELECT * FROM documents WHERE id = ? AND user_id = ?`).get(Number(req.params.id), req.user.id);
  if (!doc) return res.status(404).json({ error: 'الملف غير موجود' });
  try { fs.unlinkSync(path.join(uploadsDir, doc.stored_name)); } catch {}
  db.prepare(`DELETE FROM documents WHERE id = ? AND user_id = ?`).run(doc.id, req.user.id);
  recalculateCourseReadiness(req.user.id, doc.course_id);
  res.json({ ok: true });
});

app.get('/api/courses/:id/search', requireAuth, (req, res) => {
  const courseId = Number(req.params.id);
  const q = String(req.query.q || '').trim();
  const chunks = db.prepare(`SELECT source_name, page_or_slide, content, normalized_content FROM document_chunks WHERE user_id = ? AND course_id = ?`).all(req.user.id, courseId);
  const hits = retrieveRelevantChunks(chunks, q, 8).map(h => ({
    source_name: h.source_name,
    page_or_slide: h.page_or_slide,
    content: h.content.slice(0, 450),
    score: Number((h.score || 0).toFixed(2))
  }));
  res.json({ results: hits });
});

/* ======================== TOPICS & ACADEMIC MEMORY ======================== */

app.get('/api/memory', requireAuth, (req, res) => {
  const uid = req.user.id;
  const topics = db.prepare(`
    SELECT t.*, c.name as course_name, c.color as course_color
    FROM topics t
    JOIN courses c ON t.course_id = c.id
    WHERE t.user_id = ?
    ORDER BY CASE t.mastery_status WHEN 'weak' THEN 1 WHEN 'needs_review' THEN 2 WHEN 'not_studied' THEN 3 WHEN 'good' THEN 4 ELSE 5 END, t.mistake_count DESC
  `).all(uid);
  const courses = db.prepare(`SELECT id, name, color, readiness_score FROM courses WHERE user_id = ?`).all(uid);
  const recentExams = db.prepare(`
    SELECT e.id, e.title, e.score, e.total_points, e.submitted_at, c.name as course_name
    FROM exams e JOIN courses c ON e.course_id = c.id
    WHERE e.user_id = ? AND e.status = 'graded'
    ORDER BY e.submitted_at DESC LIMIT 10
  `).all(uid);
  res.json({ topics, courses, recent_exams: recentExams });
});

app.post('/api/topics', requireAuth, (req, res) => {
  const { course_id, title, summary = '', source_ref = '', difficulty = 3, importance = 3, mastery_status = 'not_studied' } = req.body || {};
  if (!course_id || !title?.trim()) return res.status(400).json({ error: 'المادة وعنوان الموضوع مطلوبان' });
  const scoreMap = { strong: 95, good: 75, needs_review: 50, weak: 25, not_studied: 0 };
  const info = db.prepare(`
    INSERT INTO topics (user_id, course_id, title, summary, source_ref, difficulty, importance, mastery_status, mastery_score)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, Number(course_id), title.trim(), summary.trim(), source_ref.trim(), Number(difficulty) || 3, Number(importance) || 3, mastery_status, scoreMap[mastery_status] ?? 0);
  recalculateCourseReadiness(req.user.id, Number(course_id));
  const topic = db.prepare(`SELECT * FROM topics WHERE id = ?`).get(info.lastInsertRowid);
  res.status(201).json({ topic });
});

app.put('/api/topics/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM topics WHERE id = ? AND user_id = ?`).get(id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'الموضوع غير موجود' });
  const { mastery_status, difficulty, importance, summary } = req.body || {};
  const scoreMap = { strong: 95, good: 75, needs_review: 50, weak: 25, not_studied: 0 };
  const nextStatus = mastery_status || existing.mastery_status;
  db.prepare(`
    UPDATE topics SET mastery_status = ?, mastery_score = ?, difficulty = ?, importance = ?, summary = ?, last_reviewed_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(nextStatus, scoreMap[nextStatus] ?? existing.mastery_score, Number(difficulty) || existing.difficulty, Number(importance) || existing.importance, summary ?? existing.summary, id, req.user.id);
  recalculateCourseReadiness(req.user.id, existing.course_id);
  res.json({ topic: db.prepare(`SELECT * FROM topics WHERE id = ?`).get(id) });
});

app.delete('/api/topics/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT course_id FROM topics WHERE id = ? AND user_id = ?`).get(id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'الموضوع غير موجود' });
  db.prepare(`DELETE FROM topics WHERE id = ? AND user_id = ?`).run(id, req.user.id);
  recalculateCourseReadiness(req.user.id, existing.course_id);
  res.json({ ok: true });
});

/* ======================== AI SUBJECT TUTOR (RAG) ======================== */

app.get('/api/courses/:id/tutor/messages', requireAuth, (req, res) => {
  const courseId = Number(req.params.id);
  const messages = db.prepare(`SELECT * FROM tutor_messages WHERE user_id = ? AND course_id = ? ORDER BY id ASC`).all(req.user.id, courseId)
    .map(m => ({ ...m, citations: safeParseJson(m.citations_json, []) }));
  res.json({ messages });
});

app.delete('/api/courses/:id/tutor/messages', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM tutor_messages WHERE user_id = ? AND course_id = ?`).run(req.user.id, Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/courses/:id/tutor/chat', requireAuth, async (req, res) => {
  const courseId = Number(req.params.id);
  const { message, mode = 'explain' } = req.body || {};
  if (!message?.trim()) return res.status(400).json({ error: 'اكتب سؤالك أولاً' });

  const course = db.prepare(`SELECT * FROM courses WHERE id = ? AND user_id = ?`).get(courseId, req.user.id);
  if (!course) return res.status(404).json({ error: 'المادة غير موجودة' });

  // Retrieve relevant chunks from uploaded files
  const allChunks = db.prepare(`SELECT source_name, page_or_slide, content, normalized_content FROM document_chunks WHERE user_id = ? AND course_id = ?`).all(req.user.id, courseId);
  const hits = retrieveRelevantChunks(allChunks, message, 5);
  const citations = hits.map(h => ({
    source_name: h.source_name,
    page_or_slide: h.page_or_slide,
    excerpt: h.content.slice(0, 220)
  }));

  // Get academic memory context (weak topics & history)
  const weakTopics = db.prepare(`SELECT title FROM topics WHERE user_id = ? AND course_id = ? AND mastery_status IN ('weak', 'needs_review') LIMIT 6`).all(req.user.id, courseId).map(t => t.title);
  const recentMsgs = db.prepare(`SELECT role, content FROM tutor_messages WHERE user_id = ? AND course_id = ? ORDER BY id DESC LIMIT 6`).all(req.user.id, courseId).reverse();

  // Persist user message
  db.prepare(`INSERT INTO tutor_messages (user_id, course_id, role, mode, content) VALUES (?, ?, 'user', ?, ?)`).run(req.user.id, courseId, mode, message.trim());

  const modeInstructions = {
    explain: 'اشرح الموضوع من الصفر وبالتدريج بأسلوب واضح ومبسّط للطالب الجامعي.',
    simplify: 'بسّط الفكرة الصعبة بمثال عملي وتشبيه واضح دون إخلال بالدقة العلمية.',
    solve: 'حل المسألة خطوة بخطوة مع توضيح القانون المستخدم وسبب كل خطوة.',
    translate_explain: 'ترجم السؤال الإنجليزي بدقة ثم اشرحه بالعربية مع الاحتفاظ بالمصطلحات الإنجليزية بين قوسين.',
    similar_practice: 'أنشئ مسألة أو سؤالًا تدريبيًا مشابهًا لاختبار الفهم بدون إفساد الفكرة.',
    quiz_me: 'اختبر فهم الطالب بطرح 1–3 أسئلة فقط دون إظهار الإجابات مسبقًا.',
    review: 'قدّم مراجعة سريعة ومنظمة لأهم النقاط التي يجب تذكرها في هذا الموضوع.'
  };

  const contextBlock = hits.length > 0
    ? hits.map((h, i) => `[مصدر ${i + 1}: ${h.source_name} — ${h.page_or_slide}]\n${h.content}`).join('\n\n')
    : 'لا توجد مقاطع مطابقة في الملفات المرفوعة بعد.';

  const aiCfg = resolveAiConfig(req.user);
  let replyText = '';
  let aiPowered = 0;

  if (aiCfg.configured) {
    try {
      const systemPrompt = `أنت المدرس الذكي (AI Subject Tutor) لمادة "${course.name}" في منصة Exam Companion.
- اشرح دائمًا باللغة العربية الواضحة، مع الاحتفاظ بالمصطلحات الأكاديمية الإنجليزية وترجمتها.
- أسلوب الاستجابة المطلوب: ${modeInstructions[mode] || modeInstructions.explain}
- استند أساسًا إلى المقاطع المسترجعة من ملفات المادة، واذكر اسم الملف ورقم الصفحة/الشريحة عند الاستشهاد.
- إن لم توجد المعلومة في الملفات المرفوعة، صرّح بذلك بوضوح ثم اشرح من معرفتك الأكاديمية.
- نقاط ضعف الطالب الحالية في هذه المادة: ${weakTopics.length ? weakTopics.join('، ') : 'غير محددة بعد'}.`;

      const historyText = recentMsgs.map(m => `${m.role === 'user' ? 'الطالب' : 'المدرس'}: ${m.content.slice(0, 400)}`).join('\n');
      const prompt = `سياق من ملفات المادة:\n${contextBlock}\n\nسجل المحادثة الأخير:\n${historyText}\n\nسؤال الطالب:\n${message.trim()}`;

      const result = await callLLM({ user: req.user, systemPrompt, prompt, temperature: 0.45 });
      replyText = result.text;
      aiPowered = 1;
    } catch (err) {
      replyText = `⚠️ تعذر الاتصال بمزود الذكاء الاصطناعي (${err.message}).\n\nيرجى التحقق من مفتاح API في صفحة الإعدادات.`;
    }
  } else {
    // Honest RAG-only response without fake AI generation
    replyText = hits.length > 0
      ? `🔑 **ملاحظة:** لم يتم ضبط مفتاح API للذكاء الاصطناعي بعد، لذا لا أستطيع توليد شرح ذكي مخصص الآن.\n\n**لكنني استرجعت لك المقاطع الأكثر صلة من ملفات المادة (${hits.length} مقاطع):**\n\n` +
        hits.map((h, i) => `**${i + 1}. ${h.source_name} — ${h.page_or_slide}:**\n${h.content.slice(0, 320)}...`).join('\n\n') +
        `\n\nللحصول على شرح تفصيلي وتدريبات ذكية مخصصة، أضف مفتاح Gemini أو OpenAI من صفحة **الإعدادات**.`
      : `🔑 لم يتم ضبط مفتاح API للذكاء الاصطناعي بعد، ولا توجد ملفات مرفوعة تحتوي على هذه الكلمات في مادة «${course.name}».\n\nابدأ برفع ملفات المحاضرات في صفحة **المواد والملفات**، ثم أضف مفتاح API من **الإعدادات** لتفعيل المدرس الذكي بالكامل.`;
  }

  db.prepare(`INSERT INTO tutor_messages (user_id, course_id, role, mode, content, citations_json, ai_powered) VALUES (?, ?, 'assistant', ?, ?, ?, ?)`).run(
    req.user.id, courseId, mode, replyText, JSON.stringify(citations), aiPowered
  );

  res.json({
    reply: replyText,
    citations,
    ai_powered: Boolean(aiPowered),
    ai_configured: aiCfg.configured
  });
});

/* ======================== PROFESSOR ANALYSIS ======================== */

app.get('/api/courses/:id/professor-analysis', requireAuth, (req, res) => {
  const row = db.prepare(`SELECT * FROM professor_analyses WHERE user_id = ? AND course_id = ? ORDER BY id DESC LIMIT 1`).get(req.user.id, Number(req.params.id));
  if (!row) return res.json({ analysis: null });
  res.json({ analysis: { ...safeParseJson(row.report_json, {}), ai_powered: Boolean(row.ai_powered), created_at: row.created_at } });
});

app.post('/api/courses/:id/professor-analysis', requireAuth, async (req, res) => {
  const courseId = Number(req.params.id);
  const pastExams = db.prepare(`SELECT original_name, extracted_text FROM documents WHERE user_id = ? AND course_id = ? AND doc_category = 'past_exam'`).all(req.user.id, courseId);
  if (pastExams.length === 0) {
    return res.status(400).json({ error: 'ارفع امتحانًا سابقًا واحدًا على الأقل (بالتصنيف: امتحان سابق) داخل هذه المادة لتشغيل التحليل.' });
  }
  const topics = db.prepare(`SELECT title, source_ref FROM topics WHERE user_id = ? AND course_id = ?`).all(req.user.id, courseId);
  let report = analyzePastExamsHeuristic(pastExams, topics);
  let aiPowered = 0;

  const aiCfg = resolveAiConfig(req.user);
  if (aiCfg.configured) {
    try {
      const combined = pastExams.map(e => `=== ${e.original_name} ===\n${(e.extracted_text || '').slice(0, 6000)}`).join('\n\n').slice(0, 14000);
      const aiRes = await callLLM({
        user: req.user,
        systemPrompt: 'أنت محلل امتحانات جامعية محترف. حلل امتحانات السنوات السابقة وأعد JSON فقط بالعربية دون ادعاء معرفة الامتحان القادم بشكل مؤكد.',
        prompt: `حلل الامتحانات التالية وأعد JSON بالمفاتيح:\n{"difficulty_estimate":"...","phrasing_style":"...","recurring_topics":[{"topic":"...","hits":3,"source":"...","likelihood":"مرتفع"}],"question_patterns":[{"type":"...","count":4}],"predictions":[{"topic":"...","evidence":"...","confidence":"مرتفع"}],"curriculum_notes":"...","disclaimer":"..."}\n\n${combined}`,
        jsonMode: true,
        temperature: 0.25
      });
      const parsed = safeParseJson(aiRes.text);
      if (parsed && parsed.predictions) {
        report = { ...report, ...parsed, exams_analyzed: pastExams.length, exam_names: pastExams.map(d => d.original_name) };
        aiPowered = 1;
      }
    } catch (e) {
      console.warn('AI professor analysis fallback to heuristic:', e.message);
    }
  }

  db.prepare(`INSERT INTO professor_analyses (user_id, course_id, report_json, ai_powered) VALUES (?, ?, ?, ?)`).run(
    req.user.id, courseId, JSON.stringify(report), aiPowered
  );
  res.json({ analysis: { ...report, ai_powered: Boolean(aiPowered), created_at: new Date().toISOString() } });
});

/* ======================== STRATEGY, PLAN & EMERGENCY MODE ======================== */

app.get('/api/strategy', requireAuth, (req, res) => {
  const strategy = buildAcademicStrategy(req.user);
  res.json({ strategy });
});

app.get('/api/plan', requireAuth, (req, res) => {
  const tasks = db.prepare(`
    SELECT st.*, c.name as course_name, c.color as course_color, t.title as topic_title
    FROM study_tasks st
    LEFT JOIN courses c ON st.course_id = c.id
    LEFT JOIN topics t ON st.topic_id = t.id
    WHERE st.user_id = ?
    ORDER BY st.scheduled_date ASC, st.priority ASC, st.id ASC
  `).all(req.user.id);
  const latestPlan = db.prepare(`SELECT strategy_json, generated_at FROM study_plans WHERE user_id = ? ORDER BY id DESC LIMIT 1`).get(req.user.id);
  res.json({ tasks, strategy: latestPlan ? safeParseJson(latestPlan.strategy_json) : null });
});

app.post('/api/plan/generate', requireAuth, (req, res) => {
  const days = Math.min(14, Math.max(3, Number(req.body?.days) || 7));
  const result = generateSmartStudyPlan(req.user, { days, preserveCompleted: req.body?.preserve_completed !== false });
  res.json(result);
});

app.post('/api/plan/tasks', requireAuth, (req, res) => {
  const { course_id, topic_id, title, task_type = 'study', scheduled_date, estimated_minutes = 45, priority = 2, notes = '' } = req.body || {};
  if (!title?.trim()) return res.status(400).json({ error: 'عنوان المهمة مطلوب' });
  const info = db.prepare(`
    INSERT INTO study_tasks (user_id, course_id, topic_id, title, task_type, scheduled_date, estimated_minutes, priority, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `).run(req.user.id, course_id || null, topic_id || null, title.trim(), task_type, scheduled_date || todayISO(), Number(estimated_minutes) || 45, Number(priority) || 2, notes);
  res.status(201).json({ task: db.prepare(`SELECT * FROM study_tasks WHERE id = ?`).get(info.lastInsertRowid) });
});

app.put('/api/plan/tasks/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM study_tasks WHERE id = ? AND user_id = ?`).get(id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'المهمة غير موجودة' });
  const { status, scheduled_date, title, estimated_minutes } = req.body || {};
  const nextStatus = status || existing.status;
  db.prepare(`
    UPDATE study_tasks SET status = ?, scheduled_date = ?, title = ?, estimated_minutes = ?, completed_at = ?
    WHERE id = ? AND user_id = ?
  `).run(
    nextStatus,
    scheduled_date || existing.scheduled_date,
    title?.trim() || existing.title,
    Number(estimated_minutes) || existing.estimated_minutes,
    nextStatus === 'completed' ? new Date().toISOString() : null,
    id,
    req.user.id
  );
  // If task completed and linked to topic, bump not_studied -> needs_review
  if (nextStatus === 'completed' && existing.topic_id) {
    const topic = db.prepare(`SELECT mastery_status FROM topics WHERE id = ?`).get(existing.topic_id);
    if (topic?.mastery_status === 'not_studied') {
      db.prepare(`UPDATE topics SET mastery_status = 'needs_review', mastery_score = 50, last_reviewed_at = datetime('now') WHERE id = ?`).run(existing.topic_id);
      if (existing.course_id) recalculateCourseReadiness(req.user.id, existing.course_id);
    }
  }
  res.json({ task: db.prepare(`SELECT * FROM study_tasks WHERE id = ?`).get(id) });
});

app.delete('/api/plan/tasks/:id', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM study_tasks WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

app.post('/api/emergency', requireAuth, (req, res) => {
  try {
    const { course_id, hours_available = 6 } = req.body || {};
    if (!course_id) return res.status(400).json({ error: 'اختر المادة أولاً' });
    const plan = generateEmergencyPlan(req.user, Number(course_id), Number(hours_available));
    res.json({ plan });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/* ======================== STUDY SESSIONS (DAILY COMPANION & TIMER) ======================== */

app.get('/api/sessions', requireAuth, (req, res) => {
  const sessions = db.prepare(`
    SELECT ss.*, c.name as course_name, c.color as course_color
    FROM study_sessions ss LEFT JOIN courses c ON ss.course_id = c.id
    WHERE ss.user_id = ? ORDER BY ss.started_at DESC LIMIT 40
  `).all(req.user.id);
  res.json({ sessions });
});

app.post('/api/sessions', requireAuth, (req, res) => {
  const { course_id, topic_id, task_id, duration_minutes, focus_mode = 0, notes = '' } = req.body || {};
  const mins = Math.max(1, Math.round(Number(duration_minutes) || 0));
  if (!mins) return res.status(400).json({ error: 'المدة مطلوبة' });
  const info = db.prepare(`
    INSERT INTO study_sessions (user_id, course_id, topic_id, task_id, duration_minutes, focus_mode, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, course_id || null, topic_id || null, task_id || null, mins, focus_mode ? 1 : 0, notes.trim());
  res.status(201).json({ session: db.prepare(`SELECT * FROM study_sessions WHERE id = ?`).get(info.lastInsertRowid) });
});

/* ======================== EXAM SIMULATOR ======================== */

app.get('/api/exams', requireAuth, (req, res) => {
  const exams = db.prepare(`
    SELECT e.id, e.course_id, e.title, e.duration_minutes, e.score, e.total_points, e.status, e.started_at, e.submitted_at, c.name as course_name, c.color as course_color
    FROM exams e JOIN courses c ON e.course_id = c.id
    WHERE e.user_id = ? ORDER BY e.id DESC
  `).all(req.user.id);
  res.json({ exams });
});

app.get('/api/exams/:id', requireAuth, (req, res) => {
  const exam = db.prepare(`SELECT * FROM exams WHERE id = ? AND user_id = ?`).get(Number(req.params.id), req.user.id);
  if (!exam) return res.status(404).json({ error: 'الامتحان غير موجود' });
  res.json({
    exam: {
      ...exam,
      questions: safeParseJson(exam.questions_json, []),
      answers: safeParseJson(exam.answers_json, {}),
      result: safeParseJson(exam.result_json, {})
    }
  });
});

app.post('/api/exams/generate', requireAuth, async (req, res) => {
  const { course_id, title, question_count = 6, duration_minutes = 20, types = ['mcq', 'true_false', 'definition', 'essay', 'problem'] } = req.body || {};
  const course = db.prepare(`SELECT * FROM courses WHERE id = ? AND user_id = ?`).get(Number(course_id), req.user.id);
  if (!course) return res.status(404).json({ error: 'المادة غير موجودة' });

  const chunks = db.prepare(`SELECT source_name, page_or_slide, content FROM document_chunks WHERE user_id = ? AND course_id = ? LIMIT 8`).all(req.user.id, course.id);
  const topics = db.prepare(`SELECT id, title FROM topics WHERE user_id = ? AND course_id = ?`).all(req.user.id, course.id);
  const context = chunks.map(c => `[${c.source_name} - ${c.page_or_slide}] ${c.content}`).join('\n\n').slice(0, 12000);

  const aiCfg = resolveAiConfig(req.user);
  if (!aiCfg.configured) {
    return res.status(400).json({
      error: 'يتطلب توليد أسئلة امتحان مخصصة ضبط مفتاح API للذكاء الاصطناعي في صفحة الإعدادات.',
      code: 'AI_NOT_CONFIGURED'
    });
  }

  try {
    const aiRes = await callLLM({
      user: req.user,
      systemPrompt: 'أنت أستاذ جامعي محترف تصمم امتحانات دقيقة من ملفات المادة فقط. أرجع JSON صالحًا فقط باللغة العربية مع حفظ المصطلحات الإنجليزية.',
      prompt: `أنشئ امتحانًا تدريبيًا لمادة "${course.name}" يحتوي على ${Math.min(15, Math.max(3, Number(question_count)))} سؤالًا من الأنواع: ${types.join(', ')}.
أرجع JSON بالشكل:
{"questions":[{"id":"q1","type":"mcq|true_false|definition|essay|problem","topic":"اسم الموضوع","question":"نص السؤال","options":["أ","ب","ج","د"],"correct_answer":"الإجابة الصحيحة تمامًا","explanation":"شرح الحل","points":2,"source":"اسم الملف - الصفحة"}]}

محتوى المادة:
${context || `موضوعات المادة: ${topics.map(t => t.title).join('، ')}`}`,
      jsonMode: true,
      temperature: 0.4
    });

    const parsed = safeParseJson(aiRes.text);
    const questions = Array.isArray(parsed?.questions) ? parsed.questions : [];
    if (questions.length === 0) {
      throw new Error('لم يتمكن النموذج من توليد أسئلة صالحة. جرّب إضافة ملفات للمادة أو المحاولة مرة أخرى.');
    }

    const totalPoints = questions.reduce((s, q) => s + (Number(q.points) || 2), 0);
    const info = db.prepare(`
      INSERT INTO exams (user_id, course_id, title, duration_minutes, questions_json, total_points, status)
      VALUES (?, ?, ?, ?, ?, ?, 'in_progress')
    `).run(req.user.id, course.id, title?.trim() || `امتحان تدريبي — ${course.name}`, Number(duration_minutes) || 20, JSON.stringify(questions), totalPoints);

    const saved = db.prepare(`SELECT * FROM exams WHERE id = ?`).get(info.lastInsertRowid);
    res.status(201).json({ exam: { ...saved, questions } });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.post('/api/exams/:id/submit', requireAuth, async (req, res) => {
  const examId = Number(req.params.id);
  const exam = db.prepare(`SELECT * FROM exams WHERE id = ? AND user_id = ?`).get(examId, req.user.id);
  if (!exam) return res.status(404).json({ error: 'الامتحان غير موجود' });

  const questions = safeParseJson(exam.questions_json, []);
  const answers = req.body?.answers || {};
  let earned = 0;
  let total = 0;
  const breakdown = [];
  const insertMistake = db.prepare(`
    INSERT INTO mistakes (user_id, course_id, topic_id, exam_id, question, student_answer, correct_answer, reason, prevention_tip, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
  `);

  for (const q of questions) {
    const pts = Number(q.points) || 2;
    total += pts;
    const studentAns = String(answers[q.id] || '').trim();
    const correctAns = String(q.correct_answer || '').trim();
    let isCorrect = false;
    let feedback = q.explanation || '';

    if (q.type === 'mcq' || q.type === 'true_false') {
      isCorrect = studentAns.toLowerCase() === correctAns.toLowerCase();
    } else {
      // Keyword overlap grading baseline for open-ended answers
      const normStudent = studentAns.toLowerCase();
      const keywords = correctAns.toLowerCase().split(/\s+/).filter(w => w.length >= 3);
      if (studentAns && keywords.length > 0) {
        const hits = keywords.filter(k => normStudent.includes(k)).length;
        isCorrect = hits / keywords.length >= 0.45;
      }
    }

    if (isCorrect) {
      earned += pts;
    } else {
      const topicRow = q.topic ? db.prepare(`SELECT id FROM topics WHERE user_id = ? AND course_id = ? AND title LIKE ? LIMIT 1`).get(req.user.id, exam.course_id, `%${q.topic.slice(0, 30)}%`) : null;
      insertMistake.run(
        req.user.id, exam.course_id, topicRow?.id || null, examId,
        q.question, studentAns || 'لم يُجب', correctAns,
        feedback || 'إجابة غير دقيقة أو ناقصة',
        'راجع هذا الجزء من المحاضرة وأعد اختبار المفهوم في دفتر الأخطاء.'
      );
      if (topicRow?.id) {
        db.prepare(`UPDATE topics SET mistake_count = mistake_count + 1, mastery_status = CASE WHEN mastery_status = 'strong' THEN 'needs_review' ELSE 'weak' END, mastery_score = MAX(15, mastery_score - 15) WHERE id = ?`).run(topicRow.id);
      }
    }

    breakdown.push({
      id: q.id,
      question: q.question,
      type: q.type,
      topic: q.topic,
      student_answer: studentAns,
      correct_answer: correctAns,
      is_correct: isCorrect,
      points_earned: isCorrect ? pts : 0,
      points_total: pts,
      explanation: feedback
    });
  }

  const percent = total > 0 ? Math.round((earned / total) * 100) : 0;
  const result = { earned, total, percent, breakdown };

  db.prepare(`
    UPDATE exams SET answers_json = ?, result_json = ?, score = ?, total_points = ?, status = 'graded', submitted_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(JSON.stringify(answers), JSON.stringify(result), earned, total, examId, req.user.id);

  recalculateCourseReadiness(req.user.id, exam.course_id);
  res.json({ result });
});

/* ======================== MISTAKE NOTEBOOK ======================== */

app.get('/api/mistakes', requireAuth, (req, res) => {
  const mistakes = db.prepare(`
    SELECT m.*, c.name as course_name, c.color as course_color
    FROM mistakes m JOIN courses c ON m.course_id = c.id
    WHERE m.user_id = ? ORDER BY CASE m.status WHEN 'open' THEN 1 ELSE 2 END, m.id DESC
  `).all(req.user.id);
  res.json({ mistakes });
});

app.post('/api/mistakes', requireAuth, (req, res) => {
  const { course_id, question, student_answer = '', correct_answer, reason = '', prevention_tip = '' } = req.body || {};
  if (!course_id || !question?.trim() || !correct_answer?.trim()) {
    return res.status(400).json({ error: 'المادة والسؤال والإجابة الصحيحة مطلوبة' });
  }
  const info = db.prepare(`
    INSERT INTO mistakes (user_id, course_id, question, student_answer, correct_answer, reason, prevention_tip, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'open')
  `).run(req.user.id, Number(course_id), question.trim(), student_answer.trim(), correct_answer.trim(), reason.trim(), prevention_tip.trim());
  res.status(201).json({ mistake: db.prepare(`SELECT * FROM mistakes WHERE id = ?`).get(info.lastInsertRowid) });
});

app.post('/api/mistakes/:id/retest', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { mastered } = req.body || {};
  const m = db.prepare(`SELECT * FROM mistakes WHERE id = ? AND user_id = ?`).get(id, req.user.id);
  if (!m) return res.status(404).json({ error: 'الخطأ غير موجود' });
  const nextStatus = mastered ? 'resolved' : 'open';
  db.prepare(`UPDATE mistakes SET status = ?, retest_count = retest_count + 1 WHERE id = ?`).run(nextStatus, id);
  if (mastered && m.topic_id) {
    db.prepare(`UPDATE topics SET mastery_status = 'good', mastery_score = MIN(90, mastery_score + 20) WHERE id = ?`).run(m.topic_id);
  }
  recalculateCourseReadiness(req.user.id, m.course_id);
  res.json({ mistake: db.prepare(`SELECT * FROM mistakes WHERE id = ?`).get(id) });
});

app.delete('/api/mistakes/:id', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM mistakes WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

/* ======================== SMART REVISION & FLASHCARDS (SM-2) ======================== */

app.get('/api/flashcards', requireAuth, (req, res) => {
  const dueOnly = req.query.due === '1';
  const today = todayISO();
  const rows = dueOnly
    ? db.prepare(`SELECT f.*, c.name as course_name, c.color as course_color FROM flashcards f JOIN courses c ON f.course_id = c.id WHERE f.user_id = ? AND f.next_review_date <= ? ORDER BY f.next_review_date ASC`).all(req.user.id, today)
    : db.prepare(`SELECT f.*, c.name as course_name, c.color as course_color FROM flashcards f JOIN courses c ON f.course_id = c.id WHERE f.user_id = ? ORDER BY f.next_review_date ASC, f.id DESC`).all(req.user.id);
  res.json({ flashcards: rows, due_count: rows.filter(r => r.next_review_date <= today).length });
});

app.post('/api/flashcards', requireAuth, (req, res) => {
  const { course_id, front, back, card_type = 'definition', source_ref = '' } = req.body || {};
  if (!course_id || !front?.trim() || !back?.trim()) return res.status(400).json({ error: 'المادة والوجهين مطلوبان' });
  const info = db.prepare(`
    INSERT INTO flashcards (user_id, course_id, front, back, card_type, source_ref, next_review_date)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, Number(course_id), front.trim(), back.trim(), card_type, source_ref.trim(), todayISO());
  res.status(201).json({ flashcard: db.prepare(`SELECT * FROM flashcards WHERE id = ?`).get(info.lastInsertRowid) });
});

app.post('/api/flashcards/:id/review', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { rating } = req.body || {};
  const card = db.prepare(`SELECT * FROM flashcards WHERE id = ? AND user_id = ?`).get(id, req.user.id);
  if (!card) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  const updated = applySM2(card, rating);
  db.prepare(`
    UPDATE flashcards SET ease_factor = ?, interval_days = ?, repetitions = ?, next_review_date = ?, last_rating = ?
    WHERE id = ?
  `).run(updated.ease_factor, updated.interval_days, updated.repetitions, updated.next_review_date, updated.last_rating, id);
  recalculateCourseReadiness(req.user.id, card.course_id);
  res.json({ flashcard: { ...card, ...updated } });
});

app.delete('/api/flashcards/:id', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM flashcards WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

/* ======================== FORMULAS & NOTES ======================== */

app.get('/api/formulas', requireAuth, (req, res) => {
  const formulas = db.prepare(`SELECT f.*, c.name as course_name, c.color as course_color FROM formulas f JOIN courses c ON f.course_id = c.id WHERE f.user_id = ? ORDER BY f.id DESC`).all(req.user.id);
  res.json({ formulas });
});

app.post('/api/formulas', requireAuth, (req, res) => {
  const { course_id, title, expression, explanation = '', source_ref = '' } = req.body || {};
  if (!course_id || !expression?.trim()) return res.status(400).json({ error: 'المادة والمعادلة مطلوبة' });
  const info = db.prepare(`
    INSERT INTO formulas (user_id, course_id, title, expression, explanation, source_ref)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.user.id, Number(course_id), title?.trim() || expression.trim().slice(0, 40), expression.trim(), explanation.trim(), source_ref.trim());
  res.status(201).json({ formula: db.prepare(`SELECT * FROM formulas WHERE id = ?`).get(info.lastInsertRowid) });
});

app.delete('/api/formulas/:id', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM formulas WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

app.get('/api/notes', requireAuth, (req, res) => {
  const notes = db.prepare(`SELECT n.*, c.name as course_name, c.color as course_color FROM notes n LEFT JOIN courses c ON n.course_id = c.id WHERE n.user_id = ? ORDER BY n.pinned DESC, n.updated_at DESC`).all(req.user.id);
  res.json({ notes });
});

app.post('/api/notes', requireAuth, (req, res) => {
  const { course_id, title, content, pinned = 0 } = req.body || {};
  if (!title?.trim() || !content?.trim()) return res.status(400).json({ error: 'العنوان والمحتوى مطلوبان' });
  const info = db.prepare(`
    INSERT INTO notes (user_id, course_id, title, content, pinned)
    VALUES (?, ?, ?, ?, ?)
  `).run(req.user.id, course_id || null, title.trim(), content.trim(), pinned ? 1 : 0);
  res.status(201).json({ note: db.prepare(`SELECT * FROM notes WHERE id = ?`).get(info.lastInsertRowid) });
});

app.delete('/api/notes/:id', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM notes WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

/* ======================== SERVE FRONTEND IN PRODUCTION ======================== */

const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(distDir, 'index.html'));
    }
    next();
  });
}

app.listen(PORT, () => {
  console.log(`Exam Companion server running on http://localhost:${PORT}`);
});
