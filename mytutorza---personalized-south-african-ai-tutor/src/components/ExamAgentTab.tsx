import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  FileCheck2,
  Clock,
  Sparkles,
  Award,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Eye,
  EyeOff,
  Printer,
  RotateCw,
  Send,
  Timer,
  Play,
  Pause,
  Maximize2,
  Minimize2,
  Globe2,
} from 'lucide-react';
import { ExamPaper } from '../types';
import { notifySubscriptionRequired } from '../services/subscription';
import { regionalCopy, examTypesFor, defaultExamTypeFor } from '../services/l10n';

export const ExamAgentTab: React.FC = () => {
  const { student, activeSubject } = useApp();
  const copy = regionalCopy(student?.country, student?.nation, student?.state);
  const [examType, setExamType] = useState<string>(defaultExamTypeFor(student?.country, student?.nation, student?.state));
  const examOptions = examTypesFor(student?.country, student?.nation, student?.state);
  const [duration, setDuration] = useState<number>(60);
  const [topicFocus, setTopicFocus] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [examPaper, setExamPaper] = useState<ExamPaper | null>(null);
  const [showMemo, setShowMemo] = useState<boolean>(false);
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(3600);
  // Toggle bounded live web examples for this paper.
  const [includeWeb, setIncludeWeb] = useState(false);
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);
  const [submitted, setSubmitted] = useState<boolean>(false);
  // AI exam submission grading — essay / paragraph / calculation answers are
  // read for reasoning logic, checked against the memorandum, then graded.
  const [examResult, setExamResult] = useState<any>(null);

  // Keep the exam type inside the learner's regional ladder when their
  // onboarding profile (country / nation / state) resolves differently.
  useEffect(() => {
    const options = examTypesFor(student?.country, student?.nation, student?.state);
    if (options.length > 0 && !options.includes(examType)) {
      setExamType(defaultExamTypeFor(student?.country, student?.nation, student?.state));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student?.country, student?.nation, student?.state]);

  // Timer logic
  useEffect(() => {
    let interval: any;
    if (isTimerRunning && secondsRemaining > 0) {
      interval = setInterval(() => {
        setSecondsRemaining((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isTimerRunning, secondsRemaining]);

  // Timer expires → exam auto-submits: memorandum is revealed and inputs
  // lock. A learner can never see answers while the clock is still running.
  useEffect(() => {
    if (secondsRemaining === 0 && isTimerRunning) {
      setIsTimerRunning(false);
      setSubmitted(true);
      setShowMemo(true);
      void gradeExamSubmission();
    }
  }, [secondsRemaining, isTimerRunning]);

  const submitExam = async () => {
    setIsTimerRunning(false);
    setSubmitted(true);
    setShowMemo(true);
    await gradeExamSubmission();
  };

  // AI grading of the submitted paper: reads the learner's freeform /
  // paragraph / essay answers, checks the reasoning against the official
  // memorandum, then returns the score achieved for this submission.
  const gradeExamSubmission = async () => {
    if (!examPaper || !activeSubject) return;
    try {
      const response = await fetch('/api/exam/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: student?.email,
          subject: activeSubject.name,
          grade: student?.grade || 'Grade 12',
          examType,
          durationMinutes: duration,
          answers: userAnswers,
          paper: examPaper,
        }),
      });
      if (notifySubscriptionRequired(response)) return;
      if (!response.ok) {
        console.warn('Exam AI grading failed with status', response.status);
        return;
      }
      const data = await response.json();
      setExamResult(data);
    } catch (err) {
      console.warn('Exam AI grading failed:', err);
    }
  };

  const formatTimer = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const generateExam = async () => {
    if (!activeSubject) return;
    setLoading(true);
    setShowMemo(false);
    setUserAnswers({});
    setSubmitted(false);
    setSecondsRemaining(duration * 60);
    setIsTimerRunning(true);

    try {
      const response = await fetch('/api/exam/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: student?.email,
          subject: activeSubject.name,
          grade: student?.grade || 'Grade 12',
          examType,
          durationMinutes: duration,
          topic: topicFocus,
          state: student?.state,
          country: student?.country,
          nation: student?.nation,
          firmamentProfile: student?.firmament,
          previousMark: activeSubject?.previousTermMark,
          language: activeSubject?.tutoringLanguage,
          includeWeb: includeWeb || undefined,
        }),
      });

      if (notifySubscriptionRequired(response)) {
        setLoading(false);
        return;
      }

      if (!response.ok) {
        throw new Error(`HTTP error status ${response.status}`);
      }

      const data = await response.json();
      if (data && Array.isArray(data.sections) && data.sections.length > 0) {
        setExamPaper(data);
      }
    } catch (err) {
      console.warn('Exam fetch fallback triggered:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeSubject) {
      generateExam();
    }
  }, [activeSubject?.id, examType, duration]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className={isFullscreen ? 'fixed inset-0 z-50 bg-slate-950 p-4 overflow-y-auto space-y-6' : 'space-y-6'}>
      <button onClick={() => setIsFullscreen((v) => !v)} className="fixed top-20 right-6 z-50 p-2 rounded-lg bg-slate-800 text-slate-200" title="Toggle full screen">
        {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
      </button>
      {/* Top Configuration & Control Panel */}
      <div className="metallic-card rounded-2xl p-5 border border-slate-700/60 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h2 className="text-xl font-black text-white flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-sky-400" />
              {copy.examSimulatorTitle}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {copy.examSimulatorSubtitle}
            </p>
          </div>

          {/* Timer display if paper is ready */}
          {examPaper && (
            <div
              className={`flex items-center gap-3 border px-4 py-2 rounded-xl ${
                submitted
                  ? 'bg-emerald-950/40 border-emerald-500/50'
                  : 'bg-slate-900 border-slate-700'
              }`}
            >
              <Timer className={`w-5 h-5 ${submitted ? 'text-emerald-400' : 'text-amber-400'}`} />
              <div className="text-right">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block leading-none">
                  {submitted ? 'Exam' : 'Exam Timer'}
                </span>
                <span
                  className={`font-mono text-base font-extrabold ${
                    submitted ? 'text-emerald-300' : secondsRemaining === 0 ? 'text-red-400' : 'text-white'
                  }`}
                >
                  {submitted ? 'SUBMITTED' : formatTimer(secondsRemaining)}
                </span>
              </div>
              {!submitted && (
                <button
                  onClick={() => setIsTimerRunning(!isTimerRunning)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                  title={isTimerRunning ? 'Pause Timer' : 'Start Timer'}
                >
                  {isTimerRunning ? <Pause className="w-4 h-4 text-amber-400" /> : <Play className="w-4 h-4 text-emerald-400" />}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Options Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {/* Exam Type Selector */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Examination Standard
            </label>
            <select
              value={examType}
              onChange={(e: any) => setExamType(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none"
            >
              {examOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            {student?.state && (
              <p className="text-[10px] text-slate-400 mt-1">
                Hard-locked to your {student.state} standards &amp; {examType} framework for {activeSubject?.name || 'this subject'}.
              </p>
            )}
          </div>

          {/* Duration Selector */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Allocated Time
            </label>
            <select
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none"
            >
              <option value={30}>30 Minutes (Topic Drill)</option>
              <option value={60}>60 Minutes (Period Test)</option>
              <option value={120}>120 Minutes (Full Standard Paper)</option>
            </select>
          </div>

          {/* Topic Focus Filter */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Optional Topic Focus
            </label>
            <input
              type="text"
              value={topicFocus}
              onChange={(e) => setTopicFocus(e.target.value)}
              placeholder="e.g. Grammar, Calculus, Ratios..."
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
          </div>

          {/* Generate Button */}
          <div className="flex items-end">
            <button
              onClick={() => generateExam()}
              disabled={loading}
              className="w-full btn-accent py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {loading ? (
                <RotateCw className="w-4 h-4 animate-spin text-white" />
              ) : (
                <Sparkles className="w-4 h-4 text-white" />
              )}
              <span>{loading ? 'Synthesizing...' : copy.generatePaperLabel}</span>
            </button>
          </div>
        </div>

        {/* Live web toggle — one bounded search per generated paper */}
        <div className="flex items-center justify-between gap-3 mt-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <Globe2 className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-slate-200">Include live web examples</p>
              <p className="text-[10px] text-slate-500">keeps context and data current where the paper needs it</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIncludeWeb((v) => !v)}
            aria-pressed={includeWeb}
            className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${
              includeWeb ? 'bg-sky-500' : 'bg-slate-700'
            }`}
            title={includeWeb ? 'Web examples ON' : 'Web examples OFF'}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                includeWeb ? 'translate-x-5' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Exam Paper View */}
      {examPaper && (
        <div className="metallic-card rounded-2xl border border-slate-700/60 shadow-2xl overflow-hidden">
          {/* Regional exam banner */}
          <div className="p-6 sm:p-8 bg-slate-900/95 border-b border-slate-800 text-center relative">
            <div className="flex justify-between items-center mb-4">
              <span className="text-[11px] font-black uppercase tracking-widest text-slate-400 border border-slate-700 px-3 py-1 rounded-full bg-slate-950">
                {copy.paperBannerLine1}
              </span>
              <div className="flex items-center gap-2">
                {!submitted ? (
                  <button
                    onClick={submitExam}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-500 text-slate-950 shadow-lg flex items-center gap-1.5 hover:bg-emerald-400 transition-colors"
                    title="Submit exam and reveal the mark scheme"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Submit Exam
                  </button>
                ) : (
                  <button
                    onClick={() => setShowMemo(!showMemo)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                      showMemo
                        ? 'bg-emerald-500 text-slate-950 shadow-lg'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                    }`}
                  >
                    {showMemo ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    <span>{showMemo ? copy.hideMemorandumLabel : copy.showMemorandumLabel}</span>
                  </button>
                )}

                <button
                  onClick={handlePrint}
                  className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
                  title="Print Exam Paper"
                >
                  <Printer className="w-4 h-4" />
                </button>
              </div>
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight">
              {copy.paperBannerLine2}
            </h1>
            <h2 className="text-lg font-bold accent-gradient-text mt-1">
              {examPaper.subject} - {examPaper.grade}
            </h2>
            <div className="flex justify-center gap-6 mt-3 text-xs font-bold text-slate-400">
              <span>EXAM: {examPaper.examType}</span>
              <span>•</span>
              <span>TIME: {examPaper.durationMinutes} MINUTES</span>
              <span>•</span>
              <span>MARKS: {examPaper.totalMarks}</span>
              {(examPaper as any)?.webUsed && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-widest bg-sky-500/15 border border-sky-500/40 text-sky-300">
                    <Globe2 className="w-3.5 h-3.5" /> Web
                  </span>
                </>
              )}
            </div>

            {submitted && (
              <div className="mt-4 mx-auto max-w-2xl px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-center text-xs font-bold uppercase tracking-widest">
                ✓ Exam submitted — the mark scheme is revealed
              </div>
            )}

            {/* AI Graded Score — achieved on this submission */}
            {submitted && examResult?.success && (
              <div className="mt-4 mx-auto max-w-2xl px-4 py-3 rounded-xl bg-sky-500/15 border border-sky-500/40 text-center">
                <p className="text-sm font-black text-white uppercase tracking-widest flex items-center justify-center gap-2">
                  <Award className="w-4 h-4 text-sky-400" />
                  Score Achieved: {examResult.percentage}%
                </p>
                <p className="text-xs text-sky-100 font-mono font-bold mt-1.5">
                  {examResult.score} / {examResult.maxScore} marks earned
                </p>
                <p className="text-[10px] text-slate-400 mt-1 uppercase tracking-widest font-bold">
                  AI Graded Official Memorandum · {examResult.examType}
                </p>
              </div>
            )}

            {/* Official Instructions */}
            {examPaper.instructions && (
              <div className="mt-4 p-4 rounded-xl bg-slate-950/80 border border-slate-800 text-left text-xs text-slate-300 max-w-3xl mx-auto">
                <span className="font-bold text-slate-200 block mb-1">INSTRUCTIONS AND INFORMATION:</span>
                <ol className="list-decimal pl-5 space-y-1">
                  {examPaper.instructions.map((inst, i) => (
                    <li key={i}>{inst}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          {/* Exam Questions by Section */}
          <div className="p-6 sm:p-8 space-y-8">
            {examPaper.sections.map((section, sIdx) => (
              <div key={sIdx} className="space-y-6">
                <div className="flex items-center justify-between pb-2 border-b-2 border-slate-700">
                  <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-wide">
                    {section.title}
                  </h3>
                  <span className="text-xs font-extrabold text-amber-400 bg-amber-400/10 px-2.5 py-1 rounded border border-amber-400/20">
                    [{section.totalMarks} MARKS]
                  </span>
                </div>

                <div className="space-y-6">
                  {section.questions.map((q) => (
                    <div
                      key={q.id || q.number}
                      className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 space-y-4 hover:border-slate-700 transition-colors"
                    >
                      {/* Question prompt header */}
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <span className="font-mono font-black text-sm text-sky-400 bg-sky-400/10 px-2 py-1 rounded border border-sky-400/20">
                            {q.number}
                          </span>
                          <p className="text-sm font-semibold text-slate-100 leading-relaxed whitespace-pre-line">
                            {q.prompt}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-amber-300 shrink-0 bg-slate-800 px-2 py-1 rounded">
                          ({q.marks})
                        </span>
                      </div>

                      {/* Multiple Choice Options if applicable */}
                      {q.options && q.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-4 sm:pl-10">
                          {q.options.map((opt, oIdx) => (
                            <label
                              key={oIdx}
                              className={`flex items-center gap-3 p-3 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                                userAnswers[q.number] === opt
                                  ? 'bg-sky-500/20 border-sky-500 text-white'
                                  : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              <input
                                type="radio"
                                name={q.number}
                                value={opt}
                                disabled={submitted}
                                checked={userAnswers[q.number] === opt}
                                onChange={() => {
                                  if (submitted) return;
                                  setUserAnswers((prev) => ({ ...prev, [q.number]: opt }));
                                }}
                                className="accent-sky-500"
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      )}

                      {/* Freeform Answer input for non-MCQ */}
                      {(!q.options || q.options.length === 0) && (
                        <div className="pl-4 sm:pl-10">
                          <textarea
                            rows={3}
                            readOnly={submitted}
                            value={userAnswers[q.number] || ''}
                            onChange={(e) => {
                              if (submitted) return;
                              setUserAnswers((prev) => ({ ...prev, [q.number]: e.target.value }));
                            }}
                            placeholder="Type your working, calculations or answer here..."
                            className="w-full bg-slate-950/80 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-sky-500 font-mono"
                          />
                        </div>
                      )}

                      {/* Official Memorandum Reveal */}
                      {showMemo && (
                        <div className="mt-4 pt-4 border-t border-slate-800/80 pl-4 sm:pl-10 space-y-3">
                          {/* Solution & Rubric */}
                          <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-xs">
                            <div className="flex items-center gap-2 text-emerald-400 font-bold mb-1 uppercase tracking-wider text-[10px]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {copy.memorandumHeading}
                            </div>
                            <p className="text-emerald-100 font-mono leading-relaxed whitespace-pre-wrap">
                              {q.solution}
                            </p>
                            <div className="mt-2 text-[11px] text-emerald-300/80 font-mono bg-emerald-900/30 p-2 rounded">
                              <strong>Mark Breakdown:</strong> {q.rubric}
                            </div>
                          </div>

                          {/* Examiner Trap */}
                          {q.examinerTrap && (
                            <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
                              <AlertTriangle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                              <div>
                                <strong className="text-amber-300 text-[10px] uppercase tracking-wider block">
                                  Examiner Pitfall Trap:
                                </strong>
                                <span className="text-[11px] leading-tight">{q.examinerTrap}</span>
                              </div>
                            </div>
                          )}

                          {/* AI Submission Grade — reads essay / paragraph reasoning, checks vs official answer, then grades */}
                          {(() => {
                            const grade = (examResult?.results || []).find(
                              (r: any) => String(r?.number) === String(q?.number),
                            );
                            if (!grade) return null;
                            return (
                              <div className="p-4 rounded-xl bg-sky-950/40 border border-sky-500/30 text-xs">
                                <div className="flex items-center gap-2 text-sky-400 font-bold mb-1 uppercase tracking-wider text-[10px]">
                                  <Sparkles className="w-3.5 h-3.5" />
                                  AI Grade — Marks {grade.earnedMarks}/{q.marks}
                                </div>
                                <p className="text-sky-100 font-mono leading-relaxed whitespace-pre-wrap">
                                  {grade.feedback}
                                </p>
                                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div className="p-2 rounded-lg bg-sky-900/30 border border-slate-800 text-[11px] text-slate-300">
                                    <span className="block text-sky-400 font-bold uppercase tracking-wider text-[9px] mb-1">
                                      Logic Assessment
                                    </span>
                                    <span className="text-slate-200 font-mono">{grade.logicAssessment}</span>
                                  </div>
                                  <div className="p-2 rounded-lg bg-sky-900/30 border border-slate-800 text-[11px] text-slate-300">
                                    <span className="block text-sky-400 font-bold uppercase tracking-wider text-[9px] mb-1">
                                      Official Answer
                                    </span>
                                    <span className="text-slate-200 font-mono whitespace-pre-wrap">{grade.answer}</span>
                                  </div>
                                </div>
                                <p className="mt-2 text-[11px] text-sky-200/90 font-mono bg-sky-900/30 p-2 rounded">
                                  <strong className="text-sky-300">Examiner Comment:</strong> {grade.examinerComment}
                                </p>
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
