import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, Camera, CheckCircle2, Clock3, GraduationCap, ImagePlus, MessageCircle, Mic, MonitorUp, Radio, Send, ShieldCheck, Users, Video, X } from "lucide-react";
import { connectRequest, connectRequestBlob } from "@/lib/connectApi";
import { ConnectMessenger } from "@/components/ConnectMessenger";

type LKTrack = { attach(): HTMLMediaElement; detach(): HTMLElement[] };
type LKRoom = {
  remoteParticipants: Map<string, unknown>;
  localParticipant: { publishTrack(track: LKTrack): Promise<void>; publishData(data: Uint8Array, options: { reliable: boolean; topic: string }): Promise<void>; setMicrophoneEnabled(value: boolean): Promise<void>; setCameraEnabled(value: boolean): Promise<void>; setScreenShareEnabled(value: boolean): Promise<void> };
  on(event: string, callback: (...args: unknown[]) => void): void;
  connect(url: string, token: string): Promise<void>;
  disconnect(): Promise<void>;
};
type Post = { id: string; authorName: string; body: string; category: string; createdAt: string; commentsCount: number; attachmentId?: string; attachmentName?: string; attachmentMime?: string; attachmentSize?: number };
type ClassItem = { id: string; title: string; description: string; startsAt: string; durationMinutes: number; hostName: string; status: string; roomName?: string };
type CommentItem = { id: string; authorName: string; body: string; createdAt: string };
type RoomChatMessage = { id: string; author: string; body: string; at: string };

const dateLabel = (value: string) => new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export function SuperTechConnect({ isAdmin }: { isAdmin: boolean }) {
  const [tab, setTab] = useState<"community" | "classes" | "meetings" | "messenger">(() => { const requested = new URLSearchParams(window.location.search).get("connect"); return requested === "messenger" || requested === "meetings" ? requested : "community"; });
  const [posts, setPosts] = useState<Post[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [meetings, setMeetings] = useState<ClassItem[]>([]);
  const seenLiveMeetingIdsRef = useRef<Set<string> | null>(null);
  const [draft, setDraft] = useState("");
  const [postImage, setPostImage] = useState<File | null>(null);
  const [postImagePreview, setPostImagePreview] = useState("");
  const postImageInputRef = useRef<HTMLInputElement | null>(null);
  const [category, setCategory] = useState("Experience");
  const [classTitle, setClassTitle] = useState("");
  const [classDescription, setClassDescription] = useState("");
  const [classDate, setClassDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [activeRoom, setActiveRoom] = useState<{ token: string; serverUrl: string; roomName: string; role: string; title: string; meetingId?: string; kind?:"audio"|"video"; callId?:string } | null>(null);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [p, c, m] = await Promise.all([
        connectRequest<{ posts: Post[] }>("/api/connect/posts"),
        connectRequest<{ classes: ClassItem[] }>("/api/connect/classes"),
        connectRequest<{ meetings: ClassItem[] }>("/api/connect/meetings"),
      ]);
      setPosts(p.posts || []);
      setClasses(c.classes || []);
      const nextMeetings = m.meetings || [];
      const nextLiveIds = new Set(nextMeetings.filter(item => item.status === "live").map(item => item.id));
      if (seenLiveMeetingIdsRef.current) {
        const newlyLive = [...nextLiveIds].filter(id => !seenLiveMeetingIdsRef.current!.has(id));
        if (newlyLive.length) {
          const newMeeting = nextMeetings.find(item => item.id === newlyLive[0]);
          setNotice(newMeeting ? `A community meeting is live: ${newMeeting.title}. Open Meetings to join.` : "A community meeting is now live. Open Meetings to join.");
        }
      }
      seenLiveMeetingIdsRef.current = nextLiveIds;
      setMeetings(nextMeetings);
    } catch (e) { setError(e instanceof Error ? e.message : "Connect could not load."); }
  }, []);
  useEffect(() => { void load(); const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 12000); return () => window.clearInterval(timer); }, [load]);

  const publish = async () => {
    if (draft.trim().length < 3 && !postImage) return;
    setBusy(true); setNotice(""); setError("");
    try {
      if (!draft.trim() && !postImage) throw new Error("Write a message or choose an image to share.");
      if (postImage) {
        const form = new FormData();
        form.append("body", draft.trim());
        form.append("category", category);
        form.append("file", postImage, postImage.name);
        await connectRequest("/api/connect/posts", { method: "POST", body: form });
      } else {
        await connectRequest("/api/connect/posts", { method: "POST", body: JSON.stringify({ body: draft.trim(), category }) });
      }
      setDraft(""); setPostImage(null); setPostImagePreview("");
      setNotice("Your experience has been shared with the community."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not publish your post."); }
    finally { setBusy(false); }
  };

  const publishClass = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      await connectRequest("/api/connect/classes", { method: "POST", body: JSON.stringify({ title: classTitle, description: classDescription, startsAt: new Date(classDate).toISOString(), durationMinutes: 60 }) });
      setClassTitle(""); setClassDescription(""); setClassDate(""); setNotice("Your class is scheduled."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not schedule class."); }
    finally { setBusy(false); }
  };

  const openComments = async (postId: string) => {
    setCommentsFor(postId); setError("");
    try { const r = await connectRequest<{ comments: CommentItem[] }>(`/api/connect/posts/${postId}/comments`); setComments(r.comments || []); }
    catch (e) { setError(e instanceof Error ? e.message : "Comments unavailable."); }
  };
  const sendComment = async () => {
    if (!commentsFor || commentDraft.trim().length < 2) return;
    try {
      await connectRequest(`/api/connect/posts/${commentsFor}/comments`, { method: "POST", body: JSON.stringify({ body: commentDraft.trim() }) });
      setCommentDraft(""); await openComments(commentsFor); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not send comment."); }
  };

  const joinClass = async (item: ClassItem) => {
    setBusy(true); setError("");
    try {
      const r = await connectRequest<{ token: string; serverUrl: string; roomName: string; role: string }>(`/api/connect/classes/${item.id}/join`, { method: "POST", body: JSON.stringify({}) });
      if (!r.serverUrl) throw new Error("Live video is not configured yet. Ask the administrator to finish the LiveKit setup.");
      setActiveRoom({ ...r, title: item.title });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not join this room."); }
    finally { setBusy(false); }
  };

  const joinMeeting = async (item: ClassItem) => {
    setBusy(true); setError("");
    try {
      const r = await connectRequest<{ token: string; serverUrl: string; roomName: string; role: string }>(`/api/connect/meetings/${item.id}/join`, { method: "POST", body: JSON.stringify({}) });
      if (!r.serverUrl) throw new Error("Live video is not configured. Please contact an administrator.");
      setActiveRoom({ ...r, title: item.title, meetingId: item.id });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not join this meeting."); }
    finally { setBusy(false); }
  };

  const startMeeting = async (item: ClassItem) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await connectRequest(`/api/connect/meetings/${item.id}/start`, { method: "POST", body: JSON.stringify({}) });
      await load();
      const refreshed = { ...item, status: "live" };
      setNotice("Meeting is now live. Members can see it and join.");
      await joinMeeting(refreshed);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start this meeting."); }
    finally { setBusy(false); }
  };

  const createMeeting = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      await connectRequest("/api/connect/meetings", { method: "POST", body: JSON.stringify({ title: classTitle, description: classDescription, startsAt: new Date(classDate).toISOString() }) });
      setClassTitle(""); setClassDescription(""); setClassDate(""); setNotice("Meeting scheduled."); await load(); setTab("meetings");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not schedule meeting."); }
    finally { setBusy(false); }
  };

  const createInstantMeeting = async () => {
    if (!classTitle.trim()) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await connectRequest<{ meeting: ClassItem }>("/api/connect/meetings", {
        method: "POST",
        body: JSON.stringify({ title: classTitle, description: classDescription, instant: true }),
      });
      if (!response.meeting?.id || response.meeting.status !== "live") throw new Error("The meeting was created but did not become live. Refresh Meetings and try again.");
      setClassTitle(""); setClassDescription(""); setClassDate("");
      setNotice("Your meeting is live. Members will see it in Meetings and can join.");
      await load();
      setTab("meetings");
      await joinMeeting(response.meeting);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start an instant meeting."); }
    finally { setBusy(false); }
  };

  const sessionItems = tab === "classes" ? classes : meetings;

  if (activeRoom) return <LiveRoom room={activeRoom} onLeave={() => { if(activeRoom.callId) void connectRequest(`/api/connect/messenger/calls/${activeRoom.callId}/end`,{method:"POST",body:JSON.stringify({})}); setActiveRoom(null); }} />;

  return <main className="mx-auto mt-7 max-w-6xl space-y-6">
    <section className="relative overflow-hidden rounded-[2rem] border border-accent/25 bg-[radial-gradient(ellipse_at_85%_15%,rgba(42,155,255,.19),transparent_42%),radial-gradient(ellipse_at_8%_95%,rgba(218,169,65,.13),transparent_45%),linear-gradient(135deg,rgba(11,20,34,.98),rgba(8,13,24,.96))] p-6 shadow-[0_24px_80px_rgba(0,0,0,.28)] sm:p-9">
      <div className="absolute -right-10 -top-20 h-64 w-64 rounded-full border border-accent/15" /><div className="absolute -right-1 -top-11 h-44 w-44 rounded-full border border-sky-400/15" />
      <div className="relative flex flex-col justify-between gap-7 md:flex-row md:items-end">
        <div><div className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.22em] text-accent"><Radio className="h-3.5 w-3.5" /> SuperTech Connect</div>
          <h1 className="max-w-xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">Learn together. <span className="text-accent">Grow together.</span></h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">A place for member experiences, live conversations and expert-led classes—all inside SuperTech AI.</p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[{ value: posts.length, label: "Stories", icon: MessageCircle }, { value: classes.length, label: "Classes", icon: GraduationCap }, { value: "LIVE", label: "Together", icon: Video }].map(({value,label,icon:Icon}) => <div key={label} className="min-w-[82px] rounded-2xl border border-white/10 bg-white/[.045] px-3 py-3 backdrop-blur"><Icon className="mx-auto mb-2 h-4 w-4 text-accent" /><div className="text-lg font-semibold text-white">{value}</div><div className="mt-0.5 text-[10px] text-slate-400">{label}</div></div>)}
        </div>
      </div>
    </section>

    <div className="flex gap-2 overflow-x-auto rounded-2xl border border-line/15 bg-surface/[.025] p-2">
      {([{id:"community",label:"Community",icon:Users},{id:"messenger",label:"Messages",icon:MessageCircle},{id:"classes",label:"Masterclasses",icon:GraduationCap},{id:"meetings",label:"Meetings",icon:Video}] as const).map(({id,label,icon:Icon}) => <button key={id} onClick={() => setTab(id)} className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition ${tab===id?"bg-accent text-slate-950 shadow-[0_5px_24px_rgba(225,177,75,.2)]":"text-ink-2 hover:bg-surface/10"}`}><Icon className="h-4 w-4"/>{label}</button>)}
    </div>

    {notice && <div role="status" className="rounded-xl border border-up/25 bg-up/10 px-4 py-3 text-sm text-up">{notice}</div>}
    {error && <div role="alert" className="rounded-xl border border-down/25 bg-down/10 px-4 py-3 text-sm text-down">{error}</div>}

    {tab === "messenger" && <ConnectMessenger onStartRoom={(room)=>setActiveRoom(room)} />}

    {tab === "community" && <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-4">
        <section className="rounded-2xl border border-accent/25 bg-surface/[.04] p-5 shadow-[0_12px_35px_rgba(0,0,0,.12)]">
          <div className="mb-3 flex items-center gap-2"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent"><Send className="h-4 w-4"/></div><div><h2 className="text-sm font-semibold text-ink">Share your experience</h2><p className="text-xs text-ink-3">A lesson, a question, a milestone or a story.</p></div></div>
          <textarea value={draft} onChange={e=>setDraft(e.target.value)} maxLength={2400} rows={4} placeholder="What have you learned, experienced or discovered?" className="w-full resize-y rounded-xl border border-line/20 bg-canvas/60 p-3 text-sm text-ink outline-none transition focus:border-accent/50 focus:ring-2 focus:ring-accent/10"/>
          <input ref={postImageInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" onChange={e=>{const file=e.currentTarget.files?.[0]||null;e.currentTarget.value="";if(!file)return;if(file.size>10*1024*1024){setError("Choose an image smaller than 10 MB.");return;}if(!["image/jpeg","image/png","image/webp","image/gif","image/avif"].includes(file.type)){setError("Choose a JPG, PNG, WEBP, GIF or AVIF image.");return;}setError("");setPostImage(file);setPostImagePreview(URL.createObjectURL(file));}}/>
          {postImagePreview&&<div className="relative mt-3 inline-block"><img src={postImagePreview} alt="Image ready to share" className="max-h-56 max-w-full rounded-xl object-contain"/><button type="button" onClick={()=>{URL.revokeObjectURL(postImagePreview);setPostImage(null);setPostImagePreview("");}} className="absolute -right-2 -top-2 rounded-full bg-down px-2 py-1 text-xs font-bold text-white" aria-label="Remove selected image">×</button></div>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><button type="button" onClick={()=>postImageInputRef.current?.click()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-line/20 px-3 py-2 text-xs font-semibold text-ink-2 hover:border-accent/40 hover:text-accent disabled:opacity-40"><ImagePlus className="h-4 w-4"/> Add image</button><span className="max-w-[130px] truncate text-[10px] text-ink-3">{postImage?.name||"Optional photo"}</span></div><select value={category} onChange={e=>setCategory(e.target.value)} className="rounded-lg border border-line/20 bg-canvas px-3 py-2 text-xs text-ink"><option>Experience</option><option>Question</option><option>Lesson</option><option>Milestone</option></select><button disabled={busy||(!draft.trim()&&!postImage)} onClick={()=>void publish()} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-40"><Send className="h-3.5 w-3.5"/>Share with members</button></div>
        </section>
        {posts.length===0 ? <Empty title="Your community starts here" text="Share the first experience, ask a thoughtful question or celebrate a learning milestone."/> : posts.map(post=><article key={post.id} className="rounded-2xl border border-line/15 bg-surface/[.035] p-5 transition hover:border-accent/25">
          <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-sm font-bold text-accent">{post.authorName.slice(0,1).toUpperCase()}</div><div><div className="text-sm font-semibold text-ink">{post.authorName}</div><div className="mt-0.5 text-[11px] text-ink-3">{dateLabel(post.createdAt)}</div></div></div><span className="rounded-full border border-accent/20 bg-accent/[.07] px-2.5 py-1 text-[10px] font-semibold text-accent">{post.category}</span></div>
          <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-ink-2">{post.body}</p>{post.attachmentId&&post.attachmentMime?.startsWith("image/")&&<CommunityPostImage post={post}/>}
          <button onClick={()=>void openComments(post.id)} className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-accent hover:underline"><MessageCircle className="h-4 w-4"/> {post.commentsCount} comments · Join conversation</button>
          {commentsFor===post.id && <div className="mt-4 space-y-3 rounded-xl border border-line/15 bg-canvas/50 p-3">{comments.map(comment=><div key={comment.id} className="text-xs"><span className="font-semibold text-ink">{comment.authorName}</span><p className="mt-1 text-ink-2">{comment.body}</p></div>)}<div className="flex gap-2"><input value={commentDraft} onChange={e=>setCommentDraft(e.target.value)} placeholder="Write a reply..." className="min-w-0 flex-1 rounded-lg border border-line/20 bg-surface/10 px-3 py-2 text-xs text-ink"/><button onClick={()=>void sendComment()} className="rounded-lg bg-accent px-3 text-slate-950"><Send className="h-4 w-4"/></button></div></div>}
        </article>)}
      </div>
      <aside className="space-y-4"><div className="rounded-2xl border border-line/15 bg-surface/[.035] p-5"><h3 className="text-sm font-semibold text-ink">Our community values</h3><ul className="mt-3 space-y-3 text-xs leading-5 text-ink-2">{["Share honestly—wins and setbacks both teach.","Respect different experiences and perspectives.","Protect personal and account information.","Teach what you know; stay curious about what you don't."].map(x=><li key={x} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"/>{x}</li>)}</ul></div><div className="rounded-2xl border border-accent/20 bg-accent/[.045] p-5"><ShieldCheck className="h-5 w-5 text-accent"/><h3 className="mt-2 text-sm font-semibold text-ink">Member-first space</h3><p className="mt-1 text-xs leading-5 text-ink-3">Posts are tied to your signed-in account and stored through SuperTech's Appwrite service.</p></div></aside>
    </div>}

    {tab !== "community" && <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-3">{sessionItems.length===0?<Empty title={tab==="classes"?"No classes scheduled yet":"No meetings scheduled yet"} text={tab==="classes"?"New live classes and learning sessions will appear here when they are scheduled.":"Official community meetings will appear here when an administrator schedules them. This page refreshes automatically."}/>:sessionItems.map(item=><article key={item.id} className={`flex flex-col justify-between gap-4 rounded-2xl border ${tab==="meetings"&&item.status==="live"?"border-up/40 bg-up/[.045]":"border-line/15 bg-surface/[.035]"} p-5 sm:flex-row sm:items-center`}><div className="min-w-0"><div className="mb-2 flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-accent"><CalendarDays className="h-3.5 w-3.5"/>{tab==="meetings"?(item.status==="live"?"LIVE NOW":"Community meeting"):"Live learning"}{tab==="meetings"&&item.status==="live"&&<span className="rounded-full bg-up/15 px-2 py-1 text-up">Members can join</span>}</div><h3 className="text-base font-semibold text-ink">{item.title}</h3><p className="mt-1 text-xs leading-5 text-ink-3">{item.description}</p><div className="mt-3 flex flex-wrap gap-3 text-[11px] text-ink-3"><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5"/>{dateLabel(item.startsAt)}</span><span>{item.durationMinutes} min</span><span>With {item.hostName}</span></div></div>{tab==="classes"?<button disabled={busy} onClick={()=>void joinClass(item)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-accent/35 bg-accent/10 px-4 py-3 text-xs font-bold text-accent hover:bg-accent/15 disabled:opacity-40"><Video className="h-4 w-4"/>Join classroom</button>:item.status==="live"?<button disabled={busy} onClick={()=>void joinMeeting(item)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-up px-4 py-3 text-xs font-bold text-white hover:brightness-110 disabled:opacity-40"><Video className="h-4 w-4"/>Join live meeting</button>:isAdmin?<button disabled={busy} onClick={()=>void startMeeting(item)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-accent/35 bg-accent/10 px-4 py-3 text-xs font-bold text-accent hover:bg-accent/15 disabled:opacity-40"><Radio className="h-4 w-4"/>Start meeting now</button>:<span className="inline-flex items-center gap-2 rounded-xl border border-line/15 px-4 py-3 text-xs text-ink-3"><Clock3 className="h-4 w-4"/>Waiting for host</span>}</article>)}</div>
      <aside className="rounded-2xl border border-accent/20 bg-surface/[.035] p-5">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent"><GraduationCap className="h-5 w-5"/></div><h2 className="text-base font-semibold text-ink">{tab==="classes"?"Create a masterclass":"Schedule a community meeting"}</h2><p className="mt-1 text-xs leading-5 text-ink-3">{isAdmin?"Plan a session for members. The live room is protected by member authentication.":"Explore upcoming sessions. Administrators can schedule official classes and meetings."}</p>
        {isAdmin && <div className="mt-4 space-y-3"><input value={classTitle} onChange={e=>setClassTitle(e.target.value)} placeholder="Session title" className="w-full rounded-xl border border-line/20 bg-canvas px-3 py-3 text-sm text-ink"/><textarea value={classDescription} onChange={e=>setClassDescription(e.target.value)} placeholder="What will members learn?" rows={3} className="w-full rounded-xl border border-line/20 bg-canvas px-3 py-3 text-sm text-ink"/><label className="block text-[11px] text-ink-3">Start date and time<input type="datetime-local" value={classDate} onChange={e=>setClassDate(e.target.value)} className="mt-1.5 w-full rounded-xl border border-line/20 bg-canvas px-3 py-3 text-sm text-ink"/></label>{tab==="meetings"&&<button disabled={busy||!classTitle.trim()} onClick={()=>void createInstantMeeting()} className="w-full rounded-xl border border-up/35 bg-up/10 px-4 py-3 text-xs font-bold text-up hover:bg-up/15 disabled:opacity-40"><Radio className="mr-2 inline h-4 w-4"/>Start meeting now</button>}<button disabled={busy||!classTitle.trim()||(tab==="classes"||tab==="meetings")&&!classDate} onClick={()=>void (tab==="classes"?publishClass():createMeeting())} className="w-full rounded-xl bg-accent px-4 py-3 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-40">{tab==="classes"?"Schedule masterclass":"Schedule meeting"}</button></div>}
      </aside>
    </div>}
  </main>;
}

function Empty({title,text}:{title:string;text:string}) { return <div className="rounded-2xl border border-dashed border-line/25 bg-surface/[.02] px-6 py-12 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/20 bg-accent/[.06] text-accent"><Users className="h-5 w-5"/></div><h3 className="mt-4 text-sm font-semibold text-ink">{title}</h3><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-ink-3">{text}</p></div>; }

function LiveRoom({room,onLeave}:{room:{token:string;serverUrl:string;roomName:string;role:string;title:string;meetingId?:string;kind?:"audio"|"video";callId?:string};onLeave:()=>void}) {
  const [status,setStatus]=useState("Connecting securely…");
  const [camera,setCamera]=useState(room.kind!=="audio");
  const [mic,setMic]=useState(true);
  const [sharing,setSharing]=useState(false);
  const [participants,setParticipants]=useState(1);
  const [chat,setChat]=useState<RoomChatMessage[]>([]);
  const [chatDraft,setChatDraft]=useState("");
  const roomRef=useRef<LKRoom|null>(null);
  const localRef=useRef<HTMLDivElement>(null);
  const remoteRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const onNativeShare=(event:Event)=>{
      const detail=(event as CustomEvent<{active?:boolean;message?:string}>).detail||{};
      setSharing(Boolean(detail.active));
      if(detail.message)setStatus(detail.message);
    };
    window.addEventListener("supertech-native-screen-share",onNativeShare);
    return()=>window.removeEventListener("supertech-native-screen-share",onNativeShare);
  },[]);
  useEffect(()=>{
    let mounted=true;
    const livekitModuleUrl = "https://esm.sh/livekit-client@2.20.1";
    void import(/* @vite-ignore */ livekitModuleUrl).then(async(moduleValue)=>{
      const { Room, RoomEvent, createLocalTracks } = moduleValue as unknown as { Room: new (options: Record<string, unknown>) => LKRoom; RoomEvent: Record<string, string>; createLocalTracks: (options: { audio: boolean; video: boolean }) => Promise<LKTrack[]> };
      if(!mounted)return;
      const lk=new Room({adaptiveStream:true,dynacast:true});
      roomRef.current=lk;
      lk.on(RoomEvent.ConnectionStateChanged,state=>mounted&&setStatus(state==="connected"?"Connected · Live session":String(state)));
      lk.on(RoomEvent.ParticipantConnected,()=>mounted&&setParticipants(lk.remoteParticipants.size+1));
      lk.on(RoomEvent.ParticipantDisconnected,()=>mounted&&setParticipants(lk.remoteParticipants.size+1));
      lk.on(RoomEvent.TrackSubscribed,(value)=>{if(!mounted)return;const track=value as LKTrack;const el=track.attach();el.className="h-full w-full rounded-xl object-cover";remoteRef.current?.appendChild(el);});
      lk.on(RoomEvent.DataReceived,(payload,participant,...rest)=>{const topic=rest[1];if(!mounted||topic!=="supertech-connect-chat")return;try{const parsed=JSON.parse(new TextDecoder().decode(payload as Uint8Array)) as {body?:string;at?:string};const messageBody=typeof parsed.body==="string"?parsed.body:"";if(messageBody.trim())setChat(current=>[...current,{id:crypto.randomUUID(),author:(participant as {name?:string;identity?:string}|undefined)?.name||"Member",body:messageBody.slice(0,600),at:parsed.at||new Date().toISOString()}].slice(-80));}catch{/* Ignore non-chat room data packets. */}});
      lk.on(RoomEvent.TrackUnsubscribed,value=>(value as LKTrack).detach().forEach(el=>el.remove()));
      lk.on(RoomEvent.LocalTrackUnpublished,publication=>{if((publication as {source?:string}).source==="screen_share"&&mounted){setSharing(false);setStatus("Screen sharing stopped.");}});
      try{
        await lk.connect(room.serverUrl,room.token);
        const tracks=await createLocalTracks({audio:true,video:room.kind!=="audio"});
        for(const track of tracks){await lk.localParticipant.publishTrack(track);const el=track.attach();el.className="h-full w-full rounded-xl object-cover";localRef.current?.appendChild(el);}
        if(mounted)setStatus("Connected · Live session");
      }catch(e){if(mounted)setStatus(e instanceof Error?e.message:"Unable to connect to live room.");}
    }).catch(()=>setStatus("Live video module could not load."));
    return()=>{mounted=false;void roomRef.current?.disconnect();roomRef.current=null;};
  },[room]);
  const sendRoomMessage=async()=>{const body=chatDraft.trim();if(!body||body.length>600||!roomRef.current)return;const at=new Date().toISOString();try{await roomRef.current.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({body,at})),{reliable:true,topic:"supertech-connect-chat"});setChat(current=>[...current,{id:crypto.randomUUID(),author:"You",body,at}].slice(-80));setChatDraft("");}catch{setStatus("Could not send your message. Please retry.");}};
  const toggleMic=async()=>{const next=!mic;setMic(next);await roomRef.current?.localParticipant.setMicrophoneEnabled(next).catch(()=>setMic(mic));};
  const toggleCamera=async()=>{const next=!camera;setCamera(next);await roomRef.current?.localParticipant.setCameraEnabled(next).catch(()=>setCamera(camera));};
  const toggleShare=async()=>{
    const next=!sharing;
    try{
      if(!roomRef.current)throw new Error("The call is not connected yet.");
      const nativeBridge=(window as Window & {SuperTechNative?:{startScreenShare:(serverUrl:string,token:string)=>void;stopScreenShare:()=>void}}).SuperTechNative;
      if(nativeBridge && typeof nativeBridge.startScreenShare === "function"){
        if(!room.meetingId)throw new Error("Join a live SuperTech meeting before sharing your screen. Screen sharing is currently enabled in meeting rooms.");
        if(next){
          setStatus("Preparing secure Android screen sharing…");
          const credentials=await connectRequest<{token:string;serverUrl:string}>(`/api/connect/meetings/${room.meetingId}/join?screen=1`,{method:"POST",body:JSON.stringify({})});
          if(!credentials.serverUrl||!credentials.token)throw new Error("Could not prepare the screen-sharing connection.");
          setStatus("Android is opening its screen-capture permission prompt. Choose Start now to share your screen.");
          nativeBridge.startScreenShare(credentials.serverUrl,credentials.token);
        }else nativeBridge.stopScreenShare();
        return;
      }
      if(next&&typeof navigator.mediaDevices?.getDisplayMedia!=="function"){setStatus("This browser does not support screen sharing. Try the latest Chrome browser or the installed SuperTech AI app.");return;}
      await roomRef.current.localParticipant.setScreenShareEnabled(next);
      setSharing(next);
      setStatus(next?"Screen sharing is live · choose the MT5 window or entire screen in the system picker.":"Screen sharing stopped.");
    }catch(error){
      setSharing(false);
      setStatus(error instanceof Error?error.message:"Screen sharing was cancelled or is not supported on this device.");
    }
  };
  return <main className="mx-auto mt-7 max-w-6xl space-y-4"><header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/25 bg-surface/[.04] p-4"><div><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-accent"><Radio className="h-3.5 w-3.5"/> SuperTech Live</div><h1 className="mt-1 text-lg font-semibold text-ink">{room.title}</h1><p className="mt-1 text-xs text-ink-3">{status} · {participants} participant(s)</p></div><div className="flex flex-wrap gap-2">{room.meetingId&&room.role==="host"&&<button onClick={async()=>{try{await connectRequest(`/api/connect/meetings/${room.meetingId}/end`,{method:"POST",body:JSON.stringify({})});onLeave();}catch{setStatus("Could not end the meeting. Please retry.");}}} className="inline-flex items-center gap-2 rounded-xl border border-down/30 px-4 py-2.5 text-xs font-bold text-down">End meeting</button>}<button onClick={onLeave} className="inline-flex items-center gap-2 rounded-xl border border-line/20 px-4 py-2.5 text-xs font-bold text-ink-2"><X className="h-4 w-4"/>Leave room</button></div></header>
    <div className="grid min-h-[55vh] gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_320px]"><div className="relative overflow-hidden rounded-2xl border border-line/20 bg-[#080d17]"><div ref={remoteRef} className="grid h-full min-h-[280px] content-center gap-2 p-2"/><span className="absolute bottom-3 left-3 rounded-lg bg-black/55 px-2 py-1 text-[10px] text-white">Other participants</span></div><div className="relative overflow-hidden rounded-2xl border border-line/20 bg-[#080d17]"><div ref={localRef} className="grid h-full min-h-[280px] content-center gap-2 p-2"/><span className="absolute bottom-3 left-3 rounded-lg bg-black/55 px-2 py-1 text-[10px] text-white">You · {room.role}</span></div><section className="flex min-h-[320px] flex-col rounded-2xl border border-line/20 bg-surface/[.035] p-3"><h2 className="border-b border-line/15 pb-3 text-sm font-semibold text-ink">Live room chat</h2><div className="flex-1 space-y-3 overflow-y-auto py-3">{chat.length===0?<p className="pt-8 text-center text-xs text-ink-3">Say hello to everyone in the room.</p>:chat.map(message=><div key={message.id} className="rounded-xl bg-canvas/60 p-2.5"><div className="flex justify-between gap-2 text-[10px]"><span className="font-semibold text-accent">{message.author}</span><span className="text-ink-3">{new Date(message.at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span></div><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-ink-2">{message.body}</p></div>)}</div><div className="flex gap-2 border-t border-line/15 pt-3"><input value={chatDraft} onChange={e=>setChatDraft(e.target.value)} maxLength={600} onKeyDown={e=>{if(e.key==="Enter")void sendRoomMessage();}} placeholder="Message everyone…" className="min-w-0 flex-1 rounded-lg border border-line/20 bg-canvas px-3 py-2.5 text-xs text-ink"/><button onClick={()=>void sendRoomMessage()} disabled={!chatDraft.trim()} className="rounded-lg bg-accent px-3 text-slate-950 disabled:opacity-40" aria-label="Send message"><Send className="h-4 w-4"/></button></div></section></div>
    <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-line/15 bg-surface/[.035] p-4"><button onClick={()=>void toggleMic()} className={`rounded-xl p-3 ${mic?"bg-surface/10 text-ink":"bg-down/15 text-down"}`} aria-label="Toggle microphone"><Mic className="h-5 w-5"/></button>{room.kind!=="audio"&&<button onClick={()=>void toggleCamera()} className={`rounded-xl p-3 ${camera?"bg-surface/10 text-ink":"bg-down/15 text-down"}`} aria-label="Toggle camera"><Camera className="h-5 w-5"/></button>}<button onClick={()=>void toggleShare()} className={`inline-flex items-center gap-2 rounded-xl px-3 py-3 text-xs font-semibold ${sharing?"bg-accent/20 text-accent":"bg-surface/10 text-ink"}`} aria-label="Share screen or MT5" title="Share your screen or MT5 trading app"><MonitorUp className="h-5 w-5"/><span>{sharing?"Stop sharing":"Share screen / MT5"}</span></button><button onClick={onLeave} className="rounded-xl bg-down px-5 py-3 text-xs font-bold text-white">End / leave</button></div>
  </main>;
}

function CommunityPostImage({post}:{post:Post}) {
  const [url,setUrl]=useState("");
  const [failed,setFailed]=useState(false);
  useEffect(()=>{let active=true;let objectUrl="";void connectRequestBlob(`/api/connect/posts/${post.id}/attachments/${post.attachmentId}`).then(blob=>{objectUrl=URL.createObjectURL(blob);if(active)setUrl(objectUrl);else URL.revokeObjectURL(objectUrl);}).catch(()=>{if(active)setFailed(true);});return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};},[post.id,post.attachmentId]);
  if(failed)return <p className="mt-3 text-xs text-ink-3">Image unavailable.</p>;
  if(!url)return <p className="mt-3 text-xs text-ink-3">Loading image…</p>;
  return <a href={url} target="_blank" rel="noreferrer" className="mt-3 block"><img src={url} alt={post.attachmentName||"Community shared image"} loading="lazy" className="max-h-[480px] max-w-full rounded-xl object-contain"/></a>;
}
