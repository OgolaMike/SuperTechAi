import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Circle, GraduationCap, MessageCircle, Send, Sparkles } from 'lucide-react';
import lessons from '../../scripts/academy_video_worker/lessons.json';
import { academyVideoStreamUrl, askIndependentPersonalAI, fetchAcademyVideos, publishAcademyVideo, uploadAcademyVideo, fetchAcademyLessons, fetchAcademyDiscussions, postAcademyDiscussion, generateAcademyLesson, publishAcademyLesson, fetchAcademyProgress, saveAcademyProgress, getMembershipAccess, type AcademyLesson, type AcademyDiscussion, type AcademyVideo } from '@/lib/independentApi';

type Lesson = AcademyLesson;
const bundledLessons = lessons as Lesson[];
const PROGRESS_KEY = 'supertech-appwrite-academy-progress';

export function IndependentAcademy() {
  const [curriculum, setCurriculum] = useState<Lesson[]>(bundledLessons);
  const [selectedId, setSelectedId] = useState(bundledLessons[0]?.id ?? '');
  const [cloudStatus, setCloudStatus] = useState('loading');
  const [isAdmin, setIsAdmin] = useState(false);
  const [discussions, setDiscussions] = useState<AcademyDiscussion[]>([]);
  const [videos, setVideos] = useState<AcademyVideo[]>([]);
  const [videoPlaybackUrls, setVideoPlaybackUrls] = useState<Record<string, string>>({});
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoTitle, setVideoTitle] = useState('');
  const [videoDescription, setVideoDescription] = useState('');
  const [videoBusy, setVideoBusy] = useState(false);
  const [discussionDraft, setDiscussionDraft] = useState('');
  const [lessonTopic, setLessonTopic] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [completed, setCompleted] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '[]');
      return Array.isArray(saved) ? saved.filter((value): value is string => typeof value === 'string') : [];
    } catch { return []; }
  });
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = useMemo(() => curriculum.find((lesson) => lesson.id === selectedId) ?? curriculum[0], [curriculum, selectedId]);
  useEffect(() => { let active = true; Promise.all([fetchAcademyLessons(), getMembershipAccess(), fetchAcademyProgress(), fetchAcademyVideos(true).catch(() => ({ videos: [] as AcademyVideo[] }))]).then(([result, access, progress, videoResult]) => { if (!active) return; if (result.lessons.length) { setCurriculum(result.lessons); setSelectedId(result.lessons[0].id); } setIsAdmin(access.isAdmin); setVideos(videoResult.videos); setCompleted(current => [...new Set([...current, ...progress.completedIds])]); setCloudStatus('connected'); }).catch(() => { if (active) setCloudStatus('offline'); }); return () => { active = false; }; }, []);
  useEffect(() => { if (!selected) return; let active = true; fetchAcademyDiscussions(selected.id).then(result => { if (active) setDiscussions(result.discussions); }).catch(() => { if (active) setDiscussions([]); }); return () => { active = false; }; }, [selected?.id]);
  useEffect(() => { let active = true; Promise.all(videos.filter(video => video.status === 'published').map(async video => [video.id, await academyVideoStreamUrl(video.streamUrl)] as const)).then(entries => { if (active) setVideoPlaybackUrls(Object.fromEntries(entries)); }).catch(() => { if (active) setVideoPlaybackUrls({}); }); return () => { active = false; }; }, [videos]);
  const submitDiscussion = async (event: React.FormEvent) => { event.preventDefault(); if (!selected || discussionDraft.trim().length < 2) return; try { const result = await postAcademyDiscussion(selected.id, discussionDraft.trim()); setDiscussions(current => [...current, result.discussion]); setDiscussionDraft(''); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Discussion could not be posted.'); } };
  const createLesson = async (event: React.FormEvent) => { event.preventDefault(); if (lessonTopic.trim().length < 3 || publishing) return; setPublishing(true); setError(''); try { const result = await generateAcademyLesson(lessonTopic.trim()); setCurriculum(current => [result.lesson, ...current]); setSelectedId(result.lesson.id); setLessonTopic(''); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Lesson generation failed.'); } finally { setPublishing(false); } };
  const publishLesson = async () => { if (!selected || !isAdmin) return; setPublishing(true); setError(''); try { const result = await publishAcademyLesson(selected.id); setCurriculum(current => current.map(item => item.id === selected.id ? result.lesson : item)); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Lesson publishing failed.'); } finally { setPublishing(false); } };
  const submitVideo = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !videoFile || !videoTitle.trim() || videoBusy) return;
    setVideoBusy(true); setError('');
    try { const result = await uploadAcademyVideo({ lessonId: selected.id, title: videoTitle.trim(), description: videoDescription.trim(), category: selected.category || 'Trading education', file: videoFile }); setVideos(current => [result.video, ...current]); setVideoFile(null); setVideoTitle(''); setVideoDescription(''); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Video upload failed.'); }
    finally { setVideoBusy(false); }
  };
  const publishVideo = async (videoId: string) => {
    setVideoBusy(true); setError('');
    try { const result = await publishAcademyVideo(videoId); setVideos(current => current.map(video => video.id === videoId ? result.video : video)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Video publishing failed.'); }
    finally { setVideoBusy(false); }
  };
  const toggleComplete = (id: string) => {
    const next = completed.includes(id) ? completed.filter((item) => item !== id) : [...completed, id];
    setCompleted(next);
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    if (cloudStatus === 'connected') saveAcademyProgress(next).catch(() => setCloudStatus('offline'));
  };
  const askTutor = async (event: React.FormEvent) => {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt || busy) return;
    setBusy(true);
    setError('');
    setAnswer('');
    try {
      const result = await askIndependentPersonalAI({
        question: `Act as my SuperTech AI Academy tutor. Current lesson: ${selected?.title ?? 'General trading education'}. Lesson objective: ${selected?.objective ?? 'Build sound trading knowledge'}. Lesson content: ${selected?.steps?.join(' ') ?? ''}. Explain clearly for a beginner, use practical examples, and do not invent platform capabilities. My question: ${prompt}`,
        goal: 'Learn trading and use SuperTech AI safely through the Academy',
        assets: [], signalsCount: 0, signalContext: [], history: [],
      });
      setAnswer(result.answer);
      setQuestion('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The Academy tutor is temporarily unavailable.');
    } finally { setBusy(false); }
  };

  return (
    <main className="mt-7 space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/[0.14] via-surface/[0.04] to-surface/[0.015] p-5 sm:p-7">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10"><GraduationCap className="h-6 w-6 text-accent"/></div>
          <div><p className="text-[10px] font-bold uppercase tracking-[.22em] text-accent">Learn • practise • grow</p><h1 className="mt-1 text-2xl font-bold text-ink sm:text-3xl">SuperTech AI Academy</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-2">Practical lessons that take you from platform basics to trading knowledge, with an AI tutor available when you need clarification.</p></div>
          <p className="mt-2 text-[11px] text-ink-3">{cloudStatus === 'connected' ? 'Connected to Appwrite Academy' : cloudStatus === 'loading' ? 'Connecting to Academy cloud…' : 'Cloud unavailable — showing bundled lessons'}</p>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <div className="h-2 min-w-40 flex-1 overflow-hidden rounded-full bg-canvas/60"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${curriculum.length ? completed.filter((id) => curriculum.some((lesson) => lesson.id === id)).length / curriculum.length * 100 : 0}%` }}/></div>
          <span className="text-xs font-semibold text-ink-2">{completed.filter((id) => curriculum.some((lesson) => lesson.id === id)).length} / {curriculum.length} lessons completed</span>
        </div>
      </section>

      {isAdmin && <section className="rounded-2xl border border-accent/20 bg-accent/[.04] p-4 sm:p-5">
        <h2 className="font-semibold text-ink">Academy publishing studio</h2>
        <p className="mt-1 text-sm text-ink-2">Generate a lesson draft with AI, review it, then publish it for members.</p>
        <form onSubmit={createLesson} className="mt-3 flex flex-wrap gap-2">
          <input value={lessonTopic} onChange={event => setLessonTopic(event.target.value)} maxLength={180} placeholder="Lesson topic, e.g. Risk management basics" className="min-w-0 flex-1 rounded-xl border border-line/15 bg-canvas/60 px-3 py-2.5 text-sm text-ink"/>
          <button disabled={publishing || lessonTopic.trim().length < 3} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-canvas disabled:opacity-40">{publishing ? "Working…" : "Generate draft"}</button>
        </form>
        {selected?.status === "draft" && <button type="button" onClick={publishLesson} disabled={publishing} className="mt-3 rounded-xl border border-accent/25 px-4 py-2 text-sm font-semibold text-accent disabled:opacity-40">Publish selected lesson</button>}
      </section>}
      <section className="grid gap-4 lg:grid-cols-[.85fr_1.15fr]">
        <aside className="rounded-2xl border border-line/15 bg-surface/[0.035] p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-ink">Your learning path</h2><span className="text-xs text-ink-3">{curriculum.length} lessons</span></div>
          <div className="space-y-1">
            {curriculum.map((lesson, index) => {
              const active = lesson.id === selected?.id;
              const done = completed.includes(lesson.id);
              return <button key={lesson.id} type="button" onClick={() => setSelectedId(lesson.id)} className={`flex w-full items-start gap-3 rounded-xl p-3 text-left transition ${active ? 'border border-accent/25 bg-accent/[.08]' : 'border border-transparent hover:bg-surface/[.06]'}`}>
                {done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent"/> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-ink-3"/>}
                <span className="min-w-0"><span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-3">Lesson {index + 1}</span><span className="mt-0.5 block text-sm font-medium leading-snug text-ink">{lesson.title}</span><span className="mt-1 block text-xs leading-relaxed text-ink-3">{lesson.summary}</span></span>
              </button>;
            })}
          </div>
        </aside>

        {selected && <article className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4 sm:p-6">
          <div className="flex items-center gap-2 text-accent"><BookOpen className="h-4 w-4"/><span className="text-xs font-bold uppercase tracking-[.16em]">Lesson guide</span></div>
          <h2 className="mt-2 text-xl font-bold text-ink">{selected.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">{selected.summary}</p>
          <div className="mt-4 rounded-xl border border-line/10 bg-canvas/40 p-4"><p className="text-xs font-bold uppercase tracking-wider text-ink-3">What you will learn</p><p className="mt-2 text-sm leading-relaxed text-ink">{selected.objective}</p></div>
          <ol className="mt-4 space-y-3">{selected.steps.map((step, index) => <li key={index} className="flex gap-3 text-sm leading-relaxed text-ink-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-bold text-accent">{index + 1}</span><span>{step}</span></li>)}</ol>
          {videos.filter(video => video.lessonId === selected.id && (video.status === "published" || isAdmin)).map(video => <div key={video.id} className="mt-5 rounded-xl border border-line/10 bg-canvas/40 p-4"><div className="mb-3 flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-ink-3">Video lesson</p><h3 className="mt-1 font-semibold text-ink">{video.title}</h3><p className="mt-1 text-xs text-ink-3">{video.description}</p></div>{video.status === "draft" && isAdmin && <button type="button" onClick={() => publishVideo(video.id)} disabled={videoBusy} className="shrink-0 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-canvas disabled:opacity-40">Publish video</button>}</div>{video.status === "published" && <video controls preload="metadata" playsInline className="aspect-video w-full rounded-xl bg-black" referrerPolicy="no-referrer" src={videoPlaybackUrls[video.id] || undefined} />}</div>)}
          {isAdmin && <form onSubmit={submitVideo} className="mt-5 rounded-xl border border-accent/20 bg-accent/[.04] p-4"><p className="text-xs font-bold uppercase tracking-wider text-accent">Admin video upload</p><p className="mt-1 text-xs text-ink-3">Upload an MP4 lesson (up to 100 MB). Members can watch it after you publish it.</p><input value={videoTitle} onChange={event => setVideoTitle(event.target.value)} maxLength={180} placeholder="Video title" className="mt-3 w-full rounded-lg border border-line/15 bg-canvas/60 px-3 py-2.5 text-sm text-ink"/><textarea value={videoDescription} onChange={event => setVideoDescription(event.target.value)} maxLength={700} rows={2} placeholder="Short description (optional)" className="mt-2 w-full rounded-lg border border-line/15 bg-canvas/60 px-3 py-2.5 text-sm text-ink"/><input type="file" accept="video/mp4,.mp4" onChange={event => setVideoFile(event.target.files?.[0] || null)} className="mt-3 block w-full text-xs text-ink-2"/><button type="submit" disabled={!videoFile || !videoTitle.trim() || videoBusy} className="mt-3 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-canvas disabled:opacity-40">{videoBusy ? "Uploading…" : "Upload video draft"}</button></form>}
          <div className="mt-5 rounded-xl border border-line/10 bg-canvas/40 p-4"><p className="text-xs font-bold uppercase tracking-wider text-ink-3">Lesson narration</p><p className="mt-2 text-sm leading-relaxed text-ink-2">{selected.narration}</p></div>
          <button type="button" onClick={() => toggleComplete(selected.id)} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-accent/25 bg-accent/10 px-4 py-2.5 text-sm font-semibold text-accent">{completed.includes(selected.id) ? <CheckCircle2 className="h-4 w-4"/> : <Circle className="h-4 w-4"/>}{completed.includes(selected.id) ? 'Mark as not completed' : 'Mark lesson complete'}</button>
          <div className="mt-6 border-t border-line/10 pt-4">
            <h3 className="font-semibold text-ink">Lesson discussion</h3>
            <p className="mt-1 text-xs text-ink-3">Your posts are private to your account and Academy administrators.</p>
            <div className="mt-3 space-y-2">{discussions.map(item => <div key={item.id} className="rounded-xl bg-canvas/40 p-3"><p className="whitespace-pre-wrap text-sm text-ink-2">{item.message}</p><p className="mt-1 text-[10px] text-ink-3">{new Date(item.createdAt).toLocaleString()}</p></div>)}</div>
            <form onSubmit={submitDiscussion} className="mt-3 flex gap-2"><input value={discussionDraft} onChange={event => setDiscussionDraft(event.target.value)} maxLength={1200} placeholder="Ask a question about this lesson…" className="min-w-0 flex-1 rounded-xl border border-line/15 bg-canvas/60 px-3 py-2.5 text-sm text-ink"/><button type="submit" disabled={discussionDraft.trim().length < 2} className="rounded-xl bg-accent px-3 text-sm font-semibold text-canvas disabled:opacity-40">Post</button></form>
          </div>
        </article>}
      </section>

      <section className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4 sm:p-5">
        <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-accent"/><h2 className="font-semibold text-ink">Ask your Academy AI tutor</h2></div>
        <p className="mt-1 text-sm text-ink-2">Ask about this lesson, request a simpler explanation, or test your understanding. The tutor uses the Appwrite-backed Personal AI service.</p>
        <form onSubmit={askTutor} className="mt-3 flex items-end gap-2"><textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={2} maxLength={800} placeholder="What would you like me to explain?" className="min-w-0 flex-1 resize-y rounded-xl border border-line/15 bg-canvas/60 p-3 text-sm text-ink outline-none focus:border-accent/50"/><button type="submit" disabled={!question.trim() || busy} aria-label="Ask Academy tutor" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-canvas disabled:opacity-40"><Send className="h-4 w-4"/></button></form>
        {busy && <p className="mt-3 animate-pulse text-xs text-ink-3">Your tutor is preparing an explanation…</p>}
        {error && <p role="alert" className="mt-3 text-xs text-amber-400">{error}</p>}
        {answer && <div className="mt-4 rounded-xl border border-accent/15 bg-accent/[.05] p-4"><div className="mb-2 flex items-center gap-2 text-xs font-semibold text-accent"><MessageCircle className="h-4 w-4"/>Academy tutor</div><p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{answer}</p></div>}
      </section>
      <p className="text-xs leading-relaxed text-ink-3">Your lesson progress syncs with Appwrite when the cloud is available. Published lessons and member discussions are served from the Appwrite Academy; hosted video lessons are the next publishing stage.</p>
    </main>
  );
}
