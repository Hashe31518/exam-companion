import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import mammoth from 'mammoth';

/**
 * Normalize Arabic and English text for accurate bilingual BM25/keyword retrieval.
 */
export function normalizeText(text) {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Remove Arabic diacritics (tashkeel)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s+\-=*/^()]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(text) {
  const stopWords = new Set([
    'في', 'من', 'على', 'إلى', 'الى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي',
    'هو', 'هي', 'هم', 'ان', 'أن', 'إن', 'كان', 'كانت', 'ما', 'لا', 'لم', 'لن', 'قد', 'و', 'أو', 'ثم',
    'the', 'is', 'are', 'was', 'were', 'of', 'to', 'in', 'for', 'on', 'with', 'as', 'by', 'an', 'and', 'or', 'that', 'this'
  ]);
  return normalizeText(text)
    .split(' ')
    .filter(t => t.length >= 2 && !stopWords.has(t));
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Extract slide-by-slide text from PPTX files using JSZip.
 */
async function extractPptx(filePath) {
  const buffer = fs.readFileSync(filePath);
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)/i)?.[1] || '0', 10);
      const nb = parseInt(b.match(/slide(\d+)/i)?.[1] || '0', 10);
      return na - nb;
    });

  const sections = [];
  for (const slideName of slideFiles) {
    const slideNum = slideName.match(/slide(\d+)/i)?.[1] || String(sections.length + 1);
    const xml = await zip.files[slideName].async('text');
    const matches = xml.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) || [];
    const text = matches
      .map(m => decodeXmlEntities(m.replace(/<[^>]+>/g, '')))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) {
      sections.push({ ref: `شريحة ${slideNum}`, text });
    }
  }
  return {
    pageCount: slideFiles.length || sections.length,
    sections,
    fullText: sections.map(s => `[${s.ref}]\n${s.text}`).join('\n\n')
  };
}

/**
 * Extract text from PDF page by page using pdf-parse v1.
 */
async function extractPdf(filePath) {
  const buffer = fs.readFileSync(filePath);
  const pdfParseModule = await import('pdf-parse/lib/pdf-parse.js');
  const pdfParse = pdfParseModule.default || pdfParseModule;
  const pageTexts = [];

  const options = {
    pagerender: async (pageData) => {
      const content = await pageData.getTextContent({ normalizeWhitespace: true });
      const text = content.items.map(item => item.str).join(' ').replace(/\s+/g, ' ').trim();
      pageTexts.push(text);
      return text;
    }
  };

  const data = await pdfParse(buffer, options);
  const sections = [];
  pageTexts.forEach((text, i) => {
    if (text && text.trim().length > 0) {
      sections.push({ ref: `صفحة ${i + 1}`, text: text.trim() });
    }
  });

  if (sections.length === 0 && data.text?.trim()) {
    sections.push({ ref: 'صفحة 1', text: data.text.trim() });
  }

  return {
    pageCount: data.numpages || sections.length || 1,
    sections,
    fullText: sections.map(s => `[${s.ref}]\n${s.text}`).join('\n\n')
  };
}

/**
 * Extract text from DOCX using mammoth.
 */
async function extractDocx(filePath) {
  const result = await mammoth.extractRawText({ path: filePath });
  const raw = (result.value || '').trim();
  const paragraphs = raw.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  const sections = [];
  let bucket = [];
  let sectionIdx = 1;
  let charCount = 0;

  for (const p of paragraphs) {
    bucket.push(p);
    charCount += p.length;
    if (charCount >= 1400) {
      sections.push({ ref: `قسم ${sectionIdx++}`, text: bucket.join('\n') });
      bucket = [];
      charCount = 0;
    }
  }
  if (bucket.length > 0) {
    sections.push({ ref: `قسم ${sectionIdx}`, text: bucket.join('\n') });
  }

  return {
    pageCount: Math.max(1, sections.length),
    sections,
    fullText: raw
  };
}

/**
 * Extract plain text / markdown / csv files.
 */
function extractPlainText(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  const blocks = raw.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  const sections = [];
  let bucket = [];
  let charCount = 0;
  let part = 1;

  for (const b of blocks) {
    bucket.push(b);
    charCount += b.length;
    if (charCount >= 1400) {
      sections.push({ ref: `جزء ${part++}`, text: bucket.join('\n') });
      bucket = [];
      charCount = 0;
    }
  }
  if (bucket.length > 0) {
    sections.push({ ref: `جزء ${part}`, text: bucket.join('\n') });
  }

  return {
    pageCount: Math.max(1, sections.length),
    sections,
    fullText: raw
  };
}

/**
 * Main document extractor. Supports PDF, PPTX, DOCX, TXT/MD, and Images (via AI OCR if configured).
 */
export async function extractDocumentContent(filePath, originalName, mimeType, aiVisionOcrFn = null) {
  const ext = path.extname(originalName).toLowerCase();
  let ocrUsed = false;
  let result = { pageCount: 0, sections: [], fullText: '' };

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    result = await extractPdf(filePath);
    if (!result.fullText.trim()) {
      result.fullText = '';
      result.needsOcr = true;
    }
  } else if (ext === '.pptx' || mimeType?.includes('presentationml')) {
    result = await extractPptx(filePath);
  } else if (ext === '.docx' || mimeType?.includes('wordprocessingml')) {
    result = await extractDocx(filePath);
  } else if (['.txt', '.md', '.csv', '.json', '.py', '.js', '.java', '.cpp', '.c', '.sql'].includes(ext) || mimeType?.startsWith('text/')) {
    result = extractPlainText(filePath);
  } else if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext) || mimeType?.startsWith('image/')) {
    if (aiVisionOcrFn) {
      const ocrText = await aiVisionOcrFn(filePath, mimeType || `image/${ext.slice(1)}`);
      if (ocrText && ocrText.trim()) {
        ocrUsed = true;
        result = {
          pageCount: 1,
          sections: [{ ref: 'صورة (OCR)', text: ocrText.trim() }],
          fullText: ocrText.trim()
        };
      }
    } else {
      result = {
        pageCount: 1,
        sections: [],
        fullText: '',
        needsOcr: true
      };
    }
  } else {
    throw new Error(`صيغة الملف (${ext || mimeType}) غير مدعومة حاليًا. الصيغ المدعومة: PDF, PPTX, DOCX, TXT, MD, PNG, JPG, WEBP`);
  }

  const wordCount = result.fullText ? result.fullText.split(/\s+/).filter(Boolean).length : 0;
  return { ...result, wordCount, ocrUsed };
}

/**
 * Split extracted sections into searchable chunks preserving page/slide references.
 */
export function buildChunks(sections, maxChars = 900) {
  const chunks = [];
  let idx = 0;
  for (const sec of sections) {
    const text = (sec.text || '').trim();
    if (!text) continue;
    if (text.length <= maxChars) {
      chunks.push({
        page_or_slide: sec.ref,
        chunk_index: idx++,
        content: text,
        normalized_content: normalizeText(text)
      });
    } else {
      const words = text.split(/\s+/);
      let current = [];
      let len = 0;
      for (const w of words) {
        current.push(w);
        len += w.length + 1;
        if (len >= maxChars) {
          const piece = current.join(' ');
          chunks.push({
            page_or_slide: sec.ref,
            chunk_index: idx++,
            content: piece,
            normalized_content: normalizeText(piece)
          });
          // Small overlap for context continuity
          current = current.slice(-20);
          len = current.join(' ').length;
        }
      }
      if (current.length > 0) {
        const piece = current.join(' ');
        chunks.push({
          page_or_slide: sec.ref,
          chunk_index: idx++,
          content: piece,
          normalized_content: normalizeText(piece)
        });
      }
    }
  }
  return chunks;
}

/**
 * Deterministic structured extraction from real uploaded text (always runs even without AI key).
 * Extracts candidate headings/topics, definitions, formulas/equations, exercises/questions, and key ideas.
 */
export function extractStructuredHeuristic(sections, sourceName) {
  const topics = [];
  const definitions = [];
  const formulas = [];
  const exercises = [];
  const keyIdeas = [];
  const seenTopics = new Set();

  for (const sec of sections) {
    const lines = (sec.text || '').split(/\n|(?<=[.؟!])\s+/).map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      // Candidate definitions (Arabic & English patterns)
      if (/(هو|هي|يُعرّف|يعرف بأنه|المقصود بـ|definition|is defined as|refers to)/i.test(line) && line.length >= 20 && line.length <= 320) {
        if (definitions.length < 30) definitions.push({ text: line, source: `${sourceName} — ${sec.ref}` });
      }
      // Candidate formulas / equations
      if (/[=≈≠≤≥∑∫√±×÷]/.test(line) && /[A-Za-z0-9]/.test(line) && line.length >= 5 && line.length <= 160) {
        if (!line.includes('http') && formulas.length < 25) {
          formulas.push({ expression: line, source: `${sourceName} — ${sec.ref}` });
        }
      }
      // Candidate questions / exercises
      if (/[؟?]|\b(question|exercise|problem|calculate|find|prove|explain|سؤال|تمرين|احسب|أوجد|أثبت|اشرح|اذكر)\b/i.test(line) && line.length >= 15 && line.length <= 300) {
        if (exercises.length < 25) exercises.push({ text: line, source: `${sourceName} — ${sec.ref}` });
      }
      // Candidate topic headings
      if (
        (line.length >= 4 && line.length <= 75 && !/[.,،؛]$/.test(line)) &&
        (/^(chapter|unit|lesson|lecture|section|topic|الفصل|الوحدة|الدرس|المحاضرة|موضوع|أولاً|ثانياً|\d+[\.\-\)])/i.test(line) || line === line.toUpperCase() && /[A-Z]{4,}/.test(line))
      ) {
        const cleanTitle = line.replace(/^[\d\.\-\)\s]+/, '').trim();
        const key = normalizeText(cleanTitle);
        if (cleanTitle.length >= 3 && !seenTopics.has(key) && topics.length < 20) {
          seenTopics.add(key);
          topics.push({ title: cleanTitle, source: `${sourceName} — ${sec.ref}` });
        }
      }
      // Candidate key ideas
      if (/(مهم|أساسي|تذكر|ملاحظة|نتيجة|مبدأ|قاعدة|important|note|key|remember|theorem|lemma|principle)/i.test(line) && line.length >= 20 && line.length <= 280) {
        if (keyIdeas.length < 20) keyIdeas.push({ text: line, source: `${sourceName} — ${sec.ref}` });
      }
    }
  }

  // Ensure at least one topic per major section if none matched heading regex
  if (topics.length === 0 && sections.length > 0) {
    sections.slice(0, 6).forEach((sec) => {
      const firstLine = (sec.text || '').split(/\n/)[0].trim().slice(0, 65);
      if (firstLine.length >= 4) {
        topics.push({ title: firstLine, source: `${sourceName} — ${sec.ref}` });
      }
    });
  }

  return { topics, definitions, formulas, exercises, keyIdeas, relations: [] };
}

/**
 * Retrieve top-K relevant document chunks for a query using Arabic+English BM25-like scoring.
 */
export function retrieveRelevantChunks(chunks, query, limit = 5) {
  if (!chunks || chunks.length === 0) return [];
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) {
    return chunks.slice(0, limit);
  }

  const scored = chunks.map(chunk => {
    const contentNorm = chunk.normalized_content || normalizeText(chunk.content);
    let score = 0;
    const matchedTerms = new Set();
    for (const token of queryTokens) {
      if (contentNorm.includes(token)) {
        const regex = new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
        const freq = (contentNorm.match(regex) || []).length;
        score += 1 + Math.log(1 + freq);
        matchedTerms.add(token);
      }
    }
    // Bonus for covering more unique query terms
    score += matchedTerms.size * 1.5;
    return { ...chunk, score };
  });

  const relevant = scored
    .filter(c => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return relevant.length > 0 ? relevant : chunks.slice(0, Math.min(3, limit));
}
