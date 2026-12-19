// ==UserScript==
// @name         Safari Chat Notifications
// @namespace    local.safari-chat-notifications
// @version      6.0.0
// @description  Local chimes and tab indicators for completed responses and attachment uploads on chatgpt.com.
// @match        https://chatgpt.com/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==
(() => {
  'use strict';
  if (window.top !== window.self) return;
  const ID = 'local-chatgpt-chime-v06';
  if (document.getElementById(ID)) return;

  const STOP = [
    'button[data-testid="stop-button"]',
    'button[data-testid="composer-stop-button"]',
    'button[data-testid="stop-generating-button"]',
    'button[data-testid="stop-response-button"]',
    'button[aria-label*="stop generating" i]',
    'button[aria-label*="stop generation" i]',
    'button[aria-label*="stop response" i]',
    'button[aria-label*="stop streaming" i]',
    'button[title*="stop generating" i]',
    'form button[aria-label="Stop" i]',
    'form button[title="Stop" i]'
  ].join(',');
  const SEND = [
    'button[data-testid="send-button"]',
    'button[data-testid="composer-send-button"]',
    'button[aria-label="Send prompt" i]',
    'button[aria-label="Send message" i]'
  ].join(',');
  const PROMPT = '#prompt-textarea, [contenteditable="true"][role="textbox"]';
  const TURN = 'section[data-turn], [data-message-author-role]';
  const SETTLE = 1800;
  const FALLBACK_SETTLE = 3500;
  const VOLUME = 0.23;

  const button = document.createElement('button');
  button.id = ID;
  button.type = 'button';
  button.textContent = 'Test chime';
  button.title = 'Click to test; also shows current response status.';
  Object.assign(button.style, {
    position:'fixed', right:'12px', bottom:'76px', zIndex:'10000',
    padding:'6px 10px', borderRadius:'16px', border:'1px solid #777',
    background:'#252525', color:'#fff', font:'12px system-ui',
    cursor:'pointer'
  });
  button.style.display = 'none';
document.body.append(button);
  const status = value => {
    if (button.textContent !== value) button.textContent = value;
  };

  let audio;
  function ctx() {
    if (!audio || audio.state === 'closed') {
      const Audio = window.AudioContext || window.webkitAudioContext;
      audio = new Audio();
    }
    return audio;
  }
  function unlock() {
    try {
      const a = ctx();
      if (a.state !== 'running') a.resume().catch(() => {});
    } catch {}
  }
  async function chime(test = false) {
    try {
      const a = ctx();
      if (a.state !== 'running') {
        let timer;
        try {
          await Promise.race([
            a.resume(),
            new Promise((_, reject) => {
              timer = setTimeout(reject, 1200);
            })
          ]);
        } finally { clearTimeout(timer); }
      }
      if (a.state !== 'running') throw Error('Audio blocked');
      for (const [hz, offset] of [[660,0],[880,0.165]]) {
        const o = a.createOscillator(), g = a.createGain();
        const t = a.currentTime + 0.015 + offset;
        o.type = 'sine'; o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001,t);
        g.gain.exponentialRampToValueAtTime(VOLUME,t+0.018);
        g.gain.exponentialRampToValueAtTime(0.0001,t+0.27);
        o.connect(g); g.connect(a.destination);
        o.start(t); o.stop(t+0.28);
        o.onended = () => { o.disconnect(); g.disconnect(); };
      }
      if (!active) status(test ? 'Chime ready' : 'Chime: finished');
    } catch { status('Chime: enable sound'); }
  }
  button.addEventListener('click', () => void chime(true));
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);

  function busy() {
    return [...document.querySelectorAll(STOP)].some(el =>
      el.getClientRects().length && !el.closest('[hidden],[aria-hidden="true"]')
    );
  }
  function latest() {
    const root = document.querySelector('main') || document;
    const sections = [...root.querySelectorAll('section[data-turn]')];
    const entries = sections.length ? sections :
      [...root.querySelectorAll('[data-message-author-role]')];
    let user = null, assistant = null;
    for (const el of entries) {
      const role = el.getAttribute('data-turn') ||
        el.getAttribute('data-message-author-role');
      if (role === 'user') { user = el; assistant = null; }
      if (role === 'assistant' && user) assistant = el;
    }
    return {user,assistant};
  }

  let path = location.pathname, active = false, cancelled = false;
  let sawStop = false, intent = null, assistant = null;
  let quietSince = 0, stopGoneSince = 0, timer = null, finishTimer = null;
  function clearFinish() {
    clearTimeout(finishTimer); finishTimer = null;
  }
  function reset() {
    active = false; sawStop = false;
    intent = null; assistant = null;
    quietSince = 0; stopGoneSince = 0;
    clearFinish();
  }
  function schedule() {
    if (timer !== null) return;
    timer = setTimeout(() => { timer = null; check(); },100);
  }
  function watchSend() {
    intent = {when:Date.now(), baseline:latest()};
    status('Chime: waiting');
    schedule();
  }
  document.addEventListener('click', e => {
    if (!(e.target instanceof Element)) return;
    if (e.target.closest(STOP)) {
      reset(); cancelled = true; status('Chime: cancelled');
    } else if (e.target.closest(SEND)) {
      watchSend();
    }
  },true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing &&
        e.target instanceof Element && e.target.closest(PROMPT)) {
      watchSend();
    }
  },true);

  function finishAfter(ms) {
    clearFinish();
    finishTimer = setTimeout(() => { finishTimer = null; check(); },ms+20);
  }
  function check() {
    const t = Date.now(), current = location.pathname;
    if (current !== path) {
      const newChat = !path.includes('/c/') && current.includes('/c/') &&
        (active || intent);
      if (!newChat) {
        reset(); cancelled = busy(); status('Chime ready');
      }
      path = current;
    }
    if (cancelled) {
      if (!busy()) cancelled = false;
      return;
    }
    if (busy()) {
      active = true; sawStop = true; stopGoneSince = 0;
      clearFinish(); status('Chime: responding');
      return;
    }
    if (!active && intent) {
      if (t - intent.when > 60000) {
        intent = null; status('Chime ready'); return;
      }
      const last = latest();
      if (last.user && last.assistant &&
          last.user !== intent.baseline.user &&
          last.assistant !== intent.baseline.assistant) {
        active = true; assistant = last.assistant; quietSince = t;
        status('Chime: responding');
      }
    }
    if (!active) return;

    // Detect the disappearance of the Stop control.
    if (sawStop) {
      if (!stopGoneSince) stopGoneSince = t;
      const left = SETTLE - (t-stopGoneSince);
      if (left > 0) { finishAfter(left); return; }
    } else {
      const left = FALLBACK_SETTLE - (t-quietSince);
      if (left > 0) { finishAfter(left); return; }
    }
    reset();
    void chime();
  }

  function containsStop(node) {
    return node instanceof Element &&
      (node.matches(STOP) || Boolean(node.querySelector(STOP)));
  }
  new MutationObserver(records => {
    if (!cancelled && location.pathname === path) {
      for (const r of records) {
        if (r.type === 'childList' &&
            ([...r.addedNodes].some(containsStop) ||
             [...r.removedNodes].some(containsStop))) {
          active = true; sawStop = true; stopGoneSince = 0;
        }
        if (active && !sawStop && assistant &&
            (r.target === assistant || assistant.contains(r.target))) {
          quietSince = Date.now();
        }
      }
    }
    schedule();
  }).observe(document.documentElement, {
    subtree:true, childList:true, characterData:true,
    attributes:true,
    attributeFilter:['data-testid','aria-label','title','hidden','aria-hidden']
  });
  window.addEventListener('popstate',schedule);
  document.addEventListener('visibilitychange',schedule);
  // V03: Native media playback.
  document.removeEventListener('pointerdown', unlock, true);
  document.removeEventListener('keydown', unlock, true);

  const rate = 24000, samples = Math.floor(rate * 0.8);
  const wav = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(wav);
  const tag = (at, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(at + i, str.charCodeAt(i));
    }
  };
  tag(0,'RIFF'); view.setUint32(4,36+samples*2,true);
  tag(8,'WAVE'); tag(12,'fmt ');
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,1,true);
  view.setUint32(24,rate,true);
  view.setUint32(28,rate*2,true);
  view.setUint16(32,2,true);
  view.setUint16(34,16,true);
  tag(36,'data'); view.setUint32(40,samples*2,true);

  for (let i=0; i<samples; i++) {
    let value=0;
    for (const [hz,start] of [[660,0],[880,0.26]]) {
      const t=i/rate-start;
      if (t>=0 && t<0.49) {
        const fade=Math.min(1,t/0.018)
          * Math.exp(-6*t) * Math.min(1,(0.49-t)/0.05);
        value+=Math.sin(2*Math.PI*hz*t)*fade*0.38;
      }
    }
    view.setInt16(44+i*2,Math.round(
      Math.max(-1,Math.min(1,value))*32767
    ),true);
  }

  const media=document.createElement('audio');
  media.preload='auto';
  media.volume=1;
  media.muted=false;
  media.src=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
  document.body.append(media);
  let alternate=false;

  chime=async (test=false)=>{
    try {
      try { media.currentTime=0; } catch {}
      try {
        await media.play();
      } catch (err) {
        if (alternate || err.name==='NotAllowedError') throw err;
        alternate=true;
        let bytes='';
        for (const n of new Uint8Array(wav)) {
          bytes+=String.fromCharCode(n);
        }
        media.src='data:audio/wav;base64,'+btoa(bytes);
        await media.play();
      }
      status(test?'Chime ready':'Chime: playing');
    } catch(err) {
      status('Chime: '+(err.name||'audio error'));
    }
  };
  media.addEventListener('ended',()=>{
    if (!active && button.textContent==='Chime: playing') {
      status('Chime: played');
    }
  });
  media.addEventListener('error',()=>{
    if (alternate) status('Chime: media error');
  });

  // V05: Separate unread indicators for replies and completed uploads.
  let replyUnread=false, uploadUnread=false;
  let plainTitle=document.title, markedTitle=null;
  const away=()=>document.hidden || !document.hasFocus();

  function paintTab() {
    if (document.title!==markedTitle) plainTitle=document.title;
    const prefix=(replyUnread?'🟡 ':'')+(uploadUnread?'🔵 ':'');
    markedTitle=prefix?prefix+plainTitle:null;
    const title=markedTitle||plainTitle;
    if (document.title!==title) document.title=title;
  }
  function clearTab() {
    if (document.hidden || !(replyUnread||uploadUnread)) return;
    replyUnread=false; uploadUnread=false; paintTab();
  }
  new MutationObserver(()=>{
    if ((replyUnread||uploadUnread) && document.title!==markedTitle) {
      paintTab();
    }
  }).observe(document.head,{subtree:true,childList:true,characterData:true});
  document.addEventListener('visibilitychange',clearTab);
  window.addEventListener('focus',clearTab);

  const playCompletionChime=chime;
  chime=async(test=false)=>{
    if (!test && away()) { replyUnread=true; paintTab(); }
    return playCompletionChime(test);
  };

  // A distinct three-note local WAV. No external audio files.
  let uploadAudio=null, uploadWav=null, uploadAlternate=false;
  function makeUploadAudio() {
    const rate=24000,n=Math.floor(rate*0.96);
    uploadWav=new ArrayBuffer(44+n*2);
    const v=new DataView(uploadWav);
    const tag=(at,s)=>{for(let i=0;i<s.length;i++) v.setUint8(at+i,s.charCodeAt(i));};
    tag(0,'RIFF');v.setUint32(4,36+n*2,true);tag(8,'WAVE');tag(12,'fmt ');
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
    v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);
    v.setUint16(32,2,true);v.setUint16(34,16,true);
    tag(36,'data');v.setUint32(40,n*2,true);
    for(let i=0;i<n;i++){
      let value=0;
      for(const [hz,start] of [[440,0],[554,0.22],[740,0.44]]){
        const t=i/rate-start;
        if(t>=0&&t<0.48){
          const fade=Math.min(1,t/0.012)*Math.exp(-7*t)*Math.min(1,(0.48-t)/0.05);
          value+=Math.sin(2*Math.PI*hz*t)*fade*0.36;
        }
      }
      v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,value))*32767),true);
    }
    uploadAudio=document.createElement('audio');
    uploadAudio.preload='auto';uploadAudio.volume=1;uploadAudio.muted=false;
    uploadAudio.src=URL.createObjectURL(new Blob([uploadWav],{type:'audio/wav'}));
    document.body.append(uploadAudio);
  }
  async function uploadSound() {
    try {
      if(!uploadAudio) makeUploadAudio();
      try{uploadAudio.currentTime=0;}catch{}
      try{await uploadAudio.play();}
      catch(err){
        if(uploadAlternate||err.name==='NotAllowedError')throw err;
        uploadAlternate=true;
        let bytes='';
        for(const n of new Uint8Array(uploadWav))bytes+=String.fromCharCode(n);
        uploadAudio.src='data:audio/wav;base64,'+btoa(bytes);
        await uploadAudio.play();
      }
    } catch(err){console.warn('ChatGPT upload chime:',err.name);}
  }

  const ATTACH='[data-composer-attachments], [data-testid="composer-attachments"]';
  const REMOVE='button[aria-label^="Remove" i],button[title^="Remove" i],button[data-testid*="remove" i]';
  const UPLOAD_BUSY='[aria-busy="true"],[role="progressbar"],[data-inline-file-uploading]:not([data-inline-file-uploading="false"]),[class*="animate-spin"]';
  const UPLOAD_ERROR='[aria-invalid="true"],[data-state="error"],[data-upload-error]:not([data-upload-error="false"]),[data-testid*="upload-error" i],[aria-label*="upload failed" i]';
  const allSend=SEND+', button#composer-submit-button, button[aria-label="Send" i]';
  function composer(){
    return document.querySelector('#prompt-textarea')?.closest('form')
      || document.querySelector(ATTACH)?.closest('form');
  }
  function uploadState(){
    const form=composer();
    const host=form?.querySelector(ATTACH)||document.querySelector(ATTACH);
    const send=form?.querySelector(allSend)||document.querySelector(allSend);
    const count=host?host.querySelectorAll(REMOVE).length:0;
    const loading=Boolean(host?.querySelector(UPLOAD_BUSY)
      ||form?.querySelector('[data-inline-file-uploading]:not([data-inline-file-uploading="false"]),[role="progressbar"]'));
    const error=Boolean(host?.querySelector(UPLOAD_ERROR));
    const ready=Boolean(send&&send.getClientRects().length&&!send.disabled
      &&send.getAttribute('aria-disabled')!=='true'&&!busy()&&!loading&&!error);
    return {host,count,loading,error,ready};
  }

  // Watch a batch, not individual files. Require each selected tile and
  // an enabled Send button; do not send anything automatically.
  let batch=null, suppressUpload=false, uploadPath=location.pathname;
  let previousCount=null, uploadTimer=null, observedForm=null;
  let recentInput=null;
  const UPLOAD_SETTLE=1000;
  function cancelUpload(){
    batch=null;suppressUpload=true;recentInput=null;
  }
  function scheduleUpload(delay=120){
    if(uploadTimer!==null)return;
    uploadTimer=setTimeout(()=>{uploadTimer=null;scanUpload();},delay);
  }
  function selectedFiles(n,source){
    if(!n)return;
    const t=Date.now(), s=uploadState();
    if(recentInput&&recentInput.n===n&&recentInput.source!==source
      &&t-recentInput.t<350)return;
    recentInput={n,source,t};
    suppressUpload=false;
    if(!batch||uploadPath!==location.pathname){
      uploadPath=location.pathname;
      batch={target:s.count+n,peak:s.count,readySince:0,started:t};
    }else{
      batch.target=Math.max(batch.target,s.count)+n;
      batch.readySince=0;
    }
    scheduleUpload();
  }
  document.addEventListener('change',e=>{
    if(e.target instanceof HTMLInputElement&&e.target.type==='file'){
      selectedFiles(e.target.files?.length||0,'picker');
    }
  },true);
  document.addEventListener('drop',e=>{
    selectedFiles(e.dataTransfer?.files?.length||0,'drop');
  },true);
  document.addEventListener('paste',e=>{
    const data=e.clipboardData;
    const n=data?.files?.length||[...(data?.items||[])].filter(x=>x.kind==='file').length;
    selectedFiles(n,'paste');
  },true);
  document.addEventListener('click',e=>{
    if(!(e.target instanceof Element))return;
    const s=uploadState();
    if(batch&&s.host?.contains(e.target)&&e.target.closest(REMOVE))cancelUpload();
    if(batch&&s.ready&&e.target.closest(allSend))cancelUpload();
  },true);

  function scanUpload(){
    const t=Date.now(),s=uploadState();
    if(uploadPath!==location.pathname){
      uploadPath=location.pathname;batch=null;suppressUpload=false;
      recentInput=null;previousCount=s.count;return;
    }
    const oldCount=previousCount;previousCount=s.count;
    if(suppressUpload){
      if(!s.loading&&(s.ready||s.count===0))suppressUpload=false;
      return;
    }
    // Fallback for an upload started by ChatGPT without a file-input event.
    if(!batch&&s.count>0&&(s.loading||(!s.ready&&!busy()
      &&oldCount!==null&&s.count>oldCount))){
      batch={target:s.count,peak:s.count,readySince:0,started:t};
    }
    if(!batch)return;
    if(s.error||s.count<batch.peak||t-batch.started>1800000){
      cancelUpload();return;
    }
    batch.peak=Math.max(batch.peak,s.count);
    batch.target=Math.max(batch.target,batch.peak);
    if(!s.ready||s.count<batch.target||s.count===0){
      batch.readySince=0;return;
    }
    if(!batch.readySince)batch.readySince=t;
    const left=UPLOAD_SETTLE-(t-batch.readySince);
    if(left>0){scheduleUpload(left+20);return;}
    batch=null;recentInput=null;
    if(away()){uploadUnread=true;paintTab();}
    void uploadSound();
  }

  // Observe only the composer; rebind when ChatGPT replaces it.
  const uploadObserver=new MutationObserver(()=>scheduleUpload());
  function bindUploadComposer(){
    const form=composer();
    if(form!==observedForm){
      uploadObserver.disconnect();observedForm=form;
      if(form)uploadObserver.observe(form,{
        subtree:true,childList:true,attributes:true,
        attributeFilter:['disabled','aria-disabled','aria-busy','role','data-inline-file-uploading',
          'data-upload-error','data-state','aria-invalid','class','data-testid','aria-label']
      });
      scheduleUpload();
    }else if(batch)scheduleUpload();
  }
  const responseCheck=check;
  check=()=>{responseCheck();bindUploadComposer();};
  document.addEventListener('visibilitychange',()=>scheduleUpload());
  check();
  scheduleUpload();
})();
