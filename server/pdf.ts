import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type {
  CVContent,
  DocumentStyleConfig,
  DocumentType,
  ResumeContent,
} from '../shared/types.ts';

function sanitizeWinAnsi(input: string): string {
  return (input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u20B9/g, 'INR ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ')
    .trim();
}

function hexToRgbColor(hex: string) {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return rgb(0.09, 0.145, 0.33); // #172554
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = sanitizeWinAnsi(text);
  if (!clean) return [];
  const paragraphs = clean.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

export async function generateDocumentPdf(params: {
  documentType: DocumentType;
  templateId: string;
  content: ResumeContent | CVContent;
  styleConfig: DocumentStyleConfig;
}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();

  const useSerif =
    params.styleConfig.fontFamily === 'Source Serif 4' ||
    params.styleConfig.fontFamily === 'Lora' ||
    params.templateId === 'tpl_academic_cv';
  const useMono = params.styleConfig.fontFamily === 'JetBrains Mono';

  const regularFont = await pdfDoc.embedFont(
    useMono
      ? StandardFonts.Courier
      : useSerif
        ? StandardFonts.TimesRoman
        : StandardFonts.Helvetica,
  );
  const boldFont = await pdfDoc.embedFont(
    useMono
      ? StandardFonts.CourierBold
      : useSerif
        ? StandardFonts.TimesRomanBold
        : StandardFonts.HelveticaBold,
  );

  const isMinimalAts = params.templateId === 'tpl_minimal_ats';
  const accent = isMinimalAts
    ? rgb(0.06, 0.09, 0.16)
    : hexToRgbColor(params.styleConfig.accentColor || '#172554');
  const darkText = rgb(0.06, 0.09, 0.16);
  const mutedText = rgb(0.32, 0.37, 0.45);
  const ruleColor = rgb(0.84, 0.87, 0.91);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const marginX = 46;
  const marginTop = 46;
  const marginBottom = 46;
  const contentWidth = pageWidth - marginX * 2;

  const baseSize = Math.min(12, Math.max(9.5, params.styleConfig.fontSizePt || 10.5));
  const lineHeightFactor = Math.min(1.65, Math.max(1.25, params.styleConfig.lineHeight || 1.4));
  const lineStep = baseSize * lineHeightFactor;
  const sectionGap = Math.min(24, Math.max(10, (params.styleConfig.sectionSpacingPx || 16) * 0.75));

  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - marginTop;

  const ensureSpace = (needed: number) => {
    if (cursorY - needed < marginBottom) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - marginTop;
    }
  };

  const drawParagraph = (
    text: string,
    opts?: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; indent?: number; bullet?: boolean },
  ) => {
    const font = opts?.font ?? regularFont;
    const size = opts?.size ?? baseSize;
    const color = opts?.color ?? darkText;
    const indent = opts?.indent ?? 0;
    const bulletPrefix = opts?.bullet ? '-  ' : '';
    const prefixWidth = opts?.bullet ? font.widthOfTextAtSize(bulletPrefix, size) : 0;
    const lines = wrapText(text, font, size, contentWidth - indent - prefixWidth);
    const step = size * lineHeightFactor;

    for (let i = 0; i < lines.length; i++) {
      ensureSpace(step + 2);
      const lineText = i === 0 && opts?.bullet ? `${bulletPrefix}${lines[i]}` : lines[i];
      const xPos = marginX + indent + (i > 0 && opts?.bullet ? prefixWidth : 0);
      page.drawText(lineText, { x: xPos, y: cursorY, size, font, color });
      cursorY -= step;
    }
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(34);
    cursorY -= sectionGap * 0.6;
    page.drawText(sanitizeWinAnsi(title.toUpperCase()), {
      x: marginX,
      y: cursorY,
      size: baseSize + 0.5,
      font: boldFont,
      color: accent,
    });
    cursorY -= 5;
    page.drawLine({
      start: { x: marginX, y: cursorY },
      end: { x: pageWidth - marginX, y: cursorY },
      thickness: isMinimalAts ? 0.6 : 1,
      color: isMinimalAts ? darkText : ruleColor,
    });
    cursorY -= lineStep * 0.9;
  };

  // Header
  const info = params.content.personalInfo;
  const fullName = sanitizeWinAnsi(info.fullName || 'Candidate Name');
  page.drawText(fullName, {
    x: marginX,
    y: cursorY,
    size: baseSize + 9,
    font: boldFont,
    color: accent,
  });
  cursorY -= (baseSize + 9) * 1.15;

  if (info.headline) {
    drawParagraph(info.headline, { font: boldFont, size: baseSize + 0.5, color: mutedText });
  }

  const contactParts = [
    info.email,
    info.phone,
    info.location,
    info.linkedin,
    info.github,
    info.portfolio,
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(sanitizeWinAnsi);

  if (contactParts.length > 0) {
    drawParagraph(contactParts.join('  |  '), { size: baseSize - 0.8, color: mutedText });
  }
  cursorY -= 4;

  if (params.documentType === 'RESUME') {
    const resume = params.content as ResumeContent;
    const order = params.styleConfig.sectionOrder?.length
      ? params.styleConfig.sectionOrder
      : ['summary', 'skills', 'experience', 'projects', 'education', 'achievements', 'certifications'];

    for (const sec of order) {
      if (sec === 'summary' && resume.summary?.trim()) {
        drawSectionHeader('Professional Summary');
        drawParagraph(resume.summary);
      } else if (
        sec === 'skills' &&
        (resume.skills.technical.length > 0 || resume.skills.soft.length > 0)
      ) {
        drawSectionHeader('Skills');
        if (resume.skills.technical.length > 0) {
          drawParagraph(`Technical Skills: ${resume.skills.technical.join(', ')}`);
        }
        if (resume.skills.soft.length > 0) {
          drawParagraph(`Core Competencies: ${resume.skills.soft.join(', ')}`);
        }
      } else if (
        sec === 'experience' &&
        (resume.experience.length > 0 || (resume.internships?.length ?? 0) > 0)
      ) {
        if (resume.experience.length > 0) {
          drawSectionHeader('Work Experience');
          for (const exp of resume.experience) {
            ensureSpace(40);
            drawParagraph(`${exp.role} - ${exp.company}`, { font: boldFont });
            const meta = [exp.location, `${exp.startDate} - ${exp.endDate}`].filter(Boolean).join('  |  ');
            if (meta) drawParagraph(meta, { size: baseSize - 0.8, color: mutedText });
            for (const b of exp.bullets.filter(Boolean)) {
              drawParagraph(b, { indent: 6, bullet: true });
            }
            cursorY -= 4;
          }
        }
        if (resume.internships && resume.internships.length > 0) {
          drawSectionHeader('Internships');
          for (const intern of resume.internships) {
            ensureSpace(36);
            drawParagraph(`${intern.role} - ${intern.company}`, { font: boldFont });
            const meta = [intern.location, `${intern.startDate} - ${intern.endDate}`].filter(Boolean).join('  |  ');
            if (meta) drawParagraph(meta, { size: baseSize - 0.8, color: mutedText });
            for (const b of intern.bullets.filter(Boolean)) {
              drawParagraph(b, { indent: 6, bullet: true });
            }
            cursorY -= 4;
          }
        }
      } else if (sec === 'projects' && resume.projects.length > 0) {
        drawSectionHeader('Projects');
        for (const proj of resume.projects) {
          ensureSpace(34);
          const heading = proj.techStack ? `${proj.name} (${proj.techStack})` : proj.name;
          drawParagraph(heading, { font: boldFont });
          if (proj.description) drawParagraph(proj.description);
          for (const b of proj.bullets.filter(Boolean)) {
            drawParagraph(b, { indent: 6, bullet: true });
          }
          cursorY -= 3;
        }
      } else if (sec === 'education' && resume.education.length > 0) {
        drawSectionHeader('Education');
        for (const edu of resume.education) {
          ensureSpace(28);
          const degreeLine = [edu.degree, edu.fieldOfStudy].filter(Boolean).join(' in ');
          drawParagraph(`${degreeLine || edu.institution} - ${edu.institution}`, { font: boldFont });
          const meta = [edu.startYear ? `${edu.startYear} - ${edu.endYear}` : edu.endYear, edu.grade]
            .filter(Boolean)
            .join('  |  ');
          if (meta) drawParagraph(meta, { size: baseSize - 0.8, color: mutedText });
          if (edu.details) drawParagraph(edu.details);
        }
      } else if (sec === 'achievements' && resume.achievements.length > 0) {
        drawSectionHeader('Achievements');
        for (const ach of resume.achievements.filter(Boolean)) {
          drawParagraph(ach, { indent: 6, bullet: true });
        }
      } else if (sec === 'certifications' && resume.certifications.length > 0) {
        drawSectionHeader('Certifications');
        for (const cert of resume.certifications) {
          const line = [cert.name, cert.issuer, cert.year].filter(Boolean).join(' - ');
          drawParagraph(line, { indent: 6, bullet: true });
        }
      }
    }
  } else {
    const cv = params.content as CVContent;
    const order = params.styleConfig.sectionOrder?.length
      ? params.styleConfig.sectionOrder
      : [
          'profile',
          'education',
          'academicExperience',
          'employmentHistory',
          'research',
          'publications',
          'projects',
          'certifications',
          'awards',
          'professionalActivities',
          'additional',
        ];

    for (const sec of order) {
      if (sec === 'profile' && cv.profile?.trim()) {
        drawSectionHeader('Personal & Professional Profile');
        drawParagraph(cv.profile);
      } else if (sec === 'education' && cv.education.length > 0) {
        drawSectionHeader('Education');
        for (const edu of cv.education) {
          ensureSpace(30);
          const degreeLine = [edu.degree, edu.fieldOfStudy].filter(Boolean).join(', ');
          drawParagraph(`${degreeLine} - ${edu.institution}`, { font: boldFont });
          const meta = [edu.startYear ? `${edu.startYear} - ${edu.endYear}` : edu.endYear, edu.grade]
            .filter(Boolean)
            .join('  |  ');
          if (meta) drawParagraph(meta, { size: baseSize - 0.8, color: mutedText });
          if (edu.details) drawParagraph(edu.details);
        }
      } else if (sec === 'academicExperience' && cv.academicExperience.length > 0) {
        drawSectionHeader('Academic Experience');
        for (const exp of cv.academicExperience) {
          ensureSpace(36);
          drawParagraph(`${exp.role} - ${exp.company}`, { font: boldFont });
          const meta = [exp.location, `${exp.startDate} - ${exp.endDate}`].filter(Boolean).join('  |  ');
          if (meta) drawParagraph(meta, { size: baseSize - 0.8, color: mutedText });
          for (const b of exp.bullets.filter(Boolean)) {
            drawParagraph(b, { indent: 6, bullet: true });
          }
          cursorY -= 3;
        }
      } else if (sec === 'employmentHistory' && cv.employmentHistory.length > 0) {
        drawSectionHeader('Employment History');
        for (const exp of cv.employmentHistory) {
          ensureSpace(36);
          drawParagraph(`${exp.role} - ${exp.company}`, { font: boldFont });
          const meta = [exp.location, `${exp.startDate} - ${exp.endDate}`].filter(Boolean).join('  |  ');
          if (meta) drawParagraph(meta, { size: baseSize - 0.8, color: mutedText });
          for (const b of exp.bullets.filter(Boolean)) {
            drawParagraph(b, { indent: 6, bullet: true });
          }
          cursorY -= 3;
        }
      } else if (sec === 'research' && cv.research.length > 0) {
        drawSectionHeader('Research Experience');
        for (const res of cv.research) {
          ensureSpace(32);
          const title = [res.title, res.institution, res.period].filter(Boolean).join(' | ');
          drawParagraph(title, { font: boldFont });
          if (res.summary) drawParagraph(res.summary);
          cursorY -= 3;
        }
      } else if (sec === 'publications' && cv.publications.length > 0) {
        drawSectionHeader('Publications');
        for (const pub of cv.publications) {
          const line = [pub.authors, `"${pub.title}"`, pub.venue, pub.year, pub.doiOrLink]
            .filter(Boolean)
            .join('. ');
          drawParagraph(line, { indent: 6, bullet: true });
        }
      } else if (sec === 'projects' && cv.projects.length > 0) {
        drawSectionHeader('Projects');
        for (const proj of cv.projects) {
          ensureSpace(30);
          drawParagraph(proj.techStack ? `${proj.name} (${proj.techStack})` : proj.name, { font: boldFont });
          if (proj.description) drawParagraph(proj.description);
          for (const b of proj.bullets.filter(Boolean)) {
            drawParagraph(b, { indent: 6, bullet: true });
          }
        }
      } else if (sec === 'certifications' && cv.certifications.length > 0) {
        drawSectionHeader('Certifications');
        for (const cert of cv.certifications) {
          drawParagraph([cert.name, cert.issuer, cert.year].filter(Boolean).join(' - '), {
            indent: 6,
            bullet: true,
          });
        }
      } else if (sec === 'awards' && cv.awards.length > 0) {
        drawSectionHeader('Honors & Awards');
        for (const award of cv.awards.filter(Boolean)) {
          drawParagraph(award, { indent: 6, bullet: true });
        }
      } else if (sec === 'professionalActivities' && cv.professionalActivities.length > 0) {
        drawSectionHeader('Professional Activities');
        for (const act of cv.professionalActivities.filter(Boolean)) {
          drawParagraph(act, { indent: 6, bullet: true });
        }
      } else if (
        sec === 'additional' &&
        (cv.additional.skills.length > 0 || cv.additional.languages.length > 0 || cv.additional.notes)
      ) {
        drawSectionHeader('Skills & Additional Information');
        if (cv.additional.skills.length > 0) {
          drawParagraph(`Skills & Methods: ${cv.additional.skills.join(', ')}`);
        }
        if (cv.additional.languages.length > 0) {
          drawParagraph(`Languages: ${cv.additional.languages.join(', ')}`);
        }
        if (cv.additional.notes) {
          drawParagraph(cv.additional.notes);
        }
      }
    }
  }

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}
