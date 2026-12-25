import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const dbPath = path.join(dataDir, 'exam_companion.db');
export const db = new DatabaseSync(dbPath);

db.exec(`PRAGMA journal_mode = WAL;`);
db.exec(`PRAGMA foreign_keys = ON;`);

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      university TEXT DEFAULT '',
      major TEXT DEFAULT '',
      year TEXT DEFAULT '',
      daily_hours REAL DEFAULT 4,
      sleep_hours REAL DEFAULT 7.5,
      preferred_lang TEXT DEFAULT 'ar',
      theme TEXT DEFAULT 'light',
      onboarding_completed INTEGER DEFAULT 0,
      ai_provider TEXT DEFAULT '',
      ai_api_key TEXT DEFAULT '',
      ai_model TEXT DEFAULT '',
      ai_base_url TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      code TEXT DEFAULT '',
      instructor TEXT DEFAULT '',
      color TEXT DEFAULT '#0f766e',
      exam_date TEXT DEFAULT '',
      difficulty INTEGER DEFAULT 3,
      credit_hours INTEGER DEFAULT 3,
      description TEXT DEFAULT '',
      readiness_score REAL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT DEFAULT '',
      file_size INTEGER DEFAULT 0,
      doc_category TEXT DEFAULT 'lecture',
      page_count INTEGER DEFAULT 0,
      word_count INTEGER DEFAULT 0,
      ocr_used INTEGER DEFAULT 0,
      status TEXT DEFAULT 'ready',
      extracted_text TEXT DEFAULT '',
      analysis_json TEXT DEFAULT '{}',
      error_message TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS document_chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      document_id INTEGER NOT NULL,
      source_name TEXT NOT NULL,
      page_or_slide TEXT DEFAULT '1',
      chunk_index INTEGER DEFAULT 0,
      content TEXT NOT NULL,
      normalized_content TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chunks_course ON document_chunks(user_id, course_id);

    CREATE TABLE IF NOT EXISTS topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      document_id INTEGER,
      title TEXT NOT NULL,
      summary TEXT DEFAULT '',
      source_ref TEXT DEFAULT '',
      difficulty INTEGER DEFAULT 3,
      importance INTEGER DEFAULT 3,
      mastery_status TEXT DEFAULT 'not_studied',
      mastery_score REAL DEFAULT 0,
      mistake_count INTEGER DEFAULT 0,
      last_reviewed_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS formulas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      document_id INTEGER,
      title TEXT NOT NULL,
      expression TEXT NOT NULL,
      explanation TEXT DEFAULT '',
      source_ref TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tutor_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      mode TEXT DEFAULT 'explain',
      content TEXT NOT NULL,
      citations_json TEXT DEFAULT '[]',
      ai_powered INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS professor_analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      report_json TEXT NOT NULL,
      ai_powered INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS study_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      strategy_json TEXT NOT NULL,
      generated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS study_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER,
      topic_id INTEGER,
      title TEXT NOT NULL,
      task_type TEXT DEFAULT 'study',
      scheduled_date TEXT NOT NULL,
      estimated_minutes INTEGER DEFAULT 45,
      priority INTEGER DEFAULT 2,
      status TEXT DEFAULT 'pending',
      is_emergency INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      completed_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS study_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER,
      topic_id INTEGER,
      task_id INTEGER,
      duration_minutes INTEGER NOT NULL,
      focus_mode INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      started_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      duration_minutes INTEGER DEFAULT 30,
      questions_json TEXT NOT NULL,
      answers_json TEXT DEFAULT '{}',
      result_json TEXT DEFAULT '{}',
      score REAL,
      total_points REAL,
      status TEXT DEFAULT 'in_progress',
      started_at TEXT DEFAULT (datetime('now')),
      submitted_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS mistakes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      topic_id INTEGER,
      exam_id INTEGER,
      question TEXT NOT NULL,
      student_answer TEXT DEFAULT '',
      correct_answer TEXT NOT NULL,
      reason TEXT DEFAULT '',
      prevention_tip TEXT DEFAULT '',
      status TEXT DEFAULT 'open',
      retest_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS flashcards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      topic_id INTEGER,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      card_type TEXT DEFAULT 'definition',
      source_ref TEXT DEFAULT '',
      ease_factor REAL DEFAULT 2.5,
      interval_days INTEGER DEFAULT 0,
      repetitions INTEGER DEFAULT 0,
      next_review_date TEXT DEFAULT (date('now')),
      last_rating TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id INTEGER,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      pinned INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL
    );
  `);
}

export function recalculateCourseReadiness(userId, courseId) {
  const topics = db.prepare(`SELECT mastery_score, mastery_status, mistake_count FROM topics WHERE user_id = ? AND course_id = ?`).all(userId, courseId);
  const exams = db.prepare(`SELECT score, total_points FROM exams WHERE user_id = ? AND course_id = ? AND status = 'graded' AND total_points > 0`).all(userId, courseId);
  const cards = db.prepare(`SELECT repetitions, next_review_date FROM flashcards WHERE user_id = ? AND course_id = ?`).all(userId, courseId);

  let topicAvg = 0;
  if (topics.length > 0) {
    const scoreMap = { strong: 95, good: 75, needs_review: 50, weak: 25, not_studied: 0 };
    const total = topics.reduce((sum, t) => sum + (t.mastery_score > 0 ? t.mastery_score : (scoreMap[t.mastery_status] ?? 0)), 0);
    topicAvg = total / topics.length;
  }

  let examAvg = 0;
  if (exams.length > 0) {
    const total = exams.reduce((sum, e) => sum + (e.score / e.total_points) * 100, 0);
    examAvg = total / exams.length;
  }

  let cardScore = 0;
  if (cards.length > 0) {
    const mastered = cards.filter(c => c.repetitions >= 2).length;
    cardScore = (mastered / cards.length) * 100;
  }

  let readiness = 0;
  const weights = [];
  if (topics.length > 0) weights.push([topicAvg, 0.5]);
  if (exams.length > 0) weights.push([examAvg, 0.35]);
  if (cards.length > 0) weights.push([cardScore, 0.15]);

  if (weights.length > 0) {
    const weightSum = weights.reduce((s, [, w]) => s + w, 0);
    readiness = weights.reduce((s, [v, w]) => s + v * (w / weightSum), 0);
  }

  const rounded = Math.round(Math.max(0, Math.min(100, readiness)));
  db.prepare(`UPDATE courses SET readiness_score = ? WHERE id = ? AND user_id = ?`).run(rounded, courseId, userId);
  return rounded;
}

export function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ai_api_key, ...rest } = user;
  return {
    ...rest,
    has_user_api_key: Boolean(ai_api_key && ai_api_key.trim().length > 0),
    onboarding_completed: Boolean(user.onboarding_completed)
  };
}
