
import { DashboardGallery, DashboardMetric, DashboardRoster } from '../components/DashboardLists';
import { PaginatedItems } from '../components/PaginatedItems';
import { InfoTip } from '../components/InfoTip';
import React, { useState, useEffect, useMemo } from 'react';
import { StorageService } from '../services/storage';
import { getInsightsSummary, InsightSummary } from '../services/insights';
import { FamilyProfile, Drawing, EnglishProgress, DailyLearningPath } from '../types';
import { computeDashboardAnalytics, computeProfileAnalytics, type DashboardAnalytics, type ProfileAnalytics } from '../services/analytics-engine';
import {
  Users, Activity, Star, Coins, MessageSquare,
  ChevronRight, ArrowLeft, BarChart3, Clock,
  TrendingUp, Eye, Sparkles, Heart, LayoutDashboard,
  Palette, Edit2, Key, Save, BookOpen, Languages,
  Flame, CheckCircle2, Trophy, Zap, Target,
  Gamepad2, PenTool, Brain, Crown, Shield,
  ChevronDown, ChevronUp, UserPlus, Copy, GraduationCap,
} from 'lucide-react';
import { getTodayChallenges, isChallengeCompleted, getTodayCompletionCount } from '../services/daily-challenges';

interface TeacherDashboardProps {
  onBack: () => void;
}

// ─── Skill Radar ───

const SkillRadar: React.FC<{ skills: ProfileAnalytics['skills']; size?: number }> = ({ skills, size = 160 }) => {
  const categories = [
    { key: 'math', label: 'Math', icon: '🔢' },
    { key: 'art', label: 'Art', icon: '🎨' },
    { key: 'quiz', label: 'Quiz', icon: '📚' },
    { key: 'reading', label: 'Read', icon: '📖' },
    { key: 'games', label: 'Games', icon: '🎮' },
  ] as const;

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.31;

  const getPoint = (index: number, value: number) => {
    const angle = (Math.PI * 2 * index) / 5 - Math.PI / 2;
    const dist = (value / 100) * r;
    return { x: cx + dist * Math.cos(angle), y: cy + dist * Math.sin(angle) };
  };

  const points = categories.map((c, i) => getPoint(i, skills[c.key]));
  const polygon = points.map(p => `${p.x},${p.y}`).join(' ');
  const rings = [25, 50, 75, 100];

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {rings.map(ring => {
        const pts = categories.map((_, i) => getPoint(i, ring));
        return <polygon key={ring} points={pts.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />;
      })}
      {categories.map((_, i) => {
        const pt = getPoint(i, 100);
        return <line key={i} x1={cx} y1={cy} x2={pt.x} y2={pt.y} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />;
      })}
      <polygon points={polygon} fill="rgb(var(--amber-400) / .17)" stroke="var(--sun)" strokeWidth="2" />
      {points.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="4" fill="var(--sun)" stroke="var(--dark-ground)" strokeWidth="1.5" />
      ))}
      {categories.map((c, i) => {
        const pt = getPoint(i, 125);
        return (
          <text key={c.key} x={pt.x} y={pt.y} textAnchor="middle" dominantBaseline="middle"
            className="fill-slate-400 text-[9px] font-bold uppercase">
            {c.icon} {skills[c.key]}
          </text>
        );
      })}
    </svg>
  );
};

// ─── Reusable Components ───

const ProgressBar: React.FC<{ value: number; max: number; color: string; label?: string }> = ({ value, max, color, label }) => {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div>
      {label && <div className="flex justify-between text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-1">
        <span>{label}</span><span>{value}/{max}</span>
      </div>}
      <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-700 ease-out ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};



const LeaderRow: React.FC<{ rank: number; name: string; avatar: string; score: string | number; highlight?: boolean }> = ({ rank, name, avatar, score, highlight }) => (
  <div className={`flex items-center gap-3 p-3 rounded-xl transition-all ${highlight ? 'bg-indigo-500/10 border border-indigo-500/20' : 'bg-white/[0.03] border border-white/5'}`}>
    <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black ${rank === 1 ? 'bg-amber-500 text-black' : rank === 2 ? 'bg-slate-400 text-black' : rank === 3 ? 'bg-orange-700 text-white' : 'bg-slate-800 text-slate-400'}`}>
      {rank}
    </span>
    <span className="text-2xl">{avatar}</span>
    <span className="flex-1 text-sm font-bold text-white truncate">{name}</span>
    <span className="text-sm font-black text-indigo-300">{score}</span>
  </div>
);

const CategoryBar: React.FC<{ emoji: string; label: string; value: number; color: string }> = ({ emoji, label, value, color }) => (
  <div className="flex items-center gap-3">
    <span className="text-lg w-8 text-center">{emoji}</span>
    <div className="flex-1">
      <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider mb-1">
        <span className="text-slate-400">{label}</span>
        <span className="text-white">{value}%</span>
      </div>
      <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all duration-1000 ease-out`} style={{ width: `${value}%` }} />
      </div>
    </div>
  </div>
);

// ─── Class Heatmap ───

const ClassHeatmap: React.FC<{ profiles: ProfileAnalytics[] }> = ({ profiles }) => {
  const subjects = ['math', 'art', 'quiz', 'reading', 'games'] as const;
  const subjectLabels = { math: '🔢 Math', art: '🎨 Art', quiz: '📚 Quiz', reading: '📖 Read', games: '🎮 Games' };

  if (profiles.length === 0) return null;

  const getColor = (val: number) => {
    if (val >= 70) return 'bg-emerald-500/60';
    if (val >= 40) return 'bg-amber-500/50';
    if (val >= 15) return 'bg-orange-500/40';
    return 'bg-slate-800/80';
  };

  return (
    <PaginatedItems items={profiles} pageSize={8} label="Class skill breakdown">
      {page => (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="text-left text-[10px] text-slate-500 font-black uppercase tracking-wider p-1">Student</th>
                {subjects.map(s => (
                  <th key={s} className="text-center text-[10px] text-slate-500 font-black uppercase tracking-wider p-1">{subjectLabels[s]}</th>
                ))}
                <th className="text-center text-[10px] text-slate-500 font-black uppercase tracking-wider p-1">Avg</th>
              </tr>
            </thead>
            <tbody>
              {page.map(p => {
                const avg = Math.round((p.skills.math + p.skills.art + p.skills.quiz + p.skills.reading + p.skills.games) / 5);
                return (
                  <tr key={p.id} className="border-t border-white/5">
                    <td className="p-1 font-bold text-white">
                      <span className="inline-flex items-center gap-1"><span aria-hidden="true">{p.avatar}</span> {p.name}</span>
                    </td>
                    {subjects.map(s => (
                      <td key={s} className="p-2 text-center">
                        <span className={`inline-block px-1.5 py-1 rounded-md font-black text-white ${getColor(p.skills[s])}`}>
                          {p.skills[s]}
                        </span>
                      </td>
                    ))}
                    <td className="p-2 text-center">
                      <span className={`inline-block px-1.5 py-1 rounded-md font-black text-white ${getColor(avg)}`}>
                        {avg}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </PaginatedItems>
  );
};

// ─── Weakest/Strongest Areas ───

const StrengthWeakness: React.FC<{ profiles: ProfileAnalytics[] }> = ({ profiles }) => {
  if (profiles.length === 0) return null;

  const subjects = ['math', 'art', 'quiz', 'reading', 'games'] as const;
  const emojis = { math: '🔢', art: '🎨', quiz: '📚', reading: '📖', games: '🎮' };

  const avgs = subjects.map(s => ({
    subject: s,
    avg: Math.round(profiles.reduce((sum, p) => sum + p.skills[s], 0) / profiles.length),
  })).sort((a, b) => b.avg - a.avg);

  const strongest = avgs[0];
  const weakest = avgs[avgs.length - 1];

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 text-center">
        <p className="text-3xl mb-1">{emojis[strongest.subject]}</p>
        <p className="text-xs font-black text-emerald-300 uppercase">{strongest.subject}</p>
        <p className="text-lg font-black text-white">{strongest.avg}%</p>
        <p className="text-[9px] text-emerald-400/70 uppercase tracking-wider">Strongest Area</p>
      </div>
      <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-4 text-center">
        <p className="text-3xl mb-1">{emojis[weakest.subject]}</p>
        <p className="text-xs font-black text-rose-300 uppercase">{weakest.subject}</p>
        <p className="text-lg font-black text-white">{weakest.avg}%</p>
        <p className="text-[9px] text-rose-400/70 uppercase tracking-wider">Needs Attention</p>
      </div>
    </div>
  );
};

// ─── Main Component ───

const TeacherDashboard: React.FC<TeacherDashboardProps> = ({ onBack }) => {
  const [profiles, setProfiles] = useState<FamilyProfile[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [englishProgress, setEnglishProgress] = useState<EnglishProgress[]>([]);
  const [dailyPath, setDailyPath] = useState<DailyLearningPath | null>(null);
  const [newComment, setNewComment] = useState('');
  const [usageData, setUsageData] = useState<any>({});
  const [insights, setInsights] = useState<InsightSummary | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [showTech, setShowTech] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentAge, setNewStudentAge] = useState('');
  const [newStudentPass, setNewStudentPass] = useState('');

  // Profile Edit
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPass, setEditPass] = useState('');

  useEffect(() => {
    const p = StorageService.getProfiles();
    setProfiles(p);
    if (p.length > 0 && !selectedChildId) setSelectedChildId(p[0].id);

    const loadData = async () => {
      const d = await StorageService.getDrawings();
      const usage = await StorageService.getFamilyUsage();
      setDrawings(d);
      setUsageData(usage);
    };

    loadData();
  }, []);

  useEffect(() => {
    if (!selectedChildId) return;
    StorageService.getEnglishProgress(selectedChildId)
      .then(setEnglishProgress)
      .catch(error => {
        console.error('Failed to load English progress', error);
        setEnglishProgress([]);
      });
    setDailyPath(StorageService.getDailyLearningPath(selectedChildId));
  }, [selectedChildId]);

  useEffect(() => {
    let cancelled = false;
    const loadInsights = async () => {
      setInsightsLoading(true);
      try {
        const summary = await getInsightsSummary();
        if (!cancelled) setInsights(summary);
      } finally {
        if (!cancelled) setInsightsLoading(false);
      }
    };
    loadInsights();
    return () => { cancelled = true; };
  }, []);

  const dashboard = useMemo<DashboardAnalytics>(
    () => computeDashboardAnalytics(profiles, drawings),
    [profiles, drawings]
  );

  const selectedProfile = profiles.find(p => p.id === selectedChildId);
  const childDrawings = drawings.filter(d => d.author === selectedProfile?.name);
  const childUsage = selectedChildId ? usageData[selectedChildId] || {} : {};
  const latestEnglish = englishProgress[0];
  const englishAverage = englishProgress.length
    ? Math.round(englishProgress.reduce((sum, item) => sum + (item.accuracy || 0), 0) / englishProgress.length)
    : 0;
  const englishWords = Array.from(new Set(englishProgress.flatMap(item => item.wordsPracticed || []))).slice(0, 6);

  const totalArtCount = drawings.length;
  const totalPlayMinutes = Math.round(
    (Object.values(usageData) as any[]).reduce((total: number, childStats: any): number => {
      const childTotal = (Object.values(childStats) as any[]).reduce((sum: number, val: any): number => sum + (Number(val) || 0), 0);
      return total + childTotal;
    }, 0) / 60
  );

  const selectedAnalytics = useMemo<ProfileAnalytics | null>(
    () => selectedProfile ? computeProfileAnalytics(selectedProfile, drawings) : null,
    [selectedProfile, drawings]
  );

  const studentProfiles = dashboard.profiles; // already filtered to non-teacher

  const topViews = useMemo(() => {
    if (!insights) return [];
    return Object.entries(insights.viewMetrics).sort((a, b) => b[1].count - a[1].count).slice(0, 4);
  }, [insights]);

  const formatViewLabel = (v: string) => (v || 'Unknown').replace(/^View\./i, '').replace(/_/g, ' ');

  const handleUpdateProfile = () => {
    if (!selectedProfile || !editName) return;
    const updated = { ...selectedProfile, name: editName };
    if (editPass) {
      if (selectedProfile.role === 'TEACHER') updated.pin = editPass;
      else updated.password = editPass;
    }
    StorageService.updateProfile(updated);
    setProfiles(StorageService.getProfiles());
    setIsEditing(false);
  };

  const handleAddStudent = () => {
    if (!newStudentName || !newStudentPass) return;
    const teacher = profiles.find(p => p.role === 'TEACHER');
    if (!teacher) return;
    StorageService.createChildProfile(newStudentName, parseInt(newStudentAge) || 6, newStudentPass, teacher.classId, teacher.schoolId);
    setProfiles(StorageService.getProfiles());
    setNewStudentName(''); setNewStudentAge(''); setNewStudentPass('');
    setShowAddStudent(false);
  };

  const deleteChild = (id: string) => {
    if (id === 'admin') {
      alert("Cannot delete the Master Hub account.");
      return;
    }
    const profile = profiles.find(p => p.id === id);
    if (profile?.role === 'TEACHER') { alert("Cannot delete the teacher account."); return; }
    if (confirm("Permanently remove this child profile? This cannot be undone.")) {
      const all = StorageService.getProfiles();
      const updated = all.filter(p => p.id !== id);
      StorageService.setCachedProfiles(updated);
      if (selectedChildId === id) setSelectedChildId(null);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {});
  };

  return (
    <div className="adventure-page adventure-dashboard">

      <div className="adventure-page-heading">
        <button type="button" className="adventure-icon" onClick={onBack} aria-label="Back to hub">
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <h1 className="adventure-page-title">Classroom dashboard</h1>
      </div>

      {/* ─── Top KPI Grid ─── */}
      <div className="dashboard-metrics">
        <DashboardMetric icon={<Zap size={22} className="text-teal-300" />} label="Class Total XP" value={dashboard.totalXP.toLocaleString()} subtext={`Avg Level ${dashboard.averageLevel}`} />
        <DashboardMetric icon={<Coins size={22} className="text-amber-300" />} label="Coins Earned" value={dashboard.totalCoins.toLocaleString()} subtext={`${dashboard.totalBadges} badges unlocked`} />
        <DashboardMetric icon={<Users size={22} className="text-emerald-300" />} label="Enrolled Students" value={dashboard.activeMembers} subtext={`Top: Lv.${dashboard.highestLevel}`} />
        <DashboardMetric icon={<Palette size={22} className="text-pink-300" />} label="Class Creations" value={dashboard.totalDrawings} />
      </div>

      {/* ─── Student Roster & Detail ─── */}
      <div className="dashboard-roster-layout grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Sidebar */}
        <div className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between px-2">
            <button onClick={() => setShowAddStudent(!showAddStudent)}
              className="adventure-button">
              <UserPlus size={16} aria-hidden="true" /> Add student
            </button>
          </div>

          {showAddStudent && (
            <div className="bg-slate-900 border border-teal-500/30 rounded-xl p-3 space-y-3 animate-fade-in">
              <h4 className="text-sm font-black text-white">New Student</h4>
              <input value={newStudentName} onChange={e => setNewStudentName(e.target.value)} placeholder="Student Name"
                className="w-full bg-slate-800 rounded-xl p-3 text-white outline-none focus:border-teal-500 border border-slate-700 text-sm" />
              <div className="flex gap-2">
                <input type="number" value={newStudentAge} onChange={e => setNewStudentAge(e.target.value)} placeholder="Age"
                  className="w-1/3 bg-slate-800 rounded-xl p-3 text-white outline-none focus:border-teal-500 border border-slate-700 text-sm" />
                <input value={newStudentPass} onChange={e => setNewStudentPass(e.target.value)} placeholder="Password"
                  className="flex-1 bg-slate-800 rounded-xl p-3 text-white outline-none focus:border-teal-500 border border-slate-700 text-sm" />
              </div>
              <button onClick={handleAddStudent} disabled={!newStudentName || !newStudentPass}
                className="w-full py-3 bg-emerald-600 disabled:opacity-50 hover:bg-emerald-500 text-white rounded-xl font-black text-sm uppercase tracking-widest transition-all">
                Register Student
              </button>
            </div>
          )}

          <DashboardRoster label="Classroom roster" profiles={profiles} selectedId={selectedChildId}
            onSelect={id => { setSelectedChildId(id); setIsEditing(false); }} onRemove={deleteChild} />
        </div>

        {/* Detail Panel */}
        <div className="lg:col-span-8 space-y-3">
          {!selectedProfile || !selectedAnalytics ? (
            <div className="dashboard-panel dashboard-empty-detail">
              Select a student
            </div>
          ) : (
            <div className="space-y-3">

              {/* Profile Header + Skill Radar */}
              <div className="bg-slate-900 p-3 rounded-xl border border-teal-500/20">
                <div className="dashboard-profile-details">
                  <SkillRadar skills={selectedAnalytics.skills} size={126} />
                  <div>
                    <h3 className="text-2xl font-black text-white">{selectedAnalytics.name}</h3>
                    <p className="text-sm text-slate-400 mt-1">
                      {selectedAnalytics.role === 'TEACHER' ? 'Teacher' : `Level ${selectedAnalytics.level} Student`}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      <span className="px-3 py-1 bg-teal-500/20 text-teal-300 rounded-full text-xs font-bold">{selectedAnalytics.xp} XP</span>
                      <span className="px-3 py-1 bg-amber-500/20 text-amber-300 rounded-full text-xs font-bold">{selectedAnalytics.coins} Coins</span>
                      <span className="px-3 py-1 bg-pink-500/20 text-pink-300 rounded-full text-xs font-bold">{selectedAnalytics.badges.length} Badges</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Subject Progress Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Math Card */}
                <div className="bg-slate-900/80 p-3 rounded-xl border border-white/5">
                  <div className="flex items-center gap-2 mb-2">
                    <Brain size={18} className="text-indigo-400" />
                    <h4 className="text-sm font-black text-white uppercase tracking-tight">Mathematics</h4>
                  </div>
                  <div className="space-y-3">
                    <ProgressBar value={selectedAnalytics.math.planetsUnlocked} max={selectedAnalytics.math.planetsTotal || 6} color="bg-indigo-500" label="Planets Unlocked" />
                    <ProgressBar value={selectedAnalytics.math.totalStars} max={selectedAnalytics.math.maxStars || 18} color="bg-amber-500" label="Stars Earned" />
                    <div className="flex gap-2 mt-2">
                      <div className="flex-1 bg-slate-950 p-3 rounded-xl text-center">
                        <p className="text-lg font-black text-indigo-300">{selectedAnalytics.math.mountainStage}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Mt. Stage</p>
                      </div>
                      <div className="flex-1 bg-slate-950 p-3 rounded-xl text-center">
                        <p className="text-lg font-black text-amber-300">{selectedAnalytics.math.summitHighScore}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Summit Best</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quiz Card */}
                <div className="bg-slate-900/80 p-3 rounded-xl border border-white/5">
                  <div className="flex items-center gap-2 mb-2">
                    <BookOpen size={18} className="text-emerald-400" />
                    <h4 className="text-sm font-black text-white uppercase tracking-tight">Bible Quest</h4>
                  </div>
                  <div className="space-y-3">
                    <ProgressBar value={selectedAnalytics.quiz.worldsCompleted} max={selectedAnalytics.quiz.worldsTotal || 5} color="bg-emerald-500" label="Worlds Completed" />
                    <div className="flex gap-2 mt-2">
                      <div className="flex-1 bg-slate-950 p-3 rounded-xl text-center">
                        <p className="text-lg font-black text-emerald-300">{selectedAnalytics.quiz.totalBadges}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Badges</p>
                      </div>
                      <div className="flex-1 bg-slate-950 p-3 rounded-xl text-center">
                        <p className="text-lg font-black text-purple-300">Lv.{selectedAnalytics.quiz.highestWorldLevel}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Highest</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Art Card */}
                <div className="bg-slate-900/80 p-3 rounded-xl border border-white/5">
                  <div className="flex items-center gap-2 mb-2">
                    <PenTool size={18} className="text-pink-400" />
                    <h4 className="text-sm font-black text-white uppercase tracking-tight">Art Studio</h4>
                  </div>
                  <div className="space-y-3">
                    <ProgressBar value={selectedAnalytics.art.promptsCompleted} max={selectedAnalytics.art.promptsTotal} color="bg-pink-500" label="Prompts Completed" />
                    <ProgressBar value={selectedAnalytics.art.missionsCompleted} max={selectedAnalytics.art.missionsTotal} color="bg-rose-500" label="Missions Done" />
                    <div className="flex gap-2 mt-2">
                      <div className="flex-1 bg-slate-950 p-3 rounded-xl text-center">
                        <p className="text-lg font-black text-pink-300">{selectedAnalytics.art.drawingsCount}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Drawings</p>
                      </div>
                      <div className="flex-1 bg-slate-950 p-3 rounded-xl text-center">
                        <p className="text-lg font-black text-rose-300">Tier {selectedAnalytics.art.tier}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Rank</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Games & Words Card */}
                <div className="bg-slate-900/80 p-3 rounded-xl border border-white/5">
                  <div className="flex items-center gap-2 mb-2">
                    <Gamepad2 size={18} className="text-amber-400" />
                    <h4 className="text-sm font-black text-white uppercase tracking-tight">Games & Words</h4>
                  </div>
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      <div className="flex-1 bg-slate-950 p-3 rounded-xl text-center">
                        <p className="text-lg font-black text-amber-300">Lv.{selectedAnalytics.wordQuest.level}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Word Level</p>
                      </div>
                      <div className="flex-1 bg-slate-950 p-3 rounded-xl text-center">
                        <p className="text-lg font-black text-emerald-300">{selectedAnalytics.engagement.dailyChallengeToday ? '✅' : '—'}</p>
                        <p className="text-[9px] text-slate-500 uppercase">Daily Done</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Security Settings */}
              <div className="bg-slate-900 p-3 rounded-xl border border-white/5">
                <div className="flex justify-between items-center mb-2">
                  <h4 className="text-sm font-black text-white uppercase tracking-tight flex items-center gap-2">
                    <Key size={16} className="text-teal-400" /> Security Settings
                  </h4>
                  {!isEditing ? (
                    <button onClick={() => { setIsEditing(true); setEditName(selectedProfile.name); setEditPass(''); }}
                      className="px-4 py-1.5 bg-slate-800 text-white rounded-full font-bold text-[10px] hover:bg-slate-700 uppercase tracking-wider">Edit</button>
                  ) : (
                    <button onClick={() => setIsEditing(false)}
                      className="px-4 py-1.5 bg-rose-900/20 text-rose-400 rounded-full font-bold text-[10px] uppercase tracking-wider">Cancel</button>
                  )}
                </div>
                {isEditing ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1 mb-1 block">Display Name</label>
                        <input value={editName} onChange={e => setEditName(e.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-white outline-none focus:border-teal-500 text-sm" />
                      </div>
                      <div>
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1 mb-1 block">
                          {selectedProfile.role === 'TEACHER' ? 'New PIN' : 'New Password'}
                        </label>
                        <input type={selectedProfile.role === 'TEACHER' ? 'password' : 'text'}
                          maxLength={selectedProfile.role === 'TEACHER' ? 4 : 20}
                          value={editPass} onChange={e => setEditPass(e.target.value)} placeholder="Leave blank to keep"
                          className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-white outline-none focus:border-teal-500 text-sm" />
                      </div>
                    </div>
                    <button onClick={handleUpdateProfile}
                      className="w-full py-3 bg-teal-600 hover:bg-teal-500 rounded-xl text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg">
                      <Save size={16} /> SAVE UPDATES
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-slate-950 p-4 rounded-xl border border-white/5 text-center">
                      <p className="text-[9px] text-slate-500 font-bold uppercase mb-1">Status</p>
                      <p className="text-white font-black text-xs">{selectedProfile.role === 'TEACHER' ? 'TEACHER' : 'STUDENT'}</p>
                    </div>
                    <div className="bg-slate-950 p-4 rounded-xl border border-white/5 text-center">
                      <p className="text-[9px] text-slate-500 font-bold uppercase mb-1">Login</p>
                      <p className="text-white font-black text-xs">{selectedProfile.role === 'TEACHER' ? 'EMAIL/PIN' : 'NAME/PASS'}</p>
                    </div>
                    <div className="bg-slate-950 p-4 rounded-xl border border-white/5 text-center relative group cursor-pointer"
                      onClick={() => copyToClipboard(selectedProfile.classId || selectedProfile.schoolId || '')}>
                      <p className="text-[9px] text-slate-500 font-bold uppercase mb-1">{selectedProfile.role === 'TEACHER' ? 'School ID' : 'Class Code'}</p>
                      <p className="text-white font-black text-[10px] truncate">{selectedProfile.role === 'TEACHER' ? selectedProfile.schoolId : selectedProfile.classId || '—'}</p>
                      <Copy size={10} className="absolute top-2 right-2 text-slate-600 group-hover:text-teal-400 transition-colors" />
                    </div>
                  </div>
                )}
              </div>

              {/* Activity Cards */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <DashboardMetric icon={<Clock className="text-emerald-400" />} label="Session Time" value={`${Math.round(((Object.values(childUsage)).reduce<number>((sum, value) => sum + (Number(value) || 0), 0)) / 60)}m`} />
                <DashboardMetric icon={<TrendingUp className="text-indigo-400" />} label="Preferred Hub" value={Object.keys(childUsage).sort((a, b) => childUsage[b] - childUsage[a])[0] || 'Exploring'} />
                <DashboardMetric icon={<Star className="text-amber-400" />} label="Badges earned" value={selectedAnalytics.badges.length} />
              </div>

              <div className="bg-slate-900/70 border border-white/5 rounded-xl p-3">
                <div className="flex items-center justify-between gap-4 mb-2">
                  <div>
                    <h4 className="text-2xl font-black text-white italic">Reading and vocabulary</h4>
                  </div>
                  <BookOpen className="text-sky-300" size={32} />
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="bg-slate-950 p-4 rounded-xl border border-white/5">
                    <p className="text-[10px] text-slate-500 font-bold uppercase mb-1">Missions</p>
                    <p className="text-3xl text-white font-black">{englishProgress.length}</p>
                  </div>
                  <div className="bg-slate-950 p-4 rounded-xl border border-white/5">
                    <p className="text-[10px] text-slate-500 font-bold uppercase mb-1">Accuracy</p>
                    <p className="text-3xl text-emerald-300 font-black">{englishAverage}%</p>
                  </div>
                  <div className="bg-slate-950 p-4 rounded-xl border border-white/5">
                    <p className="text-[10px] text-slate-500 font-bold uppercase mb-1">Latest</p>
                    <p className="text-sm text-white font-black uppercase">{latestEnglish?.mode || 'Not started'}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {englishWords.length > 0 ? englishWords.map(word => (
                    <span key={word} className="px-3 py-1 bg-sky-500/10 text-sky-200 rounded-full text-xs font-bold border border-sky-400/20 flex items-center gap-1">
                      <Languages size={12} /> {word}
                    </span>
                  )) : (
                    <p className="text-slate-500 text-sm">No completed English missions</p>
                  )}
                </div>
              </div>

              <div className="bg-slate-900/70 border border-white/5 rounded-xl p-3">
                <div className="flex items-center justify-between gap-4 mb-2">
                  <div>
                    <p className="text-[10px] text-indigo-300 font-black uppercase tracking-[0.25em]">Daily Learning Path</p>
                    <h4 className="text-2xl font-black text-white italic">Today’s learning path</h4>
                  </div>
                  <Sparkles className="text-indigo-300" size={32} />
                </div>
                {dailyPath ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs font-black uppercase tracking-widest">
                      <span className="px-3 py-1 bg-indigo-500/10 text-indigo-200 rounded-full border border-indigo-400/20">Focus: {dailyPath.focusSkill}</span>
                      <span className="px-3 py-1 bg-amber-500/10 text-amber-200 rounded-full border border-amber-400/20">{dailyPath.streakDay} day streak</span>
                      <span className="px-3 py-1 bg-emerald-500/10 text-emerald-200 rounded-full border border-emerald-400/20">{dailyPath.tasks.filter(task => task.completed).length}/{dailyPath.tasks.length} done</span>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {dailyPath.tasks.map(task => (
                        <div key={task.id} className="bg-slate-950 p-3 rounded-xl border border-white/5">
                          <p className="text-white font-black text-sm">{task.completed ? '✅ ' : '⬜ '}{task.title}</p>
                          <p className="text-[10px] text-slate-500 font-bold mt-1">{task.skill} • {task.estimatedMinutes} min</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-500 text-sm">No daily path yet</p>
                )}
              </div>

              <DashboardGallery key={selectedProfile.id}
                title={selectedProfile.role === 'TEACHER' ? 'Class creations' : 'Recent creations'} drawings={childDrawings} />

              {/* Quick Logic Handout UI */}
              {/* Student Login Handout */}
              {selectedProfile.role !== 'TEACHER' && (
                <div className="bg-sky-900/20 border border-sky-500/20 rounded-xl p-3 flex flex-col sm:flex-row items-center gap-3">
                  <div className="w-16 h-16 shrink-0 bg-sky-500/10 rounded-full flex items-center justify-center">
                    <MessageSquare size={28} className="text-sky-400" />
                  </div>
                  <div className="flex-1 text-center sm:text-left">
                    <div className="flex items-center gap-2">
                      <h4 className="text-lg font-black text-white">Student login handout</h4>
                      <InfoTip label="student login">Share these details with the student so they can sign in.</InfoTip>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs font-mono select-all p-3 bg-black/40 rounded-xl border border-white/5 items-center">
                      <span className="text-slate-500">Name:</span> <span className="text-sky-300 font-black">{selectedProfile.name}</span>
                      <span className="text-slate-700 px-1">|</span>
                      <span className="text-slate-500">Code:</span> <span className="text-amber-300 font-black">{selectedProfile.classId || '—'}</span>
                      <span className="text-slate-700 px-1">|</span>
                      <span className="text-slate-500">Pass:</span> <span className="text-rose-300 font-black">{selectedProfile.password || '—'}</span>
                    </div>
                  </div>
                </div>
              )}

            </div>
          )}
        </div>
      </div>

      {/* ─── Daily Quests ─── */}
      {(() => {
        const todayChallenges = getTodayChallenges(3);
        const completed = getTodayCompletionCount();
        return (
          <div className="dashboard-panel">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-600/20 rounded-xl"><Flame className="text-amber-400" size={20} /></div>
                <div>
                  <h4 className="text-lg font-black text-white italic tracking-tighter uppercase">Today's Class Quests</h4>
                  <p className="text-[9px] text-amber-400/70 font-black uppercase tracking-widest">{completed}/{todayChallenges.length} completed by students</p>
                </div>
              </div>
              {completed === todayChallenges.length && <CheckCircle2 size={22} className="text-emerald-400" />}
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              {todayChallenges.map(ch => {
                const done = isChallengeCompleted(ch.id);
                return (
                  <div key={ch.id} className={`flex items-center gap-3 p-3 rounded-xl border ${done ? 'bg-emerald-900/20 border-emerald-500/20' : 'bg-slate-900/40 border-white/5'}`}>
                    <span className="text-2xl">{ch.icon}</span>
                    <div className="min-w-0">
                      <p className={`text-xs font-black uppercase tracking-tight ${done ? 'text-emerald-400 line-through' : 'text-white'}`}>{ch.title.en}</p>
                      <p className="text-[10px] text-slate-500 truncate">{ch.description.en}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ─── Class Skill Heatmap & Insights ─── */}
      <div className="grid lg:grid-cols-3 gap-4">
        {/* Heatmap */}
        <div className="min-w-0 lg:col-span-2 bg-slate-900/60 border border-white/5 rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-[10px] text-slate-400 font-black uppercase tracking-[0.3em] flex items-center gap-2">
              <Target size={14} className="text-teal-400" /> Student Performance Heatmap
            </h4>
          </div>
          {studentProfiles.length === 0 ? (
            <p className="text-sm text-slate-500 italic py-6 text-center">Add students to see performance data</p>
          ) : (
            <ClassHeatmap profiles={studentProfiles} />
          )}
        </div>

        {/* Strength/Weakness + Leaderboard */}
        <div className="space-y-4">
          <div className="bg-slate-900/60 border border-white/5 rounded-xl p-3">
            <h4 className="text-[10px] text-slate-400 font-black uppercase tracking-[0.3em] mb-2">Class Focus Areas</h4>
            <StrengthWeakness profiles={studentProfiles} />
          </div>

          <div className="bg-slate-900/60 border border-white/5 rounded-xl p-3">
            <h4 className="text-[10px] text-slate-400 font-black uppercase tracking-[0.3em] mb-2 flex items-center gap-2">
              <Trophy size={14} className="text-amber-400" /> Class Leaderboard
            </h4>
            {dashboard.topByXP.length === 0 ? (
              <p className="text-sm text-slate-500 italic py-4 text-center">No XP yet</p>
            ) : (
              <div className="space-y-2">
                {dashboard.topByXP.slice(0, 5).map((p, i) => (
                  <LeaderRow key={p.name} rank={i + 1} name={p.name} avatar={p.avatar} score={`${p.xp} XP`} highlight={i === 0} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ─── Class Skill Breakdown Bars ─── */}
      <div className="bg-slate-900/60 border border-white/5 rounded-xl p-3">
        <h4 className="text-[10px] text-slate-400 font-black uppercase tracking-[0.3em] mb-2">Class Average Skill Breakdown</h4>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <CategoryBar emoji="🔢" label="Math" value={dashboard.avgSkills.math} color="bg-indigo-500" />
          <CategoryBar emoji="🎨" label="Art" value={dashboard.avgSkills.art} color="bg-pink-500" />
          <CategoryBar emoji="📚" label="Quiz" value={dashboard.avgSkills.quiz} color="bg-emerald-500" />
          <CategoryBar emoji="📖" label="Reading" value={dashboard.avgSkills.reading} color="bg-amber-500" />
          <CategoryBar emoji="🎮" label="Games" value={dashboard.avgSkills.games} color="bg-orange-500" />
        </div>
      </div>

      {/* ─── Technical Insights (Collapsible) ─── */}
      <div className="bg-slate-900/40 border border-white/5 rounded-xl overflow-hidden">
        <button onClick={() => setShowTech(!showTech)}
          className="w-full flex items-center justify-between p-3 hover:bg-white/[0.02] transition-colors">
          <div className="flex items-center gap-3">
            <BarChart3 size={18} className="text-teal-400" />
            <span className="text-xs font-black text-slate-400 uppercase tracking-widest">Technical Telemetry</span>
            {insights && <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full font-bold">LIVE</span>}
          </div>
          {showTech ? <ChevronUp size={16} className="text-slate-500" /> : <ChevronDown size={16} className="text-slate-500" />}
        </button>
        {showTech && (
          <div className="px-3 pb-3 space-y-4 animate-fade-in">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="bg-slate-950/50 border border-white/5 rounded-xl p-4">
                <p className="text-[10px] text-slate-500 font-bold uppercase mb-1">Events Logged</p>
                <p className="text-2xl font-black text-white">{insightsLoading ? '...' : insights?.totalEvents ?? '—'}</p>
              </div>
              <div className="bg-slate-950/50 border border-white/5 rounded-xl p-4">
                <p className="text-[10px] text-slate-500 font-bold uppercase mb-1">Avg Duration</p>
                <p className="text-2xl font-black text-white">{insightsLoading ? '...' : insights?.averageDuration ? `${insights.averageDuration}s` : '—'}</p>
              </div>
              <div className="bg-slate-950/50 border border-white/5 rounded-xl p-4">
                <p className="text-[10px] text-slate-500 font-bold uppercase mb-1">Errors</p>
                <p className="text-2xl font-black text-white">{insightsLoading ? '...' : insights?.failureCount ?? 0}</p>
              </div>
            </div>
            {topViews.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Top Flows</p>
                {topViews.map(([view, meta]) => (
                  <div key={view} className="flex items-center justify-between p-3 bg-white/[0.03] rounded-xl border border-white/5 text-sm">
                    <span className="text-slate-300 font-bold uppercase text-xs tracking-wide">{formatViewLabel(view)}</span>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="text-teal-300 font-bold">{meta.count} visits</span>
                      <span className="text-slate-500">{meta.avgDuration}s</span>
                      {meta.failures > 0 && <span className="text-rose-400">{meta.failures} err</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  );
};

export default TeacherDashboard;
