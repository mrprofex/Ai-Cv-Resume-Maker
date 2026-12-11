import * as React from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Info, Loader2, RotateCcw, Upload } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Label, Textarea } from '../components/ui/inputs';
import { JobRoleCombobox } from '../components/JobRoleCombobox';
import { StagedProgressCard, type ProgressStage } from '../components/LoadingStates';
import type { ATSReport } from '../../shared/types';

export function AtsCheckerPage({
  onStartBuilding,
}: {
  onStartBuilding: (docType: 'RESUME' | 'CV', targetRole?: string) => void;
}) {
  const [file, setFile] = React.useState<File | null>(null);
  const [targetRole, setTargetRole] = React.useState('');
  const [jobDescription, setJobDescription] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<ATSReport | null>(null);

  const handleFilePick = (picked: File | null) => {
    setError(null);
    if (!picked) return;
    const lower = picked.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      setError('Unsupported file format. Please upload a PDF or DOCX file.');
      return;
    }
    if (picked.size === 0) {
      setError('The selected file is empty (0 bytes). Please upload a valid PDF or DOCX resume.');
      return;
    }
    if (picked.size > 5 * 1024 * 1024) {
      setError('File exceeds 5 MB limit.');
      return;
    }
    setFile(picked);
  };

  const runAnalysis = async () => {
    setError(null);

    if (!file) {
      setError('Please upload your resume in PDF or DOCX format.');
      return;
    }
    if (file.size === 0) {
      setError('The selected file is empty (0 bytes). Please upload a valid PDF or DOCX resume.');
      return;
    }
    if (targetRole.trim().length < 2) {
      setError('Please enter or select your target job title.');
      return;
    }
    if (jobDescription.trim().length < 20) {
      setError('Please paste the full job description (at least 20 characters).');
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('resumeFile', file);
      formData.append('targetRole', targetRole.trim());
      formData.append('jobDescription', jobDescription.trim());

      const res = await fetch('/api/ats/analyze', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });

      const rawText = await res.text();
      let data: { error?: string; report?: ATSReport } | null = null;
      try {
        data = JSON.parse(rawText) as { error?: string; report?: ATSReport };
      } catch {
        data = null;
      }

      if (!res.ok) {
        throw new Error(
          data?.error || `Analysis request failed (HTTP ${res.status}). Please try again.`,
        );
      }

      if (
        !data?.report ||
        typeof data.report.overallScore !== 'number' ||
        !data.report.breakdown ||
        !data.report.semanticAnalysis
      ) {
        throw new Error('Server returned an incomplete ATS report. Please retry.');
      }

      setReport(data.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze resume.');
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    await runAnalysis();
  };

  const atsStages: ProgressStage[] = [
    {
      id: 'extract_analyze',
      label: 'Extracting resume text and analyzing job requirements with Gemini',
      status: loading ? 'active' : error ? 'error' : 'pending',
    },
    {
      id: 'score_report',
      label: 'Computing deterministic 100-point ATS breakdown & recommendations',
      status: 'pending',
    },
  ];

  const scoreTone =
    !report
      ? 'text-[#172554]'
      : report.overallScore >= 75
        ? 'text-[#16A34A]'
        : report.overallScore >= 50
          ? 'text-[#D97706]'
          : 'text-red-600';

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6 py-10">
      <div className="max-w-2xl mb-8">
        <p className="text-sm font-medium text-[#6D5AE6]">Free ATS Resume Checker · No Account Required</p>
        <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#172554]">
          Check your resume against any job description
        </h1>
        <p className="mt-2 text-slate-600">
          Deterministic scoring across keyword match (30%), skills (25%), experience (20%), education (10%), formatting (10%), and completeness (5%), paired with Gemini semantic feedback.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Upload & Job Form */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Upload &amp; Job Details</CardTitle>
            <CardDescription>
              Files are parsed in memory and never retained for anonymous checks.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAnalyze} className="space-y-5">
              <div>
                <Label>Resume File (PDF or DOCX, max 5 MB)</Label>
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFilePick(e.dataTransfer.files?.[0] ?? null);
                  }}
                  className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-[#F8FAFC] px-4 py-6 text-center hover:border-[#6D5AE6] transition-colors cursor-pointer"
                >
                  <FileUp className="h-6 w-6 text-[#6D5AE6] mb-2" />
                  <span className="text-sm font-medium text-[#172554]">
                    {file ? file.name : 'Click to select or drag & drop PDF / DOCX'}
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    {file ? `${(file.size / 1024).toFixed(0)} KB ready` : 'Text-based PDF or .docx up to 5 MB'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="sr-only"
                    onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

              <div>
                <Label htmlFor="ats-role">Target Job Title</Label>
                <JobRoleCombobox
                  id="ats-role"
                  value={targetRole}
                  onChange={setTargetRole}
                  placeholder="e.g., Full Stack Developer or custom role"
                />
              </div>

              <div>
                <Label htmlFor="ats-jd">Job Description</Label>
                <Textarea
                  id="ats-jd"
                  rows={7}
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the complete job requirements, responsibilities, and desired skills..."
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 flex items-center justify-between gap-3">
                  <span>{error}</span>
                  {file && !loading && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => runAnalysis()}
                      className="bg-white shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry
                    </Button>
                  )}
                </div>
              )}

              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="h-4 w-4 motion-safe:animate-spin motion-reduce:animate-none" />}
                {loading ? 'Analyzing Resume...' : 'Analyze Resume'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Report Output */}
        <div className="lg:col-span-7 space-y-6">
          {!report && !loading && (
            <Card>
              <CardContent className="p-10 text-center">
                <Upload className="h-8 w-8 text-slate-400 mx-auto mb-3" />
                <h2 className="font-display text-lg font-semibold text-[#172554]">
                  Your ATS Compatibility Report will appear here
                </h2>
                <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
                  Upload a resume and paste a job description to see matched keywords, missing terms, section completeness, and tailored recommendations.
                </p>
              </CardContent>
            </Card>
          )}

          {loading && (
            <div className="space-y-6">
              <StagedProgressCard
                title="Analyzing Your Resume"
                subtitle="Reading your document structure, job requirements, and keyword coverage..."
                stages={atsStages}
              />
              <Card>
                <CardContent className="p-6 space-y-4">
                  <div className="h-7 w-44 animate-pulse rounded bg-slate-200" />
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <div key={n} className="h-20 animate-pulse rounded-lg bg-slate-100" />
                    ))}
                  </div>
                  <div className="h-28 animate-pulse rounded-lg bg-slate-100" />
                </CardContent>
              </Card>
            </div>
          )}

          {report && !loading && (
            <>
              <Card>
                <CardContent className="p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        Target Role · {report.targetRole}
                      </p>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className={`font-mono text-4xl font-bold tabular-nums ${scoreTone}`}>
                          {report.overallScore}
                        </span>
                        <span className="font-mono text-lg text-slate-400">/ 100</span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-slate-700">
                        {report.overallScore >= 75
                          ? 'Strong alignment · High keyword coverage'
                          : report.overallScore >= 50
                            ? 'Moderate alignment · Keyword gaps detected'
                            : 'Needs optimization · Low keyword coverage'}
                      </p>
                    </div>
                    <Button onClick={() => onStartBuilding('RESUME', report.targetRole)}>
                      Build Tailored Resume
                    </Button>
                  </div>

                  {/* Deterministic 6-Factor Breakdown */}
                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[
                      { label: 'Job Keyword Match', ...report.breakdown.keywordMatch },
                      { label: 'Skills Match', ...report.breakdown.skillsMatch },
                      { label: 'Relevant Experience', ...report.breakdown.relevantExperience },
                      { label: 'Education & Quals', ...report.breakdown.educationQualifications },
                      { label: 'Formatting & Readability', ...report.breakdown.formattingReadability },
                      { label: 'Sections & Completeness', ...report.breakdown.sectionsCompleteness },
                    ].map((item) => (
                      <div key={item.label} className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5">
                        <p className="text-xs text-slate-500">{item.label}</p>
                        <div className="mt-1 flex items-baseline justify-between">
                          <span className="font-mono text-base font-semibold text-[#172554] tabular-nums">
                            {item.score}/{item.weight}
                          </span>
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {item.percentage}%
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full bg-[#6D5AE6]"
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Keywords Analysis */}
              <Card>
                <CardHeader>
                  <CardTitle>Keyword Comparison ({report.breakdown.keywordMatch.percentage}% Match)</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <p className="text-xs font-semibold text-[#16A34A] flex items-center gap-1.5 mb-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Matched Keywords ({report.matchedKeywords.length})
                    </p>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {report.matchedKeywords.length > 0 ? report.matchedKeywords.join(' · ') : 'None detected'}
                    </p>
                  </div>

                  {report.partiallyMatchedKeywords.length > 0 && (
                    <div className="pt-3 border-t border-slate-100">
                      <p className="text-xs font-semibold text-slate-600 mb-1.5">
                        Partially Matched Keywords ({report.partiallyMatchedKeywords.length})
                      </p>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {report.partiallyMatchedKeywords.join(' · ')}
                      </p>
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-100">
                    <p className="text-xs font-semibold text-[#D97706] flex items-center gap-1.5 mb-1.5">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Missing Keywords ({report.missingKeywords.length}) — Add only if genuine
                    </p>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {report.missingKeywords.length > 0
                        ? report.missingKeywords.join(' · ')
                        : 'No major keyword gaps identified'}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Semantic & Formatting Review */}
              <Card>
                <CardHeader>
                  <CardTitle>Semantic Review, Formatting &amp; Recommendations</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm text-slate-700">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-slate-100">
                    <div>
                      <p className="font-semibold text-[#172554]">Detected Sections</p>
                      <p className="mt-1 text-slate-600">
                        {report.detectedSections.join(' · ') || 'None'}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#172554]">Formatting Metrics</p>
                      <p className="mt-1 text-slate-600 font-mono text-xs">
                        {report.formattingChecks.wordCount} words · Email {report.formattingChecks.hasEmail ? 'OK' : 'Missing'} · Phone {report.formattingChecks.hasPhone ? 'OK' : 'Missing'}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="font-semibold text-[#172554]">Technical Skills Alignment</p>
                    <p className="mt-1 text-slate-600">{report.semanticAnalysis.technicalSkillsSummary}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#172554]">Experience Relevance</p>
                    <p className="mt-1 text-slate-600">{report.semanticAnalysis.experienceRelevance}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#172554]">Education Relevance</p>
                    <p className="mt-1 text-slate-600">{report.semanticAnalysis.educationRelevance}</p>
                  </div>

                  {report.semanticAnalysis.grammarAndReadability.length > 0 && (
                    <div>
                      <p className="font-semibold text-[#172554]">Grammar &amp; Readability Notes</p>
                      <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-600">
                        {report.semanticAnalysis.grammarAndReadability.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <p className="font-semibold text-[#172554]">Actionable Recommendations</p>
                    <ul className="mt-1.5 list-disc pl-5 space-y-1 text-slate-600">
                      {report.semanticAnalysis.actionableRecommendations.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 flex items-start gap-2.5 text-xs text-slate-600">
                    <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                    <span>{report.disclaimer}</span>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
