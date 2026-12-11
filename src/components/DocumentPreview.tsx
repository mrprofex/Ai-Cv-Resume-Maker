import type {
  CVContent,
  DocumentStyleConfig,
  DocumentType,
  ResumeContent,
} from '../../shared/types';
import { cn } from '../lib/utils';

export function DocumentPreview({
  documentType,
  templateId,
  content,
  styleConfig,
  isPaid,
  watermarkText,
}: {
  documentType: DocumentType;
  templateId: string;
  content: ResumeContent | CVContent;
  styleConfig: DocumentStyleConfig;
  isPaid: boolean;
  watermarkText?: string;
}) {
  const isMinimalAts = templateId === 'tpl_minimal_ats';
  const isCreative = templateId === 'tpl_creative';
  const isCorporate = templateId === 'tpl_corporate';
  const isExecutive = templateId === 'tpl_executive';
  const isAcademic = templateId === 'tpl_academic_cv';

  const accentColor = isMinimalAts
    ? '#0F172A'
    : isCreative
      ? '#6D5AE6'
      : styleConfig.accentColor || '#172554';

  const fontStack =
    styleConfig.fontFamily === 'Source Serif 4' || isAcademic
      ? '"Source Serif 4", Georgia, serif'
      : styleConfig.fontFamily === 'Lora'
        ? '"Lora", Georgia, serif'
        : styleConfig.fontFamily === 'JetBrains Mono'
          ? '"JetBrains Mono", monospace'
          : styleConfig.fontFamily === 'DM Sans'
            ? '"DM Sans", sans-serif'
            : '"Plus Jakarta Sans", sans-serif';

  const info = content.personalInfo;
  const contactItems = [
    info.email,
    info.phone,
    info.location,
    info.linkedin,
    info.github,
    info.portfolio,
  ].filter((x): x is string => Boolean(x && x.trim()));

  const sectionGapStyle = { marginTop: `${styleConfig.sectionSpacingPx || 16}px` };

  const renderSectionTitle = (label: string) => (
    <div className="mb-1.5" style={sectionGapStyle}>
      <h3
        className="font-bold uppercase tracking-[0.06em]"
        style={{
          color: accentColor,
          fontSize: `${(styleConfig.fontSizePt || 10.5) + 0.2}pt`,
        }}
      >
        {label}
      </h3>
      <div
        className="mt-1 w-full"
        style={{
          height: isExecutive ? '2px' : '1px',
          backgroundColor: isMinimalAts ? '#0F172A' : '#CBD5E1',
        }}
      />
    </div>
  );

  const renderResumeBody = (resume: ResumeContent) => {
    const order = styleConfig.sectionOrder?.length
      ? styleConfig.sectionOrder
      : ['summary', 'skills', 'experience', 'projects', 'education', 'achievements', 'certifications'];

    return order.map((sec) => {
      if (sec === 'summary' && resume.summary?.trim()) {
        return (
          <section key="summary">
            {renderSectionTitle('Professional Summary')}
            <p className="text-slate-800 whitespace-pre-line">{resume.summary}</p>
          </section>
        );
      }

      if (
        sec === 'skills' &&
        (resume.skills.technical.length > 0 || resume.skills.soft.length > 0)
      ) {
        return (
          <section key="skills">
            {renderSectionTitle('Skills')}
            {resume.skills.technical.length > 0 && (
              <p className="text-slate-800">
                <span className="font-semibold">Technical: </span>
                {resume.skills.technical.join(', ')}
              </p>
            )}
            {resume.skills.soft.length > 0 && (
              <p className="text-slate-800 mt-1">
                <span className="font-semibold">Competencies: </span>
                {resume.skills.soft.join(', ')}
              </p>
            )}
          </section>
        );
      }

      if (
        sec === 'experience' &&
        (resume.experience.length > 0 || (resume.internships?.length ?? 0) > 0)
      ) {
        return (
          <section key="experience">
            {resume.experience.length > 0 && (
              <>
                {renderSectionTitle('Work Experience')}
                <div className="space-y-3">
                  {resume.experience.map((exp) => (
                    <div key={exp.id}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-semibold text-slate-900">
                          {exp.role} <span className="font-normal text-slate-600">· {exp.company}</span>
                        </p>
                        <p className="text-[0.88em] text-slate-500">
                          {[exp.location, `${exp.startDate} – ${exp.endDate}`].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      {exp.bullets.length > 0 && (
                        <ul className="mt-1 list-disc pl-5 space-y-0.5 text-slate-800">
                          {exp.bullets.filter(Boolean).map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
            {resume.internships && resume.internships.length > 0 && (
              <>
                {renderSectionTitle('Internships')}
                <div className="space-y-3">
                  {resume.internships.map((intern) => (
                    <div key={intern.id}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-semibold text-slate-900">
                          {intern.role} <span className="font-normal text-slate-600">· {intern.company}</span>
                        </p>
                        <p className="text-[0.88em] text-slate-500">
                          {[intern.location, `${intern.startDate} – ${intern.endDate}`].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      {intern.bullets.length > 0 && (
                        <ul className="mt-1 list-disc pl-5 space-y-0.5 text-slate-800">
                          {intern.bullets.filter(Boolean).map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        );
      }

      if (sec === 'projects' && resume.projects.length > 0) {
        return (
          <section key="projects">
            {renderSectionTitle('Projects')}
            <div className="space-y-2.5">
              {resume.projects.map((p) => (
                <div key={p.id}>
                  <p className="font-semibold text-slate-900">
                    {p.name}
                    {p.techStack ? (
                      <span className="font-normal text-slate-600"> · {p.techStack}</span>
                    ) : null}
                  </p>
                  {p.description && <p className="text-slate-800 mt-0.5">{p.description}</p>}
                  {p.bullets.length > 0 && (
                    <ul className="mt-1 list-disc pl-5 space-y-0.5 text-slate-800">
                      {p.bullets.filter(Boolean).map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      }

      if (sec === 'education' && resume.education.length > 0) {
        return (
          <section key="education">
            {renderSectionTitle('Education')}
            <div className="space-y-2">
              {resume.education.map((edu) => (
                <div key={edu.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold text-slate-900">
                      {[edu.degree, edu.fieldOfStudy].filter(Boolean).join(' in ')}
                      {edu.institution ? (
                        <span className="font-normal text-slate-600"> · {edu.institution}</span>
                      ) : null}
                    </p>
                    <p className="text-[0.88em] text-slate-500">
                      {[edu.startYear ? `${edu.startYear} – ${edu.endYear}` : edu.endYear, edu.grade]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  {edu.details && <p className="text-slate-700 mt-0.5">{edu.details}</p>}
                </div>
              ))}
            </div>
          </section>
        );
      }

      if (sec === 'achievements' && resume.achievements.length > 0) {
        return (
          <section key="achievements">
            {renderSectionTitle('Achievements')}
            <ul className="list-disc pl-5 space-y-0.5 text-slate-800">
              {resume.achievements.filter(Boolean).map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </section>
        );
      }

      if (sec === 'certifications' && resume.certifications.length > 0) {
        return (
          <section key="certifications">
            {renderSectionTitle('Certifications')}
            <ul className="list-disc pl-5 space-y-0.5 text-slate-800">
              {resume.certifications.map((c) => (
                <li key={c.id}>
                  <span className="font-medium">{c.name}</span>
                  {c.issuer ? ` · ${c.issuer}` : ''}
                  {c.year ? ` (${c.year})` : ''}
                </li>
              ))}
            </ul>
          </section>
        );
      }

      return null;
    });
  };

  const renderCvBody = (cv: CVContent) => {
    const order = styleConfig.sectionOrder?.length
      ? styleConfig.sectionOrder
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

    return order.map((sec) => {
      if (sec === 'profile' && cv.profile?.trim()) {
        return (
          <section key="profile">
            {renderSectionTitle('Personal & Professional Profile')}
            <p className="text-slate-800 whitespace-pre-line">{cv.profile}</p>
          </section>
        );
      }

      if (sec === 'education' && cv.education.length > 0) {
        return (
          <section key="education">
            {renderSectionTitle('Education')}
            <div className="space-y-2.5">
              {cv.education.map((edu) => (
                <div key={edu.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold text-slate-900">
                      {[edu.degree, edu.fieldOfStudy].filter(Boolean).join(', ')} ·{' '}
                      <span className="font-normal text-slate-700">{edu.institution}</span>
                    </p>
                    <p className="text-[0.88em] text-slate-500">
                      {[edu.startYear ? `${edu.startYear} – ${edu.endYear}` : edu.endYear, edu.grade]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  {edu.details && <p className="text-slate-700 mt-0.5">{edu.details}</p>}
                </div>
              ))}
            </div>
          </section>
        );
      }

      if (sec === 'academicExperience' && cv.academicExperience.length > 0) {
        return (
          <section key="academicExperience">
            {renderSectionTitle('Academic Experience')}
            <div className="space-y-3">
              {cv.academicExperience.map((exp) => (
                <div key={exp.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold text-slate-900">
                      {exp.role} <span className="font-normal text-slate-600">· {exp.company}</span>
                    </p>
                    <p className="text-[0.88em] text-slate-500">
                      {[exp.location, `${exp.startDate} – ${exp.endDate}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <ul className="mt-1 list-disc pl-5 space-y-0.5 text-slate-800">
                    {exp.bullets.filter(Boolean).map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        );
      }

      if (sec === 'employmentHistory' && cv.employmentHistory.length > 0) {
        return (
          <section key="employmentHistory">
            {renderSectionTitle('Employment History')}
            <div className="space-y-3">
              {cv.employmentHistory.map((exp) => (
                <div key={exp.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold text-slate-900">
                      {exp.role} <span className="font-normal text-slate-600">· {exp.company}</span>
                    </p>
                    <p className="text-[0.88em] text-slate-500">
                      {[exp.location, `${exp.startDate} – ${exp.endDate}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <ul className="mt-1 list-disc pl-5 space-y-0.5 text-slate-800">
                    {exp.bullets.filter(Boolean).map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        );
      }

      if (sec === 'research' && cv.research.length > 0) {
        return (
          <section key="research">
            {renderSectionTitle('Research Experience')}
            <div className="space-y-2.5">
              {cv.research.map((r) => (
                <div key={r.id}>
                  <p className="font-semibold text-slate-900">
                    {r.title}
                    {r.institution ? <span className="font-normal text-slate-600"> · {r.institution}</span> : null}
                    {r.period ? <span className="font-normal text-slate-500"> ({r.period})</span> : null}
                  </p>
                  {r.summary && <p className="text-slate-800 mt-0.5">{r.summary}</p>}
                </div>
              ))}
            </div>
          </section>
        );
      }

      if (sec === 'publications' && cv.publications.length > 0) {
        return (
          <section key="publications">
            {renderSectionTitle('Publications')}
            <ul className="list-disc pl-5 space-y-1 text-slate-800">
              {cv.publications.map((pub) => (
                <li key={pub.id}>
                  {pub.authors ? `${pub.authors}. ` : ''}
                  <span className="font-medium">&ldquo;{pub.title}&rdquo;</span>
                  {pub.venue ? `, ${pub.venue}` : ''}
                  {pub.year ? ` (${pub.year})` : ''}
                  {pub.doiOrLink ? ` · ${pub.doiOrLink}` : ''}
                </li>
              ))}
            </ul>
          </section>
        );
      }

      if (sec === 'projects' && cv.projects.length > 0) {
        return (
          <section key="projects">
            {renderSectionTitle('Projects')}
            <div className="space-y-2.5">
              {cv.projects.map((p) => (
                <div key={p.id}>
                  <p className="font-semibold text-slate-900">
                    {p.name}
                    {p.techStack ? <span className="font-normal text-slate-600"> · {p.techStack}</span> : null}
                  </p>
                  {p.description && <p className="text-slate-800 mt-0.5">{p.description}</p>}
                  {p.bullets.length > 0 && (
                    <ul className="mt-1 list-disc pl-5 space-y-0.5 text-slate-800">
                      {p.bullets.filter(Boolean).map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>
        );
      }

      if (sec === 'certifications' && cv.certifications.length > 0) {
        return (
          <section key="certifications">
            {renderSectionTitle('Certifications')}
            <ul className="list-disc pl-5 space-y-0.5 text-slate-800">
              {cv.certifications.map((c) => (
                <li key={c.id}>
                  <span className="font-medium">{c.name}</span>
                  {c.issuer ? ` · ${c.issuer}` : ''}
                  {c.year ? ` (${c.year})` : ''}
                </li>
              ))}
            </ul>
          </section>
        );
      }

      if (sec === 'awards' && cv.awards.length > 0) {
        return (
          <section key="awards">
            {renderSectionTitle('Honors & Awards')}
            <ul className="list-disc pl-5 space-y-0.5 text-slate-800">
              {cv.awards.filter(Boolean).map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </section>
        );
      }

      if (sec === 'professionalActivities' && cv.professionalActivities.length > 0) {
        return (
          <section key="professionalActivities">
            {renderSectionTitle('Professional Activities')}
            <ul className="list-disc pl-5 space-y-0.5 text-slate-800">
              {cv.professionalActivities.filter(Boolean).map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </section>
        );
      }

      if (
        sec === 'additional' &&
        (cv.additional.skills.length > 0 || cv.additional.languages.length > 0 || cv.additional.notes)
      ) {
        return (
          <section key="additional">
            {renderSectionTitle('Skills & Additional Information')}
            {cv.additional.skills.length > 0 && (
              <p className="text-slate-800">
                <span className="font-semibold">Skills & Methods: </span>
                {cv.additional.skills.join(', ')}
              </p>
            )}
            {cv.additional.languages.length > 0 && (
              <p className="text-slate-800 mt-1">
                <span className="font-semibold">Languages: </span>
                {cv.additional.languages.join(', ')}
              </p>
            )}
            {cv.additional.notes && <p className="text-slate-800 mt-1">{cv.additional.notes}</p>}
          </section>
        );
      }

      return null;
    });
  };

  return (
    <div className="relative">
      <div
        className={cn(
          'relative mx-auto w-full max-w-[794px] bg-white border border-slate-200 shadow-sm px-8 py-9 sm:px-11 sm:py-11 text-slate-900',
          !isPaid && 'doc-preview-unpaid no-print-unpaid',
        )}
        style={{
          fontFamily: fontStack,
          fontSize: `${styleConfig.fontSizePt || 10.5}pt`,
          lineHeight: styleConfig.lineHeight || 1.4,
        }}
        onContextMenu={(e) => {
          if (!isPaid) e.preventDefault();
        }}
      >
        {/* Personalized Preview Protection Watermark for Unpaid Documents */}
        {!isPaid && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden select-none z-10 flex flex-col justify-around items-center opacity-[0.11]"
          >
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="-rotate-24 whitespace-nowrap text-lg sm:text-xl font-mono font-semibold tracking-widest text-[#172554]"
              >
                {watermarkText || 'CAIRNCV PREVIEW · PURCHASE TO UNLOCK PDF'}
              </div>
            ))}
          </div>
        )}

        {/* Document Header */}
        <header
          className={cn(
            'pb-3.5',
            isCorporate || isExecutive ? 'border-b-2 border-[#172554]' : 'border-b border-slate-200',
            isAcademic && 'text-center',
          )}
        >
          <h1
            className="font-bold tracking-tight"
            style={{
              color: accentColor,
              fontSize: `${(styleConfig.fontSizePt || 10.5) + 9}pt`,
            }}
          >
            {info.fullName || 'Your Full Name'}
          </h1>
          {info.headline && (
            <p className="mt-0.5 font-medium text-slate-600">{info.headline}</p>
          )}
          {contactItems.length > 0 && (
            <p className="mt-1.5 text-[0.88em] text-slate-600 break-words">
              {contactItems.join('  ·  ')}
            </p>
          )}
        </header>

        {/* Document Body */}
        <div className="relative z-0">
          {documentType === 'RESUME'
            ? renderResumeBody(content as ResumeContent)
            : renderCvBody(content as CVContent)}
        </div>
      </div>

      {!isPaid && (
        <div className="hidden print-only-unpaid-notice rounded-lg border border-slate-300 bg-white p-8 text-center text-slate-700">
          Printing is disabled for unpaid preview drafts. Complete checkout in CairnCV to download the unlocked PDF.
        </div>
      )}
    </div>
  );
}
