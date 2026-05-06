const API_BASE = "http://localhost:8000";

// ── State ─────────────────────────────────────
let currentFixture = null;

// ── DOM refs ──────────────────────────────────
const $ = (id) => document.getElementById(id);

const btnSettings     = $("btn-settings");
const btnCloseSettings = $("btn-close-settings");
const modalSettings   = $("modal-settings");
const selectProvider  = $("select-provider");
const inputApiKey     = $("input-apikey");
const btnToggleKey    = $("btn-toggle-key");
const btnSave         = $("btn-save-settings");
const settingsHint    = $("settings-hint");

const viewHome        = $("view-home");
const homeLoading     = $("home-loading");
const homeError       = $("home-error");
const homeErrorMsg    = $("home-error-msg");
const homeFixtures    = $("home-fixtures");
const fixturesGrid    = $("fixtures-grid");
const fixturesDate    = $("fixtures-date");
const homeEmptyFix    = $("home-empty-fixtures");
const emptyFixturesMsg = $("empty-fixtures-msg");
const btnRetry        = $("btn-retry");
const tabs            = document.querySelectorAll(".tab");

let activeDay = 0;

const viewAnalysis    = $("view-analysis");
const analysisHeader  = $("analysis-header");
const btnBack         = $("btn-back");

// ── Settings modal ────────────────────────────
function openSettings(hint = "") {
  selectProvider.value = localStorage.getItem("sf_provider") || "claude";
  inputApiKey.value    = localStorage.getItem("sf_api_key") || "";
  settingsHint.textContent = hint;
  modalSettings.hidden = false;
  inputApiKey.focus();
}

function closeSettings() {
  modalSettings.hidden = true;
  settingsHint.textContent = "";
}

function saveSettings() {
  const provider = selectProvider.value;
  const key = inputApiKey.value.trim();
  if (!key) {
    inputApiKey.focus();
    return;
  }
  localStorage.setItem("sf_provider", provider);
  localStorage.setItem("sf_api_key", key);
  closeSettings();
}

btnSettings.addEventListener("click", () => openSettings());
btnCloseSettings.addEventListener("click", closeSettings);
btnSave.addEventListener("click", saveSettings);

modalSettings.addEventListener("click", (e) => {
  if (e.target === modalSettings) closeSettings();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !modalSettings.hidden) closeSettings();
});

btnToggleKey.addEventListener("click", () => {
  const isPassword = inputApiKey.type === "password";
  inputApiKey.type = isPassword ? "text" : "password";
});

// ── Fixtures ──────────────────────────────────
const DAY_LABELS = ["Hoje", "Amanhã", "Depois de amanhã"];

function showHomeState(state) {
  homeLoading.hidden  = state !== "loading";
  homeError.hidden    = state !== "error";
  homeFixtures.hidden = state !== "fixtures";
  homeEmptyFix.hidden = state !== "no-fixtures";
}

function setActiveTab(day) {
  activeDay = day;
  tabs.forEach(t => t.classList.toggle("active", Number(t.dataset.day) === day));
}

function dayLabel(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

async function loadFixtures(day = 0) {
  setActiveTab(day);
  showHomeState("loading");
  try {
    const res = await fetch(`${API_BASE}/fixtures?day=${day}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (!data.length) {
      emptyFixturesMsg.textContent = `Nenhum jogo de Brasileirão, Premier League ou Champions League ${DAY_LABELS[day].toLowerCase()}.`;
      showHomeState("no-fixtures");
      return;
    }

    fixturesDate.textContent = `${DAY_LABELS[day]} — ${dayLabel(day)}`;
    renderFixtures(data);
    showHomeState("fixtures");
  } catch (err) {
    homeErrorMsg.textContent = `Erro ao buscar jogos: ${err.message}. Verifique sua FOOTBALL_API_KEY no backend.`;
    showHomeState("error");
  }
}

function statusBadge(f) {
  if (f.status === "live") {
    const min = f.status_elapsed ? `${f.status_elapsed}'` : "AO VIVO";
    return `<span class="badge badge-live">${min}</span>`;
  }
  if (f.status === "finished") return `<span class="badge badge-finished">Encerrado</span>`;
  const time = new Date(f.date).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `<span class="badge badge-upcoming">${time}</span>`;
}

function scoreLine(f) {
  if (f.status === "upcoming") return `<span class="card-vs">VS</span>`;
  const h = f.score.home ?? "–";
  const a = f.score.away ?? "–";
  return `<span class="card-score">${h} <span>–</span> ${a}</span>`;
}

function renderFixtures(fixtures) {
  fixturesGrid.innerHTML = "";
  fixtures.forEach((f) => {
    const card = document.createElement("div");
    card.className = "fixture-card";
    card.innerHTML = `
      <div class="card-league">
        <img src="${f.league.logo}" alt="" onerror="this.style.display='none'" />
        <span>${f.league.name} — ${f.league.country}</span>
      </div>
      <div class="card-teams">
        <div class="card-team">
          <img src="${f.home_team.logo}" alt="${f.home_team.name}" onerror="this.style.display='none'" />
          <span class="card-team-name">${f.home_team.name}</span>
        </div>
        ${scoreLine(f)}
        <div class="card-team">
          <img src="${f.away_team.logo}" alt="${f.away_team.name}" onerror="this.style.display='none'" />
          <span class="card-team-name">${f.away_team.name}</span>
        </div>
      </div>
      <div class="card-footer">
        ${statusBadge(f)}
        <button class="btn-analyze" data-id="${f.fixture_id}">Analisar ✦</button>
      </div>
    `;

    card.querySelector(".btn-analyze").addEventListener("click", () => {
      startAnalysis(f);
    });

    fixturesGrid.appendChild(card);
  });
}

tabs.forEach(t => t.addEventListener("click", () => loadFixtures(Number(t.dataset.day))));
btnRetry.addEventListener("click", () => loadFixtures(activeDay));

loadFixtures(0);

// ── Analysis state ────────────────────────────
let _radarChart = null;
let _activeAnalysisTab = "visual";

const tabVisual   = $("tab-visual");
const tabScore    = $("tab-score");
const tabText     = $("tab-text");
const visualLoading = $("visual-loading");
const visualCards   = $("visual-cards");
const scoreLoading  = $("score-loading");
const scoreContent  = $("score-content");
const textLoading   = $("text-loading");
const analysisContent = $("analysis-content");
const analysisError   = $("analysis-error");
const analysisErrorMsg = $("analysis-error-msg");

const _tabPanels = { visual: tabVisual, score: tabScore, text: tabText };

// ── View switching ────────────────────────────
function showViewAnalysis() {
  viewHome.hidden = true;
  viewAnalysis.hidden = false;
  window.scrollTo({ top: 0, behavior: "instant" });
}

function showViewHome() {
  viewAnalysis.hidden = true;
  viewHome.hidden = false;
  if (_radarChart) { _radarChart.destroy(); _radarChart = null; }
}

// ── Tab switching ─────────────────────────────
function switchAnalysisTab(tab) {
  _activeAnalysisTab = tab;
  document.querySelectorAll(".analysis-tab").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  Object.entries(_tabPanels).forEach(([key, panel]) => {
    panel.hidden = key !== tab;
  });
  const panel = _tabPanels[tab];
  if (panel) {
    panel.classList.remove("tab-fade");
    void panel.offsetWidth;
    panel.classList.add("tab-fade");
    setTimeout(() => panel.classList.remove("tab-fade"), 220);
  }
}

document.querySelectorAll(".analysis-tab").forEach(btn => {
  btn.addEventListener("click", () => switchAnalysisTab(btn.dataset.tab));
});

// ── Analysis loading states ───────────────────
// state: "loading" | "content" | "error"
function showAnalysisState(state) {
  visualLoading.hidden    = state !== "loading";
  visualCards.hidden      = state !== "content";
  scoreLoading.hidden     = state !== "loading";
  scoreContent.hidden     = state !== "content";
  textLoading.hidden      = state !== "loading";
  analysisContent.hidden  = state !== "content";
  analysisError.hidden    = state !== "error";
}

// ── Compact match header ──────────────────────
function renderMatchHeader(f) {
  analysisHeader.innerHTML = `
    <div class="match-compact-team">
      <img src="${f.home_team.logo}" alt="${f.home_team.name}"
           onerror="this.style.display='none'" />
      <span class="match-compact-name">${f.home_team.name}</span>
    </div>
    <div class="match-compact-center">
      <span class="match-compact-vs">VS</span>
      <span class="match-compact-league">${f.league.name}</span>
    </div>
    <div class="match-compact-team">
      <img src="${f.away_team.logo}" alt="${f.away_team.name}"
           onerror="this.style.display='none'" />
      <span class="match-compact-name">${f.away_team.name}</span>
    </div>
  `;
}

// ── Parse "Respostas Diretas" section ─────────
function parseDirectAnswers(text) {
  if (!text) return null;

  const sectionMatch = text.match(/##\s*🎯\s*Respostas Diretas([\s\S]*?)(?=\n##\s|$)/i);
  if (!sectionMatch) return null;

  const section = sectionMatch[1];

  const warningMatch = section.match(/⚠️[^\n]*/);
  const warning = warningMatch ? warningMatch[0] : null;

  const parseBlock = (escapedLabel) => {
    const re = new RegExp(
      `\\*\\*${escapedLabel}\\*\\*[\\s\\n]+([^\\n]+)[\\s\\n]+([\\s\\S]*?)(?=\\n\\s*\\*\\*[^*]|$)`,
      'i'
    );
    const m = section.match(re);
    if (!m) return null;

    const firstLine = m[1].trim();
    const justification = m[2].trim().replace(/\n+/g, ' ').replace(/\s{2,}/g, ' ');

    // Parse "ANSWER — Confiança: LEVEL"  (dash variants: — – -)
    const parts = firstLine.match(/^(.+?)\s*[—–\-]+\s*Confiança:\s*(\w+)/i);
    return {
      answer:        parts ? parts[1].trim() : firstLine,
      confidence:    parts ? parts[2].trim().toUpperCase() : 'INCERTO',
      justification,
    };
  };

  const btts      = parseBlock('Os dois times marcam\\?');
  const overunder = parseBlock('Over ou Under 2\\.5 gols\\?');
  const result    = parseBlock('Resultado mais prov[aá]vel\\?');
  const cards     = parseBlock('Over ou Under 2\\.5 cart[oõ]es\\?');
  const corners   = parseBlock('Escanteios \\(Over\\/Under 9\\.5\\)\\?');

  if (!btts && !overunder && !result && !cards && !corners) return null;
  return { warning, btts, overunder, result, cards, corners };
}

// ── Render 3 big answer cards ─────────────────
function renderDirectAnswerCards(answers) {
  if (!answers) return;

  if (answers.warning) {
    const warn = document.createElement('div');
    warn.className = 'da-warning';
    warn.textContent = answers.warning;
    visualCards.appendChild(warn);
  }

  // Row 1: direct data markets
  const directBlocks = [
    { key: 'btts',      icon: '⚽', question: 'Os dois times marcam?' },
    { key: 'overunder', icon: '📈', question: 'Over ou Under 2.5 gols?' },
    { key: 'result',    icon: '🏆', question: 'Resultado mais provável?' },
  ];

  // Row 2: indirect estimate markets
  const indirectBlocks = [
    { key: 'cards',   icon: '🟨', question: 'Over ou Under 2.5 cartões?',   disclaimer: 'Sem dados reais de cartões — estimativa baseada em proxies de intensidade de jogo (jogos abertos, pressão defensiva do visitante).' },
    { key: 'corners', icon: '🚩', question: 'Escanteios: Over ou Under 9.5?', disclaimer: 'Sem dados reais de escanteios — estimativa baseada em proxies de estilo de jogo (média de gols, domínio territorial, partidas abertas).' },
  ];

  const makeDirectCard = (key, icon, question) => {
    const data = answers[key];
    const answer        = data?.answer        ?? 'INCERTO';
    const confidence    = data?.confidence    ?? 'INCERTO';
    const justification = data?.justification ?? '';
    const confClass = confidence === 'ALTA'  ? 'da-conf--high'
                    : confidence === 'MÉDIA' ? 'da-conf--medium'
                    : confidence === 'BAIXA' ? 'da-conf--low'
                    : 'da-conf--unknown';
    const card = document.createElement('div');
    card.className = 'da-card';
    card.innerHTML = `
      <div class="da-card-icon">${icon}</div>
      <p class="da-question">${question}</p>
      <p class="da-answer">${escapeHtml(answer)}</p>
      <span class="da-conf ${confClass}">Confiança: ${confidence}</span>
      <p class="da-justification">${escapeHtml(justification)}</p>
    `;
    return card;
  };

  const makeIndirectCard = (key, icon, question, disclaimer) => {
    const data = answers[key];
    const answer        = data?.answer        ?? 'INCERTO';
    const justification = data?.justification ?? '';
    const card = document.createElement('div');
    card.className = 'da-card da-card--indirect';
    card.innerHTML = `
      <div class="da-card-indirect-header">
        <span class="da-card-icon">${icon}</span>
        <span class="da-indirect-badge">⚠️ Estimativa indireta</span>
      </div>
      <p class="da-question">${question}</p>
      <p class="da-answer">${escapeHtml(answer)}</p>
      <span class="da-conf da-conf--low">Confiança: BAIXA (estimativa indireta)</span>
      <p class="da-justification">${escapeHtml(justification)}</p>
      <p class="da-indirect-disclaimer">${disclaimer}</p>
    `;
    return card;
  };

  // Append row 1
  const row1 = document.createElement('div');
  row1.className = 'da-row';
  directBlocks.forEach(({ key, icon, question }) => {
    row1.appendChild(makeDirectCard(key, icon, question));
  });
  visualCards.appendChild(row1);

  // Append row 2 (indirect) — only if at least one has data
  const hasIndirect = indirectBlocks.some(b => answers[b.key]);
  if (hasIndirect) {
    const row2 = document.createElement('div');
    row2.className = 'da-row da-row--indirect';
    indirectBlocks.forEach(({ key, icon, question, disclaimer }) => {
      if (answers[key]) row2.appendChild(makeIndirectCard(key, icon, question, disclaimer));
    });
    visualCards.appendChild(row2);
  }
}

// ── Visual cards renderer ─────────────────────
function renderVisualCards(stats, analysisText) {
  visualCards.innerHTML = "";

  // Direct answers go first
  const answers = parseDirectAnswers(analysisText);
  renderDirectAnswerCards(answers);

  renderFormCard(stats);
  renderRadarChart(stats);
  renderHomeAwayCard(stats);
  renderGoalsCard(stats);
  renderH2HCard(stats);
  renderPlayersCard(analysisText);
  renderConclusionCard(analysisText);

  visualCards.hidden = false;
}

// ── Parse & render Destaques por Perfil ──────
function renderPlayersCard(analysisText) {
  const match = analysisText.match(/##\s*👤\s*Destaques por Perfil[\s\S]*?(?=\n##\s|$)/i);
  if (!match) return;

  // Strip the heading line, then render content
  const raw = match[0].replace(/^##[^\n]+\n/, '').replace(/^[^\n]+\n/, '').trim(); // skip heading + instruction line
  if (!raw) return;

  const body = makeCard("👤 Destaques por Perfil de Jogo");

  // Render bold labels as sub-headers, rest as paragraphs
  const html = raw
    .replace(/\*\*([^*]+)\*\*/g, '<strong class="players-sub">$1</strong>')
    .replace(/\n{2,}/g, '</p><p class="players-para">')
    .replace(/\n/g, ' ');

  body.innerHTML = `
    <div class="players-indirect-badge">
      <span>⚠️ Estimativa indireta — sem dados individuais de jogadores</span>
    </div>
    <div class="players-content"><p class="players-para">${html}</p></div>
  `;
}

function makeCard(title, id) {
  const card = document.createElement("div");
  card.className = "analysis-card";
  if (id) card.id = id;
  card.innerHTML = `<h3 class="card-title">${title}</h3><div class="card-body"></div>`;
  visualCards.appendChild(card);
  return card.querySelector(".card-body");
}

// ── Card 1: Form Timeline ─────────────────────
function renderFormCard(stats) {
  const body = makeCard("📅 Forma Recente");
  const hs = stats.home_stats;
  const as = stats.away_stats;

  const renderTeamBlock = (label, teamStats) => {
    const form5 = (teamStats.last_5_form || "").split(" ").filter(Boolean);
    // Oldest → newest (reverse)
    const circles = [...form5].reverse().map(r => {
      const cls = r === "W" ? "form-circle W" : r === "D" ? "form-circle D" : "form-circle L";
      return `<span class="${cls}">${r}</span>`;
    }).join("");

    const gFor  = teamStats.goals_scored_avg   ?? "–";
    const gAgst = teamStats.goals_conceded_avg ?? "–";
    const w = teamStats.wins   ?? 0;
    const d = teamStats.draws  ?? 0;
    const l = teamStats.losses ?? 0;

    return `
      <div class="form-team-block">
        <span class="form-team-name">${label}</span>
        <div class="form-timeline">${circles}</div>
        <div class="form-badges">
          <span class="form-badge form-badge-w">${w}V</span>
          <span class="form-badge form-badge-d">${d}E</span>
          <span class="form-badge form-badge-l">${l}D</span>
        </div>
        <div class="form-score">${gFor} – ${gAgst} <span style="font-size:9px;color:var(--text-faint)">média gols</span></div>
      </div>
    `;
  };

  body.innerHTML = `
    <div class="form-grid">
      ${renderTeamBlock(stats.home_team, hs)}
      ${renderTeamBlock(stats.away_team, as)}
    </div>
  `;
}

// ── Card 2: Radar Chart ───────────────────────
function renderRadarChart(stats) {
  const body = makeCard("🕸️ Perfil Comparativo");
  body.innerHTML = `<div class="radar-container"><canvas id="radar-canvas"></canvas></div>`;

  const hs = stats.home_stats;
  const as = stats.away_stats;

  // Normalize to 0-100 scale
  const norm = (val, max) => max > 0 ? Math.min(100, Math.round((val / max) * 100)) : 0;

  const maxGoals = Math.max(hs.goals_scored_avg || 0, as.goals_scored_avg || 0, 3);
  const maxGames = Math.max(hs.games_analyzed  || 0, as.games_analyzed  || 0, 1);

  const homeData = [
    norm(hs.goals_scored_avg   || 0, maxGoals),
    norm(hs.wins               || 0, maxGames),
    norm(hs.clean_sheets       || 0, maxGames),
    norm(Math.max(0, (hs.goals_conceded_avg === undefined ? 3 : 3 - hs.goals_conceded_avg)), 3),
    norm(hs.btts_count         || 0, maxGames),
  ];
  const awayData = [
    norm(as.goals_scored_avg   || 0, maxGoals),
    norm(as.wins               || 0, maxGames),
    norm(as.clean_sheets       || 0, maxGames),
    norm(Math.max(0, (as.goals_conceded_avg === undefined ? 3 : 3 - as.goals_conceded_avg)), 3),
    norm(as.btts_count         || 0, maxGames),
  ];

  if (_radarChart) { _radarChart.destroy(); _radarChart = null; }

  const ctx = document.getElementById("radar-canvas").getContext("2d");
  _radarChart = new Chart(ctx, {
    type: "radar",
    data: {
      labels: ["Ataque", "Vitórias", "Clean Sheets", "Def. Sólida", "BTTS"],
      datasets: [
        {
          label: stats.home_team,
          data: homeData,
          borderColor: "#6366f1",
          backgroundColor: "rgba(99,102,241,0.15)",
          pointBackgroundColor: "#6366f1",
          borderWidth: 2,
          pointRadius: 4,
        },
        {
          label: stats.away_team,
          data: awayData,
          borderColor: "#f59e0b",
          backgroundColor: "rgba(245,158,11,0.12)",
          pointBackgroundColor: "#f59e0b",
          borderWidth: 2,
          pointRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      scales: {
        r: {
          min: 0, max: 100,
          ticks: { display: false, stepSize: 25 },
          grid:        { color: "rgba(255,255,255,0.08)" },
          angleLines:  { color: "rgba(255,255,255,0.08)" },
          pointLabels: { color: "#94a3b8", font: { size: 12 } },
        },
      },
      plugins: {
        legend: { labels: { color: "#94a3b8", font: { size: 12 }, boxWidth: 12 } },
      },
    },
  });
}

// ── Card 3: Home / Away stacked bars ──────────
function renderHomeAwayCard(stats) {
  const body = makeCard("🏠 Casa vs Fora");

  const renderBars = (label, record) => {
    const n = record.games || 0;
    if (!n) return `
      <div class="bar-row">
        <span class="bar-label">${label}</span>
        <span style="font-size:12px;color:var(--text-faint)">sem dados</span>
      </div>`;
    const wp = Math.round((record.wins   / n) * 100);
    const dp = Math.round((record.draws  / n) * 100);
    const lp = 100 - wp - dp;
    return `
      <div class="bar-row">
        <span class="bar-label">${label}</span>
        <div>
          <div class="stacked-bar">
            ${wp > 0 ? `<div class="bar-seg bar-w" style="width:${wp}%" title="${wp}% vitórias"></div>` : ""}
            ${dp > 0 ? `<div class="bar-seg bar-d" style="width:${dp}%" title="${dp}% empates"></div>` : ""}
            ${lp > 0 ? `<div class="bar-seg bar-l" style="width:${lp}%" title="${lp}% derrotas"></div>` : ""}
          </div>
          <span style="font-size:11px;color:var(--text-faint)">${wp}% V · ${dp}% E · ${lp}% D</span>
        </div>
      </div>
    `;
  };

  const hs = stats.home_stats;
  const as = stats.away_stats;

  body.innerHTML = `
    <div class="bars-container">
      <div class="bars-section">
        <span class="bars-section-title">${stats.home_team}</span>
        ${renderBars("Em casa", hs.home_record || {})}
        ${renderBars("Fora", hs.away_record || {})}
      </div>
      <div class="bars-section">
        <span class="bars-section-title">${stats.away_team}</span>
        ${renderBars("Em casa", as.home_record || {})}
        ${renderBars("Fora", as.away_record || {})}
      </div>
    </div>
    <div class="bar-legend-row">
      <span class="bar-pill bar-pill-w">Vitória</span>
      <span class="bar-pill bar-pill-d">Empate</span>
      <span class="bar-pill bar-pill-l">Derrota</span>
    </div>
  `;
}

// ── Card 4: Goals metrics grid ────────────────
function renderGoalsCard(stats) {
  const body = makeCard("🎯 Métricas de Gols");

  const hs = stats.home_stats;
  const as = stats.away_stats;
  const n  = v => (v === undefined || v === null) ? "–" : v;
  const pct = (count, total) => total > 0 ? Math.round((count / total) * 100) + "%" : "–";

  const metric = (value, label, sub = "") => `
    <div class="metric-card">
      <span class="metric-value">${value}</span>
      <span class="metric-label">${label}</span>
      ${sub ? `<span class="metric-sub">${sub}</span>` : ""}
    </div>
  `;

  body.innerHTML = `
    <div class="metrics-block">
      <span class="metrics-block-title">${stats.home_team}</span>
      <div class="metrics-grid">
        ${metric(n(hs.goals_scored_avg),   "Gols/jogo", "marcados")}
        ${metric(n(hs.goals_conceded_avg), "Gols/jogo", "sofridos")}
        ${metric(pct(hs.btts_count, hs.games_analyzed), "BTTS", `${n(hs.btts_count)} jogos`)}
        ${metric(pct(hs.over_2_5_count, hs.games_analyzed), "Over 2.5", `${n(hs.over_2_5_count)} jogos`)}
        ${metric(n(hs.clean_sheets),    "Clean sheets", "")}
        ${metric(n(hs.failed_to_score), "Sem marcar", "")}
      </div>
    </div>
    <div class="metrics-block">
      <span class="metrics-block-title">${stats.away_team}</span>
      <div class="metrics-grid">
        ${metric(n(as.goals_scored_avg),   "Gols/jogo", "marcados")}
        ${metric(n(as.goals_conceded_avg), "Gols/jogo", "sofridos")}
        ${metric(pct(as.btts_count, as.games_analyzed), "BTTS", `${n(as.btts_count)} jogos`)}
        ${metric(pct(as.over_2_5_count, as.games_analyzed), "Over 2.5", `${n(as.over_2_5_count)} jogos`)}
        ${metric(n(as.clean_sheets),    "Clean sheets", "")}
        ${metric(n(as.failed_to_score), "Sem marcar", "")}
      </div>
    </div>
  `;
}

// ── Card 5: H2H ───────────────────────────────
function renderH2HCard(stats) {
  const body = makeCard("⚔️ Confrontos Diretos");
  const h2h = stats.h2h || {};

  if (!h2h.total_matches) {
    body.innerHTML = `<p class="insufficient-notice">Sem confrontos diretos no período analisado.</p>`;
    return;
  }

  const lastThree = (h2h.last_3_results || []).map(r => {
    const resultLabel = r.result === "home_win" ? "Casa" : r.result === "away_win" ? "Fora" : "Empate";
    const resultCls   = `h2h-result h2h-result-${r.result}`;
    return `
      <div class="h2h-match">
        <span class="h2h-date">${r.date}</span>
        <span class="h2h-score">${escapeHtml(r.score)}</span>
        <span class="${resultCls}">${resultLabel}</span>
      </div>
    `;
  }).join("");

  body.innerHTML = `
    <div class="h2h-record">
      <div class="h2h-stat">
        <span class="h2h-num">${h2h.home_team_wins ?? 0}</span>
        <span class="h2h-name">Vitórias<br/>${escapeHtml(stats.home_team)}</span>
      </div>
      <div class="h2h-stat">
        <span class="h2h-num">${h2h.draws ?? 0}</span>
        <span class="h2h-name">Empates</span>
      </div>
      <div class="h2h-stat">
        <span class="h2h-num">${h2h.away_team_wins ?? 0}</span>
        <span class="h2h-name">Vitórias<br/>${escapeHtml(stats.away_team)}</span>
      </div>
    </div>
    <p style="font-size:12px;color:var(--text-muted);text-align:center;margin:0 0 14px">
      ${h2h.total_matches} jogos · ${h2h.avg_goals_per_match} gols/jogo · ${h2h.btts_count} BTTS
    </p>
    <div class="h2h-matches">${lastThree}</div>
  `;
}

// ── Card 6: Conclusion ────────────────────────
function renderConclusionCard(analysisText) {
  const body = makeCard("🏁 Conclusão Estatística", "card-conclusion");
  const parsed = parseConclusion(analysisText);

  const levelClass  = parsed.level === "ALTO"  ? "conclusion-high"
                    : parsed.level === "MÉDIO" ? "conclusion-medium"
                    : parsed.level === "BAIXO" ? "conclusion-low"
                    : "conclusion-low";
  const badgeClass  = parsed.level === "ALTO"  ? "confidence-high"
                    : parsed.level === "MÉDIO" ? "confidence-medium"
                    : "confidence-low";

  const badge = parsed.level
    ? `<span class="confidence-badge ${badgeClass}">Confiança ${parsed.level}</span>`
    : "";

  body.innerHTML = `
    <div class="conclusion-inner ${levelClass}">
      ${badge}
      <p class="conclusion-scenario">${escapeHtml(parsed.scenario || "Ver aba Análise para detalhes.")}</p>
      ${parsed.risk ? `<p class="conclusion-risk">⚠️ <strong>Risco:</strong> ${escapeHtml(parsed.risk)}</p>` : ""}
    </div>
  `;
}

function parseConclusion(text) {
  if (!text) return {};

  // Find the conclusion section
  const sectionMatch = text.match(/##\s*🏁\s*Conclusão[\s\S]*?(?=\n##|$)/i);
  const section = sectionMatch ? sectionMatch[0] : text;

  // Extract confidence level
  const levelMatch = section.match(/\b(ALTO|MÉDIO|BAIXO|MEDIO)\b/i);
  const level = levelMatch
    ? levelMatch[1].toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace("MEDIO", "MÉDIO")
    : null;
  const normalLevel = level === "MEDIO" ? "MÉDIO" : level;

  // Extract scenario (line containing "cenário" or numbered 1.)
  const scenarioMatch = section.match(/1[.)]\s*([^\n]{10,})/);
  let scenario = scenarioMatch ? scenarioMatch[1].trim() : "";
  // fallback: grab first substantial sentence after "cenário"
  if (!scenario) {
    const fallback = section.match(/cenário[^:]*:\s*([^\n]+)/i);
    if (fallback) scenario = fallback[1].trim();
  }
  // clean markdown bold/italic
  scenario = scenario.replace(/\*\*/g, "").replace(/\*/g, "").replace(/_/g, "").trim();

  // Extract risk
  const riskMatch = section.match(/(?:principal fator de risco|fator de risco)[^:]*:\s*([^\n]+)/i)
                 || section.match(/3[.)]\s*([^\n]{10,})/);
  let risk = riskMatch ? riskMatch[1].trim() : "";
  risk = risk.replace(/\*\*/g, "").replace(/\*/g, "").replace(/_/g, "").trim();

  return { level: normalLevel, scenario, risk };
}

// ── Score tab ─────────────────────────────────
const PLAYER_FALLBACK = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='8' r='4' fill='%234a4f66'/%3E%3Cpath d='M4 20c0-4 3.6-7 8-7s8 3 8 7' fill='%234a4f66'/%3E%3C/svg%3E";

function renderScoreTab(players, stats) {
  scoreContent.innerHTML = "";

  const home = players?.home || [];
  const away = players?.away || [];
  const hs   = stats.home_stats || {};
  const as_  = stats.away_stats || {};

  // Card 1: Team performance comparison
  _renderTeamComparisonCard(stats, hs, as_);

  // Cards 2–4: Player rankings
  if (home.length || away.length) {
    _renderPlayerRankingCard("⚽ Artilheiros",                   "goals",           "gols",      home, away, stats);
    _renderPlayerRankingCard("🎯 Chutes ao Gol (no alvo)",       "shots_on_target", "finalizações", home, away, stats);
    _renderPlayerRankingCard("🟨 Mais Prováveis a Levar Cartão", "yellow_cards",    "cartões",   home, away, stats);
  } else {
    const div = document.createElement("div");
    div.className = "score-no-players";
    div.innerHTML = `
      <span class="score-no-icon">📋</span>
      <p>Estatísticas individuais não disponíveis para este confronto.</p>
      <p class="score-no-hint">Os IDs dos times podem não estar mapeados na API ou o plano atual não inclui dados de jogadores.</p>
    `;
    scoreContent.appendChild(div);
  }
}

function _renderTeamComparisonCard(stats, hs, as_) {
  const homePoints = (hs.wins || 0) * 3 + (hs.draws || 0);
  const awayPoints = (as_.wins || 0) * 3 + (as_.draws || 0);
  const diff = homePoints - awayPoints;
  const edgeTeam  = diff > 3 ? stats.home_team : diff < -3 ? stats.away_team : null;
  const edgeLabel = edgeTeam ? `✓ ${edgeTeam} em melhor forma` : "⇌ Forma Equilibrada";
  const edgeCls   = edgeTeam
    ? (edgeTeam === stats.home_team ? "score-edge--home" : "score-edge--away")
    : "score-edge--even";

  const card = document.createElement("div");
  card.className = "score-card";
  card.innerHTML = `
    <h3 class="card-title">📊 Desempenho Geral (Últimos 10 Jogos)</h3>
    <div class="score-edge-badge ${edgeCls}">${edgeLabel}</div>
    <div class="score-cmp-header">
      <span class="score-cmp-team score-cmp-team--home">${escapeHtml(stats.home_team)}</span>
      <span></span>
      <span class="score-cmp-team score-cmp-team--away">${escapeHtml(stats.away_team)}</span>
    </div>
    ${_cmpRow("Pontos (V×3 + E×1)", homePoints, awayPoints, Math.max(homePoints + awayPoints, 1))}
    ${_cmpRow("Taxa de Vitória",
        hs.games_analyzed ? Math.round((hs.wins/hs.games_analyzed)*100) : 0,
        as_.games_analyzed ? Math.round((as_.wins/as_.games_analyzed)*100) : 0,
        100, "%")}
    ${_cmpRow("Gols marcados/jogo", hs.goals_scored_avg||0, as_.goals_scored_avg||0,
        Math.max(hs.goals_scored_avg||0, as_.goals_scored_avg||0, 1))}
    ${_cmpRow("Gols sofridos/jogo", hs.goals_conceded_avg||0, as_.goals_conceded_avg||0,
        Math.max(hs.goals_conceded_avg||0, as_.goals_conceded_avg||0, 1), "", true)}
    ${_cmpRow("Clean Sheets", hs.clean_sheets||0, as_.clean_sheets||0,
        Math.max(hs.clean_sheets||0, as_.clean_sheets||0, 1))}
    ${_cmpRow("BTTS", hs.btts_count||0, as_.btts_count||0,
        Math.max(hs.btts_count||0, as_.btts_count||0, 1))}
  `;
  scoreContent.appendChild(card);
}

function _cmpRow(label, hVal, aVal, maxVal, unit = "", lowerIsBetter = false) {
  const total = hVal + aVal;
  const hPct  = total > 0 ? Math.round((hVal / total) * 100) : 50;
  const aPct  = 100 - hPct;
  const hWins = lowerIsBetter ? hVal < aVal : hVal > aVal;
  const aWins = lowerIsBetter ? aVal < hVal : aVal > hVal;
  return `
    <div class="score-cmp-row">
      <span class="score-cmp-val ${hWins ? "score-cmp-val--win" : ""}">${hVal}${unit}</span>
      <div class="score-cmp-bar-wrap">
        <div class="score-cmp-fill score-cmp-fill--home" style="width:${hPct}%"></div>
        <div class="score-cmp-fill score-cmp-fill--away" style="width:${aPct}%"></div>
      </div>
      <span class="score-cmp-label">${label}</span>
      <div class="score-cmp-bar-wrap">
        <div class="score-cmp-fill score-cmp-fill--home" style="width:${hPct}%"></div>
        <div class="score-cmp-fill score-cmp-fill--away" style="width:${aPct}%"></div>
      </div>
      <span class="score-cmp-val score-cmp-val--right ${aWins ? "score-cmp-val--win" : ""}">${aVal}${unit}</span>
    </div>
  `;
}

function _renderPlayerRankingCard(title, statKey, unit, homePlayers, awayPlayers, stats) {
  const top = (arr) => [...arr]
    .filter(p => (p[statKey] || 0) > 0)
    .sort((a, b) => b[statKey] - a[statKey])
    .slice(0, 5);

  const homeTop = top(homePlayers);
  const awayTop = top(awayPlayers);
  if (!homeTop.length && !awayTop.length) return;

  const maxVal = Math.max(homeTop[0]?.[statKey] || 0, awayTop[0]?.[statKey] || 0, 1);

  const card = document.createElement("div");
  card.className = "score-card";
  card.innerHTML = `
    <h3 class="card-title">${title}</h3>
    <div class="score-player-grid">
      <div class="score-player-col">
        <span class="score-col-team score-col-team--home">${escapeHtml(stats.home_team)}</span>
        ${homeTop.map(p => _playerEntry(p, statKey, unit, maxVal)).join("") || '<p class="score-no-stat">Sem dados</p>'}
      </div>
      <div class="score-player-col">
        <span class="score-col-team score-col-team--away">${escapeHtml(stats.away_team)}</span>
        ${awayTop.map(p => _playerEntry(p, statKey, unit, maxVal)).join("") || '<p class="score-no-stat">Sem dados</p>'}
      </div>
    </div>
  `;
  scoreContent.appendChild(card);
}

function _playerEntry(player, statKey, unit, maxVal) {
  const val = player[statKey] || 0;
  const pct = Math.round((val / maxVal) * 100);
  const posShort = { "Attacker": "ATA", "Midfielder": "MEI", "Defender": "ZAG", "Goalkeeper": "GOL" };
  const pos = posShort[player.position] || (player.position || "").slice(0, 3).toUpperCase() || "—";
  return `
    <div class="player-entry">
      <div class="player-photo-wrap">
        <img class="player-photo" src="${player.photo}"
             onerror="this.src='${PLAYER_FALLBACK}'" alt="" />
        <span class="player-pos-badge">${pos}</span>
      </div>
      <div class="player-info">
        <span class="player-name">${escapeHtml(player.name)}</span>
        <div class="player-bar-track">
          <div class="player-bar-fill" style="width:${pct}%"></div>
        </div>
      </div>
      <div class="player-stat-col">
        <span class="player-stat-val">${val}</span>
        <span class="player-stat-unit">${unit}</span>
      </div>
    </div>
  `;
}

// ── Markdown renderer with highlighted section ─
function renderAnalysisMarkdown(text) {
  // Split at the "Respostas Diretas" heading so we can wrap it
  const splitRe = /(##\s*🎯\s*Respostas Diretas[\s\S]*?)(?=\n##\s|$)/i;
  const parts = text.split(splitRe);

  if (parts.length < 2) {
    // No section found — render normally
    return marked.parse(text);
  }

  // parts[0] = everything before, parts[1] = the section itself, parts[2] = after (if any)
  const before  = parts[0];
  const section = parts[1];
  const after   = parts[2] || '';

  return (
    marked.parse(before) +
    `<div class="da-analysis-highlight">${marked.parse(section)}</div>` +
    marked.parse(after)
  );
}

// ── Start analysis ────────────────────────────
async function startAnalysis(fixture) {
  const provider = localStorage.getItem("sf_provider");
  const apiKey   = localStorage.getItem("sf_api_key");

  if (!provider || !apiKey) {
    openSettings("Configure sua API Key antes de analisar.");
    return;
  }

  currentFixture = fixture;
  renderMatchHeader(fixture);
  showViewAnalysis();
  switchAnalysisTab("visual");
  showAnalysisState("loading");

  try {
    const res = await fetch(`${API_BASE}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fixture_id:     fixture.fixture_id,
        home_team_id:   fixture.home_team.id,
        home_team_name: fixture.home_team.name,
        away_team_id:   fixture.away_team.id,
        away_team_name: fixture.away_team.name,
        provider,
        api_key: apiKey,
      }),
    });

    const payload = await res.json();

    if (!res.ok) {
      const msg = payload.detail || `Erro HTTP ${res.status}`;
      throw new Error(msg);
    }

    const analysisText = payload.analysis || "";
    const statsData    = payload.stats    || {};
    const playersData  = payload.players  || {};

    renderVisualCards(statsData, analysisText);
    renderScoreTab(playersData, statsData);
    analysisContent.innerHTML = renderAnalysisMarkdown(analysisText);

    showAnalysisState("content");
  } catch (err) {
    analysisErrorMsg.innerHTML = `
      <strong>Erro ao gerar análise</strong><br/><br/>
      ${escapeHtml(err.message)}
      <br/><br/>
      <small>Verifique se a API Key está correta e se você tem créditos disponíveis.</small>
    `;
    showAnalysisState("error");
  }
}

btnBack.addEventListener("click", showViewHome);

// ── Glossário ─────────────────────────────────
const btnGlossary      = $("btn-glossary");
const modalGlossary    = $("modal-glossary");
const btnCloseGlossary = $("btn-close-glossary");

btnGlossary.addEventListener("click", () => {
  modalGlossary.hidden = false;
});

btnCloseGlossary.addEventListener("click", () => {
  modalGlossary.hidden = true;
});

modalGlossary.addEventListener("click", (e) => {
  if (e.target === modalGlossary) modalGlossary.hidden = true;
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !modalGlossary.hidden) modalGlossary.hidden = true;
});

// ── Helpers ───────────────────────────────────
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
