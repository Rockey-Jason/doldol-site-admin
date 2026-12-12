/* DORI ROYAL LOUNGE LIBRARY ADMIN */
async function libraryBooks(){
  const $=s=>document.querySelector(s);
  if(state.profile?.is_admin!==true||Number(state.profile.user_level||0)<10){
    content.innerHTML='<div class="panel"><h2>관리자 레벨 10 이상만 이용할 수 있습니다.</h2></div>';return;
  }
  const columns="book_id,title,subtitle,author,part,volume,genre,cover,accent,description,is_published,is_archived,sort_order,chapters,created_by,updated_by,updated_at";
  const defaults=[
    {book_id:"doldol-virus",title:"돌돌바이러스",part:"돌이 월드 이야기",volume:"제1권",genre:"직접 집필",cover:"virus",accent:"blue",is_published:true,sort_order:10,chapters:[{title:"제1장",content:""}]},
    {book_id:"sikbbang-travel-1-1",title:"식빵이의 여행일지",part:"제1부",volume:"제1권",genre:"직접 집필",cover:"travel",accent:"sand",is_published:true,sort_order:20,chapters:[{title:"제1장",content:""}]}
  ];
  let rows=[],filter="all",search="",book=null,dirty=false,timer=null,draftKey="";
  const safe=v=>esc(v==null?"":v);
  const words=s=>String(s||"").trim()?String(s).trim().split(/\s+/).length:0;
  const chapters=b=>Array.isArray(b.chapters)&&b.chapters.length?b.chapters:[{title:"제1장",content:""}];
  const normalize=b=>({
    book_id:String(b.book_id||""),title:String(b.title||b.book_id||""),subtitle:String(b.subtitle||""),author:String(b.author||""),
    part:String(b.part||"돌이 월드 이야기"),volume:String(b.volume||"제1권"),genre:String(b.genre||"직접 집필"),
    cover:String(b.cover||"book"),accent:String(b.accent||"blue"),description:String(b.description||""),
    is_published:b.is_published!==false,is_archived:b.is_archived===true,sort_order:Number(b.sort_order||100),
    chapters:chapters(b).map((c,i)=>({title:String(c.title||"제"+(i+1)+"장"),content:String(c.content||"")})),
    toc:String(b.chapters?.[0]?.tableOfContents||""),created_by:b.created_by||null
  });
  function catalog(){
    const map=new Map(defaults.map(x=>[x.book_id,normalize(x)]));
    rows.forEach(x=>map.set(x.book_id,normalize({...map.get(x.book_id),...x})));
    return [...map.values()].sort((a,b)=>a.sort_order-b.sort_order||a.title.localeCompare(b.title,"ko"));
  }
  async function loadRows(){
    const {data,error}=await sb.from("dori_library_books").select(columns).order("sort_order").order("title").limit(1000);
    if(error)throw error;rows=data||[];
  }
  function newId(title){
    const slug=String(title||"dori-book").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)||"dori-book";
    return slug+"-"+Date.now().toString(36);
  }
  function listPage(){
    content.innerHTML='<section class="library-admin-shell"><header class="library-admin-head"><div><span class="eyebrow">DORI ROYAL LOUNGE · EDITORIAL</span><h1>📚 라운지 서재 & 출판 관리</h1><p>새 책 제작, 장별 원고, 버전 복구, 회원 공개를 한곳에서 관리합니다.</p></div><div class="library-head-actions"><button class="secondary" id="libRefresh">↻ 새로고침</button><button class="primary" id="libNew">＋ 새 책 만들기</button></div></header><div class="library-admin-stats" id="libStats"></div><div class="library-admin-toolbar"><input id="libSearch" type="search" placeholder="책 제목, 저자, 장르 검색"><div class="library-status-filters"><button class="filter active" data-filter="all">전체</button><button class="filter" data-filter="published">공개 중</button><button class="filter" data-filter="draft">비공개 초안</button><button class="filter" data-filter="archived">보관함</button></div></div><div id="libGrid"></div></section>';
    $("#libNew").onclick=()=>editBook(null);
    $("#libRefresh").onclick=async()=>{try{await loadRows();drawList();toast("서재 목록을 새로고침했습니다.")}catch(e){toast(e.message,false)}};
    $("#libSearch").value=search;$("#libSearch").oninput=e=>{search=e.target.value;drawList()};
    document.querySelectorAll("[data-filter]").forEach(b=>{b.classList.toggle("active",b.dataset.filter===filter);b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("active",x===b));drawList()}});
    drawList();
  }
  function drawList(){
    const all=catalog();
    const live=all.filter(x=>x.is_published&&!x.is_archived).length;
    const drafts=all.filter(x=>!x.is_published&&!x.is_archived).length;
    $("#libStats").innerHTML=[["📚",all.length,"전체 도서"],["🌟",live,"회원 공개"],["✍️",all.filter(x=>x.chapters.some(c=>c.content.trim())).length,"원고 작성"],["📝",drafts,"비공개 초안"]].map(x=>'<article class="library-stat"><span>'+x[0]+'</span><div><b>'+x[1]+'</b><small>'+x[2]+'</small></div></article>').join("");
    const q=search.trim().toLowerCase();
    const list=all.filter(x=>(!q||[x.title,x.book_id,x.author,x.genre,x.description].join(" ").toLowerCase().includes(q))&&(filter==="all"||(filter==="published"&&x.is_published&&!x.is_archived)||(filter==="draft"&&!x.is_published&&!x.is_archived)||(filter==="archived"&&x.is_archived)));
    $("#libGrid").innerHTML=list.length?list.map(x=>{
      const status=x.is_archived?"보관됨":x.is_published?"회원 공개":"비공개 초안";
      const wc=x.chapters.reduce((n,c)=>n+words(c.content),0),cc=x.chapters.reduce((n,c)=>n+c.content.length,0);
      return '<article class="library-book-admin-card"><div class="library-book-admin-cover '+safe(x.cover)+'" data-accent="'+safe(x.accent)+'"><small>DORI ROYAL LIBRARY</small><span>'+(x.cover==="virus"?"◎":x.cover==="travel"?"✧":"▤")+'</span><b>'+safe(x.title)+'</b><i>'+safe(x.part+" · "+x.volume)+'</i></div><div class="library-book-admin-info"><div class="library-book-admin-meta"><span class="library-status '+(x.is_archived?"archived":x.is_published?"published":"draft")+'">'+status+'</span><span>'+safe(x.genre)+'</span></div><h3>'+safe(x.title)+'</h3><p>'+safe(x.subtitle||x.description||"소개가 없습니다.")+'</p><div class="library-book-admin-stats"><span>'+x.chapters.length+'개 장</span><span>'+wc.toLocaleString("ko-KR")+'단어</span><span>'+cc.toLocaleString("ko-KR")+'자</span></div><div class="library-card-actions"><button class="primary" data-edit="'+safe(x.book_id)+'">✎ 편집</button><button class="secondary" data-clone="'+safe(x.book_id)+'">⧉ 복제</button><button class="secondary" data-preview="'+safe(x.book_id)+'">👁 미리보기</button></div></div></article>';
    }).join(""):'<div class="library-empty"><div>📖</div><b>책이 없습니다.</b><p>새 책을 만들어 보세요.</p></div>';
    document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>editBook(b.dataset.edit));
    document.querySelectorAll("[data-clone]").forEach(b=>b.onclick=()=>editBook(b.dataset.clone,true));
    document.querySelectorAll("[data-preview]").forEach(b=>b.onclick=()=>previewSaved(b.dataset.preview));
  }
  function makeChapter(c,i,total){
    return '<article class="library-chapter-card"><div class="library-chapter-head"><b>CHAPTER '+String(i+1).padStart(2,"0")+'</b><div><button type="button" class="secondary" data-up="'+i+'" '+(!i?"disabled":"")+'>↑</button><button type="button" class="secondary" data-down="'+i+'" '+(i===total-1?"disabled":"")+'>↓</button><button type="button" class="secondary" data-copy="'+i+'">복제</button><button type="button" class="secondary" data-del="'+i+'" '+(total===1?"disabled":"")+'>삭제</button></div></div><label>장 제목<input class="library-chapter-title" maxlength="100" value="'+safe(c.title)+'"></label><label>본문<textarea class="library-chapter-content" rows="12" placeholder="이 장의 이야기를 입력하세요.">'+safe(c.content)+'</textarea></label><small class="library-chapter-count"></small></article>';
  }
  function readChapters(){return [...document.querySelectorAll(".library-chapter-card")].map(c=>({title:c.querySelector(".library-chapter-title").value,content:c.querySelector(".library-chapter-content").value}))}
  function readModel(){
    const cs=readChapters();if(!cs.length)cs.push({title:"제1장",content:""});
    cs[0].tableOfContents=$("#libToc").value.trim();
    return {book_id:$("#libId").value.trim(),title:$("#libTitle").value.trim(),subtitle:$("#libSubtitle").value.trim(),author:$("#libAuthor").value.trim(),part:$("#libPart").value.trim(),volume:$("#libVolume").value.trim(),genre:$("#libGenre").value.trim(),cover:$("#libCover").value,accent:$("#libAccent").value,description:$("#libDescription").value.trim(),sort_order:Number($("#libSort").value||100),is_published:$("#libPublished").checked,is_archived:$("#libArchived").checked,chapters:cs};
  }
  function paintChapters(cs){$("#libChapters").innerHTML=cs.map((c,i)=>makeChapter(c,i,cs.length)).join("");updateStats()}
  function updateStats(){
    if(!$("#libForm"))return;const m=readModel(),chars=m.chapters.reduce((n,c)=>n+c.content.length,0),wordsTotal=m.chapters.reduce((n,c)=>n+words(c.content),0);
    $("#libCounts").textContent=m.chapters.length+"개 장 · "+wordsTotal+"단어 · "+chars.toLocaleString("ko-KR")+"자 · 약 "+Math.ceil(wordsTotal/250)+"분";
    $("#libSideTitle").textContent=m.title||"새 책";$("#libSideMeta").textContent=[m.author,m.genre,m.volume].filter(Boolean).join(" · ");$("#libProgress").style.width=Math.min(100,chars/40)+"%";
    document.querySelectorAll(".library-chapter-card").forEach(c=>{const t=c.querySelector("textarea").value;c.querySelector("small").textContent=t.length+"자 · "+words(t)+"단어"});
  }
  function status(text,tone){const el=$("#libSaveStatus");if(el){el.textContent=text;el.dataset.tone=tone||"neutral"}}
  function storeDraft(){try{localStorage.setItem(draftKey,JSON.stringify({savedAt:new Date().toISOString(),data:readModel()}));status("● 이 기기에 임시 저장됨","local")}catch(e){status("● 임시 저장 실패","error")}}
  function scheduleDraft(){dirty=true;status("● 자동 저장 준비 중…","pending");clearTimeout(timer);timer=setTimeout(storeDraft,600);updateStats()}
  function editBook(id,clone=false){
    const original=id?catalog().find(x=>x.book_id===id):null;if(id&&!original)return toast("책을 찾을 수 없습니다.",false);
    book=original?normalize(original):normalize({book_id:"",title:"",chapters:[{title:"제1장",content:""}],is_published:false,is_archived:false});
    if(clone&&original)book=normalize({...original,book_id:"",title:original.title+" (복사본)",is_published:false,is_archived:false});
    const existing=!!original&&!clone;dirty=false;draftKey="dori-lounge-book-draft:"+state.user.id+":"+(book.book_id||"new");
    content.innerHTML='<section class="library-editor-shell"><div class="library-editor-top"><button class="back-link" id="libBack">← 서재 목록</button><span id="libSaveStatus" class="library-save-state">● 편집 중</span></div><div class="library-editor-heading"><div><span class="eyebrow">BOOK PRODUCTION STUDIO</span><h1>'+(existing?"책 편집":"새 책 제작")+'</h1><p>책의 정보와 장별 원고를 작성하고 공개 여부를 설정하세요.</p></div><div><button type="button" class="secondary" id="libPreview">👁 미리보기</button> <button type="button" class="secondary" id="libExport">↓ Markdown 내보내기</button> <button type="button" class="secondary" id="libImport">↑ 파일 불러오기</button><input type="file" id="libFile" accept=".txt,.md,text/plain,text/markdown" hidden></div></div><div class="library-editor-layout"><form id="libForm" class="library-book-form"><section class="library-editor-panel"><div class="library-panel-head"><div><small>01 · BOOK PROFILE</small><h2>책 정보</h2></div></div><div class="library-form-grid"><label class="library-field full">책 제목<input id="libTitle" required maxlength="120" value="'+safe(book.title)+'"></label><label class="library-field">책 ID<input id="libId" required pattern="[a-z0-9][a-z0-9-]{1,79}" maxlength="80" value="'+safe(book.book_id)+'" '+(existing?"readonly":"")+'></label><label class="library-field">저자<input id="libAuthor" maxlength="80" value="'+safe(book.author)+'"></label><label class="library-field">부제<input id="libSubtitle" maxlength="300" value="'+safe(book.subtitle)+'"></label><label class="library-field">장르<input id="libGenre" maxlength="60" value="'+safe(book.genre)+'"></label><label class="library-field">시리즈 / 부<input id="libPart" maxlength="80" value="'+safe(book.part)+'"></label><label class="library-field">권 정보<input id="libVolume" maxlength="60" value="'+safe(book.volume)+'"></label><label class="library-field">표지 스타일<select id="libCover">'+["book","virus","travel","royal","star","classic"].map(x=>'<option value="'+x+'" '+(book.cover===x?"selected":"")+'>'+({book:"클래식",virus:"돌돌바이러스",travel:"여행",royal:"로열",star:"별빛",classic:"고전"}[x])+'</option>').join("")+'</select></label><label class="library-field">표지 색상<select id="libAccent">'+["blue","sand","teal","rose","gold"].map(x=>'<option value="'+x+'" '+(book.accent===x?"selected":"")+'>'+({blue:"블루",sand:"샌드",teal:"틸",rose:"로즈",gold:"골드"}[x])+'</option>').join("")+'</select></label><label class="library-field">정렬 순서<input id="libSort" type="number" min="0" max="99999" value="'+book.sort_order+'"></label><label class="library-field full">책 소개<textarea id="libDescription" rows="3" maxlength="1000">'+safe(book.description)+'</textarea></label><label class="library-field full">목차 / 안내<textarea id="libToc" rows="3" maxlength="6000">'+safe(book.toc)+'</textarea></label></div><div class="library-publish-controls"><label class="library-toggle"><input id="libPublished" type="checkbox" '+(book.is_published?"checked":"")+'><span><b>회원에게 공개</b><small>공개된 책만 라운지 서재에 표시됩니다.</small></span></label><label class="library-toggle"><input id="libArchived" type="checkbox" '+(book.is_archived?"checked":"")+'><span><b>보관함으로 이동</b><small>보관하면 회원 서재에서 숨겨집니다.</small></span></label></div></section><section class="library-editor-panel"><div class="library-panel-head"><div><small>02 · MANUSCRIPT</small><h2>장별 원고</h2><p>장 추가·복제·삭제와 순서 변경을 지원합니다.</p></div><button type="button" class="primary" id="libAddChapter">＋ 장 추가</button></div><div class="library-writing-tools"><button type="button" class="secondary" data-template="프롤로그">프롤로그</button><button type="button" class="secondary" data-template="에필로그">에필로그</button><button type="button" class="secondary" id="libClean">✦ 본문 정리</button></div><div id="libChapters" class="library-chapter-list">'+book.chapters.map((c,i)=>makeChapter(c,i,book.chapters.length)).join("")+'</div><div id="libCounts" class="library-manuscript-stats"></div></section><section class="library-editor-panel" id="libVersions" '+(existing?"":"hidden")+'><div class="library-panel-head"><div><small>03 · VERSION HISTORY</small><h2>이전 원고 복구</h2><p>저장 전에 기존 원고를 버전별로 보관합니다.</p></div><button type="button" class="secondary" id="libReload">↻ 새로고침</button></div><div id="libVersionList"></div></section><div class="library-editor-actions"><button type="button" class="secondary" id="libCancel">취소</button><button type="button" class="secondary" id="libSave">💾 저장</button><button type="button" class="primary" id="libStay">저장하고 계속 편집</button><button type="button" class="primary" id="libPublish">저장 및 공개</button></div><p class="library-editor-footnote">임시 저장은 이 브라우저에만 보관됩니다. 서버 저장 후 회원 서재에 반영됩니다.</p></form><aside class="library-editor-side"><div class="library-side-card"><span>LIVE STATUS</span><h3 id="libSideTitle">'+safe(book.title||"새 책")+'</h3><p id="libSideMeta"></p><div class="library-side-progress"><span id="libProgress"></span></div></div><div class="library-side-card"><span>WRITING GUIDE</span><h3>읽기 좋은 책 만들기</h3><ul><li>한 장에 중심 주제 하나 담기</li><li>대화는 문단을 나누기</li><li>미리보기로 흐름 확인하기</li><li>공개 전에 전체 원고 점검하기</li></ul></div><div class="library-side-card"><span>SHORTCUTS</span><p>Ctrl+S 저장<br>Ctrl+Shift+P 미리보기<br>Esc 닫기</p></div></aside></div><div class="library-preview-modal" id="libPreviewModal" hidden><section class="library-preview-window"><header><h2 id="libPreviewTitle"></h2><button type="button" class="secondary" id="libClosePreview">닫기 ×</button></header><div class="library-preview-body" id="libPreviewBody"></div></section></div></section>';
    bindEditor(existing);
    try{const saved=JSON.parse(localStorage.getItem(draftKey)||"null");if(saved?.data){const banner=document.createElement("div");banner.className="library-draft-banner";banner.innerHTML='<b>↻ 임시 저장본이 있습니다.</b><small>'+safe(new Date(saved.savedAt).toLocaleString("ko-KR"))+'</small><button class="secondary" id="libRestore">복구</button><button class="secondary" id="libDiscard">삭제</button>';$("#libForm").prepend(banner);$("#libRestore").onclick=()=>{applyDraft(saved.data);banner.remove();scheduleDraft();toast("임시 원고를 복구했습니다.")};$("#libDiscard").onclick=()=>{localStorage.removeItem(draftKey);banner.remove();toast("임시 저장본을 삭제했습니다.")}}}catch(e){}
    if(existing)loadVersions(book.book_id);updateStats();
  }
  function applyDraft(m){
    const ids={book_id:"libId",title:"libTitle",subtitle:"libSubtitle",author:"libAuthor",part:"libPart",volume:"libVolume",genre:"libGenre",cover:"libCover",accent:"libAccent",sort_order:"libSort",description:"libDescription"};
    Object.keys(ids).forEach(k=>$("#"+ids[k]).value=m[k]??"");
    $("#libToc").value=m.chapters?.[0]?.tableOfContents||"";
    $("#libPublished").checked=!!m.is_published;$("#libArchived").checked=!!m.is_archived;
    paintChapters(m.chapters||[{title:"제1장",content:""}]);
  }
  function bindEditor(existing){
    const form=$("#libForm");
    form.addEventListener("input",e=>{if(e.target.id==="libTitle"&&!existing&&!$("#libId").dataset.touched)$("#libId").value=newId(e.target.value);scheduleDraft()});
    form.addEventListener("change",scheduleDraft);
    $("#libId").addEventListener("input",e=>{e.target.dataset.touched="1";scheduleDraft()});
    form.addEventListener("click",e=>{
      const btn=e.target.closest("[data-up],[data-down],[data-copy],[data-del]");
      if(btn){
        const index=Number(btn.dataset.up??btn.dataset.down??btn.dataset.copy??btn.dataset.del),list=readChapters();
        if(btn.hasAttribute("data-up")&&index>0)[list[index-1],list[index]]=[list[index],list[index-1]];
        if(btn.hasAttribute("data-down")&&index<list.length-1)[list[index+1],list[index]]=[list[index],list[index+1]];
        if(btn.hasAttribute("data-copy"))list.splice(index+1,0,{...list[index],title:list[index].title+" (복사)"});
        if(btn.hasAttribute("data-del")&&list.length>1)list.splice(index,1);
        paintChapters(list);scheduleDraft();return;
      }
      const template=e.target.closest("[data-template]");
      if(template){const list=readChapters();list.push({title:template.dataset.template,content:""});paintChapters(list);scheduleDraft()}
    });
    $("#libAddChapter").onclick=()=>{const list=readChapters();list.push({title:"제"+(list.length+1)+"장",content:""});paintChapters(list);document.querySelectorAll(".library-chapter-content").at(-1)?.focus();scheduleDraft()};
    $("#libClean").onclick=()=>{if(!confirm("줄 끝 공백과 연속 빈 줄을 정리할까요?"))return;document.querySelectorAll(".library-chapter-content").forEach(x=>x.value=x.value.split(/\r?\n/).map(y=>y.trimEnd()).join("\n").replace(/\n{3,}/g,"\n\n").trim());scheduleDraft();toast("본문을 정리했습니다.")};
    $("#libPreview").onclick=preview;$("#libClosePreview").onclick=()=>$("#libPreviewModal").hidden=true;$("#libPreviewModal").onclick=e=>{if(e.target.id==="libPreviewModal")e.currentTarget.hidden=true};
    $("#libExport").onclick=exportBook;$("#libImport").onclick=()=>$("#libFile").click();$("#libFile").onchange=e=>{importBook(e.target.files?.[0]);e.target.value=""};
    $("#libSave").onclick=()=>saveBook(null,false);$("#libStay").onclick=()=>saveBook(null,true);$("#libPublish").onclick=()=>saveBook(true,false);
    $("#libBack").onclick=leaveEditor;$("#libCancel").onclick=leaveEditor;if(existing)$("#libReload").onclick=()=>loadVersions(book.book_id);
    if(window.__doriLibraryShortcut)document.removeEventListener("keydown",window.__doriLibraryShortcut);
    window.__doriLibraryShortcut=shortcut;
    document.addEventListener("keydown",window.__doriLibraryShortcut);updateStats();
  }
  function leaveEditor(){if(dirty&&!confirm("임시 저장본을 보관하고 목록으로 돌아갈까요?"))return;clearTimeout(timer);listPage()}
  function preview(){
    const m=readModel();$("#libPreviewTitle").textContent=m.title;const body=$("#libPreviewBody");body.replaceChildren();
    const intro=document.createElement("p");intro.textContent=[m.subtitle,m.author].filter(Boolean).join(" · ");body.append(intro);
    m.chapters.forEach((c,i)=>{const section=document.createElement("section"),h=document.createElement("h3"),p=document.createElement("p");h.textContent=c.title||"제"+(i+1)+"장";p.textContent=c.content||"아직 내용이 없습니다.";section.append(h,p);body.append(section)});
    $("#libPreviewModal").hidden=false;
  }
  function previewSaved(id){
    const b=catalog().find(x=>x.book_id===id);if(!b)return;const overlay=document.createElement("div");overlay.className="library-preview-modal";
    const panel=document.createElement("section");panel.className="library-preview-window";const head=document.createElement("header"),h=document.createElement("h2"),close=document.createElement("button");h.textContent=b.title;close.className="secondary";close.textContent="닫기 ×";close.onclick=()=>overlay.remove();head.append(h,close);panel.append(head);
    const body=document.createElement("div");body.className="library-preview-body";b.chapters.forEach((c,i)=>{const section=document.createElement("section"),title=document.createElement("h3"),p=document.createElement("p");title.textContent=c.title||"제"+(i+1)+"장";p.textContent=c.content;section.append(title,p);body.append(section)});panel.append(body);overlay.append(panel);overlay.onclick=e=>{if(e.target===overlay)overlay.remove()};document.body.append(overlay);
  }
  function exportBook(){
    const m=readModel(),text=["# "+m.title,m.subtitle,"저자: "+m.author,"시리즈: "+m.part+" · "+m.volume,"",...m.chapters.flatMap((c,i)=>["## "+(c.title||"제"+(i+1)+"장"),"",c.content,""])].join("\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF"+text],{type:"text/markdown;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download=(m.title||"dori-book")+".md";a.click();URL.revokeObjectURL(url);toast("Markdown 원고를 내보냈습니다.");
  }
  function importBook(file){
    if(!file)return;const reader=new FileReader();reader.onload=()=>{const text=String(reader.result||"").replace(/^\uFEFF/,"");if(!confirm("불러온 파일로 현재 원고를 바꿀까요?"))return;
      const out=[];let currentChapter=null;text.replace(/\r\n?/g,"\n").split("\n").forEach(line=>{const m=line.match(/^#{1,3}\s+(.+)$/);if(m){if(currentChapter)out.push(currentChapter);currentChapter={title:m[1].slice(0,100),content:""}}else if(currentChapter)currentChapter.content+=(currentChapter.content?"\n":"")+line});
      if(currentChapter)out.push(currentChapter);if(!out.length)out.push({title:"제1장",content:text});paintChapters(out);scheduleDraft();toast(out.length+"개 장을 불러왔습니다.");
    };reader.onerror=()=>toast("파일을 읽지 못했습니다.",false);reader.readAsText(file,"UTF-8");
  }
  async function loadVersions(id){
    const box=$("#libVersionList");if(!box)return;box.textContent="버전 기록을 불러오는 중…";
    const {data,error}=await sb.from("dori_library_book_revisions").select("id,revision_no,snapshot,created_at").eq("book_id",id).order("revision_no",{ascending:false}).limit(20);
    if(error){box.textContent="버전 기록 오류: "+error.message;return}
    if(!data?.length){box.textContent="아직 이전 버전이 없습니다. 다음 수정부터 자동 보관됩니다.";return}
    box.innerHTML=data.map(v=>'<article class="library-revision-row"><div><b>버전 '+v.revision_no+'</b><small>'+safe(formatDate(v.created_at))+'</small></div><button type="button" class="secondary" data-revision="'+v.id+'">불러오기</button></article>').join("");
    box.querySelectorAll("[data-revision]").forEach(btn=>btn.onclick=()=>{const v=data.find(x=>String(x.id)===btn.dataset.revision);if(!v||!confirm("이전 원고를 편집기에 불러올까요? 현재 편집 내용은 교체됩니다."))return;applyDraft(v.snapshot);scheduleDraft();toast("이전 버전을 불러왔습니다. 저장해야 반영됩니다.")});
  }
  async function saveBook(publish,stay){
    clearTimeout(timer);const m=readModel();if(!m.book_id)m.book_id=newId(m.title);
    if(!/^[a-z0-9][a-z0-9-]{1,79}$/.test(m.book_id))return toast("책 ID는 영문 소문자·숫자·하이픈 2~80자로 입력해 주세요.",false);
    if(!m.title)return toast("책 제목을 입력해 주세요.",false);if(m.chapters.length>200)return toast("책은 최대 200개 장까지 만들 수 있습니다.",false);
    if(publish===true&&!m.chapters.some(c=>c.content.trim()))return toast("공개 전에 본문을 작성해 주세요.",false);
    if(publish!==null)m.is_published=publish;if(m.is_archived)m.is_published=false;
    const buttons=["#libSave","#libStay","#libPublish"].map(x=>$(x));buttons.forEach(b=>b.disabled=true);status("● 서버 저장 중…","pending");
    try{
      const old=rows.find(x=>x.book_id===m.book_id);
      if(old){
        const {data:latest,error:latestError}=await sb.from("dori_library_book_revisions").select("revision_no").eq("book_id",m.book_id).order("revision_no",{ascending:false}).limit(1);
        if(latestError)throw latestError;const revision=(latest?.[0]?.revision_no||0)+1;
        const {error:revError}=await sb.from("dori_library_book_revisions").insert({book_id:m.book_id,revision_no:revision,snapshot:old,created_by:state.user.id});
        if(revError)throw new Error("이전 원고 백업에 실패해 저장을 중단했습니다: "+revError.message);
      }
      const payload={...m,updated_by:state.user.id,created_by:old?.created_by||state.user.id,updated_at:new Date().toISOString()};
      const {error}=await sb.from("dori_library_books").upsert(payload,{onConflict:"book_id"});if(error)throw error;
      localStorage.removeItem(draftKey);localStorage.removeItem("dori-lounge-book-draft:"+state.user.id+":"+m.book_id);dirty=false;
      toast(m.is_archived?"책을 보관했습니다.":m.is_published?"라운지 서재에 공개했습니다.":"비공개 초안으로 저장했습니다.");
      await loadRows();if(stay){draftKey="dori-lounge-book-draft:"+state.user.id+":"+m.book_id;$("#libId").value=m.book_id;$("#libVersions").hidden=false;status("● 서버 저장 완료","local");await loadVersions(m.book_id)}else listPage();
    }catch(e){console.error(e);status("● 저장 실패 · 임시 원고 보존","error");storeDraft();toast(e.message||"저장하지 못했습니다.",false)}
    finally{buttons.forEach(b=>b.disabled=false)}
  }
  function shortcut(e){if(!$("#libForm"))return;const mod=e.ctrlKey||e.metaKey;if(mod&&e.key.toLowerCase()==="s"){e.preventDefault();saveBook(null,true)}if(mod&&e.shiftKey&&e.key.toLowerCase()==="p"){e.preventDefault();preview()}if(e.key==="Escape"&&$("#libPreviewModal"))$("#libPreviewModal").hidden=true}
  try{listPage();await loadRows();drawList()}catch(e){console.error(e);content.innerHTML='<div class="panel"><h2>서재를 불러오지 못했습니다.</h2><p>'+esc(e.message)+'</p></div>'}
}