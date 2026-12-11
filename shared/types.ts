import { z } from 'zod';

export type UserRole = 'USER' | 'ADMIN';
export type DocumentType = 'RESUME' | 'CV';
export type ExperienceLevel = 'FRESHER' | 'EXPERIENCED';
export type PaymentStatus = 'DRAFT' | 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';

export const PRESET_JOB_ROLES = [
  'Software Developer',
  'Full Stack Developer',
  'Frontend Developer',
  'Backend Developer',
  'Java Developer',
  'Python Developer',
  'Data Analyst',
  'Data Scientist',
  'AI/ML Engineer',
  'Cybersecurity Analyst',
  'UI/UX Designer',
  'Digital Marketing Executive',
  'Accountant',
  'Business Analyst',
  'HR Executive',
  'Mechanical Engineer',
  'Civil Engineer',
  'Sales Executive',
] as const;

export const INDUSTRIES = [
  'Software & Information Technology',
  'Data Science & Analytics',
  'Finance & Accounting',
  'Design & Product',
  'Marketing & Growth',
  'Human Resources & Operations',
  'Core Engineering & Manufacturing',
  'Sales & Business Development',
  'Academia & Research',
  'Healthcare & Life Sciences',
  'Consulting & Strategy',
  'Other',
] as const;

export interface TemplateDefinition {
  id: string;
  name: string;
  slug: string;
  category: string;
  supportsType: 'BOTH' | 'RESUME' | 'CV';
  description: string;
  isAtsSafe: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface DocumentStyleConfig {
  fontFamily: 'Plus Jakarta Sans' | 'DM Sans' | 'Source Serif 4' | 'Lora' | 'JetBrains Mono';
  fontSizePt: number; // 9.5 to 12
  lineHeight: number; // 1.25 to 1.65
  sectionSpacingPx: number; // 12 to 28
  accentColor: string;
  sectionOrder: string[];
}

export const DEFAULT_RESUME_ORDER = [
  'summary',
  'skills',
  'experience',
  'projects',
  'education',
  'achievements',
  'certifications',
];

export const DEFAULT_CV_ORDER = [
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

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  fieldOfStudy?: string;
  startYear?: string;
  endYear: string;
  grade?: string;
  details?: string;
}

export interface ExperienceItem {
  id: string;
  role: string;
  company: string;
  location?: string;
  startDate: string;
  endDate: string;
  bullets: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  techStack?: string;
  link?: string;
  description: string;
  bullets: string[];
}

export interface CertificationItem {
  id: string;
  name: string;
  issuer: string;
  year?: string;
  credentialId?: string;
}

export interface PublicationItem {
  id: string;
  title: string;
  venue: string;
  year: string;
  authors?: string;
  doiOrLink?: string;
}

export interface ResumeContent {
  personalInfo: {
    fullName: string;
    email: string;
    phone: string;
    location: string;
    headline?: string;
    linkedin?: string;
    github?: string;
    portfolio?: string;
    languages?: string[];
  };
  summary: string;
  skills: {
    technical: string[];
    soft: string[];
  };
  experience: ExperienceItem[];
  internships?: ExperienceItem[];
  projects: ProjectItem[];
  education: EducationItem[];
  achievements: string[];
  certifications: CertificationItem[];
}

export interface CVContent {
  personalInfo: {
    fullName: string;
    email: string;
    phone: string;
    location: string;
    headline?: string;
    linkedin?: string;
    github?: string;
    portfolio?: string;
    orcid?: string;
    languages?: string[];
  };
  profile: string;
  education: EducationItem[];
  academicExperience: ExperienceItem[];
  employmentHistory: ExperienceItem[];
  research: {
    id: string;
    title: string;
    institution?: string;
    period?: string;
    summary: string;
  }[];
  publications: PublicationItem[];
  projects: ProjectItem[];
  certifications: CertificationItem[];
  awards: string[];
  professionalActivities: string[];
  additional: {
    skills: string[];
    languages: string[];
    notes?: string;
  };
}

export interface ATSReport {
  id?: string;
  targetRole: string;
  overallScore: number;
  breakdown: {
    keywordMatch: { score: number; weight: 30; percentage: number };
    skillsMatch: { score: number; weight: 25; percentage: number };
    relevantExperience: { score: number; weight: 20; percentage: number };
    educationQualifications: { score: number; weight: 10; percentage: number };
    formattingReadability: { score: number; weight: 10; percentage: number };
    sectionsCompleteness: { score: number; weight: 5; percentage: number };
  };
  matchedKeywords: string[];
  partiallyMatchedKeywords: string[];
  missingKeywords: string[];
  detectedSections: string[];
  missingSections: string[];
  formattingChecks: {
    wordCount: number;
    hasEmail: boolean;
    hasPhone: boolean;
    hasBulletPoints: boolean;
    hasQuantifiedMetrics: boolean;
    issues: string[];
  };
  semanticAnalysis: {
    technicalSkillsSummary: string;
    experienceRelevance: string;
    educationRelevance: string;
    grammarAndReadability: string[];
    actionableRecommendations: string[];
  };
  disclaimer: string;
  createdAt: string;
}

export const JobInfoSchema = z.object({
  jobTitle: z.string().trim().min(2, 'Job title is required').max(120),
  industry: z.string().trim().min(2, 'Target industry is required').max(100),
  companyName: z.string().trim().max(120).optional().default(''),
  jobDescription: z.string().trim().min(20, 'Please enter a job description (at least 20 characters)').max(12000),
  requiredSkills: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  experienceLevel: z.enum(['FRESHER', 'EXPERIENCED']),
  location: z.string().trim().max(120).optional().default(''),
});

export interface PricingItem {
  documentType: DocumentType;
  pricePaise: number;
  currency: string;
  updatedAt: string;
}

export interface UserSession {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  documentType: DocumentType;
  title: string;
  targetRole: string;
  experienceLevel: ExperienceLevel;
  templateId: string;
  paymentStatus: PaymentStatus;
  createdAt: string;
  updatedAt: string;
}
