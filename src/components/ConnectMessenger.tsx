import { useCallback, useEffect, useRef, useState } from "react";
import { connectRequest, connectRequestBlob } from "@/lib/connectApi";
import { MessageCircle, Phone, Search, Send, Video, PhoneCall, PhoneOff, UserRound, Paperclip, Mic, Square, FileText, CheckCheck, Loader2, Bell, BellRing, ShieldCheck } from "lucide-react";

type Member={id:string;name:string};
type Conversation={id:string;peerId:string;peerName:string;lastMessage:string;updatedAt:string};
type Message={id:string;senderId:string;body:string;createdAt:string;readAt?:string;messageType?:"text"|"image"|"video"|"audio"|"file";attachmentId?:string;attachmentName?:string;attachmentMime?:string;attachmentSize?:number};
type Incoming={id:string;conversationId:string;callerId:string;callerName:string;kind:"audio"|"video";roomName:string};
type Room={token:string;serverUrl:string;roomName:string;role:string;title:string;kind?:"audio"|"video";callId?:string};

export function ConnectMessenger({onStartRoom}:{onStartRoom:(room:Room)=>void}) {
 const [members,setMembers]=useState<Member[]>([]);
 const [conversations,setConversations]=useState<Conversation[]>([]);
 const [selected,setSelected]=useState<Conversation|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);
 const [draft,setDraft]=useState("");
 const [search,setSearch]=useState("");
 const [incoming,setIncoming]=useState<Incoming|null>(null);
 const [busy,setBusy]=useState(false);
 const [uploadStatus,setUploadStatus]=useState("");
 const [error,setError]=useState("");
 const [recording,setRecording]=useState(false);
 const [pushEnabled,setPushEnabled]=useState(false);
 const [pushSupported,setPushSupported]=useState(false);
 const [pushBusy,setPushBusy]=useState(false);
 const fileInputRef=useRef<HTMLInputElement|null>(null);
 const recorderRef=useRef<MediaRecorder|null>(null);
 const streamRef=useRef<MediaStream|null>(null);
 const load=useCallback(async()=>{
  try{
   const [m,c]=await Promise.all([
    connectRequest<{members:Member[]}>("/api/connect/messenger/members"),
    connectRequest<{conversations:Conversation[]}>("/api/connect/messenger/conversations")
   ]);
   setMembers(m.members||[]);setConversations(c.conversations||[]);
  }catch(e){setError(e instanceof Error?e.message:"Messenger could not load.");}
 },[]);
 useEffect(()=>{void load();const timer=window.setInterval(()=>void load(),12000);return()=>window.clearInterval(timer);},[load]);
 useEffect(()=>{
  if(!selected){setMessages([]);return;}
  let alive=true;
  const refresh=async()=>{try{const r=await connectRequest<{messages:Message[]}>(`/api/connect/messenger/conversations/${selected.id}/messages`);if(alive)setMessages(r.messages||[]);}catch(e){if(alive)setError(e instanceof Error?e.message:"Messages unavailable.");}};
  void refresh();const timer=window.setInterval(()=>void refresh(),3500);
  return()=>{alive=false;window.clearInterval(timer);};
 },[selected]);
 useEffect(()=>{
  let alive=true;
  const check=async()=>{try{const r=await connectRequest<{calls:Incoming[]}>("/api/connect/messenger/calls/incoming");if(alive&&r.calls?.length)setIncoming(current=>current||r.calls[0]);}catch{/* transient polling failure */}};
  void check();const timer=window.setInterval(()=>void check(),3500);
  return()=>{alive=false;window.clearInterval(timer);};
 },[]);
 useEffect(()=>{
  const supported="serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window&&window.isSecureContext;
  setPushSupported(supported);
  if(!supported)return;
  let active=true;
  void navigator.serviceWorker.ready.then(registration=>registration.pushManager.getSubscription()).then(subscription=>{if(active)setPushEnabled(Boolean(subscription));}).catch(()=>{});
  return()=>{active=false;};
 },[]);
 const togglePush=async()=>{
  if(!pushSupported||pushBusy)return;
  setPushBusy(true);setError("");
  try{
   const registration=await navigator.serviceWorker.ready;
   const existing=await registration.pushManager.getSubscription();
   if(existing){
    await connectRequest("/api/connect/messenger/push/unsubscribe",{method:"POST",body:JSON.stringify({endpoint:existing.endpoint})});
    await existing.unsubscribe();setPushEnabled(false);
   }else{
    const permission=await Notification.requestPermission();
    if(permission!=="granted")throw new Error("Allow notifications in your browser settings to receive call alerts.");
    const keyResult=await connectRequest<{publicKey:string}>("/api/connect/messenger/push/public-key");
    const padded=keyResult.publicKey.padEnd(Math.ceil(keyResult.publicKey.length/4)*4,"=").replace(/-/g,"+").replace(/_/g,"/");
    const applicationServerKey=Uint8Array.from(atob(padded),char=>char.charCodeAt(0));
    const subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
    await connectRequest("/api/connect/messenger/push/subscribe",{method:"POST",body:JSON.stringify(subscription.toJSON())});
    setPushEnabled(true);
   }
  }catch(e){setError(e instanceof Error?e.message:"Notification settings could not be updated.");}
  finally{setPushBusy(false);}
 };
 const openMember=async(member:Member)=>{
  setBusy(true);setError("");
  try{const r=await connectRequest<{conversation:Conversation}>("/api/connect/messenger/conversations",{method:"POST",body:JSON.stringify({memberId:member.id})});const c=r.conversation;const item={...c,lastMessage:"",updatedAt:new Date().toISOString()};setSelected(item);await load();}
  catch(e){setError(e instanceof Error?e.message:"Could not open conversation.");}
  finally{setBusy(false);}
 };
 const send=async()=>{
  if(!selected||!draft.trim())return;
  const body=draft.trim();setDraft("");setError("");
  try{await connectRequest(`/api/connect/messenger/conversations/${selected.id}/messages`,{method:"POST",body:JSON.stringify({body})});const r=await connectRequest<{messages:Message[]}>(`/api/connect/messenger/conversations/${selected.id}/messages`);setMessages(r.messages||[]);void load();}
  catch(e){setDraft(body);setError(e instanceof Error?e.message:"Message could not be sent.");}
 };
 const uploadAttachment=async(file:File,caption="")=>{
  if(!selected)return;setBusy(true);setError("");setUploadStatus(`Uploading ${file.name}…`);
  try{
   const form=new FormData();form.append("file",file,file.name);form.append("caption",caption);
   await connectRequest(`/api/connect/messenger/conversations/${selected.id}/attachments`,{method:"POST",body:form});
   const r=await connectRequest<{messages:Message[]}>(`/api/connect/messenger/conversations/${selected.id}/messages`);
   setMessages(r.messages||[]);void load();setUploadStatus(`Sent ${file.name}`);
  }catch(e){setError(e instanceof Error?e.message:"Media could not be shared.");setUploadStatus("");}
  finally{setBusy(false);}
 };
 const startVoiceNote=async()=>{
  if(!selected||recording)return;
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){setError("Voice recording is not supported in this browser.");return;}
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   streamRef.current=stream;
   const mime=MediaRecorder.isTypeSupported("audio/webm;codecs=opus")?"audio/webm;codecs=opus":MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")?"audio/ogg;codecs=opus":"";
   const recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
   const chunks:BlobPart[]=[];
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   recorder.onstop=()=>{const type=recorder.mimeType||"audio/webm";const extension=type.includes("ogg")?"ogg":"webm";const file=new File([new Blob(chunks,{type})],`voice-note-${Date.now()}.${extension}`,{type});void uploadAttachment(file);stream.getTracks().forEach(track=>track.stop());streamRef.current=null;recorderRef.current=null;setRecording(false);};
   recorderRef.current=recorder;recorder.start(250);setRecording(true);setError("");
  }catch(e){setError(e instanceof Error?e.message:"Microphone permission was not granted.");}
 };
 const stopVoiceNote=()=>{if(recorderRef.current&&recorderRef.current.state!=="inactive")recorderRef.current.stop();};
 useEffect(()=>()=>{if(recorderRef.current&&recorderRef.current.state!=="inactive")recorderRef.current.stop();streamRef.current?.getTracks().forEach(track=>track.stop());},[]);
 const call=async(kind:"audio"|"video")=>{
  if(!selected)return;setBusy(true);setError("");
  try{const r=await connectRequest<{callId:string;token:string;serverUrl:string;roomName:string;kind:string}>("/api/connect/messenger/calls",{method:"POST",body:JSON.stringify({conversationId:selected.id,kind})});
   if(!r.serverUrl)throw new Error("LiveKit is not configured. Ask the administrator to complete call setup.");
   onStartRoom({token:r.token,serverUrl:r.serverUrl,roomName:r.roomName,role:"caller",title:`${kind==="audio"?"Audio":"Video"} call · @${selected.peerName}`,kind,callId:r.callId});
  }catch(e){setError(e instanceof Error?e.message:"Could not start call.");}finally{setBusy(false);}
 };
 const accept=async()=>{
  if(!incoming)return;setBusy(true);
  try{const r=await connectRequest<{token:string;serverUrl:string;roomName:string;kind:"audio"|"video"}>(`/api/connect/messenger/calls/${incoming.id}/accept`,{method:"POST",body:JSON.stringify({})});
   if(!r.serverUrl)throw new Error("LiveKit is not configured. Ask the administrator to complete call setup.");
   onStartRoom({token:r.token,serverUrl:r.serverUrl,roomName:r.roomName,role:"member",title:`${r.kind==="audio"?"Audio":"Video"} call · @${incoming.callerName}`,kind:r.kind,callId:incoming.id});setIncoming(null);
  }catch(e){setError(e instanceof Error?e.message:"Call could not be accepted.");setIncoming(null);}finally{setBusy(false);}
 };
 const decline=async()=>{if(!incoming)return;try{await connectRequest(`/api/connect/messenger/calls/${incoming.id}/decline`,{method:"POST",body:JSON.stringify({})});}catch{ /* Best-effort decline; always dismiss the local invitation. */ }setIncoming(null);};
 const filtered=members.filter(m=>m.name.toLowerCase().includes(search.toLowerCase()));
 return <section className="mx-auto mt-6 max-w-6xl space-y-4">
  <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/25 bg-[linear-gradient(120deg,rgba(11,20,34,.98),rgba(8,13,24,.96))] p-5 text-white"><div><div className="flex items-center gap-2 text-accent"><MessageCircle className="h-5 w-5"/><span className="text-xs font-bold uppercase tracking-[.2em]">SuperTech Messenger</span></div><h1 className="mt-2 text-2xl font-semibold">Private conversations</h1><p className="mt-1 text-sm text-slate-300">Message members, share media and start audio, video or screen-share calls.</p><p className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-200"><ShieldCheck className="h-3.5 w-3.5"/>Private to chat participants; end-to-end encryption is not enabled yet.</p></div>{pushSupported&&<button type="button" onClick={()=>void togglePush()} disabled={pushBusy} className="inline-flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2.5 text-xs font-semibold text-accent disabled:opacity-50">{pushBusy?<Loader2 className="h-4 w-4 animate-spin"/>:pushEnabled?<BellRing className="h-4 w-4"/>:<Bell className="h-4 w-4"/>}{pushEnabled?"Message & meeting alerts on":"Enable message & meeting alerts"}</button>}</header>
  {error&&<div role="alert" className="rounded-xl border border-down/25 bg-down/10 px-4 py-3 text-sm text-down">{error}</div>}
  <div className="grid min-h-[65vh] overflow-hidden rounded-2xl border border-line/20 bg-surface/[.025] md:grid-cols-[290px_minmax(0,1fr)]">
   <aside className="border-b border-line/15 p-3 md:border-b-0 md:border-r">
    <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-ink-3"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find a member" className="w-full rounded-xl border border-line/20 bg-canvas py-2.5 pl-9 pr-3 text-sm text-ink"/></div>
    <h2 className="mb-2 mt-4 text-[10px] font-bold uppercase tracking-wider text-ink-3">Conversations</h2>
    <div className="max-h-52 space-y-1 overflow-y-auto md:max-h-[32vh]">{conversations.map(c=><button key={c.id} onClick={()=>setSelected(c)} className={`flex w-full items-center gap-3 rounded-xl p-3 text-left ${selected?.id===c.id?"bg-accent/10":"hover:bg-surface/10"}`}><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-accent/20 bg-accent/10 text-sm font-bold text-accent">{c.peerName.slice(0,1).toUpperCase()}</span><span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">@{c.peerName}</span><span className="block truncate text-xs text-ink-3">{c.lastMessage||"Start a conversation"}</span></span></button>)}</div>
    <h2 className="mb-2 mt-4 text-[10px] font-bold uppercase tracking-wider text-ink-3">Members</h2>
    <div className="max-h-56 space-y-1 overflow-y-auto md:max-h-[26vh]">{filtered.map(m=><button key={m.id} disabled={busy} onClick={()=>void openMember(m)} className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left hover:bg-surface/10 disabled:opacity-40"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface/10 text-ink-2"><UserRound className="h-4 w-4"/></span><span className="truncate text-sm text-ink">@{m.name}</span></button>)}</div>
   </aside>
   <div className="flex min-h-[480px] flex-col">
    {selected?<><header className="flex flex-wrap items-center justify-between gap-3 border-b border-line/15 p-4"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent/10 font-bold text-accent">{selected.peerName.slice(0,1).toUpperCase()}</span><div><h2 className="text-sm font-semibold text-ink">@{selected.peerName}</h2><p className="text-[11px] text-ink-3">Private chat</p></div></div><div className="flex gap-2"><button disabled={busy} onClick={()=>void call("audio")} aria-label="Start audio call" className="rounded-xl border border-line/20 p-3 text-ink hover:border-accent/40 hover:text-accent"><Phone className="h-4 w-4"/></button><button disabled={busy} onClick={()=>void call("video")} aria-label="Start video call" className="rounded-xl bg-accent p-3 text-slate-950 hover:brightness-110"><Video className="h-4 w-4"/></button></div></header>
     <div className="flex-1 space-y-3 overflow-y-auto bg-canvas/25 p-4">{messages.length===0?<div className="pt-16 text-center text-sm text-ink-3">Say hello to @{selected.peerName}.</div>:messages.map(m=><div key={m.id} className={`flex ${m.senderId===selected.peerId?"justify-start":"justify-end"}`}><div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm ${m.senderId===selected.peerId?"bg-surface/10 text-ink":"bg-accent text-slate-950"}`}>{m.attachmentId&&<MessageAttachment conversationId={selected.id} message={m}/>}{m.body&&<p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>}<time className="mt-1 flex items-center justify-end gap-1 text-[9px] opacity-65">{new Date(m.createdAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}{m.senderId!==selected.peerId&&<span aria-label={m.readAt?"Read":"Sent"}>{m.readAt?<CheckCheck className="h-3 w-3"/>:"✓"}</span>}</time></div></div>)}</div>
     <form onSubmit={e=>{e.preventDefault();void send();}} className="flex flex-wrap items-center gap-2 border-t border-line/15 p-3">
      <input ref={fileInputRef} type="file" accept="image/*,video/*,audio/*,.pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip" multiple className="hidden" onChange={e=>{const files=Array.from(e.target.files||[]);e.currentTarget.value="";void (async()=>{for(const file of files)await uploadAttachment(file);})();}}/>
      <button type="button" disabled={busy} onClick={()=>fileInputRef.current?.click()} className="rounded-xl border border-line/20 p-3 text-ink-2 hover:border-accent/40 hover:text-accent disabled:opacity-40" aria-label="Attach photo video or file"><Paperclip className="h-4 w-4"/></button>
      <button type="button" disabled={busy} onClick={()=>recording?stopVoiceNote():void startVoiceNote()} className={`rounded-xl p-3 ${recording?"bg-down text-white":"border border-line/20 text-ink-2 hover:text-accent"} disabled:opacity-40`} aria-label={recording?"Stop voice note":"Record voice note"}>{recording?<Square className="h-4 w-4"/>:<Mic className="h-4 w-4"/>}</button>
      <input value={draft} onChange={e=>setDraft(e.target.value)} maxLength={4000} placeholder={recording?"Recording voice note…":"Write a message…"} disabled={recording||busy} className="min-w-[120px] flex-1 rounded-xl border border-line/20 bg-canvas px-3 py-3 text-sm text-ink"/>
      <button disabled={!draft.trim()||busy} className="rounded-xl bg-accent px-4 py-3 text-slate-950 disabled:opacity-40" aria-label="Send message">{busy?<Loader2 className="h-4 w-4 animate-spin"/>:<Send className="h-4 w-4"/>}</button>
      {uploadStatus&&<p role="status" className="w-full px-1 text-[11px] text-ink-3">{uploadStatus}</p>}
     </form>
    </>:<div className="flex flex-1 flex-col items-center justify-center p-8 text-center"><MessageCircle className="h-12 w-12 text-accent/50"/><h2 className="mt-4 text-lg font-semibold text-ink">Your private inbox</h2><p className="mt-1 max-w-sm text-sm text-ink-3">Choose a conversation or select a member to send your first message.</p></div>}
   </div>
  </div>
  {incoming&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"><div className="w-full max-w-sm rounded-3xl border border-accent/30 bg-[#101a2b] p-6 text-center text-white shadow-2xl"><div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent/15 text-accent"><PhoneCall className="h-7 w-7"/></div><p className="mt-4 text-xs uppercase tracking-widest text-accent">Incoming {incoming.kind} call</p><h2 className="mt-2 text-xl font-semibold">@{incoming.callerName}</h2><p className="mt-1 text-sm text-slate-300">is calling you</p><div className="mt-6 flex justify-center gap-5"><button onClick={()=>void decline()} className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white" aria-label="Decline call"><PhoneOff className="h-6 w-6"/></button><button disabled={busy} onClick={()=>void accept()} className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white disabled:opacity-40" aria-label="Accept call"><Phone className="h-6 w-6"/></button></div></div></div>}
 </section>;
}

function MessageAttachment({conversationId,message}:{conversationId:string;message:Message}) {
 const [url,setUrl]=useState("");
 const [error,setError]=useState("");
 useEffect(()=>{let active=true;let objectUrl="";void connectRequestBlob(`/api/connect/messenger/conversations/${conversationId}/attachments/${message.attachmentId}`).then(blob=>{objectUrl=URL.createObjectURL(blob);if(active)setUrl(objectUrl);else URL.revokeObjectURL(objectUrl);}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Media unavailable.");});return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};},[conversationId,message.attachmentId]);
 if(error)return <p className="flex items-center gap-2 text-xs"><FileText className="h-4 w-4"/>{message.attachmentName||"Attachment"} · unavailable</p>;
 if(!url)return <p className="flex items-center gap-2 text-xs opacity-70"><Loader2 className="h-3.5 w-3.5 animate-spin"/>Loading {message.attachmentName||"media"}…</p>;
 if(message.messageType==="image")return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={message.attachmentName||"Shared image"} className="max-h-72 max-w-full rounded-xl object-contain"/></a>;
 if(message.messageType==="video")return <video src={url} controls playsInline preload="metadata" className="max-h-72 max-w-full rounded-xl"/>;
 if(message.messageType==="audio")return <audio src={url} controls preload="metadata" className="max-w-full"/>;
 return <a href={url} download={message.attachmentName||"shared-file"} className="flex items-center gap-2 rounded-lg border border-current/15 p-2 text-xs underline"><FileText className="h-5 w-5 shrink-0"/><span className="min-w-0 break-all">{message.attachmentName||"Download file"} · {Math.max(1,Math.round((message.attachmentSize||0)/1024))} KB</span></a>;
}
