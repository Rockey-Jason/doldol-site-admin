const cfg = window.DORI_ADMIN_CONFIG || {};
// Match the isolated auth storage used by the admin shell. This lets the
// editor reuse the already verified passkey session instead of looking for
// a separate default Supabase session.
const sb = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: "sb-scttowfhygcpdirrekqm-admin-center-auth",
    experimental: { passkey: true }
  }
});
const $ = s => document.querySelector(s);

const params = new URLSearchParams(location.search);
const issueParam = params.get("issue");
const isNew = params.get("new") === "1";

const state = {
  user: null,
  profile: null,
  row: null,
  issueRows: [],
  currentIssue: null,
  editing: false,
  isNew: false
};


/* =========================================================
   기본 유틸
========================================================= */

function esc(v) {
  return String(v ?? "").replace(
    /[&<>"']/g,
    m => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[m])
  );
}

function toast(msg, ok = true) {
  const el = $("#editorToast");
  if (!el) return;

  el.textContent = msg;
  el.className = ok ? "show ok" : "show";

  clearTimeout(window.__editorToast);

  window.__editorToast = setTimeout(() => {
    el.className = "";
  }, 2800);
}

function formatDate(v) {
  if (!v) return "";

  const d = new Date(v);

  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("ko-KR");
}


/* =========================================================
   문제 유형 변환
========================================================= */

/*
  DB question_type_enum

    multiple
    subjective

  관리자 사이트에서 사용하는 값

    multiple_choice
    short_answer

  DB → 화면
*/
function dbQuestionTypeToUi(value) {
  const type = String(value ?? "").trim().toLowerCase();

  if (type === "multiple") {
    return "multiple_choice";
  }

  if (type === "subjective") {
    return "short_answer";
  }
  if (type === "survey") return "survey";

  /*
    혹시 이전 데이터에 이미 UI 값이 들어있다면
    그대로 사용할 수 있도록 처리
  */
  if (type === "multiple_choice") {
    return "multiple_choice";
  }

  if (type === "short_answer") {
    return "short_answer";
  }
  if (type === "survey") return "survey";

  /*
    현재 DB enum에는 ox가 없지만,
    기존 데이터가 있을 경우 화면에서 유지
  */
  if (type === "ox") {
    return "ox";
  }

  return "multiple_choice";
}


/*
  화면 → RPC

    multiple_choice → multiple
    short_answer    → subjective
*/
function uiQuestionTypeToDb(value) {
  const type = String(value ?? "").trim().toLowerCase();

  if (type === "multiple_choice") {
    return "multiple";
  }

  if (type === "short_answer") {
    return "subjective";
  }
  if (type === "survey") return "survey";

  /*
    이미 DB 값이 들어온 경우도 안전하게 처리
  */
  if (type === "multiple") {
    return "multiple";
  }

  if (type === "subjective") {
    return "subjective";
  }

  /*
    현재 DB enum에는 ox가 없으므로
    ox는 저장 단계에서 별도 오류를 내도록 함.
  */
  if (type === "ox") {
    return "ox";
  }

  return "";
}


/* =========================================================
   퀴즈 상태
========================================================= */

function isQuizReady(r) {
  if (!r) return false;

  const q = String(r.question ?? "").trim();
  const a = String(r.answer ?? "").trim();

  const type = String(
    r.question_type ?? "multiple"
  ).trim().toLowerCase();

  const choices = [1, 2, 3, 4, 5]
    .map(n => String(r[`choice${n}`] ?? "").trim())
    .filter(Boolean);

  /*
    DB 기준:
      subjective → 주관식
  */
  if (type === "survey") return Boolean(q);
  if (
    type === "subjective" ||
    type === "short_answer"
  ) {
    return Boolean(q && a);
  }

  /*
    객관식
  */
  return Boolean(q && a && choices.length);
}


function answerNumber(v) {
  const s = String(v ?? "").trim();

  if (/^[1-5]$/.test(s)) {
    return Number(s);
  }

  const m = s.match(/[1-5]/);

  return m ? Number(m[0]) : 0;
}


/* =========================================================
   이동
========================================================= */

function goList() {
  window.location.assign("./index.html#news");
}

$("#backList").onclick = goList;
$("#backAdmin").onclick = () => window.location.assign("./index.html");


/* =========================================================
   초기 실행
========================================================= */

async function boot() {
  try {
    const {
      data: { session },
      error
    } = await sb.auth.getSession();

    if (error) throw error;

    if (!session?.user) {
      throw new Error(
        "관리자 센터에서 먼저 로그인해 주세요."
      );
    }

    // Require the same server-verified admin session as the admin center.
    // Passkey login is therefore accepted, but a merely cached/unverified
    // session cannot open the editor.
    const { data: authorized, error: authzError } =
      await sb.rpc("admin_is_authorized");

    if (authzError || authorized !== true) {
      throw new Error("관리자 인증이 확인되지 않았습니다. 관리자 센터에서 다시 신체 인식 로그인해 주세요.");
    }

    state.user = session.user;

    const {
      data,
      error: pe
    } = await sb
      .from("users")
      .select("*")
      .eq("user_id", String(session.user.id))
      .single();

    if (pe) throw pe;

    if (
      data.is_admin !== true ||
      Number(data.user_level || 0) < 10
    ) {
      throw new Error("관리자 권한이 없습니다.");
    }

    state.profile = data;

    const { data: issueRows, error: issueListError } = await sb
      .from("rockey_news")
      .select("news_number,rockey_news,question,question_type,choice1,choice2,choice3,choice4,choice5,answer")
      .order("news_number", { ascending: true });
    if (issueListError) throw issueListError;
    state.issueRows = issueRows || [];

    $("#editorUser").textContent =
      data.name ||
      data.login_id ||
      session.user.email ||
      "ADMIN";

    $("#editorApp").classList.remove("hidden");

    await loadIssue();

  } catch (e) {
    console.error(e);

    $("#editorAuthText").textContent =
      e.message ||
      "관리자 인증에 실패했습니다.";

    $("#editorAuth").classList.remove("hidden");
  }
}


/* =========================================================
   신문 불러오기
========================================================= */

async function loadIssue() {
  if (isNew) {
    const next = Number(issueParam);
    state.isNew = true;
    state.editing = true;
    state.currentIssue = Number.isInteger(next) && next > 0 ? next : getNextIssueNumber();
    state.row = createEmptyIssue(state.currentIssue);
    renderEditor();
    return;
  }

  if (!issueParam) {
    showNotice("회차 번호가 없습니다.", true);
    return;
  }
  await loadIssueNumber(Number(issueParam), false);
}

function getNextIssueNumber() {
  return Math.max(0, ...state.issueRows.map(row => Number(row.news_number) || 0)) + 1;
}

function createEmptyIssue(number) {
  return {
    news_number: number, rockey_news: "", question: "",
    question_type: "multiple_choice",
    choice1: "", choice2: "", choice3: "", choice4: "", choice5: "", answer: ""
  };
}

async function loadIssueNumber(number, createIfMissing = false) {
  const target = Number(number);
  if (!Number.isInteger(target) || target < 1) {
    toast("올바른 신문 회차를 선택하세요.", false);
    return;
  }

  let row = state.issueRows.find(item => Number(item.news_number) === target);
  if (!row) {
    const { data, error } = await sb.from("rockey_news")
      .select("news_number,rockey_news,question,question_type,choice1,choice2,choice3,choice4,choice5,answer")
      .eq("news_number", target).maybeSingle();
    if (error) throw error;
    row = data;
  }

  state.currentIssue = target;
  state.isNew = !row && createIfMissing;
  state.editing = state.isNew;
  state.row = row
    ? { ...row, question_type: dbQuestionTypeToUi(row.question_type) }
    : state.isNew
      ? createEmptyIssue(target)
      : null;

  if (!state.row) {
    showNotice(`제${esc(target)}호 데이터를 찾을 수 없습니다.`, true);
    return;
  }

  history.replaceState(null, "", `./editor.html?${state.isNew ? "new=1&" : ""}issue=${encodeURIComponent(target)}`);
  state.isNew ? renderEditor() : renderView();
}

function renderIssueNavigation() {
  const current = Number(state.row?.news_number || state.currentIssue || 0);
  const numbers = [...new Set(state.issueRows.map(row => Number(row.news_number)).filter(n => Number.isInteger(n) && n > 0))].sort((a,b) => a-b);
  if (current && !numbers.includes(current) && state.isNew) numbers.push(current);
  numbers.sort((a,b) => a-b);
  const index = numbers.indexOf(current);
  const previous = index > 0 ? numbers[index - 1] : null;
  const next = index >= 0 && index < numbers.length - 1 ? numbers[index + 1] : null;
  return `
    <section class="issue-navigation" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 22px;padding:14px 16px;border:1px solid rgba(130,155,220,.2);border-radius:16px;background:rgba(15,28,62,.55)">
      <strong style="color:#dce6ff;margin-right:auto">🗂 신문 회차 이동</strong>
      <button type="button" class="secondary" id="previousIssue" ${previous ? "" : "disabled"}>← 이전 호</button>
      <label style="display:flex;align-items:center;gap:8px;color:#b9c8e8;font-size:13px">원하는 호수
        <select id="issuePicker" style="min-width:130px;padding:10px 12px;border-radius:10px;background:#101735;color:#fff;border:1px solid #34436e">
          ${numbers.map(n => `<option value="${n}" ${n===current?"selected":""}>제${n}호</option>`).join("")}
        </select>
      </label>
      <button type="button" class="secondary" id="nextIssue" ${next ? "" : "disabled"}>${next ? "다음 호 →" : "다음 호 없음"}</button>
      <button type="button" class="primary" id="createNextIssue">＋ 다음 돌이신문 만들기</button>
    </section>`;
}

function bindIssueNavigation() {
  const navigate = async (number, createIfMissing = false) => {
    if (state.editing) {
      if (!confirm("작성 중인 내용은 이 기기에 임시 저장되어 있어요. 다른 신문으로 이동할까요?")) return;
      clearTimeout(newsDraftTimer);
      persistNewsDraftNow();
    }
    try { await loadIssueNumber(number, createIfMissing); }
    catch (error) { console.error(error); toast(error.message || "신문을 불러오지 못했습니다.", false); }
  };
  const picker = $("#issuePicker");
  if (picker) picker.onchange = () => navigate(picker.value);
  const previous = $("#previousIssue");
  if (previous) previous.onclick = () => {
    const nums = state.issueRows.map(x => Number(x.news_number)).sort((a,b)=>a-b);
    const i = nums.indexOf(Number(state.row.news_number));
    if (i > 0) navigate(nums[i-1]);
  };
  const next = $("#nextIssue");
  if (next) next.onclick = () => {
    const nums = state.issueRows.map(x => Number(x.news_number)).sort((a,b)=>a-b);
    const i = nums.indexOf(Number(state.row.news_number));
    if (i >= 0 && i < nums.length-1) navigate(nums[i+1]);
  };
  const create = $("#createNextIssue");
  if (create) create.onclick = () => {
    if (state.editing) {
      if (!confirm("작성 중인 내용은 이 기기에 임시 저장되어 있어요. 다음 호를 새로 만들까요?")) return;
      clearTimeout(newsDraftTimer);
      persistNewsDraftNow();
    }
    const number = getNextIssueNumber();
    loadIssueNumber(number, true).catch(error => toast(error.message || "새 신문을 만들지 못했습니다.", false));
  };
}


/* =========================================================
   알림
========================================================= */

function showNotice(msg, error = false) {
  const n = $("#editorNotice");

  n.textContent = msg;

  n.className =
    `editor-notice ${error ? "error" : ""}`;

  n.classList.remove("hidden");

  $("#issueView").innerHTML = "";
}


/* =========================================================
   상세 보기
========================================================= */

function renderView() {

  state.editing = false;
  const r = state.row;

  const ready = isQuizReady(r);

  const num = esc(r.news_number);

  const choices = [1, 2, 3, 4, 5]
    .map(n => ({
      n,
      text: r[`choice${n}`]
    }))
    .filter(x =>
      String(x.text ?? "").trim()
    );

  const ans = answerNumber(r.answer);


  /*
    화면에 표시할 문제 유형
  */
  const uiType =
    dbQuestionTypeToUi(r.question_type);


  const typeLabel =
    uiType === "multiple_choice"
      ? "객관식"
      : uiType === "short_answer"
        ? "주관식"
        : uiType === "ox"
          ? "OX"
          : "";


  $("#issueView").innerHTML = `

    ${renderIssueNavigation()}

    <section class="issue-hero">

      <div class="issue-kicker">
        DORI NEWS · ${num}
      </div>

      <div class="issue-hero-line">

        <div>

          <h1>제${num}호</h1>

          <p>
            ${
              ready
                ? "신문과 퀴즈가 모두 준비되어 있습니다."
                : "신문은 확인되었지만 퀴즈가 아직 작성되지 않았습니다."
            }
          </p>

        </div>

        <span class="big-status ${ready ? "ready" : "missing"}">
          ${ready ? "✓ COMPLETE" : "! QUIZ MISSING"}
        </span>

      </div>

    </section>


    <section class="content-preview-grid">


      <!-- 신문 -->

      <article class="content-card news-preview-card">

        <div class="content-card-head">

          <span class="round-icon">📰</span>

          <div>

            <span class="eyebrow">
              NEWS ARTICLE
            </span>

            <h2>돌이신문</h2>

          </div>

        </div>

        <div class="article-body">

          ${
            r.rockey_news
              ? esc(r.rockey_news)
                  .replace(/\n/g, "<br>")
              : '<div class="empty-inline">신문 내용이 아직 없습니다.</div>'
          }

        </div>

      </article>


      <!-- 퀴즈 -->

      <article class="content-card quiz-preview-card">

        <div class="content-card-head">

          <span class="round-icon">❓</span>

          <div>

            <span class="eyebrow">
              QUIZ
            </span>

            <h2>돌이퀴즈</h2>

          </div>

          <span class="quiz-state ${ready ? "ready" : "missing"}">

            ${ready ? "작성됨" : "미작성"}

          </span>

        </div>


        ${
          r.question

            ? `

              <div class="question-box">

                <small>
                  QUESTION
                </small>

                <div style="
                  display:flex;
                  align-items:center;
                  gap:10px;
                  margin-bottom:10px;
                ">

                  <h3 style="margin:0;">
                    ${esc(r.question)}
                  </h3>

                  ${
                    typeLabel
                      ? `<span style="
                          display:inline-flex;
                          align-items:center;
                          padding:5px 10px;
                          border-radius:999px;
                          background:rgba(80,120,255,.12);
                          border:1px solid rgba(100,140,255,.25);
                          font-size:12px;
                          white-space:nowrap;
                        ">${typeLabel}</span>`
                      : ""
                  }

                </div>

              </div>


              ${
                uiType === "multiple_choice"

                  ? `

                    <div class="choice-preview">

                      ${choices.map(x => `

                        <div class="choice ${x.n === ans ? "answer" : ""}">

                          <span>${x.n}</span>

                          <b>
                            ${esc(x.text)}
                          </b>

                          ${
                            x.n === ans
                              ? "<i>정답</i>"
                              : ""
                          }

                        </div>

                      `).join("")}

                    </div>

                  `

                  : uiType === "short_answer"

                    ? `

                      <div class="answer-box">

                        정답

                        <strong>
                          ${esc(r.answer)}
                        </strong>

                      </div>

                    `

                    : ""

              }


              ${
                uiType === "multiple_choice"

                  ? `

                    <div class="answer-box">

                      정답

                      <strong>
                        ${
                          ans
                            ? `${ans}번`
                            : esc(r.answer)
                        }
                      </strong>

                    </div>

                  `

                  : ""

              }

            `

            : `

              <div class="missing-quiz">

                <div>❓</div>

                <b>
                  퀴즈가 아직 작성되지 않았습니다.
                </b>

                <span>
                  편집 화면에서 문제와 선택지를 작성할 수 있습니다.
                </span>

              </div>

            `
        }

      </article>

    </section>


    <div class="editor-actions">

      <button
        class="secondary"
        id="backToList2"
      >
        ← 목록으로
      </button>

      <button
        class="primary editor-main-btn"
        id="editIssue"
      >
        ✎ ${
          ready
            ? "내용 수정"
            : "퀴즈 작성 / 내용 수정"
        }
      </button>

    </div>

  `;


  bindIssueNavigation();
  $("#backToList2").onclick = goList;

  $("#editIssue").onclick = () => {

    state.editing = true;

    renderEditor();

  };

}



/* =========================================================
   신문 작성 편의 도구
========================================================= */
function getNewsDraftKey(number) {
  const userId = state.user?.id || "admin";
  return "dori-news-draft:v1:" + userId + ":" + Number(number || state.currentIssue || 0);
}

function readNewsForm() {
  const selected = document.querySelector('input[name="answer"]:checked');
  return {
    news_number: Number($("#newsNumber")?.value || state.currentIssue),
    rockey_news: $("#newsText")?.value || "",
    question: $("#question")?.value || "",
    question_type: $("#questionType")?.value || "multiple_choice",
    choice1: $("#choice1")?.value || "",
    choice2: $("#choice2")?.value || "",
    choice3: $("#choice3")?.value || "",
    choice4: $("#choice4")?.value || "",
    choice5: $("#choice5")?.value || "",
    answer: ($("#answerRaw")?.value || "").trim() || selected?.value || ""
  };
}

function applyNewsForm(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return;
  const fields = {
    newsNumber: "news_number", newsText: "rockey_news",
    question: "question", questionType: "question_type",
    choice1: "choice1", choice2: "choice2", choice3: "choice3",
    choice4: "choice4", choice5: "choice5", answerRaw: "answer"
  };
  Object.keys(fields).forEach(id => {
    const el = $("#" + id);
    if (el && snapshot[fields[id]] !== undefined) el.value = snapshot[fields[id]] ?? "";
  });
  document.querySelectorAll('input[name="answer"]').forEach(el => {
    el.checked = String(snapshot.answer || "") === el.value;
  });
  toggleNewsQuizFields();
  updateNewsStats();
}

function setNewsSaveState(message, tone) {
  const el = $("#saveState");
  if (!el) return;
  el.textContent = message;
  el.dataset.tone = tone || "neutral";
}

function updateNewsStats() {
  const text = $("#newsText")?.value || "";
  const chars = text.length;
  const noSpaces = text.replace(/\s/g, "").length;
  const lines = text ? text.split(/\r\n|\r|\n/).length : 0;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const paragraphs = text.trim() ? text.trim().split(/\n\s*\n/).length : 0;
  const readMinutes = chars ? Math.max(1, Math.ceil(chars / 600)) : 0;
  const set = (id, value) => { const el = $("#" + id); if (el) el.textContent = String(value); };
  set("newsCharCount", chars.toLocaleString("ko-KR"));
  set("newsNoSpaceCount", noSpaces.toLocaleString("ko-KR"));
  set("newsLineCount", lines.toLocaleString("ko-KR"));
  set("newsWordCount", words.toLocaleString("ko-KR"));
  set("newsParagraphCount", paragraphs.toLocaleString("ko-KR"));
  set("newsReadTime", readMinutes ? "약 " + readMinutes + "분" : "0분");
  const progress = $("#newsWritingProgress");
  if (progress) progress.style.width = Math.min(100, chars / 30) + "%";
}

let newsDraftTimer = null;
function persistNewsDraftNow() {
  if (!$("#issueForm") || !$("#newsText")) return false;
  try {
    const draft = { version: 1, savedAt: new Date().toISOString(), data: readNewsForm() };
    localStorage.setItem(getNewsDraftKey(state.row?.news_number), JSON.stringify(draft));
    return true;
  } catch (error) {
    console.warn("로컬 임시 저장 실패:", error);
    return false;
  }
}
function scheduleNewsDraftSave() {
  clearTimeout(newsDraftTimer);
  setNewsSaveState("● 자동 저장 준비 중…", "pending");
  newsDraftTimer = setTimeout(() => {
    if (persistNewsDraftNow()) setNewsSaveState("● 이 기기에 임시 저장됨", "local");
    else setNewsSaveState("● 자동 저장을 사용할 수 없음", "error");
  }, 500);
}

function inspectNewsDraft() {
  const panel = $("#newsDraftRecovery");
  if (!panel) return;
  try {
    const raw = localStorage.getItem(getNewsDraftKey(state.row?.news_number));
    const draft = raw ? JSON.parse(raw) : null;
    const current = state.row || {};
    const body = draft?.data || {};
    const differs = draft && [
      "news_number","rockey_news","question","question_type",
      "choice1","choice2","choice3","choice4","choice5","answer"
    ].some(key => String(body[key] ?? "") !== String(current[key] ?? ""));
    const recent = draft?.savedAt && Date.now() - new Date(draft.savedAt).getTime() < 30 * 24 * 60 * 60 * 1000;
    if (differs && recent) {
      panel.hidden = false;
      const label = $("#newsDraftRecoveryText");
      if (label) label.textContent = "이 기기에 " + new Date(draft.savedAt).toLocaleString("ko-KR") + " 임시 저장본이 있습니다.";
    } else {
      panel.hidden = true;
    }
  } catch (error) {
    console.warn("임시 저장본 확인 실패:", error);
    panel.hidden = true;
  }
}

function recoverNewsDraft() {
  try {
    const raw = localStorage.getItem(getNewsDraftKey(state.row?.news_number));
    const draft = raw ? JSON.parse(raw) : null;
    if (!draft?.data) return toast("복구할 임시 저장본이 없습니다.", false);
    applyNewsForm(draft.data);
    $("#newsDraftRecovery").hidden = true;
    scheduleNewsDraftSave();
    toast("임시 저장본을 복구했습니다.");
  } catch (error) {
    console.error(error);
    toast("임시 저장본을 복구하지 못했습니다.", false);
  }
}

function discardNewsDraft() {
  if (!confirm("이 회차의 브라우저 임시 저장본을 삭제할까요?")) return;
  try { localStorage.removeItem(getNewsDraftKey(state.row?.news_number)); } catch (error) {}
  $("#newsDraftRecovery").hidden = true;
  toast("임시 저장본을 삭제했습니다.");
}

function insertNewsText(text) {
  const textarea = $("#newsText");
  if (!textarea) return;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const before = textarea.value.slice(0, start);
  const after = textarea.value.slice(end);
  const prefix = before && !before.endsWith("\n") ? "\n\n" : "";
  const suffix = after && !after.startsWith("\n") ? "\n\n" : "";
  const insertion = prefix + text + suffix;
  textarea.setRangeText(insertion, start, end, "end");
  textarea.focus();
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

function toggleNewsQuizFields() {
  const type = $("#questionType")?.value || "multiple_choice";
  const choices = $(".choices-grid");
  const answer = $(".answer-picker");
  const radios = answer?.querySelector("div");
  if (choices) choices.hidden = type !== "multiple_choice";
  if (radios) radios.hidden = type !== "multiple_choice";
  if (answer) answer.querySelector("#answerRaw")?.setAttribute("placeholder",
    type === "short_answer" ? "정답을 직접 입력하세요." : "정답이 숫자가 아닌 경우 직접 입력");
  if (answer) answer.hidden = type === "survey";
}

function showNewsPreview() {
  const modal = $("#newsPreviewModal");
  const body = $("#newsPreviewBody");
  if (!modal || !body) return;
  const content = $("#newsText")?.value || "";
  body.textContent = content || "신문 내용이 아직 없습니다.";
  $("#newsPreviewHeading").textContent = "돌이신문 · 제" + ($("#newsNumber")?.value || state.currentIssue) + "호";
  modal.hidden = false;
  document.body.classList.add("news-preview-open");
}

function closeNewsPreview() {
  const modal = $("#newsPreviewModal");
  if (modal) modal.hidden = true;
  document.body.classList.remove("news-preview-open");
}

function openNewsFind() {
  const panel = $("#newsFindPanel");
  if (!panel) return;
  panel.hidden = !panel.hidden;
  if (!panel.hidden) $("#newsFindText")?.focus();
}

function findNextNewsText() {
  const textarea = $("#newsText");
  const term = $("#newsFindText")?.value || "";
  if (!textarea || !term) return toast("찾을 단어를 입력하세요.", false);
  const haystack = textarea.value.toLocaleLowerCase();
  const needle = term.toLocaleLowerCase();
  let index = haystack.indexOf(needle, textarea.selectionEnd);
  if (index < 0) index = haystack.indexOf(needle);
  if (index < 0) return toast("검색 결과가 없습니다.", false);
  textarea.focus();
  textarea.setSelectionRange(index, index + term.length);
}

function replaceNewsText() {
  const textarea = $("#newsText");
  const term = $("#newsFindText")?.value || "";
  if (!textarea || !term) return toast("찾을 단어를 입력하세요.", false);
  const replacement = $("#newsReplaceText")?.value || "";
  const count = textarea.value.split(term).length - 1;
  if (!count) return toast("바꿀 내용을 찾지 못했습니다.", false);
  textarea.value = textarea.value.split(term).join(replacement);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  toast(count + "곳을 바꿨습니다.");
}

async function copyNewsText() {
  const text = $("#newsText")?.value || "";
  try {
    await navigator.clipboard.writeText(text);
    toast("신문 본문을 복사했습니다.");
  } catch (error) {
    const area = $("#newsText");
    area?.select();
    toast("본문을 선택했어요. Ctrl+C로 복사하세요.", false);
  }
}

function downloadNewsText() {
  const content = $("#newsText")?.value || "";
  const number = $("#newsNumber")?.value || state.currentIssue || "draft";
  const blob = new Blob(["\uFEFF", content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "돌이신문_제" + number + "호.txt";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  toast("신문 본문 파일을 만들었습니다.");
}

function importNewsText(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const textarea = $("#newsText");
    if (!textarea) return;
    const incoming = String(reader.result || "").replace(/^\uFEFF/, "");
    if (textarea.value.trim() && !confirm("현재 본문을 파일 내용으로 바꿀까요?")) return;
    textarea.value = incoming;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    toast("텍스트 파일을 불러왔습니다.");
  };
  reader.onerror = () => toast("파일을 읽지 못했습니다.", false);
  reader.readAsText(file, "UTF-8");
}


/* =========================================================
   돌이신문 한글·영문 문장 검사
   - 입력/붙여넣기 시 자동 검사
   - 검사 항목은 밑줄 및 수정 제안으로 표시
   - 원문은 사용자가 적용 버튼을 누르기 전까지 변경하지 않음
========================================================= */
let newsProofreadTimer = null;
let newsProofreadIssues = [];
let newsProofreadMarksEnabled = true;

function addNewsProofreadIssue(list, text, start, end, category, message, suggestion, reason) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > text.length) return;
  const original = text.slice(start, end);
  if (!original.trim()) return;
  list.push({ start, end, category, message, suggestion: suggestion || "", reason: reason || "", original });
}

function addNewsProofreadMatches(list, text, regex, category, message, suggestionFactory, reason) {
  let match;
  while ((match = regex.exec(text)) !== null) {
    const replacement = typeof suggestionFactory === "function"
      ? suggestionFactory(match[0], match)
      : suggestionFactory;
    addNewsProofreadIssue(list, text, match.index, match.index + match[0].length, category, message, replacement, reason);
    if (match[0].length === 0) regex.lastIndex++;
  }
}

function preserveEnglishCase(original, replacement) {
  if (original.toUpperCase() === original) return replacement.toUpperCase();
  if (original.charAt(0).toUpperCase() === original.charAt(0)) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function analyzeNewsProofread(text) {
  const issues = [];
  if (!text) return issues;

  addNewsProofreadMatches(
    issues, text,
    /(할|될|볼|갈|올|줄|알|쓸|읽을|먹을|마실|만들|사용할|공부할|확인할|참여할|진행할|준비할|작성할|실행할|저장할|보낼|받을)수(있|없)(다|습니다|어요|어|는|고|었다|을|지)?/g,
    "spacing", "'수'는 앞말과 띄어 써야 할 수 있어요.",
    match => match.replace(/(할|될|볼|갈|올|줄|알|쓸|읽을|먹을|마실|만들|사용할|공부할|확인할|참여할|진행할|준비할|작성할|실행할|저장할|보낼|받을)수(있|없)(다|습니다|어요|어|는|고|었다|을|지)?/, "$1 수 $2$3"),
    "의존 명사 '수'는 앞말과 띄어 씁니다."
  );
  addNewsProofreadMatches(
    issues, text,
    /(할|될|볼|갈|올|줄|알|쓸|읽을|먹을|마실|했을|됐을|있을|없을|하는|되는|된|그럴|이럴|저럴)때/g,
    "spacing", "'때' 앞을 띄어 써야 할 수 있어요.",
    match => match.replace(/때$/, " 때"),
    "의존 명사 '때'는 앞말과 띄어 씁니다."
  );
  addNewsProofreadMatches(
    issues, text, /것같(?=다|아|은|지|고|습니다|어요|네요|지만|아서|으면|을|은|)/g,
    "spacing", "'것'과 '같다'는 띄어 쓰는 것이 자연스러워요.",
    "것 같",
    "의존 명사 '것'은 뒤의 말과 띄어 씁니다."
  );
  addNewsProofreadMatches(
    issues, text, /뿐만아니라/g,
    "spacing", "관용 표현은 '뿐만 아니라'로 띄어 써요.",
    "뿐만 아니라",
    "각 단어를 띄어 씁니다."
  );
  addNewsProofreadMatches(
    issues, text, /[ \t]{2,}/g,
    "spacing", "연속된 공백이 있어요.", " ",
    "일반적인 문장에서는 불필요한 연속 공백을 한 칸으로 정리합니다."
  );
  addNewsProofreadMatches(
    issues, text, /[ \t]+([,.!?])/g,
    "spacing", "문장부호 앞의 공백을 확인해 주세요.",
    match => match.trimStart(),
    "마침표와 쉼표 등은 앞말에 붙여 씁니다."
  );
  addNewsProofreadMatches(
    issues, text, /([.!?])(?=[가-힣A-Za-z])/g,
    "spacing", "문장부호 뒤에 띄어쓰기가 필요할 수 있어요.",
    match => match + " ",
    "문장부호 뒤에는 보통 한 칸 띄어 씁니다."
  );

  const koreanSpelling = [
    ["됬", "됐", "'됐'이 올바른 표기예요."],
    ["되서", "돼서", "문맥상 연결 표현은 보통 '돼서'로 씁니다."],
    ["어떻해", "어떻게", "'어떻게'가 올바른 표기예요."],
    ["몇일", "며칠", "'며칠'이 올바른 표기예요."],
    ["왠만", "웬만", "'웬만하다'가 올바른 표기예요."],
    ["웬지", "왠지", "'왠지'는 '왜인지'가 줄어든 말이에요."],
    ["할께", "할게", "약속이나 의지를 나타낼 때는 '할게'로 씁니다."],
    ["뵈요", "봬요", "'봬요'가 올바른 표기예요."],
    ["금새", "금세", "'금세'가 올바른 표기예요."],
    ["어의없", "어이없", "'어이없다'가 올바른 표기예요."],
    ["희안", "희한", "'희한하다'가 올바른 표기예요."],
    ["설겆이", "설거지", "'설거지'가 올바른 표기예요."]
  ];
  koreanSpelling.forEach(rule => {
    addNewsProofreadMatches(issues, text, new RegExp(rule[0], "g"), "spelling", rule[2], rule[1], "자주 혼동하는 맞춤법 표현입니다.");
  });

  const englishSpelling = [
    ["teh", "the"], ["recieve", "receive"], ["becuase", "because"],
    ["definately", "definitely"], ["seperate", "separate"],
    ["occured", "occurred"], ["enviroment", "environment"],
    ["begining", "beginning"], ["adress", "address"],
    ["dont", "don't"], ["cant", "can't"], ["wont", "won't"],
    ["isnt", "isn't"], ["arent", "aren't"], ["doesnt", "doesn't"],
    ["didnt", "didn't"], ["couldnt", "couldn't"], ["shouldnt", "shouldn't"]
  ];
  englishSpelling.forEach(rule => {
    addNewsProofreadMatches(
      issues, text, new RegExp("\\b" + rule[0] + "\\b", "gi"), "spelling",
      "영문 철자를 확인해 주세요.",
      match => preserveEnglishCase(match, rule[1]),
      "자주 혼동하는 영문 철자 또는 축약형입니다."
    );
  });

  addNewsProofreadMatches(
    issues, text, /([가-힣]{2,})\s+\1/g,
    "style", "같은 단어가 연속해서 반복되었는지 확인해 주세요.",
    match => match.match(/^([가-힣]{2,})/)[1],
    "의도적인 반복이 아니라면 한 번만 남기는 편이 자연스럽습니다."
  );

  const sentencePattern = /[^.!?\n]+(?:[.!?]+|$)/g;
  let sentenceMatch;
  while ((sentenceMatch = sentencePattern.exec(text)) !== null) {
    const whole = sentenceMatch[0];
    const sentence = whole.trim();
    if (!sentence) continue;
    const leading = whole.indexOf(sentence);
    const start = sentenceMatch.index + leading;
    const conjunctions = sentence.match(/그리고|또한|하지만|그래서|그러나|따라서/g) || [];
    if (sentence.length >= 110 && conjunctions.length >= 2) {
      addNewsProofreadIssue(
        issues, text, start, start + sentence.length, "style",
        "문장이 길고 연결 표현이 여러 번 나와요. 두 문장으로 나누면 더 읽기 쉬울 수 있어요.",
        "",
        "긴 문장에서는 핵심 내용을 나누어 전달하면 독자가 이해하기 쉽습니다."
      );
    } else if (conjunctions.length >= 3) {
      addNewsProofreadIssue(
        issues, text, start, start + sentence.length, "style",
        "연결 표현이 반복돼요. 문장 구조를 간단히 다듬어 보세요.",
        "",
        "같은 접속 표현이 반복되면 문장 흐름이 단조로워질 수 있습니다."
      );
    }
  }

  const priority = { spelling: 3, spacing: 2, style: 1 };
  issues.sort((a, b) => a.start - b.start || (priority[b.category] - priority[a.category]) || (b.end - b.start) - (a.end - a.start));
  const filtered = [];
  issues.forEach(issue => {
    const previous = filtered[filtered.length - 1];
    if (previous && issue.start < previous.end) {
      if (issue.start === previous.start && issue.end === previous.end && issue.category === previous.category) return;
      return;
    }
    filtered.push(issue);
  });
  return filtered;
}

function renderNewsProofreadLayer() {
  const textarea = $("#newsText");
  const layer = $("#newsProofreadLayer");
  if (!textarea || !layer) return;
  const text = textarea.value || "";
  if (!newsProofreadMarksEnabled || !newsProofreadIssues.length) {
    layer.textContent = text || " ";
  } else {
    let cursor = 0;
    let html = "";
    newsProofreadIssues.forEach((issue, index) => {
      if (issue.start < cursor) return;
      html += esc(text.slice(cursor, issue.start));
      html += '<span class="proofread-mark proofread-' + issue.category + '" data-proofread-index="' + index + '">' +
        esc(text.slice(issue.start, issue.end)) + '</span>';
      cursor = issue.end;
    });
    html += esc(text.slice(cursor));
    if (text.endsWith("\n")) html += "&#8203;";
    layer.innerHTML = html || " ";
  }
  layer.scrollTop = textarea.scrollTop;
  layer.scrollLeft = textarea.scrollLeft;
}

function renderNewsProofreadResults() {
  const results = $("#newsProofreadResults");
  const status = $("#newsProofreadStatus");
  if (!results) return;
  const counts = newsProofreadIssues.reduce((acc, issue) => {
    acc[issue.category] = (acc[issue.category] || 0) + 1;
    return acc;
  }, {});
  const total = newsProofreadIssues.length;
  if (status) {
    status.textContent = total
      ? "검사 완료 · " + total + "곳을 확인해 주세요."
      : "검사 완료 · 눈에 띄는 규칙 오류가 없습니다.";
  }
  if (!total) {
    results.innerHTML = '<p class="proofread-empty">검사 결과가 없습니다. 자동 검사는 자주 발생하는 규칙을 중심으로 확인합니다.</p>';
    return;
  }
  const summary = [];
  if (counts.spacing) summary.push("띄어쓰기 " + counts.spacing);
  if (counts.spelling) summary.push("맞춤법·영문 " + counts.spelling);
  if (counts.style) summary.push("문장 다듬기 " + counts.style);
  results.innerHTML = '<div class="proofread-counts">' + summary.map(esc).join(" <span>·</span> ") + '</div>' +
    newsProofreadIssues.map((issue, index) => {
      const categoryLabel = issue.category === "spacing" ? "띄어쓰기" : issue.category === "spelling" ? "맞춤법·철자" : "문장 다듬기";
      const actionLabel = issue.suggestion ? "제안 적용" : "위치 보기";
      const suggestion = issue.suggestion
        ? '<div class="proofread-suggestion"><span>제안</span><b>' + esc(issue.suggestion) + '</b></div>'
        : "";
      return '<article class="proofread-issue proofread-issue-' + issue.category + '">' +
        '<div class="proofread-issue-meta"><span>' + categoryLabel + '</span><small>' + (index + 1) + ' / ' + total + '</small></div>' +
        '<p class="proofread-original">“' + esc(issue.original) + '”</p>' +
        '<p class="proofread-message">' + esc(issue.message) + '</p>' +
        suggestion +
        '<small class="proofread-reason">' + esc(issue.reason) + '</small>' +
        '<button type="button" class="secondary proofread-action" data-proofread-action="' + index + '">' + actionLabel + '</button>' +
      '</article>';
    }).join("");
}

function runNewsProofread() {
  const textarea = $("#newsText");
  if (!textarea) return;
  newsProofreadIssues = analyzeNewsProofread(textarea.value || "");
  renderNewsProofreadLayer();
  renderNewsProofreadResults();
}

function scheduleNewsProofread() {
  clearTimeout(newsProofreadTimer);
  newsProofreadTimer = setTimeout(runNewsProofread, 220);
}

function setupNewsProofreader() {
  const textarea = $("#newsText");
  const layer = $("#newsProofreadLayer");
  const results = $("#newsProofreadResults");
  const toggle = $("#newsProofreadToggle");
  const run = $("#newsProofreadRun");
  if (!textarea || !layer || !results || !toggle || !run) return;

  const syncScroll = () => {
    layer.scrollTop = textarea.scrollTop;
    layer.scrollLeft = textarea.scrollLeft;
  };
  textarea.addEventListener("scroll", syncScroll, { passive: true });
  run.onclick = runNewsProofread;
  toggle.onclick = () => {
    newsProofreadMarksEnabled = !newsProofreadMarksEnabled;
    toggle.textContent = newsProofreadMarksEnabled ? "밑줄 숨기기" : "밑줄 표시";
    toggle.setAttribute("aria-pressed", String(newsProofreadMarksEnabled));
    renderNewsProofreadLayer();
  };
  results.addEventListener("click", event => {
    const button = event.target.closest("[data-proofread-action]");
    if (!button) return;
    const index = Number(button.dataset.proofreadAction);
    const issue = newsProofreadIssues[index];
    if (!issue) return;
    textarea.focus();
    const current = textarea.value.slice(issue.start, issue.end);
    if (issue.suggestion) {
      if (current !== issue.original) {
        runNewsProofread();
        toast("원고가 변경되어 검사를 다시 실행했어요. 다시 선택해 주세요.", false);
        return;
      }
      textarea.setRangeText(issue.suggestion, issue.start, issue.end, "end");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      toast("수정 제안을 적용했습니다. 원고를 확인해 주세요.");
    } else {
      textarea.setSelectionRange(issue.start, issue.end);
      const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight) || 24;
      const line = textarea.value.slice(0, issue.start).split("\n").length - 1;
      textarea.scrollTop = Math.max(0, line * lineHeight - textarea.clientHeight / 3);
      syncScroll();
    }
  });
  runNewsProofread();
}

function setupNewsEditor() {
  const textarea = $("#newsText");
  const form = $("#issueForm");
  if (!textarea || !form) return;

  inspectNewsDraft();
  updateNewsStats();
  toggleNewsQuizFields();
  setupNewsProofreader();
  if (!window.__doriNewsDraftPageGuard) {
    window.__doriNewsDraftPageGuard = true;
    window.addEventListener("pagehide", persistNewsDraftNow);
  }

  form.addEventListener("input", event => {
    if (event.target?.id === "newsText") {
      event.target.style.height = "auto";
      event.target.style.height = Math.max(360, event.target.scrollHeight) + "px";
      updateNewsStats();
      scheduleNewsProofread();
    }
    scheduleNewsDraftSave();
  });

  $("#questionType").onchange = toggleNewsQuizFields;
  $("#recoverNewsDraft").onclick = recoverNewsDraft;
  $("#discardNewsDraft").onclick = discardNewsDraft;
  $("#newsPreviewButton").onclick = showNewsPreview;
  $("#closeNewsPreview").onclick = closeNewsPreview;
  $("#newsPreviewModal").addEventListener("click", event => {
    if (event.target.id === "newsPreviewModal") closeNewsPreview();
  });
  $("#newsFocusButton").onclick = () => {
    document.body.classList.toggle("news-focus-mode");
    const active = document.body.classList.contains("news-focus-mode");
    $("#newsFocusButton").textContent = active ? "✕ 집중 모드 종료" : "⛶ 집중 모드";
    if (active) textarea.focus();
  };
  $("#newsFindButton").onclick = openNewsFind;
  $("#newsFindNext").onclick = findNextNewsText;
  $("#newsReplaceButton").onclick = replaceNewsText;
  $("#newsCopyButton").onclick = copyNewsText;
  $("#newsDownloadButton").onclick = downloadNewsText;
  $("#newsImportButton").onclick = () => $("#newsImportFile").click();
  $("#newsImportFile").onchange = event => {
    importNewsText(event.target.files?.[0]);
    event.target.value = "";
  };
  $("#newsCleanButton").onclick = () => {
    if (!confirm("줄 끝 공백을 지우고, 연속된 빈 줄을 정리할까요?")) return;
    textarea.value = textarea.value.split(/\r\n|\r|\n/)
      .map(line => line.trimEnd()).join("\n")
      .replace(/\n{3,}/g, "\n\n").trim();
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    toast("본문 서식을 정리했습니다.");
  };

  document.querySelectorAll("[data-news-insert]").forEach(button => {
    button.addEventListener("click", () => {
      const kind = button.dataset.newsInsert;
      const today = new Date().toLocaleDateString("ko-KR", {
        timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric"
      });
      const snippets = {
        date: "📅 " + today,
        headline: "【주요 소식】\n",
        site: "【돌이사이트 소식】\n",
        update: "【업데이트 안내】\n",
        schedule: "【이번 주 일정】\n",
        notice: "【알림】\n",
        separator: "────────────────────────\n",
        bullet: "• "
      };
      insertNewsText(snippets[kind] || "");
    });
  });

  form.addEventListener("keydown", event => {
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === "s" && $("#issueForm")) {
      event.preventDefault();
      form.requestSubmit();
    } else if (modifier && event.key.toLowerCase() === "f" && $("#issueForm")) {
      event.preventDefault();
      openNewsFind();
    } else if (modifier && event.shiftKey && event.key.toLowerCase() === "p" && $("#issueForm")) {
      event.preventDefault();
      showNewsPreview();
    } else if (event.key === "Escape") {
      closeNewsPreview();
      if (document.body.classList.contains("news-focus-mode")) {
        document.body.classList.remove("news-focus-mode");
        $("#newsFocusButton").textContent = "⛶ 집중 모드";
      }
    } else if (event.key === "Tab" && event.target === textarea) {
      event.preventDefault();
      textarea.setRangeText("  ", textarea.selectionStart, textarea.selectionEnd, "end");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
}


/* =========================================================
   편집 화면
========================================================= */

function renderEditor() {

  const r = state.row;


  /*
    DB → UI 변환
    혹시 state.row에 DB 값이 들어와도 안전하게 처리
  */
  const uiQuestionType =
    dbQuestionTypeToUi(r.question_type);


  $("#issueView").innerHTML = `

    ${renderIssueNavigation()}

    <section class="edit-header">

      <div>

        <span class="eyebrow">
          EDITOR MODE
        </span>

        <h1>
          제${esc(r.news_number)}호 편집
        </h1>

        <p>
          신문과 퀴즈를 한 화면에서 작성하고 저장합니다.
        </p>

      </div>

      <span
        class="save-state"
        id="saveState"
      >
        ● 편집 중
      </span>

    </section>


    <form
      id="issueForm"
      class="professional-form"
    >

      <div class="form-grid">


        <!-- 신문 -->

        <section class="edit-card full news-writing-card">

          <div class="edit-card-head">

            <span class="round-icon">
              📰
            </span>

            <div>

              <h2>돌이신문</h2>

              <small>
                신문 본문
              </small>

            </div>

          </div>



          <div class="news-writing-tools">
            <div class="news-tools-row">
              <button type="button" class="secondary" id="newsPreviewButton">👁 미리보기</button>
              <button type="button" class="secondary" id="newsFocusButton">⛶ 집중 모드</button>
              <button type="button" class="secondary" id="newsFindButton">⌕ 찾기 / 바꾸기</button>
              <button type="button" class="secondary" id="newsCopyButton">⧉ 본문 복사</button>
              <button type="button" class="secondary" id="newsImportButton">↑ TXT 불러오기</button>
              <button type="button" class="secondary" id="newsDownloadButton">↓ TXT 내보내기</button>
              <button type="button" class="secondary" id="newsCleanButton">✦ 본문 정리</button>
              <input type="file" id="newsImportFile" accept=".txt,text/plain" hidden>
            </div>
            <div class="news-template-row">
              <span>빠른 삽입</span>
              <button type="button" data-news-insert="date">오늘 날짜</button>
              <button type="button" data-news-insert="headline">주요 소식</button>
              <button type="button" data-news-insert="site">돌이사이트 소식</button>
              <button type="button" data-news-insert="update">업데이트 안내</button>
              <button type="button" data-news-insert="schedule">이번 주 일정</button>
              <button type="button" data-news-insert="notice">알림</button>
              <button type="button" data-news-insert="separator">구분선</button>
              <button type="button" data-news-insert="bullet">글머리표</button>
            </div>
            <section class="news-proofread" aria-label="한글 및 영문 문장 검사">
              <div class="news-proofread-head">
                <div class="news-proofread-title">
                  <strong>✍️ 한글·영문 문장 검사</strong>
                  <small id="newsProofreadStatus" aria-live="polite">작성 중인 내용을 자동으로 확인합니다.</small>
                </div>
                <div class="news-proofread-actions">
                  <button type="button" class="secondary" id="newsProofreadRun">전체 검사</button>
                  <button type="button" class="secondary" id="newsProofreadToggle" aria-pressed="true">밑줄 숨기기</button>
                </div>
              </div>
              <div class="news-proofread-legend">
                <span class="proofread-legend-spacing">띄어쓰기</span>
                <span class="proofread-legend-spelling">맞춤법·영문 철자</span>
                <span class="proofread-legend-style">문장 다듬기</span>
              </div>
              <div class="news-proofread-results" id="newsProofreadResults" aria-live="polite">
                <p class="proofread-empty">신문 내용을 입력하면 검사 결과가 여기에 표시됩니다.</p>
              </div>
              <p class="news-proofread-note" id="newsProofreadNote">자동 검사는 자주 발생하는 오류와 문장 흐름을 찾아주는 보조 도구입니다. 문맥에 따라 맞는 표현도 표시될 수 있으니 최종 문장은 직접 확인해 주세요.</p>
            </section>
            <div class="news-live-stats" aria-live="polite">
              <span>공백 포함 <b id="newsCharCount">0</b>자</span>
              <span>공백 제외 <b id="newsNoSpaceCount">0</b>자</span>
              <span>줄 <b id="newsLineCount">0</b></span>
              <span>단어 <b id="newsWordCount">0</b></span>
              <span>문단 <b id="newsParagraphCount">0</b></span>
              <span>예상 읽기 <b id="newsReadTime">0분</b></span>
            </div>
            <div class="news-writing-progress"><span id="newsWritingProgress"></span></div>
            <div class="news-draft-recovery" id="newsDraftRecovery" hidden>
              <div><b>↻ 복구 가능한 임시 저장본</b><small id="newsDraftRecoveryText"></small></div>
              <div><button type="button" class="secondary" id="recoverNewsDraft">복구하기</button><button type="button" class="secondary" id="discardNewsDraft">삭제</button></div>
            </div>
            <div class="news-find-panel" id="newsFindPanel" hidden>
              <input id="newsFindText" placeholder="찾을 단어">
              <input id="newsReplaceText" placeholder="바꿀 단어">
              <button type="button" class="secondary" id="newsFindNext">다음 찾기</button>
              <button type="button" class="secondary" id="newsReplaceButton">모두 바꾸기</button>
            </div>
            <div class="news-shortcuts">단축키: Ctrl+S 저장 · Ctrl+F 찾기 · Ctrl+Shift+P 미리보기 · Tab 들여쓰기</div>
          </div>

          <label>

            회차 번호

            <input
              id="newsNumber"
              type="number"
              min="1"
              required
              value="${esc(r.news_number)}"
            >

          </label>


          <label class="news-text-label">

            신문 내용

            <div class="news-proofread-editor" id="newsProofreadEditor">
              <div class="news-proofread-layer" id="newsProofreadLayer" aria-hidden="true"></div>
              <textarea
                id="newsText"
                rows="18"
                spellcheck="false"
                placeholder="돌이신문 내용을 입력하세요. 문단을 나누어 작성하면 읽기 편해요."
                aria-describedby="newsProofreadStatus newsProofreadNote"
              >${esc(r.rockey_news)}</textarea>
            </div>

          </label>

        </section>


        <!-- 퀴즈 -->

        <section class="edit-card">

          <div class="edit-card-head">

            <span class="round-icon">
              ❓
            </span>

            <div>

              <h2>돌이퀴즈</h2>

              <small>
                문제와 선택지를 작성하세요.
              </small>

            </div>

          </div>


          <label>

            문제

            <textarea
              id="question"
              rows="6"
              placeholder="퀴즈 문제를 입력하세요."
            >${esc(r.question)}</textarea>

          </label>


          <label>

            문제 유형

            <select id="questionType">

              <option
                value="multiple_choice"
                ${uiQuestionType === "multiple_choice" ? "selected" : ""}
              >
                객관식
              </option>

              <option
                value="short_answer"
                ${uiQuestionType === "short_answer" ? "selected" : ""}
              >
                주관식
              </option>
              <option value="survey" ${uiQuestionType === "survey" ? "selected" : ""}>설문 조사 및 평가</option>

            </select>

          </label>


          <div class="choices-grid">

            ${[1,2,3,4,5].map(n => `

              <label>

                선택지 ${n}

                <input
                  id="choice${n}"
                  value="${esc(r[`choice${n}`])}"
                  placeholder="선택지 ${n}"
                >

              </label>

            `).join("")}

          </div>


          <div class="answer-picker">

            <span>
              정답 선택
            </span>

            <div>

              ${[1,2,3,4,5].map(n => `

                <label>

                  <input
                    type="radio"
                    name="answer"
                    value="${n}"
                    ${answerNumber(r.answer) === n ? "checked" : ""}
                  >

                  ${n}번

                </label>

              `).join("")}

            </div>


            <input
              id="answerRaw"
              value="${esc(r.answer)}"
              placeholder="정답이 숫자가 아닌 경우 직접 입력"
            >

          </div>

        </section>

      </div>



      <div class="news-preview-modal" id="newsPreviewModal" hidden>
        <section class="news-preview-window" role="dialog" aria-modal="true" aria-labelledby="newsPreviewHeading">
          <header><div><small>READING PREVIEW</small><h2 id="newsPreviewHeading">돌이신문 미리보기</h2></div><button type="button" class="secondary" id="closeNewsPreview">닫기 ×</button></header>
          <article id="newsPreviewBody"></article>
          <footer>미리보기 · 실제 발행 내용은 저장 후 돌이사이트에서 확인할 수 있습니다.</footer>
        </section>
      </div>

      <section class="news-revisions-panel" id="newsRevisionPanel" hidden>
        <div class="news-revisions-head"><div><b>🕘 원고 버전 기록</b><small>서버에 저장된 이전 원고를 선택해 복구할 수 있습니다.</small></div><button type="button" class="secondary" id="newsRevisionRefresh">↻ 새로고침</button></div>
        <div id="newsRevisionList" class="news-revision-list">버전 기록을 불러오는 중…</div>
      </section>

      <div class="editor-actions sticky-actions">

        <button
          type="button"
          class="secondary"
          id="cancelEdit"
        >
          취소
        </button>

        <button
          type="submit"
          class="primary editor-main-btn"
          id="saveIssue"
        >
          ✓ 저장하기
        </button>

      </div>

    </form>
  `;


  bindIssueNavigation();

  $("#cancelEdit").onclick = () =>
    state.isNew
      ? goList()
      : renderView();


  $("#issueForm").onsubmit = saveIssue;


  document
    .querySelectorAll('input[name="answer"]')
    .forEach(x => {

      x.onchange = () => {

        $("#answerRaw").value = "";

      };

    });


  $("#answerRaw").oninput = () => {

    document
      .querySelectorAll('input[name="answer"]')
      .forEach(x => {
        x.checked = false;
      });

  };

  setupNewsEditor();
  if (!state.isNew) {
    $("#newsRevisionPanel").hidden = false;
    $("#newsRevisionRefresh").onclick = () => loadNewsRevisions(Number(state.row.news_number));
    loadNewsRevisions(Number(state.row.news_number));
  }

}


async function loadNewsRevisions(issueNumber) {
  const list = $("#newsRevisionList");
  if (!list) return;
  list.textContent = "이전 원고를 불러오는 중…";
  const { data, error } = await sb.from("dori_news_issue_revisions")
    .select("id,revision_no,snapshot,created_at")
    .eq("news_number", Number(issueNumber))
    .order("revision_no", { ascending: false })
    .limit(20);
  if (error) { list.textContent = "버전 기록을 불러오지 못했습니다: " + error.message; return; }
  if (!data?.length) { list.textContent = "아직 이전 버전이 없습니다. 다음 저장부터 자동으로 보관됩니다."; return; }
  list.innerHTML = data.map(revision =>
    '<article class="news-revision-row"><div><b>버전 ' + revision.revision_no + '</b><small>' + esc(new Date(revision.created_at).toLocaleString("ko-KR")) + '</small></div><button type="button" class="secondary" data-news-revision="' + revision.id + '">이 버전 불러오기</button></article>'
  ).join("");
  list.querySelectorAll("[data-news-revision]").forEach(button => {
    button.onclick = () => {
      const revision = data.find(item => String(item.id) === button.dataset.newsRevision);
      if (!revision?.snapshot) return;
      if (!confirm("버전 " + revision.revision_no + "의 원고를 편집기에 불러올까요? 현재 입력한 내용은 교체됩니다. 실제 반영은 저장을 눌러야 합니다.")) return;
      applyNewsForm({ ...revision.snapshot, question_type: dbQuestionTypeToUi(revision.snapshot.question_type) });
      scheduleNewsDraftSave();
      setNewsSaveState("● 이전 버전을 불러옴 · 저장 필요", "pending");
      toast("이전 버전을 불러왔습니다. 저장하면 현재 원고에 반영됩니다.");
    };
  });
}


/* =========================================================
   저장
========================================================= */

async function saveIssue(e) {

  e.preventDefault();


  const btn = $("#saveIssue");

  btn.disabled = true;

  btn.textContent = "저장 중…";


  const selected =
    document.querySelector(
      'input[name="answer"]:checked'
    );


  const raw =
    String(
      $("#answerRaw").value || ""
    ).trim();


  const answer =
    raw ||
    selected?.value ||
    "";


  /*
    화면에서 선택된 문제 유형
  */
  const uiQuestionType =
    $("#questionType").value;


  /*
    화면 → DB용 값으로 변환

      multiple_choice → multiple
      short_answer    → subjective
  */
  const dbQuestionType =
    uiQuestionTypeToDb(uiQuestionType);


  const payload = {

    news_number:
      Number($("#newsNumber").value),

    rockey_news:
      $("#newsText").value,

    question:
      $("#question").value,

    /*
      state.row에는 UI 값을 유지
    */
    question_type:
      uiQuestionType,

    choice1:
      $("#choice1").value,

    choice2:
      $("#choice2").value,

    choice3:
      $("#choice3").value,

    choice4:
      $("#choice4").value,

    choice5:
      $("#choice5").value,

    answer

  };


  if (
    !Number.isInteger(payload.news_number) ||
    payload.news_number < 1
  ) {

    toast(
      "회차 번호를 확인하세요.",
      false
    );

    btn.disabled = false;
    btn.textContent = "✓ 저장하기";

    return;
  }


  const quizStarted =
    payload.question.trim() ||
    answer ||
    [1,2,3,4,5].some(
      n =>
        payload[`choice${n}`].trim()
    );


  if (
    quizStarted &&
    (
      !payload.question.trim() ||
      (!answer && uiQuestionType !== "survey")
    )
  ) {

    toast(
      "퀴즈를 작성했다면 문제와 정답을 모두 입력하세요.",
      false
    );

    btn.disabled = false;
    btn.textContent = "✓ 저장하기";

    return;
  }


  /*
    객관식이면 정답은 1~5
  */
  if (
    answer &&
    !/^[1-5]$/.test(answer) &&
    uiQuestionType === "multiple_choice"
  ) {

    toast(
      "객관식 정답은 1~5번 중 하나로 입력하세요.",
      false
    );

    btn.disabled = false;
    btn.textContent = "✓ 저장하기";

    return;
  }


  /*
    현재 DB enum에는 multiple / subjective만 존재.
    따라서 ox는 사용하지 않음.
  */
  if (uiQuestionType === "ox") {

    toast(
      "현재 DB에서는 OX 문제 유형을 지원하지 않습니다.",
      false
    );

    btn.disabled = false;
    btn.textContent = "✓ 저장하기";

    return;
  }


  try {

    clearTimeout(newsDraftTimer);
    const formControls = Array.from($("#issueForm").elements);
    formControls.forEach(control => { control.disabled = true; });
    setNewsSaveState("● 서버에 저장 중…", "pending");

    /*
      새 신문이면 null
      기존 신문이면 기존 회차 번호
    */
    const oldNumber =
      state.isNew
        ? null
        : Number(state.row.news_number);

    // Back up the existing manuscript before allowing the database row to be overwritten.
    if (oldNumber !== null) {
      const { data: latestRevision, error: revisionReadError } = await sb
        .from("dori_news_issue_revisions")
        .select("revision_no")
        .eq("news_number", oldNumber)
        .order("revision_no", { ascending: false })
        .limit(1);
      if (revisionReadError) throw revisionReadError;

      const revisionNo = Number(latestRevision?.[0]?.revision_no || 0) + 1;
      const snapshot = {
        ...state.row,
        question_type: dbQuestionTypeToUi(state.row.question_type)
      };
      const { error: revisionWriteError } = await sb
        .from("dori_news_issue_revisions")
        .insert({
          news_number: oldNumber,
          revision_no: revisionNo,
          snapshot,
          created_by: state.user.id
        });
      if (revisionWriteError) {
        throw new Error("이전 원고를 안전하게 백업하지 못해 저장을 중단했습니다: " + revisionWriteError.message);
      }
    }

    const { error } =
      await sb.rpc(
        "admin_save_news_issue",
        {

          p_old_news_number:
            oldNumber,

          p_news_number:
            payload.news_number,

          p_rockey_news:
            payload.rockey_news,

          p_question:
            payload.question,

          /*
            중요:
            여기서는 DB enum에 맞는 값을 RPC로 보냄
          */
          p_question_type:
            dbQuestionType,

          p_choice1:
            payload.choice1,

          p_choice2:
            payload.choice2,

          p_choice3:
            payload.choice3,

          p_choice4:
            payload.choice4,

          p_choice5:
            payload.choice5,

          p_answer:
            payload.answer

        }
      );


    if (error) {
      throw error;
    }


    toast("저장되었습니다.");


    state.isNew = false;
    state.currentIssue = payload.news_number;
    try {
      localStorage.removeItem(getNewsDraftKey(oldNumber));
      localStorage.removeItem(getNewsDraftKey(payload.news_number));
    } catch (draftError) { console.warn("임시 저장본 정리 실패:", draftError); }
    state.issueRows = state.issueRows.filter(row => Number(row.news_number) !== oldNumber && Number(row.news_number) !== payload.news_number);
    state.issueRows.push({ ...payload, question_type: dbQuestionType });
    state.issueRows.sort((a,b) => Number(a.news_number) - Number(b.news_number));


    /*
      화면 상태에는 UI 값을 저장
    */
    state.row = {

      ...payload,

      /*
        화면에서 계속 사용할 값
      */
      question_type:
        uiQuestionType

    };


    history.replaceState(
      null,
      "",
      `./editor.html?issue=${encodeURIComponent(
        payload.news_number
      )}`
    );


    renderView();


  } catch (err) {

    console.error(err);
    Array.from($("#issueForm")?.elements || []).forEach(control => { control.disabled = false; });

    toast(
      err.message ||
      "저장에 실패했습니다.",
      false
    );

    btn.disabled = false;

    btn.textContent =
      "✓ 저장하기";
    scheduleNewsDraftSave();

  }

}


/* =========================================================
   인증 상태
========================================================= */

sb.auth.onAuthStateChange(
  (event, session) => {

    if (event === "SIGNED_OUT") {

      location.href =
        "./index.html";

    }

  }
);


/* =========================================================
   시작
========================================================= */

boot();
