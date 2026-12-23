/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { GraduationCap } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { regionalCopy } from './services/l10n';
import { Navbar } from './components/Navbar';
import { SubjectHeader } from './components/SubjectHeader';
import { TutoringAgentTab } from './components/TutoringAgentTab';
import { StudyAgentTab } from './components/StudyAgentTab';
import { StudyRoadmapTab } from './components/StudyRoadmapTab';
import { ExamAgentTab } from './components/ExamAgentTab';
import { FormulaSheetsTab } from './components/FormulaSheetsTab';
import { PublicProfileTab } from './components/PublicProfileTab';
import { OnboardingModal } from './components/OnboardingModal';
import { SettingsModal } from './components/SettingsModal';
import { TextbookModal } from './components/TextbookModal';
import { ContactModal } from './components/ContactModal';
import { SubscriptionModal } from './components/SubscriptionModal';
import { SubscriptionGate } from './components/SubscriptionGate';
import { PasswordRecovery } from './components/PasswordRecovery';

const AppContent: React.FC = () => {
  const {
    activeTab,
    displayMode,
    hasCompletedOnboarding,
    student,
    isSubscriptionOpen,
    setIsSubscriptionOpen,
    refreshSubscription,
    publicProfileId,
  } = useApp();
  const copy = regionalCopy(student?.country, student?.nation, student?.state);

  // Stale-app watchdog: Poll /api/version every minute; if a newer build id
  // shows up, surface a sticky "reload to apply" banner (signed-in users
  // always see the latest app on reload).
  const [updateReady, setUpdateReady] = React.useState(false);
  React.useEffect(() => {
    let initialBuildId: string | null = null;
    const check = async () => {
      try {
        const r = await fetch('/api/version', { cache: 'no-store' });
        if (!r.ok) return;
        const j = await r.json();
        const id = j?.buildId;
        if (!id || id === 'dev') return;
        if (initialBuildId === null) {
          initialBuildId = id;
          return;
        }
        if (id !== initialBuildId) setUpdateReady(true);
      } catch {
        // Swallow poll failures — the next tick tries again.
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Tracked landing links land as /?ref=<slug>&utm_... Stash the attribution
  // (survives the whole sign-up/onboarding journey) and strip the params so
  // refreshes/shares don't carry them. Credited server-side at onboarding.
  React.useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = String(params.get('ref') || '').trim().toLowerCase();
      if (!ref || !/^[a-z0-9][a-z0-9-]{2,50}$/.test(ref)) return;
      localStorage.setItem(
        'mytutorza_ref',
        JSON.stringify({ ref, ts: Date.now() }),
      );
      params.delete('ref');
      for (const key of [...params.keys()]) {
        if (key.startsWith('utm_')) params.delete(key);
      }
      const qs = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
    } catch {
      // Attribution is best-effort; never block app boot.
    }
  }, []);

  // PayPal appends ?paypal=success&subscription_id=... on return. Confirm the
  // subscription server-side so access is granted even if a webhook is delayed.
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paypal = params.get('paypal');
    if (!paypal) return;

    const subscriptionId =
      params.get('subscription_id') || params.get('subscriptionId') || params.get('ba_token');
    const email = student?.email;

    const cleanUrl = () => {
      params.delete('paypal');
      params.delete('subscription_id');
      params.delete('subscriptionId');
      params.delete('ba_token');
      const qs = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    };

    if (paypal === 'success' && subscriptionId && email) {
      void fetch('/api/billing/paypal/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscriptionId, email }),
      })
        .then((r) => r.json())
        .catch(() => null)
        .finally(() => {
          void refreshSubscription();
          cleanUrl();
        });
    } else {
      cleanUrl();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student?.email]);

  // Any agent that receives a 402 can ask the shell to open the paywall.
  React.useEffect(() => {
    const openSubscription = () => setIsSubscriptionOpen(true);
    window.addEventListener('mytutorza:open-subscription', openSubscription);
    return () => window.removeEventListener('mytutorza:open-subscription', openSubscription);
  }, [setIsSubscriptionOpen]);

  const isLight = displayMode === 'light';
  const isSilver = displayMode === 'normal';

  // A brand-new visitor never sees the workspace (or any demo learner).
  // They get a proper landing + the account/onboarding gate.
  if (!hasCompletedOnboarding) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 font-sans">
        <header className="border-b border-slate-800/80">
          <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-6 h-6 text-sky-400" />
              <span className="text-lg font-black tracking-tight">MyTutorZA</span>
            </div>
            <button
              onClick={() => setIsSubscriptionOpen(true)}
              className="px-4 py-2 rounded-xl text-sm font-black btn-accent shadow-lg hover:scale-105"
            >
              Get access — subscribe
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="max-w-2xl text-center">
            <h1 className="text-3xl sm:text-4xl font-black leading-tight">
              A tutor that calibrates to <span className="text-sky-400">how you think</span>.
            </h1>
            <p className="text-sm text-slate-400 mt-3 leading-relaxed">
              Create your account, tell us your grade, subjects and state, then answer
              a few quick “This vs. That” questions about how you learn best. Your Tutoring, Study and Exam help then adapts to you
              in your own grade and curriculum.
            </p>

            <ul className="mt-6 grid sm:grid-cols-3 gap-3 text-left">
              <li className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs font-extrabold text-sky-300">Socratic Tutoring</p>
                <p className="text-[11px] text-slate-400 mt-1">Guided discovery with clear final answers.</p>
              </li>
              <li className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs font-extrabold text-emerald-300">Study &amp; Exam Agents</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Study closes gaps and builds recall; Exam simulates the paper.
                </p>
              </li>
              <li className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4">
                <p className="text-xs font-extrabold text-amber-300">Made personal for you</p>
                <p className="text-[11px] text-slate-400 mt-1">Lessons shaped around how you learn best.</p>
              </li>
            </ul>

            <p className="text-[11px] text-slate-500 mt-6">
              Sign up below to begin — it takes about 3 minutes.
            </p>
          </div>
        </main>

        <OnboardingModal />
        <PasswordRecovery />
        <SubscriptionModal open={isSubscriptionOpen} onClose={() => setIsSubscriptionOpen(false)} />
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen transition-colors duration-200 font-sans flex flex-col ${
        isLight
          ? 'bg-white text-slate-900'
          : isSilver
          ? 'bg-slate-200 text-slate-900'
          : 'bg-slate-950 text-slate-100'
      }`}
    >
      {/* Fresh-version banner — hidden in the initial onboarding gate */}
      {updateReady && (
        <div className="sticky top-0 z-50 w-full bg-sky-600 text-white text-center text-xs font-bold px-4 py-2 flex items-center justify-center gap-2 shadow-lg">
          <span>A new version of MyTutorZA is ready.</span>
          <button
            onClick={() => window.location.reload()}
            className="underline underline-offset-2 font-extrabold hover:text-sky-100"
          >
            Reload to apply
          </button>
        </div>
      )}

      {/* Top Navigation */}
      <Navbar />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Subject Header & 4 Tabs (Tutoring, Study, Exam, Formulas) */}
        <SubjectHeader />

        {/* Tab Views */}
        <div className="mt-6">
          {publicProfileId && <PublicProfileTab />}
          {!publicProfileId && activeTab === 'tutoring' && (
            <SubscriptionGate>
              <TutoringAgentTab />
            </SubscriptionGate>
          )}
          {!publicProfileId && activeTab === 'study' && (
            <SubscriptionGate>
              <StudyAgentTab />
            </SubscriptionGate>
          )}
          {!publicProfileId && activeTab === 'roadmap' && (
            <SubscriptionGate>
              <StudyRoadmapTab />
            </SubscriptionGate>
          )}
          {!publicProfileId && activeTab === 'exam' && (
            <SubscriptionGate agent="exam">
              <ExamAgentTab />
            </SubscriptionGate>
          )}
          {!publicProfileId && activeTab === 'formulas' && <FormulaSheetsTab />}
        </div>
      </main>

      {/* Footer */}
      <footer
        className={`border-t py-6 text-center text-xs transition-colors ${
          isLight
            ? 'bg-white border-slate-200 text-slate-500'
            : isSilver
            ? 'bg-slate-900/90 border-slate-800 text-slate-400'
            : 'bg-slate-950/90 border-slate-800/80 text-slate-500'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>
            <strong>MyTutorZA</strong> • {copy.footerLine1}
          </p>
          <p className="text-[11px]">{copy.footerLine2}</p>
        </div>
        <div className="max-w-7xl mx-auto px-4 mt-3 flex items-center justify-center gap-4 text-[11px]">
          <a href="/terms" className="underline-offset-2 hover:underline">Terms of Service</a>
          <a href="/privacy" className="underline-offset-2 hover:underline">Privacy Policy</a>
          <a href="/refunds" className="underline-offset-2 hover:underline">Refund Policy</a>
        </div>
      </footer>

      {/* Modals */}
      <OnboardingModal />
      <PasswordRecovery />
      <SettingsModal />
      <TextbookModal />
      <ContactModal />
      <SubscriptionModal open={isSubscriptionOpen} onClose={() => setIsSubscriptionOpen(false)} />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
