import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { GraduationCap, UserRound, Link2 } from 'lucide-react';

interface PublicProfile {
  id: string;
  display_name: string;
  referral_code: string | null;
  country: string;
}

export const PublicProfileTab: React.FC = () => {
  const { publicProfileId, setActiveTab, setLinkedSessionId } = useApp();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!publicProfileId) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/public-profile/${encodeURIComponent(publicProfileId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setProfile(data?.profile || null);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [publicProfileId]);

  const shareUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/#/u/${publicProfileId || ''}`
    : '';

  return (
    <div className="max-w-2xl mx-auto metallic-card rounded-2xl border border-slate-700/60 shadow-xl p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl btn-accent flex items-center justify-center">
          <UserRound className="w-6 h-6 text-white" />
        </div>
        <div>
          <h2 className="text-lg font-black text-white">
            {loading ? 'Loading profile…' : profile?.display_name || 'Learner not found'}
          </h2>
          <p className="text-[11px] text-slate-400 uppercase font-bold tracking-wide">
            MyTutorZA learner • {profile?.country || '—'}
          </p>
        </div>
      </div>

      {profile?.referral_code && (
        <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
          <p className="text-[11px] font-bold text-slate-400 uppercase mb-1">Referral code</p>
          <p className="text-sm font-black text-sky-300">{profile.referral_code}</p>
        </div>
      )}

      <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-2">
        <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
        <span className="text-[11px] text-slate-300 truncate">{shareUrl}</span>
        <button
          onClick={() => navigator.clipboard?.writeText(shareUrl)}
          className="ml-auto text-[11px] font-bold text-sky-300 hover:text-sky-200 shrink-0"
        >
          Copy
        </button>
      </div>

      <button
        onClick={() => {
          setLinkedSessionId(null, 'tutoring');
          setActiveTab('tutoring');
        }}
        className="w-full btn-accent py-3 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-2"
      >
        <GraduationCap className="w-4 h-4" />
        Start a tutoring session
      </button>
    </div>
  );
};
