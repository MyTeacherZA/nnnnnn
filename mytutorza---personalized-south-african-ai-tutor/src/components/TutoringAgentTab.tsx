import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  Send,
  Sparkles,
  BrainCircuit,
  Lightbulb,
  Zap,
  Globe2,
  RefreshCw,
  HelpCircle,
  CheckCircle2,
  BookOpen,
  FileText,
  RotateCw,
  Maximize2,
  Minimize2,
  Plus,
  Loader2,
  GraduationCap,
  History,
  Clock3,
  Search,
} from 'lucide-react';
import { fetchTutoringSessions, type TutoringSessionRecord } from '../services/tutoringSessions';
import { ChatMessage, PersonalizedSparkNotes } from '../types';
import { SparkNotesModal } from './SparkNotesModal';
import { getStoredSupabaseConfig, saveSparkNotesToSupabase, getLocalSparkNotes } from '../services/supabase';
import { notifySubscriptionRequired } from '../services/subscription';
import { stripLatex } from '../services/cleanText';
import { extractPdfInBrowser, isPdfFile } from '../services/pdfExtract';

export const TutoringAgentTab: React.FC = () => {
  const { student, activeSubject, linkedSessionId, setLinkedSessionId, setActiveTab } = useApp();
  const learnerCountry = student?.country || 'US';
  const curriculumLabel =
    learnerCountry === 'UK'
      ? 'the UK national curriculum'
      : learnerCountry === 'ZA'
      ? 'the South African CAPS curriculum'
      : `${student?.state || 'your state'} academic standards`;
  const greeting = learnerCountry === 'ZA' ? 'Sawubona' : 'Hi';
  const openingTopic =
    learnerCountry === 'UK'
      ? 'exam question'
      : learnerCountry === 'ZA'
      ? 'CAPS topic or past paper question'
      : 'standards-aligned problem';

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'init-1',
      sender: 'ai',
      agent: 'tutoring',
      text: `${greeting} ${student?.fullName || 'Student'}! I am your own private tutor for **${activeSubject?.name || 'Mathematics'}** (${student?.grade || 'Grade 12'}).

I am here to guide you step by step — asking the right questions and giving you clear answers when you need them — so we figure things out together.

Which ${openingTopic} shall we tackle first? Or is there something you have been wondering about?`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  // Generate an AI-powered opening message on mount.
  useEffect(() => {
    let cancelled = false;
    const generateOpening = async () => {
      try {
        const res = await fetch('/api/tutoring/opening', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: student?.email,
            subject: activeSubject?.name || 'Mathematics',
            grade: student?.grade || 'Grade 12',
            topic: lockedTopic || undefined,
            country: student?.country || 'US',
            state: student?.state,
            nation: student?.nation,
            firmamentProfile: student?.firmament,
          }),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data?.opening && !cancelled) {
          setMessages((prev) => {
            if (prev.length === 0 || prev[0].id !== 'init-1') return prev;
            return [{ ...prev[0], text: stripLatex(data.opening) }, ...prev.slice(1)];
          });
        }
      } catch {
        // Keep the default opening message
      }
    };
    void generateOpening();
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [homeworkMode, setHomeworkMode] = useState(false);
  const [askMode, setAskMode] = useState(false);
  const [teachMode, setTeachMode] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [watchHistory, setWatchHistory] = useState<Array<{ session_id: string; session_type: string; title?: string; topic?: string; subject?: string; viewed_at?: string }>>([]);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryDocs, setLibraryDocs] = useState<Array<{ id: string; name: string; subject?: string; grade?: string; chars?: number; updatedAt?: string }>>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');
  const [progressOpen, setProgressOpen] = useState(false);
  const [allProgress, setAllProgress] = useState<Array<{ documentId: string; sectionTitle: string; status: string; score?: number }>>([]);
  const [teachDocOpen, setTeachDocOpen] = useState(false);
  const [teachDoc, setTeachDoc] = useState<{ id: string; name: string; subject?: string; grade?: string; tableOfContents?: any[] } | null>(null);
  const [teachSections, setTeachSections] = useState<Array<{ title: string; level?: number }>>([]);
  const [teachSection, setTeachSection] = useState<string | null>(null);
  const [teachLoading, setTeachLoading] = useState(false);
  const [teachLesson, setTeachLesson] = useState<string>('');
  const [teachQuiz, setTeachQuiz] = useState<Array<{ question: string; answer: string }>>([]);
  const [teachProgress, setTeachProgress] = useState<Record<string, { status: string; score?: number }>>({});
  const [sessions, setSessions] = useState<TutoringSessionRecord[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionTitle, setSessionTitle] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!progressOpen) return;
    let cancelled = false;
    // Ensure library docs loaded
    if (libraryDocs.length === 0) {
      const params = new URLSearchParams({ email: student?.email || '' });
      if (activeSubject?.name) params.set('subject', activeSubject.name);
      if (student?.grade) params.set('grade', student.grade);
      fetch(`/api/documents?${params.toString()}`)
        .then((r) => (r.ok ? r.json() : { documents: [] }))
        .then((data) => { if (!cancelled) setLibraryDocs(Array.isArray(data?.documents) ? data.documents : []); })
        .catch(() => {});
    }
    const p = new URLSearchParams({ email: student?.email || '' });
    fetch(`/api/documents/progress?${p.toString()}`)
      .then((r) => (r.ok ? r.json() : { progress: [] }))
      .then((data) => { if (!cancelled) setAllProgress(Array.isArray(data?.progress) ? data.progress : []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [progressOpen, student?.email, activeSubject?.name, student?.grade, libraryDocs.length]);

  const handleTeachSection = async (title: string) => {
    if (!teachDoc || !student?.email) return;
    setTeachSection(title);
    setTeachLoading(true);
    setTeachLesson('');
    setTeachQuiz([]);
    try {
      const res = await fetch('/api/documents/teach-section', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: student.email,
          documentId: teachDoc.id,
          sectionTitle: title,
          subject: teachDoc.subject || activeSubject?.name,
          grade: teachDoc.grade || student.grade,
          country: student.country,
          state: student.state,
          nation: student.nation,
          firmamentProfile: student.firmament,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setTeachLesson(data.lesson || '');
        setTeachQuiz(Array.isArray(data.quiz) ? data.quiz : []);
      } else {
        setTeachLesson(data?.error || 'Failed to generate lesson.');
      }
    } catch {
      setTeachLesson('Failed to generate lesson.');
    } finally {
      setTeachLoading(false);
    }
  };

  const markSectionComplete = async (title: string, score?: number) => {
    if (!teachDoc || !student?.email) return;
    await fetch('/api/documents/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: student.email,
        documentId: teachDoc.id,
        sectionTitle: title,
        status: 'completed',
        score,
      }),
    });
    setTeachProgress((prev) => ({ ...prev, [title]: { status: 'completed', score } }));
  };

  useEffect(() => {
    if (!teachDocOpen || !teachDoc) return;
    const secs = Array.isArray(teachDoc.tableOfContents)
      ? teachDoc.tableOfContents.map((t: any) => ({ title: String(t?.title || t || ''), level: t?.level }))
      : [];
    setTeachSections(secs.length ? secs : [{ title: teachDoc.name, level: 1 }]);
    setTeachSection(null);
    setTeachLesson('');
    setTeachQuiz([]);
    // Load progress
    const params = new URLSearchParams({ email: student?.email || '', documentId: teachDoc.id });
    fetch(`/api/documents/progress?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : { progress: [] }))
      .then((data) => {
        const map: Record<string, { status: string; score?: number }> = {};
        (Array.isArray(data?.progress) ? data.progress : []).forEach((p: any) => {
          map[String(p.section_title)] = { status: String(p.status || 'not_started'), score: p.score };
        });
        setTeachProgress(map);
      })
      .catch(() => {});
  }, [teachDocOpen, teachDoc, student?.email]);

  useEffect(() => {
    if (!libraryOpen) return;
    let cancelled = false;
    setLibraryLoading(true);
    const params = new URLSearchParams({ email: student?.email || '' });
    if (activeSubject?.name) params.set('subject', activeSubject.name);
    if (student?.grade) params.set('grade', student.grade);
    fetch(`/api/documents?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : { documents: [] }))
      .then((data) => {
        if (cancelled) return;
        setLibraryDocs(Array.isArray(data?.documents) ? data.documents : []);
        setLibraryLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLibraryDocs([]);
        setLibraryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [libraryOpen, student?.email, activeSubject?.name, student?.grade]);

  useEffect(() => {
    if (!sessionsOpen) return;
    let cancelled = false;
    setSessionsLoading(true);
    void fetchTutoringSessions(student?.email, undefined, activeSubject?.name).then((rows) => {
      if (cancelled) return;
      setSessions(rows);
      setSessionsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionsOpen, student?.email, activeSubject?.name]);

  // New tutoring session: locked topic + optional uploaded source (PDF/text).
  const [sessionId, setSessionId] = useState<string>(() => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.slice(0, 32);
  });
  // Deep link: load a session from the URL (#/tutoring/<id>), owner-checked.
  useEffect(() => {
    if (!linkedSessionId || !student?.email) return;
    let cancelled = false;
    const p = new URLSearchParams({ email: student.email });
    fetch(`/api/tutoring/sessions/${encodeURIComponent(linkedSessionId)}?${p.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.session) return;
        const s = data.session;
        setSessionId(s.id);
        setLockedTopic(s.topic || s.title || null);
        setSessionTitle(s.title || s.topic || '');
        if (Array.isArray(s.messages) && s.messages.length) {
          setMessages(
            s.messages.map((m: any, idx: number) => ({
              id: `${s.id}-${idx}`,
              sender: m.role === 'user' ? 'user' : 'ai',
              agent: 'tutoring',
              text: m.content,
              timestamp: new Date(s.updated_at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            }))
          );
        }
        // Log watch history.
        void fetch('/api/session-views', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: student.email,
            sessionId: s.id,
            sessionType: 'tutoring',
            title: s.title,
            topic: s.topic,
            subject: s.subject,
            grade: s.grade,
          }),
        }).catch(() => {});
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [linkedSessionId, student?.email]);

  const [isNewSessionOpen, setIsNewSessionOpen] = useState(false);
  const [tutoringTopic, setTutoringTopic] = useState('');
  const [lockedTopic, setLockedTopic] = useState<string | null>(null);

  // Update the opening message when a topic gets locked.
  useEffect(() => {
    if (!lockedTopic) return;
    setMessages((prev) => {
      if (prev.length === 0 || prev[0].id !== 'init-1') return prev;
      return prev; // keep existing; AI opening handled by separate useEffect above
    });
  }, [lockedTopic]);

  // Re-generate AI opening when topic gets locked.
  useEffect(() => {
    if (!lockedTopic) return;
    let cancelled = false;
    const generateOpening = async () => {
      try {
        const res = await fetch('/api/tutoring/opening', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: student?.email,
            subject: activeSubject?.name || 'Mathematics',
            grade: student?.grade || 'Grade 12',
            topic: lockedTopic,
            country: student?.country || 'US',
            state: student?.state,
            nation: student?.nation,
            firmamentProfile: student?.firmament,
          }),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data?.opening && !cancelled) {
          setMessages((prev) => {
            if (prev.length === 0 || prev[0].id !== 'init-1') return prev;
            return [{ ...prev[0], text: stripLatex(data.opening) }, ...prev.slice(1)];
          });
        }
      } catch {
        // Keep existing message
      }
    };
    void generateOpening();
    return () => { cancelled = true; };
  }, [lockedTopic]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tutoringPdf, setTutoringPdf] = useState<{
    sourceId?: string | null;
    name: string;
    text: string;
    tableOfContents?: { title?: string; level?: number }[];
  } | null>(null);
  const [isPdfUploading, setIsPdfUploading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  // Explicitly raise the bounded web search for this session's replies.
  const [includeWeb, setIncludeWeb] = useState(false);

  // Spark Notes Analysis State
  const [activeSparkNotes, setActiveSparkNotes] = useState<PersonalizedSparkNotes | null>(() => {
    const local = getLocalSparkNotes();
    return local[0] || null;
  });
  const [isSparkNotesModalOpen, setIsSparkNotesModalOpen] = useState(false);
  const [isAnalyzingSparkNotes, setIsAnalyzingSparkNotes] = useState(false);
  const [sparkNotesError, setSparkNotesError] = useState<string | null>(null);

  const handleAnalyzeSparkNotes = async (focus: string = 'comprehensive-spark-notes') => {
    if (!activeSubject || messages.length === 0) return;
    setIsAnalyzingSparkNotes(true);
    setSparkNotesError(null);

    const supabaseConfig = getStoredSupabaseConfig();

    try {
      const response = await fetch('/api/tutoring/analyze-spark-notes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(supabaseConfig.jwtToken ? { Authorization: `Bearer ${supabaseConfig.jwtToken}` } : {}),
        },
        body: JSON.stringify({
          email: student?.email,
          conversation: messages,
          subject: activeSubject.name,
          grade: student?.grade,
          firmamentProfile: student?.firmament,
          language: activeSubject.tutoringLanguage,
          country: student?.country,
          state: student?.state,
          nation: student?.nation,
          textbook: activeSubject?.textbook,
          previousMark: activeSubject?.previousTermMark,
          focus,
          jwtToken: supabaseConfig.jwtToken,
          supabaseUrl: supabaseConfig.url,
          supabaseAnonKey: supabaseConfig.anonKey,
        }),
      });

      if (notifySubscriptionRequired(response)) return;

      const data = await response.json();
      if (data.sparkNotes) {
        setActiveSparkNotes(data.sparkNotes);
        setIsSparkNotesModalOpen(true);
        // Persist to local & supabase
        await saveSparkNotesToSupabase(data.sparkNotes);
      } else {
        setSparkNotesError(data.error || 'Could not analyze conversation');
      }
    } catch (err: any) {
      console.error('Error analyzing conversation into spark notes:', err);
      setSparkNotesError(err.message || 'Analysis error');
    } finally {
      setIsAnalyzingSparkNotes(false);
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const startNewTutoringSession = (topicOverride?: string) => {
    const cleanTopic = (topicOverride ?? tutoringTopic).trim();
    if (!cleanTopic) return;

    setSessionId(
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.slice(0, 32),
    );
    setLockedTopic(cleanTopic);
    setSessionTitle(cleanTopic);
    setTutoringPdf(null);
    setPdfError(null);
    setIsNewSessionOpen(false);
    setTutoringTopic('');
    setInput('');
    setMessages([
      {
        id: `init-${Date.now()}`,
        sender: 'ai',
        agent: 'tutoring',
        text: `${greeting} ${student?.fullName || 'Student'}! New tutoring session locked to **${cleanTopic}** for **${activeSubject?.name || 'Mathematics'}** (${student?.grade || 'Grade 12'}).\n\nὮ1️ **Session Hard Lock Active:** This session is dedicated exclusively to "${cleanTopic}". Every explanation, example and guiding question stays inside this topic.\n\nὍA **Source rule:** If you upload a textbook/source with the book button, it becomes my first context and the holy grail for this session. If no source is uploaded, I use internet knowledge strictly specific to "${cleanTopic}".\n\nWhich part of "${cleanTopic}" shall we start with?`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePdfChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setPdfError(null);
    setIsPdfUploading(true);
    try {
      let extractedText = '';
      let extractedPageCount = 0;

      if (isPdfFile(file)) {
        const { text, pageCount } = await extractPdfInBrowser(file);
        if (!text || text.length < 50) {
          throw new Error('No readable text found in this PDF. It may be scanned/image-based.');
        }
        extractedText = text;
        extractedPageCount = pageCount;
      } else {
        // Text files: read directly in browser.
        extractedText = await file.text();
      }

      const response = await fetch('/api/tutoring/source/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: student?.email,
          name: file.name,
          text: extractedText,
          pageCount: extractedPageCount,
          topic: lockedTopic || tutoringTopic,
          subject: activeSubject?.name,
          grade: student?.grade,
        }),
      });

      if (notifySubscriptionRequired(response)) return;

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.text) {
        throw new Error(data?.error || 'Could not parse this source. Try a text-based PDF.');
      }

      setTutoringPdf({
        sourceId: data.sourceId || null,
        name: data.name || file.name,
        // Inline text is only a fallback for when the source could not be
        // persisted; once sourceId exists the server reloads it from the DB.
        text: String(data.text || '').slice(0, 400000),
        tableOfContents: Array.isArray(data.tableOfContents) ? data.tableOfContents : [],
      });
      setPdfError(null);
    } catch (error: any) {
      setPdfError(error?.message || 'Could not parse this source.');
    } finally {
      setIsPdfUploading(false);
    }
  };

  const handleSend = async (textToSend?: string) => {
    const query = (textToSend || input).trim();
    if (!query || loading || !activeSubject) return;

    const userMessage: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      agent: 'tutoring',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      language: activeSubject.tutoringLanguage,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInput('');
    setLoading(true);

    try {
      const response = await fetch('/api/tutoring/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: student?.email,
          message: query,
          firmamentProfile: student?.firmament,
          subject: activeSubject.name,
          grade: student?.grade,
          previousMark: activeSubject.previousTermMark,
          language: activeSubject.tutoringLanguage,
          state: student?.state,
          country: student?.country,
          nation: student?.nation,
          textbook: activeSubject.textbook,
          homeworkMode,
          askMode,
          teachMode,
          history: messages.slice(-5).map((m) => ({ sender: m.sender, text: m.text })),
          title: sessionTitle.trim(),
          lockedTopic: lockedTopic || undefined,
          sessionId,
          sourceId: tutoringPdf?.sourceId || undefined,
          includeWeb: includeWeb || undefined,
          pdf: tutoringPdf
            ? {
                name: tutoringPdf.name,
                tableOfContents: tutoringPdf.tableOfContents,
                ...(tutoringPdf.sourceId ? {} : { text: tutoringPdf.text }),
              }
            : undefined,
        }),
      });

      if (notifySubscriptionRequired(response)) return;

      const data = await response.json();
      if (data?.sessionId) {
        setSessionId(String(data.sessionId));
        setLinkedSessionId(String(data.sessionId), 'tutoring');
      }
      if (data?.sourceMissing && tutoringPdf) {
        setTutoringPdf({ ...tutoringPdf, sourceId: null });
      }
      const aiReplyText = stripLatex(data.reply || data.error || 'I am ready to help you work through this step-by-step.');

      const aiMessage: ChatMessage = {
        id: `ai-${Date.now()}`,
        sender: 'ai',
        agent: 'tutoring',
        webGrounded: Boolean(data?.webUsed),
        text: aiReplyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        language: activeSubject.tutoringLanguage,
      };

      setMessages((prev) => [...prev, aiMessage]);
    } catch (err) {
      console.error(err);
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-err-${Date.now()}`,
          sender: 'ai',
          agent: 'tutoring',
          text: lockedTopic
            ? `Let us keep this session on "${lockedTopic}". What is the first step, definition or rule you would write down for it?`
            : `Let us break down this question. What is the very first definition or formula you would write down for ${activeSubject.name}?`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={isFullscreen ? 'fixed inset-0 z-50 bg-slate-950 p-4 overflow-y-auto' : 'grid grid-cols-1 lg:grid-cols-12 gap-4'}>
      {/* Left Chat Window (9 cols) */}
      <div className="lg:col-span-8 xl:col-span-9 metallic-card rounded-2xl border border-slate-700/60 shadow-2xl flex flex-col h-[650px] overflow-hidden relative">
        {/* Chat Header */}
        <div className="px-4 py-3 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setLinkedSessionId(null, 'tutoring');
                setIsNewSessionOpen(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 hover:text-white hover:border-sky-500/60 transition-colors shrink-0"
              title="Start a new tutoring session locked to a topic"
            >
              <Plus className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">New session</span>
            </button>
            <button
              onClick={() => setSessionsOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 hover:text-white hover:border-sky-500/60 transition-colors shrink-0"
              title="Browse past tutoring sessions"
            >
              <History className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Sessions</span>
            </button>
            <button
              onClick={() => {
                setHistoryOpen(true);
                if (student?.email) {
                  const p = new URLSearchParams({ email: student.email });
                  fetch(`/api/session-views?${p.toString()}`)
                    .then((r) => (r.ok ? r.json() : { views: [] }))
                    .then((d) => setWatchHistory(Array.isArray(d?.views) ? d.views : []))
                    .catch(() => setWatchHistory([]));
                }
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 hover:text-white hover:border-sky-500/60 transition-colors shrink-0"
              title="Recently viewed sessions"
            >
              <Clock3 className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">History</span>
            </button>
            <button
              onClick={() => setLibraryOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 hover:text-white hover:border-sky-500/60 transition-colors shrink-0"
              title="Browse uploaded textbooks and documents"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Library</span>
            </button>
            <button
              onClick={() => setProgressOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 hover:text-white hover:border-sky-500/60 transition-colors shrink-0"
              title="View learning progress across uploaded documents"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Progress</span>
            </button>
            <div className="w-9 h-9 rounded-xl btn-accent flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">Guided Discovery AI Tutor</h3>
                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Online
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Pacing: {student?.firmament.mercury.pacingStyle} • Lang: {activeSubject?.tutoringLanguage}
              </p>
              <p className="text-[11px] text-slate-400">
                Session: {sessionTitle.trim() || 'Untitled tutoring session'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Session Naming */}
            <input
              type="text"
              value={sessionTitle}
              onChange={(e) => setSessionTitle(e.target.value)}
              placeholder="Tutoring session name (your choice)"
              className="w-full max-w-[220px] bg-slate-950/90 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
              title="Name this tutoring session"
            />

            {/* Spark Notes Action Button */}
            <button
              onClick={() => handleAnalyzeSparkNotes()}
              disabled={isAnalyzingSparkNotes || messages.length === 0}
              className="btn-accent px-3 py-1.5 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 shadow-md disabled:opacity-40 transition-all cursor-pointer"
              title="Analyze full conversation and generate Personalized Spark Notes"
            >
              <Zap className={`w-3.5 h-3.5 ${isAnalyzingSparkNotes ? 'animate-spin' : 'text-amber-300'}`} />
              <span className="hidden sm:inline">
                {isAnalyzingSparkNotes ? 'Analyzing...' : 'Spark Notes'}
              </span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/20 font-black">
                {messages.length}
              </span>
            </button>

            <button
              onClick={() => setHomeworkMode((v) => !v)}
              className={`px-2 py-1.5 rounded-lg text-xs font-bold transition-colors ${homeworkMode ? 'bg-emerald-500 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'}`}
              title="Homework mode"
            >
              Homework
            </button>
            <button
              onClick={() => setAskMode((v) => !v)}
              className={`px-2 py-1.5 rounded-lg text-xs font-bold transition-colors ${askMode ? 'bg-emerald-500 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'}`}
              title="Ask mode"
            >
              Ask
            </button>
            <button
              onClick={() => setTeachMode((v) => !v)}
              className={`px-2 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 ${teachMode ? 'bg-amber-500 text-white' : 'bg-slate-800 text-slate-400 hover:text-slate-200'}`}
              title="Teach mode - direct, Firmament-tailored lesson for this session topic"
            >
              <GraduationCap className="w-3.5 h-3.5" />
              Teach
            </button>
            {/* Book toggle: upload a textbook / PDF / text source for this session */}
            <div className="relative">
              <button
                onClick={() => pdfInputRef.current?.click()}
                disabled={isPdfUploading}
                className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
                  isPdfUploading
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 cursor-wait'
                    : tutoringPdf
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-sky-300 hover:text-white'
                }`}
                title={
                  isPdfUploading
                    ? 'Parsing source…'
                    : tutoringPdf
                    ? `Source: ${tutoringPdf.name} (click to replace)`
                    : 'Upload textbook / PDF / text for this session'
                }
              >
                {isPdfUploading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <BookOpen className="w-4 h-4" />
                )}
              </button>
              <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf,.txt,.md,.doc,.docx"
                onChange={handlePdfChange}
                className="hidden"
              />
            </div>

            {/* Web toggle: one bounded search (3 snippets), grounded output */}
            <button
              onClick={() => setIncludeWeb((v) => !v)}
              className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
                includeWeb
                  ? 'bg-sky-500/25 border-sky-400/60 text-sky-300 shadow-[0_0_0_3px_rgba(56,189,248,0.15)]'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-100'
              }`}
              title={
                includeWeb
                  ? 'Web search ON — each reply may use 3 live snippets (toggle off)'
                  : 'Include live web snippets (1 bounded search per message)'
              }
              aria-pressed={includeWeb}
            >
              <Globe2 className="w-4 h-4" />
            </button>

            <button
              onClick={() => setIsFullscreen((v) => !v)}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors"
              title="Toggle full screen"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              onClick={() => {
                setLockedTopic(null);
                setTutoringPdf(null);
                setPdfError(null);
                setTutoringTopic('');
                setSessionTitle('');
                setSessionId(
                  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                    ? crypto.randomUUID()
                    : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.slice(0, 32),
                );
                setMessages([
                  {
                    id: 'restart-1',
                    sender: 'ai',
                    agent: 'tutoring',
                    text: `Fresh session started for ${activeSubject?.name}. What question or concept shall we examine first?`,
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  },
                ]);
              }}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors"
              title="Reset Chat"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* New session: topic hard-lock entry (Enter to lock) */}
        {isNewSessionOpen && (
          <div className="px-4 py-3 bg-slate-900/95 border-b border-slate-800 space-y-2.5 shrink-0">
            <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-widest text-sky-400">
              <Plus className="w-3.5 h-3.5" /> New tutoring session
            </div>
            <div className="text-[11px] text-slate-400">
              What topic / chapter / semester do you want to be tutored on? Press Enter to lock it for this session.
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                autoFocus
                type="text"
                value={tutoringTopic}
                onChange={(e) => setTutoringTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    startNewTutoringSession();
                  }
                }}
                placeholder={`e.g. Business environments — ${activeSubject?.name || 'your subject'}`}
                className="flex-1 bg-slate-950/90 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                onClick={() => startNewTutoringSession()}
                disabled={!tutoringTopic.trim()}
                className="btn-accent px-4 py-2.5 rounded-xl text-xs font-bold text-white disabled:opacity-40"
              >
                Start Session
              </button>
              <button
                onClick={() => setIsNewSessionOpen(false)}
                className="px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Locked topic: pinned at the top of the session, unmoving */}
        {lockedTopic && (
          <div className="px-4 py-2 bg-sky-500/5 border-b border-slate-800 flex flex-wrap items-center gap-2 text-xs shrink-0">
            <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="font-extrabold uppercase tracking-wider text-[10px] text-sky-300">
              Locked topic
            </span>
            <span className="font-semibold text-white">{lockedTopic}</span>
            {tutoringPdf && (
              <span className="ml-auto inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                <FileText className="w-3 h-3" />
                <span className="max-w-[160px] truncate">{tutoringPdf.name}</span>
                <button
                  onClick={() => setTutoringPdf(null)}
                  className="hover:text-white"
                  title="Remove uploaded source"
                >
                  ×
                </button>
              </span>
            )}
          </div>
        )}

        {/* Source ingest status: parsing progress + parse errors */}
        {(isPdfUploading || pdfError) && (
          <div
            className={`px-4 py-1.5 border-b border-slate-800 flex items-center gap-2 text-[11px] shrink-0 ${
              pdfError ? 'bg-rose-500/5 text-rose-300' : 'bg-amber-500/5 text-amber-300'
            }`}
          >
            {isPdfUploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <FileText className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {isPdfUploading
                ? 'Parsing your source and building the table of contents…'
                : `Could not ingest source: ${pdfError}`}
            </span>
            {pdfError && (
              <button
                onClick={() => setPdfError(null)}
                className="ml-auto font-bold hover:text-white"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {/* Uploaded source chip when no topic is locked yet */}
        {!lockedTopic && tutoringPdf && (
          <div className="px-4 py-1.5 bg-emerald-500/5 border-b border-slate-800 flex items-center gap-2 text-[11px] text-emerald-300 shrink-0">
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">Session source:</span>
            <span className="max-w-[220px] truncate">{tutoringPdf.name}</span>
            {tutoringPdf.tableOfContents && tutoringPdf.tableOfContents.length > 0 && (
              <span className="text-emerald-400/70">
                • {tutoringPdf.tableOfContents.length} sections detected
              </span>
            )}
            <button
              onClick={() => setTutoringPdf(null)}
              className="ml-auto hover:text-white font-bold"
              title="Remove uploaded source"
            >
              Remove
            </button>
          </div>
        )}

        {/* Proactive Spark Notes Prompt when conversation has 2+ exchanges */}
        {messages.length >= 2 && (
          <div className="px-4 py-2 bg-gradient-to-r from-amber-950/40 via-sky-950/30 to-slate-900 border-b border-slate-800 flex items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-2 text-slate-300">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>{messages.length} messages in conversation:</strong> Ready to transform this dialogue into Personalized Spark Notes?
              </span>
            </div>
            <button
              onClick={() => handleAnalyzeSparkNotes()}
              disabled={isAnalyzingSparkNotes}
              className="btn-accent px-2.5 py-1 rounded-lg font-bold text-[11px] text-white shrink-0 cursor-pointer shadow-sm flex items-center gap-1"
            >
              <Zap className="w-3 h-3 text-amber-300" />
              <span>{isAnalyzingSparkNotes ? 'Synthesizing...' : 'Generate Notes'}</span>
            </button>
          </div>
        )}

        {/* Message Log */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {messages.map((m) => {
            const isUser = m.sender === 'user';
            return (
              <div key={m.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] sm:max-w-[80%] rounded-2xl p-4 text-sm leading-relaxed ${
                    isUser
                      ? 'btn-accent text-white rounded-br-none shadow-md'
                      : 'bg-slate-900/95 text-slate-100 rounded-bl-none border border-slate-700/80 shadow-lg'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 mb-1 text-[11px] opacity-75">
                    <span className="font-bold">
                      {isUser ? student?.fullName || 'You' : 'MyTutorZA Guided Discovery Guide'}
                    </span>
                    {!isUser && m.webGrounded && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide bg-sky-500/20 text-sky-300"
                        title="This reply was grounded with live web snippets"
                      >
                        <Globe2 className="w-3 h-3" /> Web
                      </span>
                    )}
                    <span>{m.timestamp}</span>
                  </div>
                  <div className="whitespace-pre-wrap">{m.text}</div>
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-slate-900/90 text-slate-300 rounded-2xl rounded-bl-none p-4 border border-slate-700 text-xs flex items-center gap-3">
                <div className="flex gap-1">
                  <span className="w-2 h-2 rounded-full bg-sky-400 animate-bounce" />
                  <span className="w-2 h-2 rounded-full bg-sky-400 animate-bounce [animation-delay:0.2s]" />
                  <span className="w-2 h-2 rounded-full bg-sky-400 animate-bounce [animation-delay:0.4s]" />
                </div>
                <span>Applying Firmament Guided Discovery Scaffolding...</span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Chat Input & Decorative Send Button */}
        <div className="p-3 sm:p-4 bg-slate-900/90 border-t border-slate-800 flex gap-2 sm:gap-3">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
            placeholder={`Ask in ${activeSubject?.tutoringLanguage || 'English'} (e.g. How do I solve first principles without errors?)`}
            className="flex-1 bg-slate-950/90 border border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          {/* Decorative Gradient Accent Send Button */}
          <button
            onClick={() => handleSend()}
            disabled={loading || !input.trim()}
            className="btn-accent px-5 py-3 rounded-xl font-bold flex items-center justify-center gap-2 disabled:opacity-40 transition-all shrink-0 cursor-pointer"
            title="Send Message"
          >
            <span className="hidden sm:inline text-xs">Send</span>
            <Send className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Floating Teach bubble */}
        <button
          onClick={() => setTeachMode((v) => !v)}
          className={`absolute bottom-20 right-4 z-20 flex items-center gap-1.5 px-3 py-2 rounded-full shadow-xl border text-xs font-bold transition-all ${teachMode ? 'bg-amber-500 text-white border-amber-400' : 'bg-slate-800/95 text-slate-200 border-slate-700 hover:border-amber-500/60'}`}
          title="Teach mode - direct Firmament-tailored lesson for this topic"
        >
          <GraduationCap className="w-4 h-4" />
          {teachMode ? 'Teach ON' : 'Teach'}
        </button>
      </div>

      {/* Right Cognitive Vector & Case Sidebar (3 cols) */}
      <div className="lg:col-span-4 xl:col-span-3 space-y-4">
        {/* Diagnostic Case Card */}
        <div className="metallic-card rounded-2xl p-4 sm:p-5 border border-slate-700/60 shadow-xl">
          <div className="flex items-center gap-2 mb-3">
            <Zap className="w-5 h-5 text-amber-400" />
            <h3 className="font-black text-sm text-white tracking-wide uppercase">
              Case Treatment Status
            </h3>
          </div>
          <div className="text-xs text-slate-300 space-y-2">
            <p>
              Targeting: <strong className="text-white">{activeSubject?.name}</strong>
            </p>
            <p>
              Baseline: <strong className="text-white">{activeSubject?.previousTermMark}%</strong> ({activeSubject?.previousTermName})
            </p>
            <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] text-slate-400">
              {activeSubject && activeSubject.previousTermMark < 60 ? (
                <span>
                  ⚠️ <strong>Remedial protocol engaged:</strong> The AI will avoid cognitive overload, support foundational axioms, and confirm BODMAS/arithmetic prerequisites.
                </span>
              ) : (
                <span>
                  Ὠ0 <strong>Advancement protocol engaged:</strong> The AI will push higher-order reasoning,
                  multi-topic synthesis and tricky{' '}
                  {learnerCountry === 'UK' ? 'exam-board' : learnerCountry === 'US' ? 'state / AP' : 'DBE'} pitfalls.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Personalized Convo Spark Notes Card */}
        <div className="metallic-card rounded-2xl p-4 sm:p-5 border border-slate-700/60 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <h3 className="font-black text-xs text-white tracking-wide uppercase">
                Convo Spark Notes
              </h3>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              Auto-Sync
            </span>
          </div>

          <p className="text-xs text-slate-400 leading-tight">
            Turn your dialogue into high-yield {learnerCountry === 'ZA' ? 'CAPS' : learnerCountry === 'UK' ? 'revision' : 'review'} notes, diagnosed misconceptions, and flashcards.
          </p>

          <button
            onClick={() => handleAnalyzeSparkNotes()}
            disabled={isAnalyzingSparkNotes || messages.length === 0}
            className="w-full btn-accent py-2 rounded-xl text-xs font-bold text-white shadow-md flex items-center justify-center gap-2 disabled:opacity-40 transition-all cursor-pointer"
          >
            <Zap className={`w-3.5 h-3.5 ${isAnalyzingSparkNotes ? 'animate-spin' : 'text-amber-300'}`} />
            <span>{isAnalyzingSparkNotes ? 'Analyzing Dialogue...' : `Analyze Convo (${messages.length} msgs)`}</span>
          </button>

          {activeSparkNotes && (
            <div className="pt-2 border-t border-slate-800 text-xs">
              <span className="text-[10px] text-slate-500 font-bold uppercase block mb-1">
                Latest Generated Note
              </span>
              <button
                onClick={() => setIsSparkNotesModalOpen(true)}
                className="w-full text-left p-2.5 rounded-xl bg-slate-900 hover:bg-slate-850 border border-slate-800 text-xs text-sky-300 font-semibold truncate hover:border-slate-700 transition-colors flex items-center justify-between"
              >
                <span className="truncate">{activeSparkNotes.title}</span>
                <span className="text-[10px] text-slate-400 shrink-0 ml-1">View</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Spark Notes Modal */}
      <SparkNotesModal
        notes={activeSparkNotes}
        isOpen={isSparkNotesModalOpen}
        onClose={() => setIsSparkNotesModalOpen(false)}
        onRegenerate={(focus) => handleAnalyzeSparkNotes(focus)}
        isRegenerating={isAnalyzingSparkNotes}
      />

      {/* Sessions Modal */}
      {sessionsOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-sky-400" />
                Past Tutoring Sessions
              </h3>
              <button
                onClick={() => setSessionsOpen(false)}
                className="text-slate-400 hover:text-white text-sm font-bold"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  value={sessionSearch}
                  onChange={(e) => setSessionSearch(e.target.value)}
                  placeholder="Search by topic or title..."
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              {sessionsLoading ? (
                <p className="text-xs text-slate-400">Loading sessions…</p>
              ) : sessions.length === 0 ? (
                <p className="text-xs text-slate-400">No saved sessions yet.</p>
              ) : (
                <div className="max-h-[400px] overflow-y-auto space-y-2">
                  {sessions
                    .filter((s) => {
                      const q = sessionSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${s.title || ''} ${s.topic || ''} ${s.subject || ''}`.toLowerCase().includes(q);
                    })
                    .map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          // Navigate via URL so the session has a stable, shareable link.
                          setLinkedSessionId(s.id, 'tutoring');
                          setSessionId(s.id);
                          setLockedTopic(s.topic || s.title || null);
                          setSessionTitle(s.title || s.topic || '');
                          if (Array.isArray(s.messages) && s.messages.length) {
                            setMessages(
                              s.messages.map((m: any, idx: number) => ({
                                id: `${s.id}-${idx}`,
                                sender: m.role === 'user' ? 'user' : 'ai',
                                agent: 'tutoring',
                                text: m.content,
                                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                              }))
                            );
                          }
                          void fetch('/api/session-views', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              email: student?.email,
                              sessionId: s.id,
                              sessionType: 'tutoring',
                              title: s.title,
                              topic: s.topic,
                              subject: s.subject,
                              grade: s.grade,
                            }),
                          }).catch(() => {});
                          setSessionsOpen(false);
                        }}
                        className="w-full text-left p-3 rounded-xl bg-slate-800/80 border border-slate-700 hover:border-sky-500/60 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {s.title || s.topic || 'Untitled session'}
                          </span>
                          <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${s.mode === 'teach' ? 'bg-amber-500/20 text-amber-300' : 'bg-sky-500/20 text-sky-300'}`}>
                            {s.mode === 'teach' ? 'Teach' : 'Tutoring'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">
                          {s.subject} • {s.grade} • {s.messageCount ?? 0} messages
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1">
                          {s.updatedAt ? new Date(s.updatedAt).toLocaleString() : ''}
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Library Modal */}
      {libraryOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-400" />
                My Document Library
              </h3>
              <button onClick={() => setLibraryOpen(false)} className="text-slate-400 hover:text-white text-sm font-bold">?</button>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  value={librarySearch}
                  onChange={(e) => setLibrarySearch(e.target.value)}
                  placeholder="Search documents..."
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              {libraryLoading ? (
                <p className="text-xs text-slate-400">Loading library…</p>
              ) : libraryDocs.length === 0 ? (
                <p className="text-xs text-slate-400">No documents uploaded yet. Use the book button to upload a PDF or text.</p>
              ) : (
                <div className="max-h-[400px] overflow-y-auto space-y-2">
                  {libraryDocs
                    .filter((d) => {
                      const q = librarySearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${d.name} ${d.subject || ''} ${d.grade || ''}`.toLowerCase().includes(q);
                    })
                    .map((d) => (
                      <div key={d.id} className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{d.name}</div>
                          <div className="text-[11px] text-slate-400 mt-1">
                            {d.subject || 'General'} • {d.grade || '—'} • {Math.round((d.chars || 0) / 1000)}k chars
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => {
                              setTutoringPdf({ sourceId: d.id, name: d.name, text: '' });
                              setLibraryOpen(false);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold hover:bg-sky-500"
                          >
                            Use
                          </button>
                          <button
                            onClick={() => {
                              setTeachDoc({ id: d.id, name: d.name, subject: d.subject, grade: d.grade, tableOfContents: d.tableOfContents });
                              setLibraryOpen(false);
                              setTeachDocOpen(true);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-500"
                          >
                            Teach
                          </button>
                          <button
                            onClick={async () => {
                              await fetch(`/api/documents/${d.id}?email=${encodeURIComponent(student?.email || '')}`, { method: 'DELETE' });
                              setLibraryDocs((prev) => prev.filter((x) => x.id !== d.id));
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-700 text-slate-200 text-[11px] font-bold hover:bg-red-600"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}      {/* Teach Modal */}
      {teachDocOpen && teachDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-amber-400" />
                Teach: {teachDoc.name}
              </h3>
              <button onClick={() => setTeachDocOpen(false)} className="text-slate-400 hover:text-white text-sm font-bold">X</button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {!teachSection ? (
                <div className="space-y-2">
                  <p className="text-xs text-slate-400">Select a section to teach:</p>
                  {teachSections.map((s, idx) => {
                    const prog = teachProgress[s.title];
                    return (
                      <button
                        key={idx}
                        onClick={() => handleTeachSection(s.title)}
                        className="w-full text-left p-3 rounded-xl bg-slate-800/80 border border-slate-700 hover:border-amber-500/60 transition-colors flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-bold text-white truncate">{s.title}</span>
                        <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded ${prog?.status === 'completed' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}>
                          {prog?.status === 'completed' ? `Done${prog.score !== undefined ? ` (${prog.score}%)` : ''}` : 'Start'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-4">
                  <button onClick={() => { setTeachSection(null); setTeachLesson(''); setTeachQuiz([]); }} className="text-xs text-sky-400 hover:text-sky-300 font-bold">
                    ← Back to sections
                  </button>
                  {teachLoading ? (
                    <p className="text-xs text-slate-400">Generating lesson…</p>
                  ) : (
                    <>
                      <div className="whitespace-pre-wrap text-sm text-slate-100 leading-relaxed">{teachLesson}</div>
                      {teachQuiz.length > 0 && (
                        <div className="space-y-3 pt-3 border-t border-slate-800">
                          <h4 className="text-xs font-bold text-amber-300 uppercase">Quiz</h4>
                          {teachQuiz.map((q, idx) => (
                            <div key={idx} className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
                              <p className="text-xs font-bold text-white mb-1">{idx + 1}. {q.question}</p>
                              <details className="text-[11px] text-slate-400">
                                <summary className="cursor-pointer text-sky-400">Show answer</summary>
                                <p className="mt-1">{q.answer}</p>
                              </details>
                            </div>
                          ))}
                          <button
                            onClick={() => markSectionComplete(teachSection, 100)}
                            className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500"
                          >
                            Mark section complete
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}      {/* Progress Modal */}
      {progressOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Learning Progress
              </h3>
              <button onClick={() => setProgressOpen(false)} className="text-slate-400 hover:text-white text-sm font-bold">X</button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {libraryDocs.length === 0 ? (
                <p className="text-xs text-slate-400">No documents in your library yet.</p>
              ) : (
                libraryDocs.map((d) => {
                  const sections = Array.isArray(d.tableOfContents) ? d.tableOfContents : [];
                  const total = sections.length || 1;
                  const done = allProgress.filter((p) => p.documentId === d.id && p.status === 'completed').length;
                  const pct = Math.round((done / total) * 100);
                  return (
                    <div key={d.id} className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">{d.name}</span>
                        <span className="text-[10px] font-extrabold text-emerald-300">{done}/{total} ({pct}%)</span>
                      </div>
                      <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      {/* Simple mind-map style section list */}
                      <div className="pl-2 space-y-1">
                        {sections.map((s: any, idx: number) => {
                          const prog = allProgress.find((p) => p.documentId === d.id && p.sectionTitle === String(s?.title || s));
                          const status = prog?.status || 'not_started';
                          const color = status === 'completed' ? 'text-emerald-400' : status === 'in_progress' ? 'text-amber-400' : 'text-slate-500';
                          return (
                            <div key={idx} className="flex items-center gap-2 text-[11px]">
                              <span className={`w-2 h-2 rounded-full ${status === 'completed' ? 'bg-emerald-500' : status === 'in_progress' ? 'bg-amber-500' : 'bg-slate-600'}`} />
                              <span className={`truncate ${color}`}>{String(s?.title || s)}</span>
                              {prog?.score !== undefined && <span className="text-[10px] text-slate-500">({prog.score}%)</span>}
                            </div>
                          );
                        })}
                        {sections.length === 0 && (
                          <div className="text-[11px] text-slate-500">No sections detected. Upload with a table of contents for progress tracking.</div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}      {/* Watch History Modal */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Clock3 className="w-4 h-4 text-sky-400" />
                Watch History
              </h3>
              <button onClick={() => setHistoryOpen(false)} className="text-slate-400 hover:text-white text-sm font-bold">X</button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {watchHistory.length === 0 ? (
                <p className="text-xs text-slate-400">No sessions opened yet. Open one and it will appear here.</p>
              ) : (
                watchHistory.map((v, idx) => (
                  <button
                    key={`${v.session_id}-${idx}`}
                    onClick={() => {
                      setLinkedSessionId(v.session_id, v.session_type === 'study' ? 'study' : 'tutoring');
                      setActiveTab(v.session_type === 'study' ? 'study' : 'tutoring');
                      setHistoryOpen(false);
                    }}
                    className="w-full text-left p-3 rounded-xl bg-slate-800/80 border border-slate-700 hover:border-sky-500/60 transition-colors"
                  >
                    <div className="text-xs font-bold text-white truncate">{v.title || v.topic || 'Untitled session'}</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {v.session_type} • {v.subject || '—'} {v.viewed_at ? ` • ${new Date(v.viewed_at).toLocaleString()}` : ''}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>

  );
};
