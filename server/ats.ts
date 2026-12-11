import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import { analyzeAtsSemantics, analyzeJobRequirements } from './gemini.ts';
import type { ATSReport } from '../shared/types.ts';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from',
  'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'will', 'would', 'should', 'could', 'can', 'may', 'might', 'must', 'shall', 'that', 'this', 'these',
  'those', 'it', 'its', 'they', 'their', 'them', 'we', 'our', 'you', 'your', 'he', 'she', 'who', 'which',
  'what', 'when', 'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other',
  'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just', 'about',
  'above', 'after', 'again', 'against', 'between', 'into', 'through', 'during', 'before', 'below', 'under',
  'role', 'team', 'work', 'working', 'ability', 'strong', 'experience', 'years', 'year', 'required',
  'preferred', 'responsibilities', 'requirements', 'qualifications', 'candidate', 'company', 'looking',
  'join', 'help', 'build', 'using', 'including', 'across', 'skills', 'knowledge', 'good', 'excellent',
]);

export function validateAndDetectFileType(buffer: Buffer, originalName: string): 'pdf' | 'docx' {
  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded file is empty. Please upload a non-empty PDF or DOCX resume.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 5 MB maximum upload limit.');
  }

  const lowerName = originalName.toLowerCase();
  const isPdfMagic = buffer.subarray(0, 4).toString('ascii') === '%PDF';
  const isZipMagic = buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;

  if (lowerName.endsWith('.pdf') && isPdfMagic) {
    return 'pdf';
  }
  if (lowerName.endsWith('.docx') && isZipMagic) {
    return 'docx';
  }
  throw new Error('Unsupported or corrupted file. Please upload a valid PDF or DOCX document.');
}

export async function extractResumeText(buffer: Buffer, fileType: 'pdf' | 'docx'): Promise<string> {
  if (fileType === 'pdf') {
    const uint8 = new Uint8Array(buffer);
    const result = await extractText(uint8, { mergePages: true });
    const text = Array.isArray(result.text) ? result.text.join('\n') : String(result.text ?? '');
    const cleaned = text.replace(/\s+\n/g, '\n').trim();
    if (cleaned.length < 40) {
      throw new Error(
        'Could not extract readable text from this PDF. It appears empty or scanned as an image—please upload a text-based PDF or DOCX.',
      );
    }
    return cleaned;
  }

  const docxResult = await mammoth.extractRawText({ buffer });
  const cleaned = (docxResult.value ?? '').replace(/\s+\n/g, '\n').trim();
  if (cleaned.length < 40) {
    throw new Error('This DOCX file appears empty or contains insufficient text to analyze.');
  }
  return cleaned;
}

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+.#/\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function dedupeNormalized(items: string[], maxCount: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.trim().toLowerCase();
    if (!clean || clean.length < 2 || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

export async function runDeterministicAtsAnalysis(params: {
  resumeText: string;
  targetRole: string;
  jobDescription: string;
}): Promise<ATSReport> {
  // Step 1: Analyze job requirements via Gemini so any industry/custom role gets accurate keywords & skills
  const jobReq = await analyzeJobRequirements({
    jobTitle: params.targetRole,
    industry: 'General',
    jobDescription: params.jobDescription,
    requiredSkills: [],
  });

  const resumeLower = params.resumeText.toLowerCase();
  const resumeTokens = new Set(normalizeTokens(params.resumeText));

  // Combine Gemini-extracted keywords with top high-frequency JD terms deterministically
  const jdFreq = new Map<string, number>();
  for (const tok of normalizeTokens(params.jobDescription)) {
    jdFreq.set(tok, (jdFreq.get(tok) ?? 0) + 1);
  }
  const topJdTokens = Array.from(jdFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([w]) => w)
    .slice(0, 12);

  const keywords = dedupeNormalized(
    [...jobReq.coreKeywords, ...jobReq.technicalSkills, ...topJdTokens],
    28,
  );
  const skills = dedupeNormalized(
    [...jobReq.technicalSkills, ...jobReq.softSkills.slice(0, 4)],
    18,
  );

  const matchedKeywords: string[] = [];
  const partiallyMatchedKeywords: string[] = [];
  const missingKeywords: string[] = [];

  for (const kw of keywords) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactMatch = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(resumeLower);
    if (exactMatch) {
      matchedKeywords.push(kw);
    } else {
      const kwParts = kw.split(/[\s/.-]+/).filter((p) => p.length >= 3);
      const partial =
        (kw.length >= 4 && Array.from(resumeTokens).some((rt) => rt.includes(kw) || kw.includes(rt))) ||
        (kwParts.length > 1 && kwParts.some((p) => resumeLower.includes(p)));
      if (partial) {
        partiallyMatchedKeywords.push(kw);
      } else {
        missingKeywords.push(kw);
      }
    }
  }

  // 1. Job Keyword Match: 30%
  const kwTotal = Math.max(1, keywords.length);
  const kwRawPct = (matchedKeywords.length + partiallyMatchedKeywords.length * 0.45) / kwTotal;
  const keywordPct = Math.min(100, Math.round(kwRawPct * 100));
  const keywordScore = Math.round((keywordPct / 100) * 30);

  // 2. Skills Match: 25%
  const matchedSkills = skills.filter((s) => {
    const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(resumeLower);
  });
  const skillsPct = Math.min(100, Math.round((matchedSkills.length / Math.max(1, skills.length)) * 100));
  const skillsScore = Math.round((skillsPct / 100) * 25);

  // 3. Relevant Experience: 20%
  const roleTokens = normalizeTokens(params.targetRole);
  const roleTokenHits = roleTokens.filter((t) => resumeLower.includes(t)).length;
  const hasExperienceHeader = /\b(experience|employment|work history|internships?)\b/i.test(params.resumeText);
  const yearMentions = (params.resumeText.match(/\b(19|20)\d{2}\b/g) ?? []).length;
  const hasActionVerbs = /\b(built|developed|designed|led|managed|implemented|reduced|increased|launched|created|analyzed|optimized)\b/i.test(
    params.resumeText,
  );
  let expPct = 0;
  if (hasExperienceHeader) expPct += 35;
  if (yearMentions >= 2) expPct += 20;
  if (hasActionVerbs) expPct += 20;
  expPct += Math.round((roleTokenHits / Math.max(1, roleTokens.length)) * 25);
  expPct = Math.min(100, expPct);
  const experienceScore = Math.round((expPct / 100) * 20);

  // 4. Education and Qualifications: 10%
  const hasEduHeader = /\b(education|academic|university|college|b\.?tech|b\.?sc|b\.?e|m\.?tech|mba|bachelor|master|phd|diploma)\b/i.test(
    params.resumeText,
  );
  const jdRequiresDegree = /\b(bachelor|master|degree|phd|diploma|b\.tech|graduate)\b/i.test(params.jobDescription);
  const eduPct = hasEduHeader ? 100 : jdRequiresDegree ? 25 : 60;
  const educationScore = Math.round((eduPct / 100) * 10);

  // 5. Formatting and Readability: 10%
  const words = params.resumeText.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const hasEmail = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(params.resumeText);
  const hasPhone = /(\+?\d[\d\s\-()]{7,}\d)/.test(params.resumeText);
  const hasBulletPoints = /[•\-*]|\n\s*-\s+/.test(params.resumeText);
  const hasQuantifiedMetrics = /\b\d+%|\$\d+|₹\d+|\b\d+\s*(users|clients|ms|hours|days|months|projects)\b/i.test(
    params.resumeText,
  );

  const formattingIssues: string[] = [];
  let fmtPct = 100;
  if (wordCount < 180) {
    fmtPct -= 25;
    formattingIssues.push('Resume text appears brief (< 180 words); consider elaborating on key projects or roles.');
  } else if (wordCount > 1400) {
    fmtPct -= 15;
    formattingIssues.push('Document exceeds 1,400 words; consider tightening to 1–2 concise pages for resume screening.');
  }
  if (!hasEmail) {
    fmtPct -= 20;
    formattingIssues.push('No email address detected in extracted text.');
  }
  if (!hasPhone) {
    fmtPct -= 15;
    formattingIssues.push('No phone number detected in extracted text.');
  }
  if (!hasBulletPoints) {
    fmtPct -= 15;
    formattingIssues.push('Few or no bullet points detected; structured bullets improve recruiter and ATS scannability.');
  }
  if (!hasQuantifiedMetrics) {
    fmtPct -= 15;
    formattingIssues.push('Few measurable outcomes (%, metrics, counts) detected.');
  }
  fmtPct = Math.max(0, fmtPct);
  const formattingScore = Math.round((fmtPct / 100) * 10);

  // 6. Sections and Completeness: 5%
  const sectionChecks: [string, RegExp][] = [
    ['Contact Information', /@/],
    ['Summary / Objective', /\b(summary|objective|profile|about)\b/i],
    ['Skills', /\b(skills|technologies|competencies|tools)\b/i],
    ['Experience / Internships', /\b(experience|employment|internship|work history)\b/i],
    ['Education', /\b(education|university|college|degree|academic)\b/i],
    ['Projects / Certifications', /\b(projects?|certifications?|publications?|achievements?)\b/i],
  ];
  const detectedSections = sectionChecks.filter(([, re]) => re.test(params.resumeText)).map(([name]) => name);
  const missingSections = sectionChecks.filter(([, re]) => !re.test(params.resumeText)).map(([name]) => name);
  const compPct = Math.round((detectedSections.length / sectionChecks.length) * 100);
  const completenessScore = Math.round((compPct / 100) * 5);

  const overallScore = Math.min(
    100,
    keywordScore + skillsScore + experienceScore + educationScore + formattingScore + completenessScore,
  );

  // Step 2: Semantic review & actionable suggestions via Gemini
  const semanticAnalysis = await analyzeAtsSemantics({
    resumeText: params.resumeText,
    jobTitle: params.targetRole,
    jobDescription: params.jobDescription,
    matchedKeywords,
    missingKeywords,
    overallScore,
  });

  return {
    targetRole: params.targetRole,
    overallScore,
    breakdown: {
      keywordMatch: { score: keywordScore, weight: 30, percentage: keywordPct },
      skillsMatch: { score: skillsScore, weight: 25, percentage: skillsPct },
      relevantExperience: { score: experienceScore, weight: 20, percentage: expPct },
      educationQualifications: { score: educationScore, weight: 10, percentage: eduPct },
      formattingReadability: { score: formattingScore, weight: 10, percentage: fmtPct },
      sectionsCompleteness: { score: completenessScore, weight: 5, percentage: compPct },
    },
    matchedKeywords,
    partiallyMatchedKeywords,
    missingKeywords,
    detectedSections,
    missingSections,
    formattingChecks: {
      wordCount,
      hasEmail,
      hasPhone,
      hasBulletPoints,
      hasQuantifiedMetrics,
      issues: formattingIssues,
    },
    semanticAnalysis,
    disclaimer:
      'ATS scores reflect deterministic keyword/structure alignment and semantic feedback for this job description. No score guarantees shortlisting or compatibility with every employer ATS configuration.',
    createdAt: new Date().toISOString(),
  };
}
