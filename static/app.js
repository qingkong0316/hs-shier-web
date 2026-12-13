const state = {
  view: "spotlight", // "spotlight" | "earner" | "career" | "core" | "evergreen" | "all" | "starred" | category
  minScore: 55,
  sinceValue: "7",
  sinceUnit: "d",
  moneyRole: "",
  hideExpired: false,
  hideRead: false,
  campus: localStorage.getItem("hs_profile_campus") || "",
  gender: localStorage.getItem("hs_profile_gender") || "",
  sort: "priority",
  q: "",
  posts: [],
  selectedId: null,
  pollTimer: null,
  autoPollEnabled: true,
  dataVersion: null,
};

const $ = (id) => document.getElementById(id);

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add("hidden"), 2200);
}

function fmtTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(5, 16).replace("T", " ");
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtRelative(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(5, 16).replace("T", " ");
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 2) return "刚刚";
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}小时前`;
  const diffD = Math.floor(diffH / 24);
  if (diffD === 1) return `昨天 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (diffD <= 7) return `${diffD}天前`;
  return fmtTime(iso).slice(0, 5);
}

function catTone(cat) {
  if (cat === "代课被试" || cat === "搞钱兼职" || cat === "二手捡漏") return "money";
  if (cat === "考试学业") return "exam";
  if (cat === "福利政策") return "policy";
  return "";
}

const API_BASE = (window.HS_API_BASE || "").replace(/\/$/, "");

function getSavedPwd() {
  return localStorage.getItem("hs_dash_pwd") || "";
}

function showAuthModal(msg = "") {
  const m = $("authModal");
  if (!m) return;
  const err = $("authErr");
  if (msg) { err.textContent = msg; err.classList.remove("hidden"); }
  else { err.classList.add("hidden"); }
  m.classList.remove("hidden");
  setTimeout(() => $("inputDashPwd")?.focus(), 50);
}

async function api(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  const pwd = getSavedPwd();
  if (API_BASE && pwd) headers["X-Dashboard-Password"] = pwd;
  const fullUrl = API_BASE && url.startsWith("/") ? API_BASE + url : url;
  const r = await fetch(fullUrl, { ...opts, headers });
  let data = {};
  try { data = await r.json(); } catch (_) {}
  if (r.status === 401 && API_BASE) {
    showAuthModal(pwd ? "密码错误或已更改，请重新输入" : "");
  }
  return { ok: r.ok, status: r.status, data };
}

function renderAutoPoll(ap, isCloud = false) {
  if (!ap) return;
  state.autoPollEnabled = Boolean(ap.enabled);
  const dot = $("autoPollDot");
  const txt = $("autoPollText");
  if (!dot || !txt) return;
  if (isCloud) {
    dot.className = "dot ok";
    txt.textContent = "云端定时：白天5分 / 夜间30分";
    $("autoPollBtn").disabled = true;
    return;
  }
  if (ap.paused_reason === "token_expired") {
    dot.className = "dot bad";
    txt.textContent = "自动抓：Token过期暂停";
    return;
  }
  if (!ap.enabled) {
    dot.className = "dot";
    txt.textContent = "自动抓：已暂停（点此开启）";
    return;
  }
  dot.className = "dot ok";
  const nextHm = ap.next_poll_at ? fmtTime(ap.next_poll_at).slice(6, 11) : "";
  const modeTxt = ap.mode === "day" ? `白天${ap.day_range_min}分` : `夜间${ap.night_range_min}分`;
  txt.textContent = nextHm ? `${modeTxt} · 下次 ${nextHm}` : `自动抓：${modeTxt}`;
}

async function loadOverview(isHeartbeat = false) {
  const { data } = await api("/api/overview");
  $("mTodayNew").textContent = data.today_new ?? 0;
  $("mSpotlight").textContent = data.spotlight_count ?? 0;
  $("mEarner").textContent = data.earner_count ?? 0;
  $("mLastSync").textContent = data.last_sync_at ? fmtTime(data.last_sync_at) : "未同步";
  const shortModel = (data.llm_model || "未配置").split("/").pop();
  $("llmMeta").textContent = `模型：${shortModel}`;

  const dot = $("tokenDot");
  const txt = $("tokenText");
  const dotCls = "dot " + (data.token_status === "ok" ? "ok" : data.token_status === "token_expired" ? "bad" : "");
  const tokStr = data.token_status === "ok" ? "Token 正常" : data.token_status === "token_expired" ? "Token 过期" : "待校验";
  dot.className = dotCls;
  txt.textContent = tokStr;
  if ($("mTokenDot")) $("mTokenDot").className = dotCls;
  if ($("mdTodayNew")) $("mdTodayNew").textContent = data.today_new ?? 0;
  if ($("mdSpotlight")) $("mdSpotlight").textContent = data.spotlight_count ?? 0;
  if ($("mdEarner")) $("mdEarner").textContent = data.earner_count ?? 0;
  if ($("mdLastSync")) $("mdLastSync").textContent = "更新 " + (data.last_sync_at ? fmtTime(data.last_sync_at) : "未同步");
  if ($("mdTokenText")) $("mdTokenText").textContent = tokStr;

  renderAutoPoll(data.auto_poll, Boolean(data.is_cloud));
  if (data.is_cloud) {
    $("btnLaunchCapture")?.classList.add("hidden");
    $("btnImportCapture")?.classList.add("hidden");
  }
  renderNav(data);
  if (data.sync && data.sync.running && data.sync.source === "manual") startSyncPolling();

  const ver = data.auto_poll?.data_version ?? data.sync?.data_version ?? 0;
  if (state.dataVersion === null) {
    state.dataVersion = ver;
  } else if (isHeartbeat && ver > state.dataVersion) {
    state.dataVersion = ver;
    await loadPosts();
    const n = data.auto_poll?.last_poll_new || 0;
    toast(n > 0 ? `后台已自动同步 ${n} 条新情报` : "后台已自动更新情报");
  }
}

const VIEW_TITLES = {
  spotlight: "超核必看", earner: "你能赚钱", career: "未来规划", evergreen: "常青知识库",
  core: "重点情报", all: "全部情报", starred: "已收藏",
};

function syncMobileViewChrome() {
  if ($("mViewTitle")) $("mViewTitle").textContent = VIEW_TITLES[state.view] || state.view;
  document.querySelectorAll("#mobileTabbar .tab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === state.view);
  });
}

function renderNav(ov) {
  syncMobileViewChrome();
  const map = {};
  (ov.categories || []).forEach((c) => { map[c.name] = c; });
  const navBtn = (id, label, cnt, dotCls = "") => `
    <button class="nav-item ${state.view === id ? "active" : ""}" data-view="${esc(id)}">
      <span class="nav-left"><span class="nav-dot ${dotCls}"></span><span>${esc(label)}</span></span>
      <span class="nav-cnt">${cnt > 0 ? cnt : ""}</span>
    </button>`;

  $("navGroups").innerHTML = `
    <div class="nav-group">
      <div class="nav-title">超越板块 · 必看置顶</div>
      ${navBtn("spotlight", "超核必看", ov.spotlight_count ?? 0, "policy")}
      ${navBtn("earner", "你能赚钱", ov.earner_count ?? 0, "money")}
      ${navBtn("career", "未来规划", ov.career_count ?? 0, "career")}
      ${navBtn("evergreen", "常青知识库", ov.evergreen_count ?? 0, "exam")}
    </div>
    <div class="nav-group">
      <div class="nav-title">核心板块</div>
      ${navBtn("core", "重点情报", ov.core_unread ?? ov.core_total ?? 0, "money")}
      ${navBtn("代课被试", "代课 / 被试", map["代课被试"]?.unread ?? 0, "money")}
      ${navBtn("搞钱兼职", "搞钱 / 兼职", map["搞钱兼职"]?.unread ?? 0, "money")}
      ${navBtn("考试学业", "考试 / 学业", map["考试学业"]?.unread ?? 0, "exam")}
      ${navBtn("福利政策", "福利 / 政策", map["福利政策"]?.unread ?? 0, "policy")}
      ${navBtn("二手捡漏", "二手 / 捡漏", map["二手捡漏"]?.unread ?? 0, "money")}
    </div>
    <div class="nav-group">
      <div class="nav-title">生活互助 & 其他</div>
      ${navBtn("家教兼职", "家教兼职", map["家教兼职"]?.unread ?? 0)}
      ${navBtn("拼车搭子", "拼车 / 搭子", map["拼车搭子"]?.unread ?? 0)}
      ${navBtn("失物招领", "失物招领", map["失物招领"]?.unread ?? 0)}
      ${navBtn("生活求助", "生活求助", map["生活求助"]?.unread ?? 0)}
      ${navBtn("all", "全部情报", ov.total_posts ?? 0)}
      ${navBtn("starred", "已收藏", ov.starred_count ?? 0, "policy")}
      ${navBtn("情绪灌水", "情绪灌水", map["情绪灌水"]?.total ?? 0)}
    </div>`;
}

async function loadPosts() {
  const focusViews = ["spotlight", "earner", "career", "core", "evergreen"];
  const qs = new URLSearchParams({
    focus: focusViews.includes(state.view) ? state.view : "",
    category: [...focusViews, "all", "starred"].includes(state.view) ? "" : state.view,
    starred_only: state.view === "starred" ? "1" : "0",
    min_score: ["情绪灌水", "spotlight", "career", "evergreen"].includes(state.view) ? "0" : String(state.minScore),
    since_value: state.sinceValue,
    since_unit: state.sinceUnit,
    money_role: state.moneyRole,
    hide_expired: state.hideExpired ? "1" : "0",
    hide_read: state.hideRead ? "1" : "0",
    campus: state.campus,
    gender: state.gender,
    sort: state.sort,
    q: state.q,
  });
  const { data } = await api(`/api/posts?${qs.toString()}`);
  state.posts = data.items || [];
  const cntTxt = `${state.posts.length} 条`;
  $("resultCount").textContent = cntTxt;
  if ($("mResultCount")) $("mResultCount").textContent = cntTxt;
  if (!state.posts.some((p) => p.post_id === state.selectedId)) {
    state.selectedId = state.posts.length ? state.posts[0].post_id : null;
  }
  await loadBriefing();
  renderFeed();
  renderDetail();
}

function roleTagHtml(role) {
  if (role === "earner_opportunity") return `<span class="role-chip r-earn">你能赚</span>`;
  if (role === "free_or_bargain") return `<span class="role-chip r-free">白嫖/捡漏</span>`;
  if (role === "seller_pitch") return `<span class="role-chip r-sell">他人售卖</span>`;
  return "";
}

let briefingCache = { money_now: [], career: [], academic: [] };

function isBriefingCollapsed() {
  const saved = localStorage.getItem("hs_bf_collapsed");
  if (saved !== null) return saved === "1";
  return window.innerWidth <= 768;
}

function renderBriefingDOM() {
  const el = $("briefingStrip");
  const collapsed = isBriefingCollapsed();
  const cols = [
    { key: "money_now", title: "现在能赚（热乎）", cls: "h-money", targetView: "代课被试" },
    { key: "career", title: "未来规划（实习/竞赛）", cls: "h-career", targetView: "career" },
    { key: "academic", title: "学业与政策关键", cls: "h-academic", targetView: "考试学业" },
  ];
  const gridHtml = cols.map((c) => {
    const rows = (briefingCache[c.key] || []).map((p) => `
      <div class="bf-item ${p.post_id === state.selectedId ? "active" : ""}" data-bf-id="${esc(p.post_id)}">
        <span class="bf-sc">${p.score_100}</span>
        <span class="bf-t">${esc(p.tldr || p.title)}</span>
        <span class="bf-tag">${esc(p.benefit_highlight || fmtRelative(p.created_at))}</span>
      </div>`).join("") || `<div class="muted" style="padding:4px">近期暂无</div>`;
    return `
      <div class="bf-col">
        <div class="bf-head ${c.cls}">
          <span>${c.title}</span>
          <button class="bf-more" data-jump="${esc(c.targetView)}">更多</button>
        </div>
        ${rows}
      </div>`;
  }).join("");
  el.classList.toggle("collapsed", collapsed);
  el.innerHTML = `
    <div class="bf-bar" data-bf-toggle="1">
      <span class="bf-bar-title">焦点速览 · 现在能赚 / 未来规划 / 学业政策</span>
      <button class="bf-toggle" type="button">${collapsed ? "展开 ▾" : "收起 ▴"}</button>
    </div>
    <div class="bf-grid">${gridHtml}</div>`;
  el.classList.remove("hidden");
}

async function loadBriefing() {
  const show = state.view === "spotlight" && !state.q && !state.moneyRole;
  const el = $("briefingStrip");
  if (!show) { el.classList.add("hidden"); return; }
  const bqs = new URLSearchParams({ campus: state.campus, gender: state.gender });
  const { data } = await api(`/api/briefing?${bqs.toString()}`);
  briefingCache = data || { money_now: [], career: [], academic: [] };
  renderBriefingDOM();
}

function findPostById(id) {
  return state.posts.find((x) => x.post_id === id)
    || briefingCache.money_now.find((x) => x.post_id === id)
    || briefingCache.career.find((x) => x.post_id === id)
    || briefingCache.academic.find((x) => x.post_id === id)
    || null;
}

function renderFeed() {
  const box = $("postList");
  if (!state.posts.length) {
    box.innerHTML = `<div class="empty-box">当前筛选条件下暂无情报。可放宽时间窗口或分值阈值，或切换左侧「全部情报」。</div>`;
    return;
  }
  box.innerHTML = state.posts.map((p) => {
    const tone = catTone(p.category);
    const tierCls = tone ? `tier-${tone}` : "";
    const spotCls = !p.is_expired && p.spotlight_type === "high_roi_money"
      ? "spot-money"
      : !p.is_expired && p.spotlight_type === "career_future"
        ? "spot-career"
        : p.spotlight_type === "academic_impact" ? "spot-academic" : "";
    const s100 = p.score_100 || 0;
    const scoreCls = s100 >= 85 ? "s-top" : s100 >= 70 ? "s-high" : "";
    const cls = ["row", tierCls, spotCls, p.post_id === state.selectedId ? "selected" : "", p.is_read ? "is-read" : "", p.is_expired ? "is-expired" : "", p.is_closed ? "is-closed" : ""].join(" ");

    // Keep row ultra-clean: at most 1 single focal pill next to title
    let focalTag = "";
    if (!p.is_expired && p.spotlight_type === "high_roi_money") {
      focalTag = `<span class="spot-pill sm">${esc(p.benefit_highlight || "可抢搞钱")}</span>`;
    } else if (!p.is_expired && p.spotlight_type === "career_future") {
      focalTag = `<span class="spot-pill sc">${esc(p.benefit_highlight || "未来规划")}</span>`;
    } else if (p.spotlight_type === "academic_impact") {
      focalTag = `<span class="spot-pill sa">${esc(p.benefit_highlight || "学业关键")}</span>`;
    } else if (p.benefit_highlight) {
      const bCls = tone === "exam" ? "b-exam" : tone === "policy" ? "b-policy" : "";
      focalTag = `<span class="benefit-tag ${bCls}">${esc(p.benefit_highlight)}</span>`;
    } else {
      focalTag = `<span class="cat-chip">${esc(p.category)}</span>`;
    }
    const sellNote = p.money_role === "seller_pitch" ? `<span class="role-chip r-sell">售</span>` : "";
    const closedTag = p.is_closed ? `<span class="closed-tag">已结单</span>` : "";
    const imgBadge = (p.images && p.images.length) ? `<span class="img-badge">图</span>` : "";
    const star = p.is_starred ? `<span class="star-mark">藏</span>` : "";

    const ent = p.entities || {};
    const cLabel = p.campus === "minhang" ? "闵行" : p.campus === "putuo" ? "普陀" : "";
    const gLabel = p.gender_req === "male" ? "限男" : p.gender_req === "female" ? "限女" : "";
    const subParts = [cLabel, gLabel, p.category, ent.location, ent.time, p.contact || ent.contact_hint].filter(Boolean);
    const snippet = (p.content_clean || "").replace(/\s+/g, " ").slice(0, 66);
    const metaText = `${subParts.join(" · ")} — ${snippet}`;
    const slangTag = p.slang_decoded ? `<span class="slang-inline">[黑话]</span>` : "";

    return `
      <div class="${cls}" data-id="${esc(p.post_id)}">
        <div class="row-top">
          <span class="score-chip ${scoreCls}" title="公式总分 ${s100}/100">${s100}</span>
          <span class="row-title">${esc(p.tldr || p.title)}</span>
          <span class="row-tags">${focalTag}${closedTag}${imgBadge}${sellNote}${star}</span>
          <span class="row-time num" title="${fmtTime(p.created_at)}">${fmtRelative(p.created_at)}</span>
        </div>
        <div class="row-sub">
          <span class="row-meta">${slangTag}${esc(metaText)}</span>
          <span class="row-acts">
            <button class="tiny-btn" data-act="copy">复制</button>
            <button class="tiny-btn ${p.is_read ? "on" : ""}" data-act="read">${p.is_read ? "未读" : "已读"}</button>
            <button class="tiny-btn ${p.is_starred ? "on" : ""}" data-act="star">${p.is_starred ? "取消藏" : "收藏"}</button>
          </span>
        </div>
      </div>`;
  }).join("");
}

function renderDetail() {
  const pane = $("detailPane");
  const box = $("detailContent");
  const p = findPostById(state.selectedId);
  if (!p) {
    box.className = "detail-empty";
    box.innerHTML = "选择左侧任意情报查看完整原文、实体要素与评论";
    return;
  }
  box.className = "";
  const tone = catTone(p.category);
  const catCls = tone ? `c-${tone}` : "";
  const bCls = tone === "exam" ? "b-exam" : tone === "policy" ? "b-policy" : "";
  const ent = p.entities || {};
  const board = [p.topic, p.subtopic].filter(Boolean).join(" / ") || "校园论坛";

  const retLabel = p.is_starred
    ? "已收藏 · 永久保留"
    : p.is_evergreen
      ? `常青重要帖 · 留存 ${p.retention_days || 180} 天`
      : `常规时效 · 最多保留 ${p.retention_days || 15} 天`;

  const kvRows = [
    ["金额/福利", p.benefit_highlight || ent.price],
    ["时间", ent.time],
    ["地点", ent.location],
    ["联系线索", ent.contact_hint || p.contact],
    ["留存策略", retLabel],
    ["原板块", board],
    ["发布时间", fmtTime(p.created_at) + (p.is_expired ? "（疑似已过期）" : "")],
    ["互动/重复", `赞 ${p.like_count} · 评 ${p.comment_count}` + (p.repeat_count > 1 ? ` · 重复发帖 ×${p.repeat_count}` : "")],
  ].filter(([, v]) => v);

  const imgs = (p.images || []).slice(0, 6).map((u) => `<img src="${esc(u)}" alt="附图" data-zoom="${esc(u)}" />`).join("");
  const cmts = (p.comments || []).slice(0, 10).map((c) => `
    <div class="cmt-row">${c.is_author ? `<span class="lz-badge">楼主</span>` : ""}<strong>${esc(c.nickname)}</strong>：${esc(c.content)}</div>`).join("");

  const s100 = p.score_100 || 0;
  const bd = p.score_breakdown || {};
  const formulaHtml = Object.keys(bd).length
    ? `<div class="formula-box">${Object.entries(bd).map(([k, v]) => {
        const cls = v < 0 ? "neg" : ((k === "金钱流向" || k === "偏好加权") && v >= 8 ? "pos" : "");
        const sign = (k === "金钱流向" || k === "热度时效" || k === "偏好加权") && v > 0 ? `+${v}` : `${v}`;
        return `<div class="f-cell"><span class="f-k">${esc(k)}</span><span class="f-v ${cls}">${sign}</span></div>`;
      }).join("")}</div>` : "";
  const spotBanner = p.spotlight_type === "high_roi_money"
    ? `<div class="spot-banner sm">跨板块置顶 · 高性价比搞钱单：${esc(p.spotlight_reason || "你能赚钱的高性价比机会")}</div>`
    : p.spotlight_type === "career_future"
      ? `<div class="spot-banner sc">跨板块置顶 · 未来规划：${esc(p.spotlight_reason || "实习 / 比赛 / 科研 / 保研机会")}</div>`
      : p.spotlight_type === "academic_impact"
        ? `<div class="spot-banner sa">跨板块置顶 · 显著影响学业：${esc(p.spotlight_reason || "关键学业/考试/政策情报")}</div>` : "";

  const handle = p.contact_handle || "";
  const copyHandleFn = async () => {
    await navigator.clipboard.writeText(handle);
    toast(`已复制联系方式：${handle}`);
  };
  box.innerHTML = `
    <div class="detail-mobile-head mobile-only">
      <button class="btn" id="dmBack" type="button">← 返回</button>
      <div class="dm-meta">
        <span class="score-chip ${s100 >= 85 ? "s-top" : s100 >= 70 ? "s-high" : ""}">${s100}分</span>
        <span class="cat-chip ${catCls}">${esc(p.category)}</span>
      </div>
      <button class="btn ${p.is_starred ? "btn-solid" : ""}" id="dmStar" type="button">${p.is_starred ? "已藏" : "收藏"}</button>
    </div>
    <div class="detail-head">
      <div class="row-actions">
        ${handle ? `<button class="btn btn-solid" id="dCopyHandle">复制联系: ${esc(handle.slice(0, 14))}</button>` : ""}
        <button class="btn" id="dFetchDetail">拉取最新联系/评论</button>
        <button class="btn" id="dCopyAll">复制全文</button>
        <button class="btn" id="dRead">${p.is_read ? "标为未读" : "标为已读"}</button>
        <button class="btn ${p.is_starred ? "btn-solid" : ""}" id="dStar">${p.is_starred ? "已收藏" : "收藏"}</button>
      </div>
      <button class="icon-close" id="dClose" title="关闭详情">×</button>
    </div>
    <div class="detail-body">
      <div class="detail-badges">
        <span class="score-chip ${s100 >= 85 ? "s-top" : s100 >= 70 ? "s-high" : ""}">${s100}分</span>
        ${roleTagHtml(p.money_role)}
        <span class="cat-chip ${catCls}">${esc(p.category)}</span>
        ${p.benefit_highlight ? `<span class="benefit-tag ${bCls}">${esc(p.benefit_highlight)}</span>` : ""}
        ${(p.matched_keywords || []).map((k) => `<span class="cat-chip">关注:${esc(k)}</span>`).join("")}
      </div>
      <h1 class="detail-title">${esc(p.tldr || p.title)}</h1>
      ${spotBanner}
      ${p.slang_decoded ? `<div class="slang-box">黑话解码：${esc(p.slang_decoded)}</div>` : ""}
      ${formulaHtml}
      <div class="kv-grid">${kvRows.map(([k, v]) => `<div class="kv-k">${esc(k)}</div><div class="kv-v">${esc(v)}</div>`).join("")}</div>
      <p class="detail-text">${esc(p.content_clean)}</p>
      ${imgs ? `<div class="img-strip">${imgs}</div>` : ""}
      ${cmts ? `<div class="cmt-section"><div class="cmt-title">相关评论（${p.comments.length}）</div>${cmts}</div>` : ""}
    </div>
    <div class="detail-mobile-foot mobile-only">
      ${handle
        ? `<button class="btn btn-solid dm-primary" id="dmPrimary" type="button">复制联系: ${esc(handle.slice(0, 16))}</button>
           <button class="btn" id="dmFetch" type="button">刷新联系</button>`
        : `<button class="btn btn-solid dm-primary" id="dmFetch" type="button">拉取最新联系/评论</button>`}
      <button class="btn" id="dmCopyAll" type="button">复制全文</button>
    </div>`;

  if ($("dCopyHandle")) $("dCopyHandle").onclick = copyHandleFn;
  if ($("dmPrimary")) $("dmPrimary").onclick = copyHandleFn;
  $("dFetchDetail").onclick = () => fetchPostDetail(p.post_id);
  if ($("dmFetch")) $("dmFetch").onclick = () => fetchPostDetail(p.post_id);
  $("dCopyAll").onclick = () => copyPost(p, true);
  if ($("dmCopyAll")) $("dmCopyAll").onclick = () => copyPost(p, true);
  $("dRead").onclick = () => togglePostState(p, { is_read: !p.is_read });
  $("dStar").onclick = () => togglePostState(p, { is_starred: !p.is_starred });
  if ($("dmStar")) $("dmStar").onclick = () => togglePostState(p, { is_starred: !p.is_starred });
  $("dClose").onclick = () => closeOverlay("detail");
  if ($("dmBack")) $("dmBack").onclick = () => closeOverlay("detail");
  box.querySelectorAll("[data-zoom]").forEach((img) => {
    img.onclick = () => openLightbox(img.dataset.zoom);
  });
}

function openLightbox(url) {
  $("lightboxImg").src = url;
  openOverlay("lightbox");
}

async function fetchPostDetail(postId) {
  const btns = [$("dFetchDetail"), $("dmFetch")].filter(Boolean);
  btns.forEach((b) => { b.disabled = true; b.textContent = "拉取中..."; });
  const { ok, data } = await api(`/api/posts/${encodeURIComponent(postId)}/detail`, { method: "POST" });
  if (!ok || !data.post) {
    toast(data.message || "拉取失败");
    btns.forEach((b) => { b.disabled = false; b.textContent = "拉取最新联系/评论"; });
    return;
  }
  const idx = state.posts.findIndex((x) => x.post_id === postId);
  if (idx !== -1) state.posts[idx] = data.post;
  renderFeed();
  renderDetail();
  toast(data.post.contact ? `已拉取联系：${data.post.contact}` : "已刷新最新评论");
}

async function copyPost(p, full = false) {
  const hint = p.entities?.contact_hint || p.contact || "";
  const txt = full
    ? `${p.tldr}\n${p.content_clean}${hint ? `\n联系线索：${hint}` : ""}`
    : (hint ? `${p.tldr} | 联系：${hint}` : `${p.tldr}\n${p.content_clean}`);
  await navigator.clipboard.writeText(txt);
  toast(full ? "已复制完整原文" : "已复制摘要与联系线索");
}

async function togglePostState(p, patch) {
  await api(`/api/posts/${encodeURIComponent(p.post_id)}/state`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  await loadOverview();
  await loadPosts();
}

function startSyncPolling() {
  $("syncBar").classList.remove("hidden");
  $("btnSync").disabled = true;
  clearInterval(state.pollTimer);
  const tick = async () => {
    const { data } = await api("/api/sync/status");
    $("syncStage").textContent = data.stage || "同步中...";
    $("syncPct").textContent = `${data.progress || 0}%`;
    $("syncProgress").style.width = `${data.progress || 0}%`;
    if (!data.running) {
      clearInterval(state.pollTimer);
      $("btnSync").disabled = false;
      setTimeout(() => $("syncBar").classList.add("hidden"), 2200);
      await loadOverview();
      await loadPosts();
      if (data.last_result?.ok) toast(`同步完成：新增 ${data.last_result.fetch?.new ?? 0} 条，AI 分类 ${data.last_result.classify?.done ?? 0} 条`);
      else if (data.last_result?.message) toast(data.last_result.message);
    }
  };
  tick();
  state.pollTimer = setInterval(tick, 1200);
}

function renderMd(md) {
  const lines = esc(md).split("\n");
  const out = [];
  for (const ln of lines) {
    if (!ln.trim()) continue;
    if (ln.startsWith("# ")) out.push(`<h1>${ln.slice(2)}</h1>`);
    else if (ln.startsWith("## ")) out.push(`<h2>${ln.slice(3)}</h2>`);
    else if (ln.startsWith("&gt; ")) out.push(`<blockquote>${ln.slice(5)}</blockquote>`);
    else if (ln.startsWith("- ")) out.push(`<li>${ln.slice(2)}</li>`);
    else if (ln.startsWith("  - ")) out.push(`<div class="rep-sub">· ${ln.slice(4)}</div>`);
    else out.push(`<p style="margin:4px 0">${ln}</p>`);
  }
  return out.join("")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

async function openReports() {
  openOverlay("reports");
  const { data } = await api("/api/reports");
  const list = data.reports || [];
  if (!list.length) {
    $("reportList").innerHTML = "<div class='muted'>暂无简报</div>";
    $("reportViewer").innerHTML = "尚未生成每日简报。";
    return;
  }
  $("reportList").innerHTML = list.map((r, i) => `<button class="rep-btn ${i === 0 ? "active" : ""}" data-name="${esc(r.name)}">${esc(r.date)}</button>`).join("");
  await loadReport(list[0].name);
}

async function loadReport(name) {
  document.querySelectorAll(".rep-btn").forEach((el) => el.classList.toggle("active", el.dataset.name === name));
  const { data } = await api(`/api/reports/${encodeURIComponent(name)}`);
  $("reportViewer").innerHTML = data.ok ? renderMd(data.content) : "加载失败";
}

function showTokenMsg(msg, err = false) {
  const el = $("tokenMsg");
  el.textContent = msg;
  el.className = "notice" + (err ? " err" : "");
  el.classList.remove("hidden");
}

const overlayStack = [];
function _applyOverlayDOM(name, show) {
  if (name === "detail") $("detailPane")?.classList.toggle("open", show);
  else if (name === "drawer") {
    document.querySelector(".sidebar")?.classList.toggle("open", show);
    $("drawerBackdrop")?.classList.toggle("hidden", !show);
  } else if (name === "filter") $("filterSheet")?.classList.toggle("hidden", !show);
  else if (name === "reports") $("reportsModal")?.classList.toggle("hidden", !show);
  else if (name === "token") $("tokenModal")?.classList.toggle("hidden", !show);
  else if (name === "push") $("pushModal")?.classList.toggle("hidden", !show);
  else if (name === "lightbox") $("imgLightbox")?.classList.toggle("hidden", !show);
}

function openOverlay(name) {
  _applyOverlayDOM(name, true);
  if (!overlayStack.includes(name)) {
    overlayStack.push(name);
    if (window.innerWidth <= 768) history.pushState({ hsOverlay: name }, "");
  }
}

function closeOverlay(name, fromPop = false, skipBack = false) {
  _applyOverlayDOM(name, false);
  const idx = overlayStack.lastIndexOf(name);
  if (idx !== -1) overlayStack.splice(idx, 1);
  if (!fromPop && !skipBack && window.innerWidth <= 768 && history.state?.hsOverlay === name) {
    history.back();
  }
}

window.addEventListener("popstate", () => {
  if (overlayStack.length) {
    const top = overlayStack[overlayStack.length - 1];
    closeOverlay(top, true);
  }
});

function syncFilterControls() {
  $("campusFilter").value = state.campus;
  $("genderFilter").value = state.gender;
  $("scoreFilter").value = String(state.minScore);
  $("roleFilter").value = state.moneyRole;
  $("sinceVal").value = state.sinceValue;
  $("sinceUnit").value = state.sinceUnit;
  $("chkHideExpired").checked = state.hideExpired;
  $("chkHideRead").checked = state.hideRead;
  if ($("mCampusSelect")) $("mCampusSelect").value = state.campus;
  if ($("mSheetCampus")) $("mSheetCampus").value = state.campus;
  if ($("mSheetGender")) $("mSheetGender").value = state.gender;
  if ($("mSheetScore")) $("mSheetScore").value = String(state.minScore);
  if ($("mSheetRole")) $("mSheetRole").value = state.moneyRole;
  if ($("mSinceVal")) $("mSinceVal").value = state.sinceValue;
  if ($("mSinceUnit")) $("mSinceUnit").value = state.sinceUnit;
  if ($("mChkHideExpired")) $("mChkHideExpired").checked = state.hideExpired;
  if ($("mChkHideRead")) $("mChkHideRead").checked = state.hideRead;
  document.querySelectorAll("#sortSeg .seg-btn, #mSortSeg .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.sort === state.sort);
  });
  document.querySelectorAll("#quickTimeSeg .seg-btn, #mQuickTime .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.since === state.sinceValue && b.dataset.unit === state.sinceUnit);
  });
  const activeCnt = [state.gender, state.moneyRole, state.hideExpired, state.hideRead, state.minScore !== 55, state.sort !== "priority"].filter(Boolean).length;
  if ($("btnOpenFilter")) $("btnOpenFilter").textContent = activeCnt ? `筛选·${activeCnt}` : "筛选";
}

function bindEvents() {
  $("mobileViewBtn")?.addEventListener("click", () => openOverlay("drawer"));
  $("drawerBackdrop")?.addEventListener("click", () => closeOverlay("drawer"));
  $("mBtnPush")?.addEventListener("click", () => { closeOverlay("drawer", false, true); openPushModal(); });
  $("mBtnReports")?.addEventListener("click", () => { closeOverlay("drawer", false, true); openReports(); });
  $("mBtnToken")?.addEventListener("click", () => { closeOverlay("drawer", false, true); $("tokenMsg").classList.add("hidden"); openOverlay("token"); });

  $("navGroups").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-item");
    if (!btn) return;
    state.view = btn.dataset.view;
    state.selectedId = null;
    closeOverlay("drawer");
    loadOverview();
    loadPosts();
  });

  $("sortSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    state.sort = btn.dataset.sort;
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    loadPosts();
  });

  let st = null;
  $("searchInput").addEventListener("input", (e) => {
    clearTimeout(st);
    st = setTimeout(() => { state.q = e.target.value; loadPosts(); }, 180);
  });
  $("campusFilter").value = state.campus;
  $("genderFilter").value = state.gender;
  $("campusFilter").addEventListener("change", (e) => {
    state.campus = e.target.value;
    localStorage.setItem("hs_profile_campus", state.campus);
    loadPosts();
  });
  $("genderFilter").addEventListener("change", (e) => {
    state.gender = e.target.value;
    localStorage.setItem("hs_profile_gender", state.gender);
    loadPosts();
  });

  $("quickTimeSeg")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    document.querySelectorAll("#quickTimeSeg .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    state.sinceValue = btn.dataset.since;
    state.sinceUnit = btn.dataset.unit;
    $("sinceVal").value = state.sinceValue;
    $("sinceUnit").value = state.sinceUnit;
    $("sinceClear").classList.remove("hidden");
    loadPosts();
  });

  $("scoreFilter").addEventListener("change", (e) => { state.minScore = Number(e.target.value); loadPosts(); });
  let sinceT = null;
  const applySince = () => {
    const v = $("sinceVal").value.trim();
    state.sinceValue = v && Number(v) > 0 ? String(Math.floor(Number(v))) : "";
    state.sinceUnit = $("sinceUnit").value;
    $("sinceClear").classList.toggle("hidden", !state.sinceValue);
    loadPosts();
  };
  $("sinceVal").addEventListener("input", () => { clearTimeout(sinceT); sinceT = setTimeout(applySince, 220); });
  $("sinceUnit").addEventListener("change", applySince);
  $("sinceClear").addEventListener("click", () => { $("sinceVal").value = ""; applySince(); });
  $("roleFilter").addEventListener("change", (e) => { state.moneyRole = e.target.value; loadPosts(); });
  $("chkHideExpired").addEventListener("change", (e) => { state.hideExpired = e.target.checked; loadPosts(); });
  $("chkHideRead").addEventListener("change", (e) => { state.hideRead = e.target.checked; loadPosts(); });
  $("btnBatchRead")?.addEventListener("click", async () => {
    const ids = state.posts.filter((p) => !p.is_read).map((p) => p.post_id);
    if (!ids.length) { toast("当前列表已全部为已读"); return; }
    const { ok, data } = await api("/api/posts/batch-read", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ post_ids: ids }),
    });
    if (ok) {
      toast(`已将 ${data.updated || ids.length} 条标为已读`);
      await loadOverview();
      await loadPosts();
    }
  });
  $("lightboxClose")?.addEventListener("click", () => closeOverlay("lightbox"));
  $("imgLightbox")?.addEventListener("click", (e) => {
    if (e.target === $("imgLightbox")) closeOverlay("lightbox");
  });

  $("briefingStrip").addEventListener("click", (e) => {
    if (e.target.closest("[data-bf-toggle]")) {
      localStorage.setItem("hs_bf_collapsed", isBriefingCollapsed() ? "0" : "1");
      renderBriefingDOM();
      return;
    }
    const jump = e.target.closest("[data-jump]");
    if (jump) {
      state.view = jump.dataset.jump;
      state.selectedId = null;
      loadOverview();
      loadPosts();
      return;
    }
    const item = e.target.closest("[data-bf-id]");
    if (!item) return;
    state.selectedId = item.dataset.bfId;
    renderFeed();
    loadBriefing();
    renderDetail();
    openOverlay("detail");
  });

  $("postList").addEventListener("click", (e) => {
    const row = e.target.closest(".row");
    if (!row) return;
    const p = state.posts.find((x) => x.post_id === row.dataset.id);
    if (!p) return;
    const actEl = e.target.closest("[data-act]");
    if (actEl) {
      e.stopPropagation();
      const act = actEl.dataset.act;
      if (act === "copy") copyPost(p, false);
      else if (act === "read") togglePostState(p, { is_read: !p.is_read });
      else if (act === "star") togglePostState(p, { is_starred: !p.is_starred });
      return;
    }
    state.selectedId = p.post_id;
    if (!p.is_read) {
      p.is_read = true;
      api(`/api/posts/${encodeURIComponent(p.post_id)}/state`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_read: true }),
      }).then(() => loadOverview()).catch(() => {});
    }
    renderFeed();
    renderDetail();
    openOverlay("detail");
  });

  document.addEventListener("keydown", (e) => {
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") {
      if (e.key === "Escape") e.target.blur();
      return;
    }
    if (e.key === "/") { e.preventDefault(); $("searchInput").focus(); return; }
    if (!state.posts.length) return;
    const idx = state.posts.findIndex((x) => x.post_id === state.selectedId);
    const cur = state.posts[idx];
    if (e.key === "j" || e.key === "ArrowDown") {
      e.preventDefault();
      state.selectedId = state.posts[Math.min(state.posts.length - 1, idx + 1)].post_id;
      renderFeed(); renderDetail();
    } else if (e.key === "k" || e.key === "ArrowUp") {
      e.preventDefault();
      state.selectedId = state.posts[Math.max(0, idx - 1)].post_id;
      renderFeed(); renderDetail();
    } else if (cur && e.key === "r") { togglePostState(cur, { is_read: !cur.is_read }); }
    else if (cur && e.key === "s") { togglePostState(cur, { is_starred: !cur.is_starred }); }
    else if (cur && e.key === "c") { copyPost(cur, false); }
  });

  const doDashLogin = async () => {
    const pwd = ($("inputDashPwd")?.value || "").trim();
    if (!pwd) return;
    localStorage.setItem("hs_dash_pwd", pwd);
    const { ok } = await api("/api/auth/verify", { method: "POST" });
    if (ok) {
      $("authModal")?.classList.add("hidden");
      loadOverview();
      loadPosts();
    } else {
      localStorage.removeItem("hs_dash_pwd");
      showAuthModal("密码错误，请重试");
    }
  };
  $("btnDashLogin")?.addEventListener("click", doDashLogin);
  $("inputDashPwd")?.addEventListener("keydown", (e) => { if (e.key === "Enter") doDashLogin(); });

  $("btnSync").onclick = async () => {
    $("btnSync").disabled = true;
    const { data } = await api("/api/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    toast(data.message || "开始同步");
    if (data.sync_done) {
      $("btnSync").disabled = false;
      await loadOverview();
      await loadPosts();
      return;
    }
    startSyncPolling();
  };
  $("autoPollBtn").onclick = async () => {
    const next = !state.autoPollEnabled;
    const { ok, data } = await api("/api/auto-poll", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    });
    if (ok) {
      renderAutoPoll(data.auto_poll);
      toast(next ? "已开启后台分时段自动抓取" : "已暂停后台自动抓取");
    }
  };
  const openToken = () => { $("tokenMsg").classList.add("hidden"); openOverlay("token"); };
  $("btnPush")?.addEventListener("click", openPushModal);
  $("btnToken").onclick = openToken;
  $("tokenBadge").onclick = openToken;
  $("btnReports").onclick = openReports;
  $("reportList").onclick = (e) => { const b = e.target.closest(".rep-btn"); if (b) loadReport(b.dataset.name); };
  document.querySelectorAll("[data-close]").forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.close;
      if (id === "filterSheet") closeOverlay("filter");
      else if (id === "reportsModal") closeOverlay("reports");
      else if (id === "tokenModal") closeOverlay("token");
      else if (id === "pushModal") closeOverlay("push");
      else $(id).classList.add("hidden");
    };
  });
  document.querySelectorAll(".modal, .sheet-modal").forEach((m) => {
    m.onclick = (e) => {
      if (e.target !== m) return;
      if (m.id === "filterSheet") closeOverlay("filter");
      else if (m.id === "reportsModal") closeOverlay("reports");
      else if (m.id === "tokenModal") closeOverlay("token");
      else if (m.id === "pushModal") closeOverlay("push");
      else m.classList.add("hidden");
    };
  });

  $("btnSaveToken").onclick = async () => {
    showTokenMsg("正在验证 Token...");
    const { ok, data } = await api("/api/token", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: $("inputAccessToken").value, refresh_token: $("inputRefreshToken").value }),
    });
    showTokenMsg(data.message, !ok);
    if (ok) { $("inputAccessToken").value = ""; $("inputRefreshToken").value = ""; loadOverview(); }
  };
  $("btnLaunchCapture").onclick = async () => {
    const { ok, data } = await api("/api/token/capture", { method: "POST" });
    showTokenMsg(data.message, !ok);
  };
  $("btnImportCapture").onclick = async () => {
    showTokenMsg("正在导入并验证抓包凭证...");
    const { ok, data } = await api("/api/token/import-capture", { method: "POST" });
    showTokenMsg(data.message, !ok);
    if (ok) loadOverview();
  };

  $("btnMobileSearch")?.addEventListener("click", () => {
    $("mobileSearchBar").classList.remove("hidden");
    $("mobileSearchInput").value = state.q;
    $("mobileSearchInput").focus();
  });
  $("btnMobileSearchCancel")?.addEventListener("click", () => {
    $("mobileSearchBar").classList.add("hidden");
    if (state.q) { state.q = ""; $("searchInput").value = ""; $("mobileSearchInput").value = ""; loadPosts(); }
  });
  let mst = null;
  $("mobileSearchInput")?.addEventListener("input", (e) => {
    clearTimeout(mst);
    mst = setTimeout(() => { state.q = e.target.value; $("searchInput").value = state.q; loadPosts(); }, 180);
  });
  $("mobileTabbar")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (!btn) return;
    const tab = btn.dataset.tab;
    if (tab === "__drawer") { openOverlay("drawer"); return; }
    state.view = tab;
    state.selectedId = null;
    loadOverview();
    loadPosts();
  });
  $("mQuickTime")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    state.sinceValue = btn.dataset.since;
    state.sinceUnit = btn.dataset.unit;
    syncFilterControls();
    loadPosts();
  });
  $("mCampusSelect")?.addEventListener("change", (e) => {
    state.campus = e.target.value;
    localStorage.setItem("hs_profile_campus", state.campus);
    syncFilterControls();
    loadPosts();
  });
  $("btnOpenFilter")?.addEventListener("click", () => { syncFilterControls(); openOverlay("filter"); });
  $("mBtnCloseFilter")?.addEventListener("click", () => closeOverlay("filter"));
  $("mBtnBatchRead")?.addEventListener("click", () => { closeOverlay("filter"); $("btnBatchRead")?.click(); });
  $("mBtnResetFilter")?.addEventListener("click", () => {
    Object.assign(state, { minScore: 55, sinceValue: "7", sinceUnit: "d", moneyRole: "", hideExpired: false, hideRead: false, sort: "priority" });
    syncFilterControls();
    loadPosts();
  });
  $("mSortSeg")?.addEventListener("click", (e) => {
    const b = e.target.closest(".seg-btn");
    if (!b) return;
    state.sort = b.dataset.sort;
    syncFilterControls();
    loadPosts();
  });
  $("mSheetCampus")?.addEventListener("change", (e) => { state.campus = e.target.value; localStorage.setItem("hs_profile_campus", state.campus); syncFilterControls(); loadPosts(); });
  $("mSheetGender")?.addEventListener("change", (e) => { state.gender = e.target.value; localStorage.setItem("hs_profile_gender", state.gender); syncFilterControls(); loadPosts(); });
  $("mSheetScore")?.addEventListener("change", (e) => { state.minScore = Number(e.target.value); syncFilterControls(); loadPosts(); });
  $("mSheetRole")?.addEventListener("change", (e) => { state.moneyRole = e.target.value; syncFilterControls(); loadPosts(); });
  $("mSinceVal")?.addEventListener("input", () => {
    const v = $("mSinceVal").value.trim();
    state.sinceValue = v && Number(v) > 0 ? String(Math.floor(Number(v))) : "";
    syncFilterControls();
    loadPosts();
  });
  $("mSinceUnit")?.addEventListener("change", (e) => { state.sinceUnit = e.target.value; syncFilterControls(); loadPosts(); });
  $("mChkHideExpired")?.addEventListener("change", (e) => { state.hideExpired = e.target.checked; syncFilterControls(); loadPosts(); });
  $("mChkHideRead")?.addEventListener("change", (e) => { state.hideRead = e.target.checked; syncFilterControls(); loadPosts(); });
  syncFilterControls();
}

const pushState = { subs: [], cats: ["代课被试", "搞钱兼职", "考试学业", "福利政策", "二手捡漏", "家教兼职", "拼车搭子", "失物招领", "生活求助"], digTimes: ["08:30", "21:30"] };

function showPushMsg(msg, err = false) {
  const el = $("pushMsg");
  el.textContent = msg;
  el.className = "notice" + (err ? " err" : "");
  el.classList.remove("hidden");
}

function renderDigTimePills() {
  $("subDigTimes").innerHTML = pushState.digTimes.map((t, i) => `
    <span class="dig-pill"><input type="time" data-dt-idx="${i}" value="${esc(t)}" /><button class="since-clr" type="button" data-dt-del="${i}">×</button></span>`).join("");
}

function openSubForm(sub = null) {
  $("pushMsg").classList.add("hidden");
  $("subForm").classList.remove("hidden");
  $("subId").value = sub ? sub.sub_id : "";
  $("subNick").value = sub ? sub.nickname : "";
  $("subToken").value = "";
  $("subToken").placeholder = sub ? `已绑 ${sub.pushplus_token_masked}（留空保持不变）` : "粘贴 PushPlus Token";
  $("subCampus").value = sub ? (sub.campus || "") : state.campus;
  $("subGender").value = sub ? (sub.gender || "") : state.gender;
  $("subRtEnabled").checked = sub ? Boolean(sub.realtime_enabled) : true;
  $("subRtScore").value = String(sub ? (sub.realtime_min_score || 80) : 80);
  $("subRtKws").value = sub ? (sub.realtime_keywords || []).join(",") : "";
  $("subQuietStart").value = sub ? (sub.quiet_start || "23:30") : "23:30";
  $("subQuietEnd").value = sub ? (sub.quiet_end || "07:30") : "07:30";
  $("subDigEnabled").checked = sub ? Boolean(sub.digest_enabled) : true;
  $("subTokAlert").checked = sub ? Boolean(sub.notify_token_expired) : true;
  pushState.digTimes = sub && (sub.digest_times || []).length ? [...sub.digest_times] : ["08:30", "21:30"];
  renderDigTimePills();
  const activeCats = new Set(sub ? (sub.realtime_categories || []) : ["代课被试", "搞钱兼职", "福利政策", "考试学业"]);
  $("subRtCats").innerHTML = pushState.cats.map((c) => `<label class="chk"><input type="checkbox" value="${esc(c)}" ${activeCats.has(c) ? "checked" : ""} /> ${esc(c)}</label>`).join("");
}

function renderSubList() {
  const myId = localStorage.getItem("hs_my_sub_id") || "";
  if (!pushState.subs.length) {
    $("subList").innerHTML = `<div class="muted" style="padding:10px 0">暂无推送订阅，点右上角「+ 新增订阅」即可绑定你的微信。</div>`;
    return;
  }
  const sorted = [...pushState.subs].sort((a, b) => (a.sub_id === myId ? -1 : b.sub_id === myId ? 1 : 0));
  $("subList").innerHTML = sorted.map((s) => {
    const camp = s.campus === "minhang" ? "闵行" : s.campus === "putuo" ? "普陀" : "全校";
    const gen = s.gender === "male" ? "限男" : s.gender === "female" ? "限女" : "不限";
    const dig = s.digest_enabled ? (s.digest_times || []).join("/") || "未设时间" : "已关";
    const rt = s.realtime_enabled ? `≥${s.realtime_min_score}分` : "已关";
    return `<div class="sub-card ${s.sub_id === myId ? "mine" : ""}" data-sub-id="${esc(s.sub_id)}">
      <div class="sub-head">
        <strong>${esc(s.nickname)} ${s.sub_id === myId ? "<span class='cat-chip c-money'>我的</span>" : ""}</strong>
        <span class="muted num">${esc(s.pushplus_token_masked)}</span>
      </div>
      <div class="sub-meta">画像：${camp} · ${gen} ｜ 速报：${rt} ｜ 简报：${esc(dig)}</div>
      <div class="row-actions">
        <button class="tiny-btn ${s.enabled ? "on" : ""}" data-sub-act="toggle">${s.enabled ? "已启用" : "已暂停"}</button>
        <button class="tiny-btn" data-sub-act="edit">编辑</button>
        <button class="tiny-btn" data-sub-act="test">发测试</button>
        <button class="tiny-btn" data-sub-act="digest">发简报预览</button>
        <button class="tiny-btn" data-sub-act="del">删除</button>
      </div>
    </div>`;
  }).join("");
}

async function openPushModal() {
  openOverlay("push");
  $("subForm").classList.add("hidden");
  $("subList").innerHTML = `<div class="muted">加载订阅列表中...</div>`;
  const { ok, data } = await api("/api/push/subscribers");
  if (!ok) { $("subList").innerHTML = `<div class="notice err">加载失败</div>`; return; }
  pushState.subs = data.subscribers || [];
  if (data.categories?.length) pushState.cats = data.categories;
  renderSubList();
}

function bindPushEvents() {
  $("btnNewSub")?.addEventListener("click", () => openSubForm(null));
  $("btnCancelSub")?.addEventListener("click", () => $("subForm").classList.add("hidden"));
  $("btnAddDigTime")?.addEventListener("click", () => {
    if (pushState.digTimes.length >= 6) { toast("最多添加 6 个简报时间点"); return; }
    pushState.digTimes.push("12:30");
    renderDigTimePills();
  });
  $("subDigTimes")?.addEventListener("change", (e) => {
    const idx = e.target.dataset.dtIdx;
    if (idx !== undefined) pushState.digTimes[Number(idx)] = e.target.value;
  });
  $("subDigTimes")?.addEventListener("click", (e) => {
    const del = e.target.dataset.dtDel;
    if (del !== undefined) { pushState.digTimes.splice(Number(del), 1); renderDigTimePills(); }
  });
  $("subList")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-sub-act]");
    const card = e.target.closest("[data-sub-id]");
    if (!btn || !card) return;
    const sub = pushState.subs.find((x) => x.sub_id === card.dataset.subId);
    if (!sub) return;
    const act = btn.dataset.subAct;
    if (act === "edit") { openSubForm(sub); }
    else if (act === "toggle") {
      const { ok, data } = await api("/api/push/subscribers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sub_id: sub.sub_id, enabled: !sub.enabled }) });
      if (ok && data.subscriber) { openPushModal(); toast(data.subscriber.enabled ? "已开启订阅" : "已暂停订阅"); }
    } else if (act === "test" || act === "digest") {
      btn.disabled = true;
      const { data } = await api(`/api/push/subscribers/${encodeURIComponent(sub.sub_id)}/test`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: act }) });
      btn.disabled = false;
      toast(data.message || "发送完成");
    } else if (act === "del") {
      const { ok } = await api(`/api/push/subscribers/${encodeURIComponent(sub.sub_id)}`, { method: "DELETE" });
      if (ok) { openPushModal(); toast("已删除订阅"); }
    }
  });
  $("subForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const cats = [...document.querySelectorAll("#subRtCats input:checked")].map((x) => x.value);
    const kws = $("subRtKws").value.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean);
    const payload = {
      sub_id: $("subId").value.trim(), nickname: $("subNick").value.trim() || "我的订阅",
      pushplus_token: $("subToken").value.trim(), campus: $("subCampus").value, gender: $("subGender").value,
      realtime_enabled: $("subRtEnabled").checked, realtime_min_score: Number($("subRtScore").value),
      realtime_categories: cats, realtime_keywords: kws,
      quiet_start: $("subQuietStart").value || "23:30", quiet_end: $("subQuietEnd").value || "07:30",
      digest_enabled: $("subDigEnabled").checked, digest_times: pushState.digTimes,
      notify_token_expired: $("subTokAlert").checked,
    };
    const { ok, data } = await api("/api/push/subscribers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (!ok) { showPushMsg(data.message || "保存失败", true); return; }
    localStorage.setItem("hs_my_sub_id", data.subscriber.sub_id);
    toast("推送配置已保存");
    openPushModal();
  });
}

async function handleDeepLink() {
  const pid = new URLSearchParams(location.search).get("post");
  if (!pid) return;
  let target = findPostById(pid);
  if (!target) {
    const { ok, data } = await api(`/api/posts/${encodeURIComponent(pid)}`);
    if (ok && data.post) {
      target = data.post;
      state.posts.unshift(target);
      renderFeed();
    }
  }
  if (target) {
    state.selectedId = pid;
    renderFeed();
    renderDetail();
    openOverlay("detail");
  }
}

bindEvents();
bindPushEvents();
if (API_BASE && !getSavedPwd()) {
  showAuthModal();
} else {
  loadOverview();
  loadPosts().then(handleDeepLink);
}
setInterval(() => {
  if (!document.hidden && !state.pollTimer && (!API_BASE || getSavedPwd())) loadOverview(true);
}, 30000);
