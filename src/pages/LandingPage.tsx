import * as React from 'react';
import { ArrowRight, Check, ChevronDown, FileCheck2, FileText, GraduationCap, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Dialog } from '../components/ui/dialog';
import { DocumentPreview } from '../components/DocumentPreview';
import { formatInrFromPaise } from '../lib/utils';
import {
  DEFAULT_CV_ORDER,
  DEFAULT_RESUME_ORDER,
  type CVContent,
  type DocumentStyleConfig,
  type PricingItem,
  type ResumeContent,
  type TemplateDefinition,
} from '../../shared/types';

const SAMPLE_RESUME: ResumeContent = {
  personalInfo: {
    fullName: 'Rohan Kulkarni',
    email: 'rohan.kulkarni@example.com',
    phone: '+91 98201 44120',
    location: 'Bengaluru, India',
    headline: 'Full Stack Software Developer',
    linkedin: 'linkedin.com/in/rohankulkarni',
    github: 'github.com/rkulkarni',
  },
  summary:
    'Full Stack Developer with 3+ years building TypeScript, React, and PostgreSQL web platforms. Focused on reliable API architecture, query optimization, and accessible front-end delivery.',
  skills: {
    technical: ['TypeScript', 'React', 'Next.js', 'Node.js', 'PostgreSQL', 'Prisma', 'Docker'],
    soft: ['Technical Documentation', 'Code Review', 'Cross-Functional Planning'],
  },
  experience: [
    {
      id: 'exp_sample_1',
      role: 'Software Developer',
      company: 'Kestrel FinTech Systems',
      location: 'Bengaluru',
      startDate: 'Jul 2023',
      endDate: 'Present',
      bullets: [
        'Designed and shipped merchant reconciliation APIs serving 18,000+ daily transactions with 99.95% uptime.',
        'Reduced PostgreSQL reporting query latency by 42% through composite indexing and cursor pagination.',
      ],
    },
  ],
  projects: [
    {
      id: 'proj_sample_1',
      name: 'LedgerSync Invoice Portal',
      techStack: 'Next.js, TypeScript, PostgreSQL',
      description: 'Automated GST invoice verification and PDF ledger export portal.',
      bullets: ['Built server-side PDF invoice generator and webhook verification pipeline.'],
    },
  ],
  education: [
    {
      id: 'edu_sample_1',
      institution: 'National Institute of Technology Karnataka',
      degree: 'B.Tech',
      fieldOfStudy: 'Computer Science and Engineering',
      startYear: '2019',
      endYear: '2023',
      grade: '8.7 CGPA',
    },
  ],
  achievements: ['Finalist, Smart India Hackathon (Software Track, 2022)'],
  certifications: [
    { id: 'cert_sample_1', name: 'AWS Certified Developer - Associate', issuer: 'Amazon Web Services', year: '2024' },
  ],
};

const SAMPLE_CV: CVContent = {
  personalInfo: {
    fullName: 'Dr. Ananya Deshmukh',
    email: 'ananya.deshmukh@example.edu',
    phone: '+91 97650 31890',
    location: 'Pune, India',
    headline: 'Computational Biology & Machine Learning Researcher',
    linkedin: 'linkedin.com/in/ananyadeshmukh',
  },
  profile:
    'Machine learning researcher specializing in protein structure representation, reproducible bioinformatic pipelines, and statistical validation across multi-institutional clinical cohorts.',
  education: [
    {
      id: 'cv_edu_1',
      institution: 'Indian Institute of Science (IISc)',
      degree: 'Ph.D.',
      fieldOfStudy: 'Computational Data Science',
      startYear: '2020',
      endYear: '2024',
      details: 'Thesis: Graph Neural Architectures for Molecular Binding Affinity Estimation.',
    },
  ],
  academicExperience: [
    {
      id: 'cv_acad_1',
      role: 'Graduate Teaching Assistant',
      company: 'Department of Computational & Data Sciences, IISc',
      location: 'Bengaluru',
      startDate: 'Aug 2021',
      endDate: 'May 2024',
      bullets: [
        'Led weekly lab tutorials on Statistical Learning and Python scientific computing for 85 postgraduate students.',
      ],
    },
  ],
  employmentHistory: [],
  research: [
    {
      id: 'cv_res_1',
      title: 'Sparse Attention Benchmarks in Protein Folding',
      institution: 'IISc BioCompute Lab',
      period: '2022 – 2024',
      summary: 'Benchmarked memory-efficient transformer kernels across 14,000 structural trajectories.',
    },
  ],
  publications: [
    {
      id: 'cv_pub_1',
      title: 'Calibrated Graph Embeddings for Ligand Screening',
      venue: 'Journal of Computational Biology',
      year: '2024',
      authors: 'A. Deshmukh, R. Nair',
    },
  ],
  projects: [],
  certifications: [],
  awards: ['Prime Minister Research Fellowship (PMRF), 2021'],
  professionalActivities: ['Peer Reviewer, NeurIPS AI for Science Workshop (2024)'],
  additional: {
    skills: ['Python', 'PyTorch', 'BioPython', 'R', 'LaTeX'],
    languages: ['English', 'Marathi', 'Hindi'],
  },
};

const FAQ_ITEMS = [
  {
    q: 'Is the ATS Resume Checker really free without logging in?',
    a: 'Yes. Upload a PDF or DOCX resume, paste your target job description, and inspect your full 100-point deterministic breakdown, missing keywords, and Gemini readability suggestions immediately without creating an account. Anonymous uploads are processed in memory and never retained.',
  },
  {
    q: 'What is the difference between a Resume and a CV on CairnCV?',
    a: 'Resumes are concise 1–2 page job-targeted documents structured around Summary, Skills, Experience, Projects, and Education. CVs are comprehensive academic and executive records with dedicated sections for Academic Experience, Research, Publications, Awards, and Professional Activities.',
  },
  {
    q: 'Does Gemini invent skills or fake experience to boost ATS scores?',
    a: 'Never. Every AI service on CairnCV enforces strict factual preservation rules: we never fabricate employers, degrees, certifications, or skills you do not possess. When keywords are missing, our ATS report flags them so you can add genuine experience or bridge gaps honestly.',
  },
  {
    q: 'Do I keep access to my purchased PDFs and can I edit them later?',
    a: 'Yes. Once your payment is verified via Razorpay, your document unlocks in your dashboard for immediate selectable-text PDF downloads, and you can continue editing and re-downloading updated PDFs anytime.',
  },
];

export function LandingPage({
  pricing,
  templates,
  onNavigate,
  onAdminLogin,
}: {
  pricing: PricingItem[];
  templates: TemplateDefinition[];
  onNavigate: (view: 'ats' | 'create' | 'dashboard', presetDocType?: 'RESUME' | 'CV') => void;
  onAdminLogin?: () => void;
}) {
  const [selectedTplId, setSelectedTplId] = React.useState<string>('tpl_modern_professional');
  const [openFaqIdx, setOpenFaqIdx] = React.useState<number | null>(0);
  const [legalModal, setLegalModal] = React.useState<'privacy' | 'terms' | 'refund' | 'contact' | null>(null);

  const resumePrice = pricing.find((p) => p.documentType === 'RESUME')?.pricePaise ?? 4900;
  const cvPrice = pricing.find((p) => p.documentType === 'CV')?.pricePaise ?? 9900;

  const activeTemplate = templates.find((t) => t.id === selectedTplId) || templates[0];
  const previewIsCv = activeTemplate?.supportsType === 'CV';

  const previewStyle: DocumentStyleConfig = {
    fontFamily: previewIsCv ? 'Source Serif 4' : 'Plus Jakarta Sans',
    fontSizePt: 9.5,
    lineHeight: 1.38,
    sectionSpacingPx: 12,
    accentColor: activeTemplate?.id === 'tpl_creative' ? '#6D5AE6' : '#172554',
    sectionOrder: previewIsCv ? DEFAULT_CV_ORDER : DEFAULT_RESUME_ORDER,
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Hero Section */}
      <section className="mx-auto max-w-[1200px] px-4 sm:px-6 pt-10 pb-16 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-[#6D5AE6] mb-3">
              ATS Resume Checker · AI Resume &amp; CV Builder
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#172554] leading-[1.12] [text-wrap:balance]">
              Build ATS-ready resumes and academic CVs grounded in your real work.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Audit any resume against a real job description for free, or generate a tailored Fresher, Experienced, or Academic CV with Google Gemini and live selectable-text PDF templates.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Button size="lg" onClick={() => onNavigate('ats')}>
                Check ATS Score Free
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button size="lg" variant="navy" onClick={() => onNavigate('create', 'RESUME')}>
                Build Resume
              </Button>
              <Button size="lg" variant="outline" onClick={() => onNavigate('create', 'CV')}>
                Build CV
              </Button>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-3 gap-6 max-w-lg">
              <div>
                <p className="font-mono text-xl font-semibold text-[#172554] tabular-nums">100-pt</p>
                <p className="text-xs text-slate-500 mt-0.5">Deterministic ATS audit</p>
              </div>
              <div>
                <p className="font-mono text-xl font-semibold text-[#172554] tabular-nums">8 Layouts</p>
                <p className="text-xs text-slate-500 mt-0.5">Selectable-text PDFs</p>
              </div>
              <div>
                <p className="font-mono text-xl font-semibold text-[#172554] tabular-nums">
                  {formatInrFromPaise(resumePrice)}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">Pay only on export</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 min-h-[300px]">
              <img
                src="/src/assets/images/hero_career_workspace_1796968050077.jpg"
                alt="Minimalist career workspace with printed resume portfolio and laptop"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-y border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#172554]">
              How CairnCV works from audit to export
            </h2>
            <p className="mt-2.5 text-slate-600">
              A structured workflow built for both first-time graduates and experienced professionals.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '01. Run Free ATS Check',
                desc: 'Upload a PDF or DOCX and compare your current resume against any target role and job description with zero sign-up.',
              },
              {
                num: '02. Select Level & Format',
                desc: 'Choose Fresher or Experienced, then select either a concise job-focused Resume or a comprehensive multi-section CV.',
              },
              {
                num: '03. Refine With Gemini',
                desc: 'Gemini sharpens your phrasing and keyword alignment while preserving every employer, degree, and skill truthfully.',
              },
              {
                num: '04. Edit Live & Unlock PDF',
                desc: 'Switch among 8 templates, tune typography and section order, preview with watermark, and unlock via Razorpay.',
              },
            ].map((step) => (
              <div key={step.num} className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6">
                <h3 className="font-display text-base font-semibold text-[#172554]">{step.num}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Resume vs CV & Core Capabilities */}
      <section className="mx-auto max-w-[1200px] px-4 sm:px-6 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 aspect-[4/3]">
              <img
                src="/src/assets/images/feature_editorial_documents_1796968049787.jpg"
                alt="Printed resume and academic CV document layouts on slate stone desk"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-7 space-y-6">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#172554]">
                Dedicated Resume and CV structures—never forced into one template
              </h2>
              <p className="mt-2.5 text-slate-600">
                Industry recruiters and academic search committees evaluate very different evidence. CairnCV adapts both forms and PDF layouts accordingly.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center gap-2.5 text-[#172554] font-semibold">
                    <FileText className="h-4 w-4 text-[#6D5AE6]" />
                    <span>AI Resume Builder</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    Concise 1–2 page layout: Summary, Skills, Work Experience or Internships, Projects, Education, Achievements, and Certifications.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center gap-2.5 text-[#172554] font-semibold">
                    <GraduationCap className="h-4 w-4 text-[#6D5AE6]" />
                    <span>AI CV Builder</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    Comprehensive scholarly and executive record: Profile, Detailed Education, Academic Experience, Research, Publications, Awards, and Activities.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center gap-2.5 text-[#172554] font-semibold">
                    <FileCheck2 className="h-4 w-4 text-[#16A34A]" />
                    <span>Transparent Scoring</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    Deterministic 30/25/20/10/10/5 weight calculation paired with semantic readability analysis and honest gap reporting.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center gap-2.5 text-[#172554] font-semibold">
                    <ShieldCheck className="h-4 w-4 text-[#172554]" />
                    <span>Private Storage &amp; Export</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    Selectable-text PDFs stored privately per user and unlocked only after server-verified Razorpay checkout.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Template Previews */}
      <section id="templates" className="border-y border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#172554]">
                Eight ATS-aware Resume &amp; CV templates
              </h2>
              <p className="mt-2 text-slate-600">
                Select any template below to inspect its live typographic layout.
              </p>
            </div>
            <Button variant="outline" onClick={() => onNavigate('create')}>
              Start With Selected Style
            </Button>
          </div>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-4 space-y-2">
              {templates.map((tpl) => {
                const active = tpl.id === (activeTemplate?.id ?? selectedTplId);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTplId(tpl.id)}
                    className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#6D5AE6] bg-[#6D5AE6]/5'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-[#172554]">
                        {tpl.name}
                      </span>
                      <span className="text-xs text-slate-500">
                        {tpl.supportsType === 'BOTH' ? 'Resume · CV' : tpl.supportsType}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{tpl.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-slate-100/70 p-4 sm:p-6 overflow-hidden">
              <DocumentPreview
                documentType={previewIsCv ? 'CV' : 'RESUME'}
                templateId={activeTemplate?.id || 'tpl_modern_professional'}
                content={previewIsCv ? SAMPLE_CV : SAMPLE_RESUME}
                styleConfig={previewStyle}
                isPaid={true}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="mx-auto max-w-[1200px] px-4 sm:px-6 py-16">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#172554]">
            Simple, pay-per-document pricing
          </h2>
          <p className="mt-2.5 text-slate-600">
            Create, edit, and preview your document before paying. No recurring subscriptions.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card>
            <CardContent className="p-6 flex flex-col h-full">
              <p className="text-sm font-medium text-slate-500">ATS Compatibility Audit</p>
              <p className="mt-2 font-mono text-3xl font-bold text-[#172554] tabular-nums">Free</p>
              <p className="mt-2 text-sm text-slate-600">
                Full 100-point ATS keyword, skills, formatting, and readability report without signing in.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-700 flex-1">
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#16A34A]" /> PDF &amp; DOCX upload support</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#16A34A]" /> Matched &amp; missing keyword list</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#16A34A]" /> Zero anonymous file retention</li>
              </ul>
              <Button variant="outline" className="mt-6 w-full" onClick={() => onNavigate('ats')}>
                Check Resume Free
              </Button>
            </CardContent>
          </Card>

          <Card className="border-[#6D5AE6]">
            <CardContent className="p-6 flex flex-col h-full">
              <p className="text-sm font-medium text-[#6D5AE6]">AI Resume Export</p>
              <p className="mt-2 font-mono text-3xl font-bold text-[#172554] tabular-nums">
                {formatInrFromPaise(resumePrice)}
              </p>
              <p className="mt-2 text-sm text-slate-600">
                For Fresher &amp; Experienced job applications across all 8 Resume templates.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-700 flex-1">
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#16A34A]" /> Tailored Gemini summary &amp; bullets</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#16A34A]" /> Live editor &amp; section reordering</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#16A34A]" /> Unlimited post-purchase PDF downloads</li>
              </ul>
              <Button className="mt-6 w-full" onClick={() => onNavigate('create', 'RESUME')}>
                Create Resume
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6 flex flex-col h-full">
              <p className="text-sm font-medium text-slate-500">AI Academic &amp; Executive CV</p>
              <p className="mt-2 font-mono text-3xl font-bold text-[#172554] tabular-nums">
                {formatInrFromPaise(cvPrice)}
              </p>
              <p className="mt-2 text-sm text-slate-600">
                For research, faculty, medical, and senior multi-page Curriculum Vitae exports.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-700 flex-1">
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#16A34A]" /> Publications, research &amp; awards sections</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#16A34A]" /> Academic CV &amp; Executive layouts</li>
                <li className="flex items-center gap-2"><Check className="h-4 w-4 text-[#16A34A]" /> Multi-page selectable-text PDF</li>
              </ul>
              <Button variant="navy" className="mt-6 w-full" onClick={() => onNavigate('create', 'CV')}>
                Create CV
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Testimonials */}
      <section className="border-y border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#172554]">
            Built for clarity across technical and research roles
          </h2>
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardContent className="p-6 flex items-start gap-4">
                <img
                  src="/src/assets/images/avatar_software_engineer_1796968049970.jpg"
                  alt="Siddharth Nair, Senior Backend Engineer"
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-lg object-cover shrink-0 border border-slate-200"
                />
                <div>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    &ldquo;The ATS checker flagged four database observability terms I had left off my summary even though I used them daily. Updating my bullets raised my match rate from 58% to 84% without adding anything untrue.&rdquo;
                  </p>
                  <p className="mt-3 text-xs font-medium text-[#172554]">
                    Siddharth Nair · Senior Backend Engineer, FinGrid Technologies
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6 flex items-start gap-4">
                <img
                  src="/src/assets/images/avatar_research_fellow_1796968050106.jpg"
                  alt="Dr. Meera Krishnan, Postdoctoral Fellow"
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-lg object-cover shrink-0 border border-slate-200"
                />
                <div>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    &ldquo;Most builders cram academic publications into a tiny resume box. Having a dedicated CV builder with separate research, teaching, and publication blocks saved hours before fellowship deadlines.&rdquo;
                  </p>
                  <p className="mt-3 text-xs font-medium text-[#172554]">
                    Dr. Meera Krishnan · Applied Data Fellow, Centre for Urban Systems
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-[900px] px-4 sm:px-6 py-16">
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#172554]">
          Frequently asked questions
        </h2>
        <div className="mt-8 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left cursor-pointer hover:bg-slate-50/70"
                >
                  <span className="font-display text-sm sm:text-base font-semibold text-[#172554]">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <p className="font-display text-base font-bold text-[#172554]">CairnCV</p>
            <p className="mt-1 text-xs text-slate-500">
              AI-powered ATS Resume &amp; CV Builder · Honest Career Document Engineering
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600">
            <button type="button" onClick={() => setLegalModal('privacy')} className="hover:text-[#172554] cursor-pointer">
              Privacy Policy
            </button>
            <button type="button" onClick={() => setLegalModal('terms')} className="hover:text-[#172554] cursor-pointer">
              Terms of Service
            </button>
            <button type="button" onClick={() => setLegalModal('refund')} className="hover:text-[#172554] cursor-pointer">
              Refund Policy
            </button>
            <button type="button" onClick={() => setLegalModal('contact')} className="hover:text-[#172554] cursor-pointer">
              Contact
            </button>
            {onAdminLogin && (
              <button
                type="button"
                onClick={onAdminLogin}
                className="text-slate-400 hover:text-[#172554] transition-colors cursor-pointer"
              >
                Admin Login
              </button>
            )}
          </div>
        </div>
      </footer>

      <Dialog
        open={legalModal !== null}
        onClose={() => setLegalModal(null)}
        title={
          legalModal === 'privacy'
            ? 'Privacy Policy'
            : legalModal === 'terms'
              ? 'Terms of Service'
              : legalModal === 'refund'
                ? 'Refund Policy'
                : 'Contact CairnCV'
        }
      >
        <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
          {legalModal === 'privacy' && (
            <>
              <p>
                Anonymous ATS Checker uploads are processed transiently in server memory to extract text and calculate scores, then immediately discarded. We do not retain or train models on anonymous uploads.
              </p>
              <p>
                Signed-in users can delete individual documents or permanently purge their account and stored PDF files at any time from Account Settings.
              </p>
            </>
          )}
          {legalModal === 'terms' && (
            <>
              <p>
                CairnCV provides ATS keyword compatibility estimates and AI-assisted document formatting. No compatibility score guarantees shortlisting, interviews, or compatibility with every employer ATS configuration.
              </p>
              <p>
                You remain responsible for verifying the accuracy of all information in your downloaded Resume or CV.
              </p>
            </>
          )}
          {legalModal === 'refund' && (
            <>
              <p>
                Document purchases unlock instant digital PDF generation and unlimited edits/re-downloads for that document. If a verified technical error prevents downloading your purchased PDF, contact support within 7 days with your Razorpay order ID for resolution or refund.
              </p>
            </>
          )}
          {legalModal === 'contact' && (
            <>
              <p>For billing assistance, Razorpay order inquiries, or data deletion requests:</p>
              <p className="font-mono text-xs text-[#172554]">support@cairncv.example.com</p>
            </>
          )}
        </div>
      </Dialog>
    </div>
  );
}
