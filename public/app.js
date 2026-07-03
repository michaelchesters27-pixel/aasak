const state = {
  data: null,
  loading: false,
  adminPassword: localStorage.getItem("eve_admin_password") || ""
};

const $ = (id) => document.getElementById(id);

function fmtTime(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(d);
}

function fmtDateTime(iso) {
  if (!iso) return "waiting for first result";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "waiting for first result";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(d);
}

function showToast(msg) {
  const toast = $("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add("hidden"), 4200);
}

function badgeClass(bias) {
  if (bias === "bullish") return "bias-bullish";
  if (bias === "bearish") return "bias-bearish";
  return "bias-mixed";
}

function setClock() {
  $("ukClock").textContent = fmtTime(new Date().toISOString());
}

function modeLabel(mode) {
  if (!mode) return "Waiting";
  if (mode === "weekend_crypto_only") return "Weekend: Crypto Only";
  if (mode === "scanner_off") return "Scanner Off";
  if (mode === "weekday") return "Weekday Markets";
  return mode.replaceAll("_", " ");
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(state.adminPassword ? { "x-eve-admin-password": state.adminPassword } : {}),
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Request failed: ${res.status}`);
  }
  return data;
}

async function loadLatest() {
  if (state.loading) return;
  state.loading = true;
  try {
    const data = await api("/.netlify/functions/latest-results");
    state.data = data;
    render(data);
  } catch (err) {
    showToast(err.message || "Could not load EVE results");
  } finally {
    state.loading = false;
  }
}

function render(data) {
  const run = data.latest_run;
  const scannerEnabled = data.scanner_enabled !== false;
  $("scannerState").textContent = scannerEnabled ? "ON" : "OFF";
  $("marketMode").textContent = modeLabel(run?.mode);
  $("nextScan").textContent = fmtTime(data.next_scan_at);
  $("lastScan").textContent = `Last scan: ${fmtDateTime(run?.completed_at || run?.started_at)}`;
  $("openCount").textContent = `Markets open: ${run?.markets_open ?? 0} / ${run?.markets_requested ?? 12}`;
  $("coreStatus").textContent = scannerEnabled ? "SCANNING" : "PAUSED";
  $("toggleBtn").textContent = scannerEnabled ? "Turn Scanner Off" : "Turn Scanner On";

  renderTop(data.top);
  renderLeaders(data);
  renderGrid(data.markets || []);
  renderTable(data.markets || []);
}

function renderTop(top) {
  const empty = $("topPickEmpty");
  const content = $("topPickContent");
  if (!top) {
    empty.classList.remove("hidden");
    content.classList.add("hidden");
    return;
  }

  empty.classList.add("hidden");
  content.classList.remove("hidden");
  $("topSymbol").textContent = top.symbol;
  $("topScore").textContent = Math.round(Number(top.score || 0));
  $("topReason").textContent = top.reason || "No reason saved.";
  const topBias = $("topBias");
  topBias.textContent = `${top.bias || "mixed"} • ${top.status || "watch"}`;
  topBias.className = `bias-pill ${badgeClass(top.bias)}`;
}

function renderLeader(elId, label) {
  const el = $(elId);
  const strong = el.querySelector("strong");
  const small = el.querySelector("small");
  if (!label) {
    strong.textContent = "--";
    small.textContent = "No open market";
    return;
  }
  strong.textContent = label.symbol;
  small.textContent = `${Math.round(label.score || 0)}% • ${label.bias} • ${label.status}`;
}

function renderLeaders(data) {
  renderLeader("leaderForex", data.leaders?.forex);
  renderLeader("leaderMetal", data.leaders?.metal);
  renderLeader("leaderCrypto", data.leaders?.crypto);

  const open = (data.markets || []).filter((m) => m.is_open && !m.is_stale);
  const worst = open.sort((a, b) => Number(a.cleanliness_score || 100) - Number(b.cleanliness_score || 100))[0];
  const card = $("avoidCard");
  card.querySelector("strong").textContent = worst ? worst.symbol : "--";
  card.querySelector("small").textContent = worst ? `Cleanliness ${Math.round(worst.cleanliness_score || 0)}%` : "No open market";
}

function renderGrid(markets) {
  const grid = $("marketGrid");
  if (!markets.length) {
    grid.innerHTML = `<div class="market-card"><div class="market-symbol">No scan yet</div><p class="card-reason">Run a manual scan after your Netlify variables and Supabase SQL are set.</p></div>`;
    return;
  }

  grid.innerHTML = markets.map((m) => {
    const score = Math.round(Number(m.score || 0));
    const bias = m.bias || "mixed";
    const classes = ["market-card", bias];
    if (!m.is_open || m.is_stale) classes.push("closed");
    if (m.rank === 1) classes.push("best");
    if (Number(m.cleanliness_score || 100) < 45 && m.is_open) classes.push("choppy");

    const rank = m.rank ? `#${m.rank}` : (m.is_open ? "OPEN" : "CLOSED");
    const reason = m.reason || m.status || "No reason saved.";

    return `
      <article class="${classes.join(" ")}">
        <div class="market-meta"><span>${rank}</span><span>${m.asset_class}</span></div>
        <div class="market-symbol">${m.symbol}</div>
        <div class="bias-pill ${badgeClass(bias)}">${bias} • ${m.status || "watch"}</div>
        <div class="market-line">
          <div class="pulse-meter"><div style="width:${score}%"></div></div>
          <div class="score-mini">${score}%</div>
        </div>
        <p class="card-reason">${escapeHtml(reason)}</p>
      </article>
    `;
  }).join("");
}

function renderTable(markets) {
  const body = $("rankingBody");
  if (!markets.length) {
    body.innerHTML = `<tr><td colspan="7">No scans saved yet.</td></tr>`;
    return;
  }

  body.innerHTML = markets.map((m) => {
    const rank = m.rank || "—";
    const score = Math.round(Number(m.score || 0));
    const bias = m.bias || "mixed";
    return `
      <tr>
        <td>${rank}</td>
        <td><strong>${m.symbol}</strong><br><small>${m.display_name || ""}</small></td>
        <td>${m.asset_class}</td>
        <td><span class="bias-pill ${badgeClass(bias)}">${bias}</span></td>
        <td>${score}%</td>
        <td>${m.status || "—"}</td>
        <td>${escapeHtml(m.reason || "—")}</td>
      </tr>
    `;
  }).join("");
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function askPassword() {
  const value = prompt("Enter EVE admin password");
  if (value) {
    state.adminPassword = value.trim();
    localStorage.setItem("eve_admin_password", state.adminPassword);
    showToast("Admin password saved in this browser.");
  }
}

async function toggleScanner() {
  if (!state.adminPassword) askPassword();
  if (!state.adminPassword) return;

  const current = state.data?.scanner_enabled !== false;
  const next = !current;
  $("toggleBtn").disabled = true;
  try {
    const result = await api("/.netlify/functions/toggle-scanner", {
      method: "POST",
      body: JSON.stringify({ enabled: next })
    });
    showToast(result.message || "Scanner updated");
    await loadLatest();
  } catch (err) {
    showToast(err.message || "Could not toggle scanner");
  } finally {
    $("toggleBtn").disabled = false;
  }
}

async function manualScan() {
  if (!state.adminPassword) askPassword();
  if (!state.adminPassword) return;

  $("manualScanBtn").disabled = true;
  showToast("Manual scan started. This can take a moment...");
  try {
    const result = await api("/.netlify/functions/manual-scan", { method: "POST", body: JSON.stringify({}) });
    showToast(result.top_symbol ? `Scan complete. Top market: ${result.top_symbol}` : "Scan complete.");
    await loadLatest();
  } catch (err) {
    showToast(err.message || "Manual scan failed");
  } finally {
    $("manualScanBtn").disabled = false;
  }
}

$("toggleBtn").addEventListener("click", toggleScanner);
$("manualScanBtn").addEventListener("click", manualScan);
$("passwordBtn").addEventListener("click", askPassword);
$("refreshBtn").addEventListener("click", loadLatest);

setClock();
setInterval(setClock, 1000);
loadLatest();
setInterval(loadLatest, 30000);
