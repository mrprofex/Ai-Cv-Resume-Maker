import * as React from 'react';
import { ArrowLeft, ArrowRight, Briefcase, FileText, GraduationCap, Loader2, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Input, Label, Select, Textarea } from '../components/ui/inputs';
import { JobRoleCombobox } from '../components/JobRoleCombobox';
import { StagedProgressCard, type ProgressStage } from '../components/LoadingStates';
import { getAuthToken } from '../lib/api';
import {
  INDUSTRIES,
  type CVContent,
  type CertificationItem,
  type DocumentType,
  type EducationItem,
  type ExperienceItem,
  type ExperienceLevel,
  type ProjectItem,
  type PublicationItem,
  type ResumeContent,
  type UserSession,
} from '../../shared/types';

function makeLocalId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

const INITIAL_GENERATION_STAGES: ProgressStage[] = [
  { id: 'validating', label: 'Understanding your information', status: 'pending' },
  { id: 'analyzing_job', label: 'Analysing the selected job role', status: 'pending' },
  { id: 'matching_keywords', label: 'Matching relevant keywords', status: 'pending' },
  { id: 'writing_content', label: 'Writing professional content', status: 'pending' },
  { id: 'saving_document', label: 'Preparing your document', status: 'pending' },
];

export function CreateWizardPage({
  user,
  initialDocType,
  initialRole,
  onRequireAuth,
  onCreated,
}: {
  user: UserSession | null;
  initialDocType?: DocumentType;
  initialRole?: string;
  onRequireAuth: () => void;
  onCreated: (docType: DocumentType, docId: string) => void;
}) {
  const [step, setStep] = React.useState<1 | 2 | 3 | 4>(1);
  const [experienceLevel, setExperienceLevel] = React.useState<ExperienceLevel>('FRESHER');
  const [documentType, setDocumentType] = React.useState<DocumentType>(initialDocType || 'RESUME');

  // Step 3: Job Info
  const [jobTitle, setJobTitle] = React.useState(initialRole || '');
  const [industry, setIndustry] = React.useState<string>(INDUSTRIES[0]);
  const [companyName, setCompanyName] = React.useState('');
  const [jobDescription, setJobDescription] = React.useState('');
  const [requiredSkillsRaw, setRequiredSkillsRaw] = React.useState('');
  const [jobLocation, setJobLocation] = React.useState('');

  // Step 4: User Info
  const [fullName, setFullName] = React.useState(user?.name || '');
  const [email, setEmail] = React.useState(user?.email || '');
  const [phone, setPhone] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [currentJobTitle, setCurrentJobTitle] = React.useState('');
  const [totalExperience, setTotalExperience] = React.useState('');
  const [summaryText, setSummaryText] = React.useState('');
  const [techSkillsRaw, setTechSkillsRaw] = React.useState('');
  const [softSkillsRaw, setSoftSkillsRaw] = React.useState('');
  const [languagesRaw, setLanguagesRaw] = React.useState('');
  const [githubUrl, setGithubUrl] = React.useState('');
  const [linkedinUrl, setLinkedinUrl] = React.useState('');
  const [portfolioUrl, setPortfolioUrl] = React.useState('');
  const [achievementsRaw, setAchievementsRaw] = React.useState('');
  const [activitiesRaw, setActivitiesRaw] = React.useState('');

  const [education, setEducation] = React.useState<EducationItem[]>([
    { id: makeLocalId('edu'), institution: '', degree: '', fieldOfStudy: '', endYear: '', grade: '' },
  ]);
  const [experience, setExperience] = React.useState<ExperienceItem[]>([
    { id: makeLocalId('exp'), role: '', company: '', location: '', startDate: '', endDate: '', bullets: [''] },
  ]);
  const [internships, setInternships] = React.useState<ExperienceItem[]>([]);
  const [academicExperience, setAcademicExperience] = React.useState<ExperienceItem[]>([]);
  const [research, setResearch] = React.useState<
    { id: string; title: string; institution?: string; period?: string; summary: string }[]
  >([]);
  const [publications, setPublications] = React.useState<PublicationItem[]>([]);
  const [projects, setProjects] = React.useState<ProjectItem[]>([
    { id: makeLocalId('proj'), name: '', techStack: '', description: '', bullets: [''] },
  ]);
  const [certifications, setCertifications] = React.useState<CertificationItem[]>([]);

  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [genStages, setGenStages] = React.useState<ProgressStage[]>(INITIAL_GENERATION_STAGES);
  const [hasAttemptedGen, setHasAttemptedGen] = React.useState(false);
  const isSubmittingRef = React.useRef(false);

  React.useEffect(() => {
    if (user) {
      if (!fullName) setFullName(user.name);
      if (!email) setEmail(user.email);
    }
  }, [user]);

  const splitComma = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const splitLines = (raw: string) =>
    raw
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

  const validateStep3 = () => {
    if (jobTitle.trim().length < 2) {
      setError('Please enter or select a target job title.');
      return false;
    }
    if (jobDescription.trim().length < 20) {
      setError('Please enter the job description (at least 20 characters).');
      return false;
    }
    setError(null);
    return true;
  };

  const runGenerate = async () => {
    if (isSubmittingRef.current) return;
    setError(null);

    if (!user) {
      onRequireAuth();
      return;
    }

    if (fullName.trim().length < 2 || !email.trim().includes('@')) {
      setError('Please enter your full name and a valid email address.');
      return;
    }

    const cleanEdu = education.filter((ed) => ed.institution.trim() || ed.degree.trim());
    const cleanExp = experience
      .filter((ex) => ex.role.trim() || ex.company.trim())
      .map((ex) => ({ ...ex, bullets: ex.bullets.filter((b) => b.trim()) }));
    const cleanIntern = internships
      .filter((ex) => ex.role.trim() || ex.company.trim())
      .map((ex) => ({ ...ex, bullets: ex.bullets.filter((b) => b.trim()) }));
    const cleanAcad = academicExperience
      .filter((ex) => ex.role.trim() || ex.company.trim())
      .map((ex) => ({ ...ex, bullets: ex.bullets.filter((b) => b.trim()) }));
    const cleanProj = projects
      .filter((p) => p.name.trim() || p.description.trim())
      .map((p) => ({ ...p, bullets: p.bullets.filter((b) => b.trim()) }));
    const cleanCerts = certifications.filter((c) => c.name.trim());
    const cleanRes = research.filter((r) => r.title.trim() || r.summary.trim());
    const cleanPubs = publications.filter((p) => p.title.trim());

    const techSkills = splitComma(techSkillsRaw);
    const softSkills = splitComma(softSkillsRaw);
    const achievements = splitLines(achievementsRaw);
    const activities = splitLines(activitiesRaw);

    const hasFacts =
      techSkills.length > 0 ||
      softSkills.length > 0 ||
      cleanEdu.length > 0 ||
      cleanExp.length > 0 ||
      cleanIntern.length > 0 ||
      cleanAcad.length > 0 ||
      cleanProj.length > 0 ||
      cleanCerts.length > 0 ||
      cleanRes.length > 0 ||
      cleanPubs.length > 0 ||
      achievements.length > 0 ||
      activities.length > 0 ||
      summaryText.trim().length >= 15;

    if (!hasFacts) {
      setError(
        'Please complete at least one section (skills, education, experience, or projects) so Gemini can craft an accurate document without inventing information.',
      );
      return;
    }

    const headline =
      experienceLevel === 'EXPERIENCED' && currentJobTitle.trim()
        ? totalExperience.trim()
          ? `${currentJobTitle.trim()} (${totalExperience.trim()})`
          : currentJobTitle.trim()
        : jobTitle.trim();

    let userData: ResumeContent | CVContent;
    if (documentType === 'RESUME') {
      userData = {
        personalInfo: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          location: location.trim(),
          headline,
          linkedin: linkedinUrl.trim() || undefined,
          github: githubUrl.trim() || undefined,
          portfolio: portfolioUrl.trim() || undefined,
          languages: splitComma(languagesRaw),
        },
        summary: summaryText.trim(),
        skills: {
          technical: techSkills,
          soft: softSkills,
        },
        experience: experienceLevel === 'EXPERIENCED' ? cleanExp : [],
        internships: experienceLevel === 'FRESHER' ? cleanIntern : [],
        projects: cleanProj,
        education: cleanEdu,
        achievements,
        certifications: cleanCerts,
      };
    } else {
      userData = {
        personalInfo: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          location: location.trim(),
          headline,
          linkedin: linkedinUrl.trim() || undefined,
          github: githubUrl.trim() || undefined,
          portfolio: portfolioUrl.trim() || undefined,
          languages: splitComma(languagesRaw),
        },
        profile: summaryText.trim(),
        education: cleanEdu,
        academicExperience: cleanAcad,
        employmentHistory: experienceLevel === 'EXPERIENCED' ? cleanExp : cleanIntern,
        research: cleanRes,
        publications: cleanPubs,
        projects: cleanProj,
        certifications: cleanCerts,
        awards: achievements,
        professionalActivities: activities,
        additional: {
          skills: [...techSkills, ...softSkills],
          languages: splitComma(languagesRaw),
        },
      };
    }

    isSubmittingRef.current = true;
    setSubmitting(true);
    setHasAttemptedGen(true);
    setGenStages(
      INITIAL_GENERATION_STAGES.map((s, idx) =>
        idx === 0 ? { ...s, status: 'active' } : { ...s, status: 'pending' },
      ),
    );

    try {
      const headers = new Headers();
      headers.set('Content-Type', 'application/json');
      headers.set('Accept', 'text/event-stream');
      headers.set('X-Requested-With', 'XMLHttpRequest');
      const token = getAuthToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      const res = await fetch('/api/documents/generate', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          experienceLevel,
          documentType,
          jobInfo: {
            jobTitle: jobTitle.trim(),
            industry,
            companyName: companyName.trim(),
            jobDescription: jobDescription.trim(),
            requiredSkills: splitComma(requiredSkillsRaw),
            experienceLevel,
            location: jobLocation.trim(),
          },
          userData,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream')) {
        const raw = await res.text();
        type GenerateJsonFallback = { error?: string; document?: { id: string; documentType: DocumentType } };
        let parsedJson: GenerateJsonFallback | null = null;
        try {
          parsedJson = JSON.parse(raw) as GenerateJsonFallback;
        } catch {
          parsedJson = null;
        }
        if (!res.ok) {
          throw new Error(parsedJson?.error || `Generation failed (HTTP ${res.status}).`);
        }
        if (parsedJson?.document?.id) {
          onCreated(parsedJson.document.documentType, parsedJson.document.id);
          return;
        }
        throw new Error('Unexpected response while generating document.');
      }

      if (!res.body) {
        throw new Error('Streaming response body unavailable.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let createdDoc: { id: string; documentType: DocumentType } | null = null;
      let streamError: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let sepIndex: number;
        while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
          const chunk = buffer.slice(0, sepIndex);
          buffer = buffer.slice(sepIndex + 2);

          let eventName = 'message';
          const dataLines: string[] = [];
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length === 0) continue;

          const dataJson = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
          if (eventName === 'stage') {
            const stageId = String(dataJson.id || '');
            const stageStatus = dataJson.status as ProgressStage['status'];
            setGenStages((prev) =>
              prev.map((st) => (st.id === stageId ? { ...st, status: stageStatus } : st)),
            );
          } else if (eventName === 'complete') {
            createdDoc = dataJson.document as { id: string; documentType: DocumentType };
          } else if (eventName === 'error') {
            streamError = String(dataJson.error || 'Document generation failed.');
          }
        }
      }

      if (streamError) {
        throw new Error(streamError);
      }
      if (!createdDoc?.id) {
        throw new Error('Generation ended without saving a document. Please retry.');
      }
      onCreated(createdDoc.documentType, createdDoc.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate document.';
      setError(msg);
      setGenStages((prev) =>
        prev.map((st) => (st.status === 'active' ? { ...st, status: 'error' } : st)),
      );
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGenerate();
  };

  return (
    <div className="mx-auto max-w-[960px] px-4 sm:px-6 py-10">
      {/* Stepper Header */}
      <div className="mb-8">
        <p className="text-sm font-medium text-[#6D5AE6]">
          Step {step} of 4 · {documentType === 'RESUME' ? 'Resume Builder' : 'CV Builder'}
        </p>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#172554]">
          {step === 1 && 'Select your experience level'}
          {step === 2 && 'Choose your document format'}
          {step === 3 && 'Describe the target job'}
          {step === 4 &&
            `${experienceLevel === 'FRESHER' ? 'Fresher' : 'Experienced'} ${
              documentType === 'RESUME' ? 'Resume' : 'CV'
            } details`}
        </h1>
        <div className="mt-4 grid grid-cols-4 gap-2">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-colors ${
                s <= step ? 'bg-[#6D5AE6]' : 'bg-slate-200'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Step 1: Experience Level */}
      {step === 1 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {[
              {
                id: 'FRESHER' as const,
                title: 'Fresher',
                subtitle: 'Students, recent graduates, and early-career applicants',
                details:
                  'Emphasizes education, academic projects, internships, certifications, and core technical skills.',
                icon: GraduationCap,
              },
              {
                id: 'EXPERIENCED' as const,
                title: 'Experienced',
                subtitle: 'Professionals with full-time industry or research history',
                details:
                  'Highlights employment history, measurable outcomes, leadership responsibilities, and domain mastery.',
                icon: Briefcase,
              },
            ].map((card) => {
              const Icon = card.icon;
              const selected = experienceLevel === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setExperienceLevel(card.id)}
                  className={`rounded-xl border p-6 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#6D5AE6] bg-[#6D5AE6]/5'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <Icon className={`h-6 w-6 ${selected ? 'text-[#6D5AE6]' : 'text-[#172554]'}`} />
                  <h2 className="mt-4 font-display text-xl font-bold text-[#172554]">{card.title}</h2>
                  <p className="mt-1 text-sm font-medium text-slate-700">{card.subtitle}</p>
                  <p className="mt-2 text-sm text-slate-500 leading-relaxed">{card.details}</p>
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <Button size="lg" onClick={() => setStep(2)}>
              Continue to Document Type
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 2: Document Type */}
      {step === 2 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {[
              {
                id: 'RESUME' as const,
                title: 'Resume',
                subtitle: 'Concise 1–2 page job-application document',
                details:
                  'Structured with Summary, Relevant Skills, Work Experience / Internships, Projects, Education, Achievements, and Certifications.',
                icon: FileText,
              },
              {
                id: 'CV' as const,
                title: 'Curriculum Vitae (CV)',
                subtitle: 'Comprehensive academic, research, or executive record',
                details:
                  'Includes Personal Profile, Detailed Education, Academic Experience, Employment History, Research, Publications, Awards, and Professional Activities.',
                icon: GraduationCap,
              },
            ].map((card) => {
              const Icon = card.icon;
              const selected = documentType === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setDocumentType(card.id)}
                  className={`rounded-xl border p-6 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#6D5AE6] bg-[#6D5AE6]/5'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <Icon className={`h-6 w-6 ${selected ? 'text-[#6D5AE6]' : 'text-[#172554]'}`} />
                  <h2 className="mt-4 font-display text-xl font-bold text-[#172554]">{card.title}</h2>
                  <p className="mt-1 text-sm font-medium text-slate-700">{card.subtitle}</p>
                  <p className="mt-2 text-sm text-slate-500 leading-relaxed">{card.details}</p>
                </button>
              );
            })}
          </div>
          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(1)}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
            <Button size="lg" onClick={() => setStep(3)}>
              Continue to Job Information
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Job Information */}
      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>Target Job Information</CardTitle>
            <CardDescription>
              Gemini uses this role context to align phrasing without inventing unverified claims.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="wiz-role">Target Job Title *</Label>
                <JobRoleCombobox id="wiz-role" value={jobTitle} onChange={setJobTitle} />
              </div>
              <div>
                <Label htmlFor="wiz-industry">Target Industry *</Label>
                <Select
                  id="wiz-industry"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                >
                  {INDUSTRIES.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="wiz-company">Target Company (Optional)</Label>
                <Input
                  id="wiz-company"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g., Razorpay, Infosys, IIT Delhi"
                />
              </div>
              <div>
                <Label htmlFor="wiz-job-loc">Job Location (Optional)</Label>
                <Input
                  id="wiz-job-loc"
                  value={jobLocation}
                  onChange={(e) => setJobLocation(e.target.value)}
                  placeholder="e.g., Bengaluru / Remote"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="wiz-skills">Key Required Skills from Listing (comma-separated)</Label>
              <Input
                id="wiz-skills"
                value={requiredSkillsRaw}
                onChange={(e) => setRequiredSkillsRaw(e.target.value)}
                placeholder="e.g., TypeScript, React, PostgreSQL, REST APIs"
              />
            </div>

            <div>
              <Label htmlFor="wiz-jd">Job Description *</Label>
              <Textarea
                id="wiz-jd"
                rows={6}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the role responsibilities and requirements..."
              />
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="flex justify-between pt-2">
              <Button variant="outline" onClick={() => setStep(2)}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              <Button
                onClick={() => {
                  if (validateStep3()) setStep(4);
                }}
              >
                Continue to Your Details
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 4: Dynamic User Information Form */}
      {step === 4 && (
        <form onSubmit={handleGenerate} className="space-y-6">
          {!user && (
            <div className="rounded-xl border border-[#6D5AE6]/40 bg-[#6D5AE6]/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-[#172554]">
                Sign in or create a free account to save and generate your AI-tailored draft.
              </p>
              <Button size="sm" onClick={onRequireAuth}>
                Sign In to Save &amp; Generate
              </Button>
            </div>
          )}

          {/* Contact & Links */}
          <Card>
            <CardHeader>
              <CardTitle>Personal &amp; Contact Information</CardTitle>
              <CardDescription>Only fill fields relevant to you; optional fields can be skipped.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>Full Name *</Label>
                  <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Priya Sharma" />
                </div>
                <div>
                  <Label>Email *</Label>
                  <Input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="priya@example.com" />
                </div>
                <div>
                  <Label>Phone</Label>
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
                </div>
                <div>
                  <Label>Location</Label>
                  <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Mumbai, India" />
                </div>
              </div>

              {experienceLevel === 'EXPERIENCED' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Current Job Title</Label>
                    <Input value={currentJobTitle} onChange={(e) => setCurrentJobTitle(e.target.value)} placeholder="Senior Software Engineer" />
                  </div>
                  <div>
                    <Label>Total Work Experience</Label>
                    <Input value={totalExperience} onChange={(e) => setTotalExperience(e.target.value)} placeholder="4.5 years" />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <Label>LinkedIn URL (Optional)</Label>
                  <Input value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="linkedin.com/in/username" />
                </div>
                <div>
                  <Label>GitHub URL (Optional)</Label>
                  <Input value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="github.com/username" />
                </div>
                <div>
                  <Label>Portfolio URL (Optional)</Label>
                  <Input value={portfolioUrl} onChange={(e) => setPortfolioUrl(e.target.value)} placeholder="yourportfolio.com" />
                </div>
              </div>

              <div>
                <Label>
                  {documentType === 'CV'
                    ? 'Personal & Professional Profile'
                    : experienceLevel === 'FRESHER'
                      ? 'Professional Objective'
                      : 'Professional Summary'}
                </Label>
                <Textarea
                  rows={3}
                  value={summaryText}
                  onChange={(e) => setSummaryText(e.target.value)}
                  placeholder="Share a brief summary of your background (Gemini will refine it cleanly for your target role)."
                />
              </div>
            </CardContent>
          </Card>

          {/* Skills & Languages */}
          <Card>
            <CardHeader>
              <CardTitle>Genuine Skills &amp; Languages</CardTitle>
              <CardDescription>
                List only skills you actually hold—CairnCV never invents unverified skills.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Technical Skills (comma-separated)</Label>
                <Input
                  value={techSkillsRaw}
                  onChange={(e) => setTechSkillsRaw(e.target.value)}
                  placeholder="Java, Spring Boot, SQL, React, Docker"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label>Soft Skills (comma-separated, optional)</Label>
                  <Input
                    value={softSkillsRaw}
                    onChange={(e) => setSoftSkillsRaw(e.target.value)}
                    placeholder="Technical Writing, Mentoring"
                  />
                </div>
                <div>
                  <Label>Languages (comma-separated, optional)</Label>
                  <Input
                    value={languagesRaw}
                    onChange={(e) => setLanguagesRaw(e.target.value)}
                    placeholder="English, Hindi"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Experienced: Employment History OR Fresher: Internships */}
          {experienceLevel === 'EXPERIENCED' ? (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <div>
                  <CardTitle>Employment History</CardTitle>
                  <CardDescription>Add your roles, companies, and real responsibilities.</CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setExperience((prev) => [
                      ...prev,
                      { id: makeLocalId('exp'), role: '', company: '', location: '', startDate: '', endDate: '', bullets: [''] },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add Role
                </Button>
              </CardHeader>
              <CardContent className="space-y-5">
                {experience.map((exp, idx) => (
                  <div key={exp.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">Role #{idx + 1}</span>
                      {experience.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setExperience((prev) => prev.filter((x) => x.id !== exp.id))}
                          className="text-xs text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Remove
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        placeholder="Job Title (e.g., Backend Developer)"
                        value={exp.role}
                        onChange={(e) =>
                          setExperience((prev) =>
                            prev.map((x) => (x.id === exp.id ? { ...x, role: e.target.value } : x)),
                          )
                        }
                      />
                      <Input
                        placeholder="Company Name"
                        value={exp.company}
                        onChange={(e) =>
                          setExperience((prev) =>
                            prev.map((x) => (x.id === exp.id ? { ...x, company: e.target.value } : x)),
                          )
                        }
                      />
                      <Input
                        placeholder="Start Date (e.g., Jan 2022)"
                        value={exp.startDate}
                        onChange={(e) =>
                          setExperience((prev) =>
                            prev.map((x) => (x.id === exp.id ? { ...x, startDate: e.target.value } : x)),
                          )
                        }
                      />
                      <Input
                        placeholder="End Date (e.g., Present)"
                        value={exp.endDate}
                        onChange={(e) =>
                          setExperience((prev) =>
                            prev.map((x) => (x.id === exp.id ? { ...x, endDate: e.target.value } : x)),
                          )
                        }
                      />
                    </div>
                    <Textarea
                      rows={3}
                      placeholder="Responsibilities and achievements (one per line)..."
                      value={exp.bullets.join('\n')}
                      onChange={(e) =>
                        setExperience((prev) =>
                          prev.map((x) =>
                            x.id === exp.id ? { ...x, bullets: e.target.value.split('\n') } : x,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <div>
                  <CardTitle>Internships (Optional)</CardTitle>
                  <CardDescription>Skip if you have no prior internships.</CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setInternships((prev) => [
                      ...prev,
                      { id: makeLocalId('int'), role: '', company: '', location: '', startDate: '', endDate: '', bullets: [''] },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add Internship
                </Button>
              </CardHeader>
              {internships.length > 0 && (
                <CardContent className="space-y-4">
                  {internships.map((intern, idx) => (
                    <div key={intern.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500">Internship #{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => setInternships((prev) => prev.filter((x) => x.id !== intern.id))}
                          className="text-xs text-red-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                          placeholder="Intern Role"
                          value={intern.role}
                          onChange={(e) =>
                            setInternships((prev) =>
                              prev.map((x) => (x.id === intern.id ? { ...x, role: e.target.value } : x)),
                            )
                          }
                        />
                        <Input
                          placeholder="Organization"
                          value={intern.company}
                          onChange={(e) =>
                            setInternships((prev) =>
                              prev.map((x) => (x.id === intern.id ? { ...x, company: e.target.value } : x)),
                            )
                          }
                        />
                        <Input
                          placeholder="Start Date"
                          value={intern.startDate}
                          onChange={(e) =>
                            setInternships((prev) =>
                              prev.map((x) => (x.id === intern.id ? { ...x, startDate: e.target.value } : x)),
                            )
                          }
                        />
                        <Input
                          placeholder="End Date"
                          value={intern.endDate}
                          onChange={(e) =>
                            setInternships((prev) =>
                              prev.map((x) => (x.id === intern.id ? { ...x, endDate: e.target.value } : x)),
                            )
                          }
                        />
                      </div>
                      <Textarea
                        rows={2}
                        placeholder="Work done during internship (one bullet per line)..."
                        value={intern.bullets.join('\n')}
                        onChange={(e) =>
                          setInternships((prev) =>
                            prev.map((x) =>
                              x.id === intern.id ? { ...x, bullets: e.target.value.split('\n') } : x,
                            ),
                          )
                        }
                      />
                    </div>
                  ))}
                </CardContent>
              )}
            </Card>
          )}

          {/* Education */}
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>Education</CardTitle>
                <CardDescription>College, university, or diploma details.</CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setEducation((prev) => [
                    ...prev,
                    { id: makeLocalId('edu'), institution: '', degree: '', fieldOfStudy: '', endYear: '', grade: '' },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Education
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {education.map((edu, idx) => (
                <div key={edu.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">Education #{idx + 1}</span>
                    {education.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setEducation((prev) => prev.filter((x) => x.id !== edu.id))}
                        className="text-xs text-red-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      placeholder="College / University"
                      value={edu.institution}
                      onChange={(e) =>
                        setEducation((prev) =>
                          prev.map((x) => (x.id === edu.id ? { ...x, institution: e.target.value } : x)),
                        )
                      }
                    />
                    <Input
                      placeholder="Degree or Diploma (e.g., B.Tech)"
                      value={edu.degree}
                      onChange={(e) =>
                        setEducation((prev) =>
                          prev.map((x) => (x.id === edu.id ? { ...x, degree: e.target.value } : x)),
                        )
                      }
                    />
                    <Input
                      placeholder="Field of Study (e.g., Computer Science)"
                      value={edu.fieldOfStudy || ''}
                      onChange={(e) =>
                        setEducation((prev) =>
                          prev.map((x) => (x.id === edu.id ? { ...x, fieldOfStudy: e.target.value } : x)),
                        )
                      }
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        placeholder="Grad Year (e.g., 2025)"
                        value={edu.endYear}
                        onChange={(e) =>
                          setEducation((prev) =>
                            prev.map((x) => (x.id === edu.id ? { ...x, endYear: e.target.value } : x)),
                          )
                        }
                      />
                      <Input
                        placeholder="CGPA / % (Optional)"
                        value={edu.grade || ''}
                        onChange={(e) =>
                          setEducation((prev) =>
                            prev.map((x) => (x.id === edu.id ? { ...x, grade: e.target.value } : x)),
                          )
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Projects */}
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>Projects (Optional)</CardTitle>
                <CardDescription>Showcase built systems, coursework, or independent work.</CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setProjects((prev) => [
                    ...prev,
                    { id: makeLocalId('proj'), name: '', techStack: '', description: '', bullets: [''] },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Project
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {projects.map((proj, idx) => (
                <div key={proj.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">Project #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => setProjects((prev) => prev.filter((x) => x.id !== proj.id))}
                      className="text-xs text-red-600 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      placeholder="Project Title"
                      value={proj.name}
                      onChange={(e) =>
                        setProjects((prev) =>
                          prev.map((x) => (x.id === proj.id ? { ...x, name: e.target.value } : x)),
                        )
                      }
                    />
                    <Input
                      placeholder="Tech Stack / Tools"
                      value={proj.techStack || ''}
                      onChange={(e) =>
                        setProjects((prev) =>
                          prev.map((x) => (x.id === proj.id ? { ...x, techStack: e.target.value } : x)),
                        )
                      }
                    />
                  </div>
                  <Textarea
                    rows={2}
                    placeholder="What you built and its measurable result..."
                    value={proj.description}
                    onChange={(e) =>
                      setProjects((prev) =>
                        prev.map((x) => (x.id === proj.id ? { ...x, description: e.target.value } : x)),
                      )
                    }
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* CV-Exclusive Academic, Research & Publications */}
          {documentType === 'CV' && (
            <Card>
              <CardHeader>
                <CardTitle>Academic Experience, Research &amp; Publications (Optional)</CardTitle>
                <CardDescription>
                  Dedicated CV sections; leave empty if not applicable to your field.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setAcademicExperience((prev) => [
                        ...prev,
                        { id: makeLocalId('acad'), role: '', company: '', startDate: '', endDate: '', bullets: [''] },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Academic / Teaching Role
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setResearch((prev) => [
                        ...prev,
                        { id: makeLocalId('res'), title: '', institution: '', period: '', summary: '' },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Research Topic
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPublications((prev) => [
                        ...prev,
                        { id: makeLocalId('pub'), title: '', venue: '', year: '', authors: '' },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Publication
                  </Button>
                </div>

                {academicExperience.map((acad) => (
                  <div key={acad.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-semibold text-slate-500">Academic Role</span>
                      <button
                        type="button"
                        onClick={() => setAcademicExperience((p) => p.filter((x) => x.id !== acad.id))}
                        className="text-xs text-red-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input
                        placeholder="Title (e.g., Teaching Assistant)"
                        value={acad.role}
                        onChange={(e) =>
                          setAcademicExperience((p) =>
                            p.map((x) => (x.id === acad.id ? { ...x, role: e.target.value } : x)),
                          )
                        }
                      />
                      <Input
                        placeholder="University / Department"
                        value={acad.company}
                        onChange={(e) =>
                          setAcademicExperience((p) =>
                            p.map((x) => (x.id === acad.id ? { ...x, company: e.target.value } : x)),
                          )
                        }
                      />
                    </div>
                    <Textarea
                      rows={2}
                      placeholder="Academic responsibilities..."
                      value={acad.bullets.join('\n')}
                      onChange={(e) =>
                        setAcademicExperience((p) =>
                          p.map((x) => (x.id === acad.id ? { ...x, bullets: e.target.value.split('\n') } : x)),
                        )
                      }
                    />
                  </div>
                ))}

                {research.map((res) => (
                  <div key={res.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-semibold text-slate-500">Research Entry</span>
                      <button
                        type="button"
                        onClick={() => setResearch((p) => p.filter((x) => x.id !== res.id))}
                        className="text-xs text-red-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input
                        placeholder="Research Topic / Thesis"
                        value={res.title}
                        onChange={(e) =>
                          setResearch((p) => p.map((x) => (x.id === res.id ? { ...x, title: e.target.value } : x)))
                        }
                      />
                      <Input
                        placeholder="Lab / Institution"
                        value={res.institution || ''}
                        onChange={(e) =>
                          setResearch((p) =>
                            p.map((x) => (x.id === res.id ? { ...x, institution: e.target.value } : x)),
                          )
                        }
                      />
                    </div>
                    <Textarea
                      rows={2}
                      placeholder="Research summary and methodology..."
                      value={res.summary}
                      onChange={(e) =>
                        setResearch((p) => p.map((x) => (x.id === res.id ? { ...x, summary: e.target.value } : x)))
                      }
                    />
                  </div>
                ))}

                {publications.map((pub) => (
                  <div key={pub.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-semibold text-slate-500">Publication</span>
                      <button
                        type="button"
                        onClick={() => setPublications((p) => p.filter((x) => x.id !== pub.id))}
                        className="text-xs text-red-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input
                        placeholder="Paper Title"
                        value={pub.title}
                        onChange={(e) =>
                          setPublications((p) => p.map((x) => (x.id === pub.id ? { ...x, title: e.target.value } : x)))
                        }
                      />
                      <Input
                        placeholder="Journal / Conference Venue"
                        value={pub.venue}
                        onChange={(e) =>
                          setPublications((p) => p.map((x) => (x.id === pub.id ? { ...x, venue: e.target.value } : x)))
                        }
                      />
                      <Input
                        placeholder="Authors"
                        value={pub.authors || ''}
                        onChange={(e) =>
                          setPublications((p) =>
                            p.map((x) => (x.id === pub.id ? { ...x, authors: e.target.value } : x)),
                          )
                        }
                      />
                      <Input
                        placeholder="Year"
                        value={pub.year}
                        onChange={(e) =>
                          setPublications((p) => p.map((x) => (x.id === pub.id ? { ...x, year: e.target.value } : x)))
                        }
                      />
                    </div>
                  </div>
                ))}

                <div>
                  <Label>Professional Activities / Memberships (one per line, optional)</Label>
                  <Textarea
                    rows={2}
                    value={activitiesRaw}
                    onChange={(e) => setActivitiesRaw(e.target.value)}
                    placeholder="Peer reviewer, IEEE Transactions&#10;Member, Association for Computing Machinery"
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {/* Certifications & Achievements / Awards */}
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>
                  Certifications &amp; {documentType === 'CV' ? 'Honors / Awards' : 'Achievements'} (Optional)
                </CardTitle>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setCertifications((prev) => [...prev, { id: makeLocalId('cert'), name: '', issuer: '', year: '' }])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Certification
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {certifications.map((cert) => (
                <div key={cert.id} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                  <Input
                    className="sm:col-span-2"
                    placeholder="Certification Name"
                    value={cert.name}
                    onChange={(e) =>
                      setCertifications((p) => p.map((x) => (x.id === cert.id ? { ...x, name: e.target.value } : x)))
                    }
                  />
                  <Input
                    placeholder="Issuing Organization"
                    value={cert.issuer}
                    onChange={(e) =>
                      setCertifications((p) => p.map((x) => (x.id === cert.id ? { ...x, issuer: e.target.value } : x)))
                    }
                  />
                  <div className="flex gap-2">
                    <Input
                      placeholder="Year"
                      value={cert.year || ''}
                      onChange={(e) =>
                        setCertifications((p) => p.map((x) => (x.id === cert.id ? { ...x, year: e.target.value } : x)))
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setCertifications((p) => p.filter((x) => x.id !== cert.id))}
                      className="text-xs text-red-600 px-2 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              <div>
                <Label>{documentType === 'CV' ? 'Honors & Awards' : 'Achievements'} (one per line, optional)</Label>
                <Textarea
                  rows={2}
                  value={achievementsRaw}
                  onChange={(e) => setAchievementsRaw(e.target.value)}
                  placeholder="Dean's Merit List (2023)&#10;1st Place, Regional Hackathon"
                />
              </div>
            </CardContent>
          </Card>

          {(submitting || (hasAttemptedGen && error)) && (
            <StagedProgressCard
              title={`Building Your ${experienceLevel === 'FRESHER' ? 'Fresher' : 'Experienced'} ${documentType}`}
              subtitle="Live progress updated as each backend step completes."
              stages={genStages}
              error={error}
              onRetry={!submitting ? () => runGenerate() : undefined}
              retryLabel="Retry Generation"
            />
          )}

          {error && !hasAttemptedGen && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
              <span>{error}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => runGenerate()}
                className="bg-white shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <Button variant="outline" onClick={() => setStep(3)} disabled={submitting}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
            <Button type="submit" size="lg" disabled={submitting}>
              {submitting ? (
                <Loader2 className="h-4 w-4 motion-safe:animate-spin motion-reduce:animate-none" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {submitting ? 'Generating With Gemini...' : `Generate ${documentType} Draft`}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
