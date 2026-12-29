import * as fb from "./auth.js";
const $ = (s, r = document) => r.querySelector(s), main = $("#main");
let S = null, H = { trades: [], log: [] }, C = null, pick = null, tab = "home", shown = "", dirty = false, unlisten = null, beat = 0, beatAt = 0, K = null;
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rs = n => (n < 0 ? "−₹" : "₹") + Math.abs(Math.round(n)).toLocaleString("en-IN");
const px = n => n == null ? "–" : "₹" + Number(n).toFixed(2), tone = n => n > 0 ? "good" : n < 0 ? "bad" : "";
const pt = n => Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hhmm = s => s ? s.slice(11, 16) : "";
function toast(m) { const t = $("#toast"); t.innerHTML = `<span>${esc(m)}</span>`; clearTimeout(toast.t); toast.t = setTimeout(() => t.innerHTML = "", 3500); }
function form(root, fn) {
  const f = $("form", root); f.addEventListener("submit", async e => {
    e.preventDefault(); const b = $("button[type=submit]", f), er = $(".err", f); er.textContent = ""; b.disabled = true;
    try { await fn(Object.fromEntries(new FormData(f)), f); } catch (x) { er.textContent = x.message; } b.disabled = false;
  });
}
function ask(html, fn) {
  const d = $("#dlg"); d.innerHTML = `<form>${html}<p class="err" role="alert"></p></form>`;
  $("[data-no]", d)?.addEventListener("click", () => d.close()); form(d, async v => { await fn(v); d.close(); redraw(); }); d.showModal();
}

const box = h => { $("#nav").hidden = true; main.innerHTML = h; };
function boot() {
  if (!fb.savedConfig()) {
    box(`<h1>Connect your Firebase project</h1><p>In the Firebase console, open Project settings, scroll to Your apps, and copy the whole <b>firebaseConfig</b> block. It is not a password.</p><div class="card"><form><label for="fc">firebaseConfig</label><textarea id="fc" name="c" rows="8" required></textarea><p class="err" role="alert"></p><button class="main" type="submit">Continue</button></form></div>`);
    return form(main, async v => { fb.saveConfig(v.c); boot(); });
  }
  box(`<div class="card"><p>Loading…</p></div>`);
  try { fb.start(user); } catch (e) { box(`<div class="card"><h2>Firebase did not accept the settings</h2><p>${esc(e.message)}</p><button class="wide" id="fg">Enter them again</button></div>`); $("#fg").onclick = fb.forgetConfig; }
}
function user(u) {
  unlisten?.(); unlisten = null; S = null; beat = 0;
  if (!u) {
    box(`<h1>Nifty Bot</h1><div class="card"><p>Sign in with the Google account you chose during server setup.</p><form><p class="err" role="alert"></p><button class="main" type="submit">Sign in with Google</button></form></div><button class="wide" id="fg">Use a different Firebase project</button>`);
    $("#fg").onclick = fb.forgetConfig; return form(main, fb.signIn);
  }
  box(`<div class="card"><p>Connecting to your bot…</p></div>`);
  unlisten = fb.listen((d, cached) => {
    if (!d) { if (!cached) box(`<div class="card"><h2>Your server has not connected yet</h2><p>Finish the server setup. This page updates by itself when the bot comes online.</p><button class="wide" id="so">Sign out</button></div>`), $("#so").onclick = fb.leave; return; }
    if (d.beat !== beat) { beat = d.beat; beatAt = cached ? Math.min(Date.now(), d.beat) : Date.now(); if (Date.now() - d.beat > 180000) beatAt = Math.min(beatAt, d.beat); }
    const first = !S; S = d; if (first) { $("#nav").hidden = false; shown = ""; } if (K && S.killed) K.ack = true; draw(first);
  }, h => { if (h) { H = h; if (S) draw(); } }, c => { C = c; if (S) paint(); }, e => {
    box(`<div class="card"><h2>${e.code === "permission-denied" ? "This account cannot use the bot" : "Lost the link to Firebase"}</h2><p>${e.code === "permission-denied" ? "Sign in with the Google account you chose during server setup." : "Reload the page to try again. If you have an open trade, watch it in the Angel One app."}</p><button class="wide" id="so">Sign out</button></div>`); $("#so").onclick = fb.leave;
  });
}
const stale = () => S && Date.now() - beatAt > 50000;
function draw(force) {
  if (!S) return;
  $("#clock").textContent = stale() ? "Server offline" : S.now.slice(11, 16) + " IST";
  document.querySelectorAll("nav button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  if (tab === "settings" && dirty && !force) return;
  if (tab === "chart" && $("#chart") && !force) return paint();
  const html = { home, chart: chartPage, trades, settings, activity }[tab](); if (html === shown) return;
  if (!force && main.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  shown = html; main.innerHTML = html; dirty = false; ({ home: wireHome, chart: wireChart, settings: wireSettings }[tab] || (() => { }))();
}
const redraw = () => { document.activeElement?.blur(); shown = ""; draw(true); if (!S?.live && !K && tab === "home") scrollTo(0, 0); };

/* Kill switch: keep sending until the server itself answers, and show closed only when the server reports no position. */
async function pressKill() {
  K = { at: Date.now(), ack: false }; redraw(); scrollTo(0, 0); const me = K;
  while (K === me && !K.ack) { try { await fb.send("kill", {}, { wait: 6000 }); me.ack = true; } catch { await new Promise(r => setTimeout(r, 1000)); } }
}
function killView() {
  if (!K) return "";
  const s = Math.round((Date.now() - K.at) / 5000) * 5;
  if (K.ack && S.killed && !S.position && !stale()) return `<div class="warn" role="alert"><b>Confirmed by your server: stopped, and no bot position is open.</b> <button class="wide" id="kok">OK</button></div>`;
  if (K.ack && !stale()) return `<div class="warn" role="alert"><b>Your server has the kill switch and is closing the position.</b> Not closed yet.${s >= 30 ? " This is taking long. Check the Angel One app." : ""}</div>`;
  return `<div class="alarm" role="alert"><b>Kill switch sent, but your server has NOT confirmed it yet.</b> Still trying.${s >= 10 || stale() ? " Do not rely on it: open the Angel One app now and close the trade there." : ""}</div>`;
}

function status() {
  if (S.killed) return ["Stopped by kill switch", "bad", S.position ? "Closing your position now." : "No new trades until you switch the bot on again."];
  if (!S.logged_in && S.live) return ["Waiting for your Angel One login", "bad", "The bot cannot trade until you log in for today."];
  if (S.locked) return ["Stopped for today", "bad", "Your daily loss limit was reached. Trading resumes on the next trading day."];
  if (S.live) return ["Live: trading real money", "good", S.blocked || (S.position ? "One trade is open." : "Waiting for a signal.")];
  return ["Off", "", S.pause ? "Reason: " + S.pause + "." : "The bot is not opening trades."];
}
const angelLogin = () => `<div class="card"><h2>Log in to Angel One for today</h2><p class="mute">Needed once each trading morning. Your PIN and code are locked on this phone so only your server can open them. They are used once and never saved.</p><form id="al">
  <label for="pin">Angel One PIN</label><input id="pin" name="pin" type="password" inputmode="numeric" autocomplete="off" required><label for="totp">6-digit code from your authenticator app</label><input id="totp" name="totp" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required>
  <p class="err" role="alert"></p><button class="main" type="submit">Log in</button></form></div>`;
const account = () => `<div class="card"><h2>Connect your Angel One account</h2><ol>
  <li>Open <a href="https://smartapi.angelone.in/" target="_blank" rel="noopener">smartapi.angelone.in</a> and choose <b>New Login</b>.</li><li>Add an app. Any name works. For Redirect URL enter <b>https://127.0.0.1</b></li>
  <li>For <b>Primary Static IP</b>, paste this address:<div class="copy"><code id="ip">${esc(S.server_ip)}</code><button type="button" id="cp">Copy</button></div></li><li>Copy the <b>API key</b> it gives you and paste it below.</li></ol><form id="ac">
  <label for="cc">Angel One client code</label><input id="cc" name="client_code" type="text" autocapitalize="characters" autocomplete="off" value="${esc(S.client)}" required><label for="ak">API key</label><input id="ak" name="api_key" type="password" autocomplete="off" required>
  <p class="mute">The key is locked on this phone so only your server can open it. It is never shown again.</p><p class="err" role="alert"></p><button class="main" type="submit">Save</button></form></div>`;

function home() {
  const gone = stale() ? `<div class="alarm" role="alert"><b>Your bot server has not been heard from since ${esc(S.now.slice(11, 16))}.</b> The numbers below are old. It may still be running, but you cannot control it from here right now. If a trade is open, close it in the Angel One app.</div>` : "";
  if (!S.has_key) return gone + `<h1>Step 1 of 4</h1>` + account();
  if (S.settings.emergency_on === null) return gone + `<h1>Step 2 of 4</h1><div class="card"><h2>If this server stops working, who closes your trade?</h2>
    <p>The bot watches the VWAP stop. If the server or its internet fails, nobody is watching, and a sold option can lose many times the premium you received.</p>
    <p>An emergency stop is an order that waits at Angel One itself. It works even when this server is down. It sits far enough away that the VWAP stop normally acts first.</p>
    <form id="em"><label class="opt"><input type="radio" name="e" value="1" checked><span><b>Yes, keep an emergency stop (recommended)</b>If the option rises by the points below, Angel One's system buys it back.</span></label>
    <label for="ep">Points above my selling price</label><input id="ep" name="pts" type="number" inputmode="decimal" min="5" max="500" value="${S.settings.emergency_points}">
    <p class="mute">40 points is about ₹2,600 per lot. In the 2021–2026 backtest, 40 was reached in about 1 trade in 40.</p>
    <label class="opt"><input type="radio" name="e" value="0"><span><b>No emergency stop</b>If the server fails, you must notice and close the trade yourself.</span></label><p class="err" role="alert"></p><button class="main" type="submit">Continue</button></form></div>`;
  const [t, c, d] = status(), p = S.position, first = !S.logged_in && !H.trades.length && !S.live;
  let h = killView() + gone + (S.healthy || gone ? "" : `<div class="warn" role="alert"><b>The trading engine is not responding.</b> It should restart by itself within 3 minutes. Check any open trade in the Angel One app.</div>`);
  if (first) h += `<h1>Step 3 of 4</h1>`;
  if (!S.logged_in) h += angelLogin();
  h += `<div class="card"><h2 class="${c}">${esc(t)}</h2><p>${esc(d)}</p>`;
  if (!S.live && S.logged_in) h += `<button class="main" id="golive">${S.killed ? "Switch the bot on again" : "Start live trading"}</button>`;
  if (S.live) h += `<button class="wide" id="off1">Stop taking new trades</button>`;
  h += `</div>`;
  if (p) h += `<div class="card"><h2>${p.state === "closing" ? "Closing" : p.state === "entering" ? "Selling" : "Open trade"}: ${esc(p.symbol)}</h2><p class="big ${tone(p.pnl)}">${rs(p.pnl)}</p><p class="mute">Open result after estimated charges</p>
    <div class="row"><span>Sold</span><span>${p.qty} at ${px(p.sold)}</span></div><div class="row"><span>Price now</span><span>${px(p.price)}</span></div>
    <div class="row"><span>Option VWAP (stop on a 5-minute close above)</span><span>${px(p.vwap)}</span></div>
    ${p.trail ? `<div class="row"><span>Trailing stop</span><span>${px(p.trail)}</span></div>` : ""}<div class="row"><span>Emergency stop at Angel One</span><span>${p.emergency ? px(p.emergency) : "None"}</span></div>
    ${p.exit_due ? `<div class="row"><span>Opposite signal: closing at</span><span>${hhmm(p.exit_due)}</span></div>` : ""}</div>`;
  h += `<div class="card"><h2>Today</h2><p class="big ${tone(S.day_pnl)}">${rs(S.day_pnl)}</p><div class="row"><span>Stops for the day at</span><span>${rs(-S.settings.daily_loss)}</span></div><div class="row"><span>Trades closed</span><span>${S.day_trades}</span></div>
    <div class="row"><span>Nifty</span><span>${S.spot ? pt(S.spot) : "–"}</span></div><div class="row"><span>Last signal</span><span>${S.signal ? S.signal.side + " at " + S.signal.at : "None yet"}</span></div></div>`;
  if (S.live || p || stale()) h += `<div class="killbar"><div class="wrap"><button class="kill" id="kill">KILL SWITCH: close and stop</button></div></div>`;
  return h;
}
function wireHome() {
  const on = (s, f) => $(s)?.addEventListener("click", f);
  const sub = (id, fn) => { const f = $(id); if (f) form(f.parentElement, fn); };
  sub("#ac", async v => { toast(await fb.send("broker", v, { secret: true })); redraw(); }); sub("#al", async v => { toast(await fb.send("login", v, { secret: true, wait: 40000 })); redraw(); });
  sub("#em", async v => { await fb.send("settings", v.e === "1" ? { emergency_on: true, emergency_points: v.pts } : { emergency_on: false }); redraw(); });
  on("#cp", async () => { try { await navigator.clipboard.writeText(S.server_ip); toast("Copied"); } catch { toast("Press and hold the address to copy it"); } });
  on("#golive", goLive); on("#off1", async () => { try { toast(await fb.send("live", { on: false })); } catch (e) { toast(e.message); } });
  on("#kill", () => ask(`<h2>Close and stop now?</h2><p>The bot will buy back any open option and stop trading until you switch it on again.</p><div class="acts"><button type="button" data-no>Cancel</button><button type="submit" class="kill">Yes, stop</button></div>`, async () => { pressKill(); }));
  on("#kok", () => { K = null; redraw(); });
}
function goLive() {
  const c = S.settings; ask(`<h2>Start trading with real money?</h2><div class="row"><span>Lots</span><span>${c.lots}</span></div><div class="row"><span>Daily loss limit</span><span>${rs(c.daily_loss)}</span></div>
    <div class="row"><span>15-minute trend filter</span><span>${c.trend_filter ? "On" : "Off"}</span></div><div class="row"><span>Emergency stop</span><span>${c.emergency_on ? c.emergency_points + " points" : "None"}</span></div>
    <p>The loss limit triggers an exit. It is not a guarantee: in a fast market you can lose more than ${rs(c.daily_loss)}.</p>
    <label class="opt"><input type="checkbox" required><span>I have checked these numbers and accept that I can lose money.</span></label>    <div class="acts"><button type="button" data-no>Cancel</button><button type="submit" class="main">Start</button></div>`, async () => { K = null; toast(await fb.send("live", { on: true, lots: c.lots, daily_loss: c.daily_loss })); });
}

const FIELDS = [["lots", "Lots per trade", "1 lot is 65 units. Margin is roughly ₹1.5 to 2 lakh a lot.", 1], ["daily_loss", "Daily loss limit (₹)", "At this loss, the bot closes the trade and stops for the day.", 1], ["capital", "Capital the bot may use (₹)", "It skips a trade that needs more margin than this.", 1]];
const MORE = [["vwap_buffer_pct", "Allow the option to close this % above VWAP", "0 means the stop is exactly at VWAP."], ["otm", "Strike distance from Nifty (points)", ""], ["max_trades", "Most trades in one day", ""], ["first_entry", "First trade from", "", "time"], ["last_entry", "Last trade at", "", "time"], ["square_off", "Close everything at", "No later than 15:14.", "time"]];
const fld = ([k, l, h, a]) => `<label for="f-${k}">${l}</label><input id="f-${k}" name="${k}" type="${a === "time" ? "time" : "number"}" ${a === "time" ? "" : 'inputmode="decimal" step="any"'} value="${esc(S.settings[k])}" required>${h ? `<p class="mute">${h}</p>` : ""}`;
const chk = (k, t, d) => `<label class="opt"><input type="checkbox" name="${k}" ${S.settings[k] ? "checked" : ""}><span><b>${t}</b>${d}</span></label>`;
function settings() {
  const c = S.settings;
  return `<h1>Settings</h1><p class="mute">Changes apply at once. Raising lots, loss limit or capital switches live trading off until you confirm again.</p><form id="sf"><div class="card"><h2>Size and risk</h2>${FIELDS.map(fld).join("")}</div>
  <div class="card"><h2>Signals</h2>${chk("trend_filter", "15-minute trend filter", "Trade only when the 15-minute trend agrees. In the backtest, the same rules lost money without it.")}</div>
  <div class="card"><h2>Stops</h2><p class="mute">Always on: buy back when a 5-minute candle of the option closes above its VWAP.</p>${chk("trailing_on", "Trailing stop", "Also buy back when the option rises this many points from its lowest price.")}${fld(["trailing_points", "Trailing stop points", ""])}
  ${chk("emergency_on", "Emergency stop at Angel One", "A waiting order that works even if this server is down.")}${fld(["emergency_points", "Emergency stop points above my selling price", ""])}</div>
  <div class="card"><details><summary>Times and strike</summary>${MORE.map(fld).join("")}</details></div><p class="err" role="alert"></p><button class="main" type="submit">Save settings</button></form>
  <div class="card"><h2>Phone alerts on Telegram</h2>${S.telegram ? `<p>Connected. The bot messages you about trades and problems.</p><button class="wide" id="tgoff">Disconnect</button>` : `<ol><li>In Telegram, open <b>@BotFather</b>, send <b>/newbot</b> and follow its steps.</li><li>Open your new bot and send it any message.</li><li>Paste the token from BotFather here.</li></ol><form id="tg"><label for="tk">Token</label><input id="tk" name="token" type="password" autocomplete="off" required><p class="err" role="alert"></p><button class="main" type="submit">Connect</button></form>`}</div>
  <div class="card"><h2>Angel One account</h2><p>Client ${esc(S.client || "not set")}. ${S.logged_in ? "Logged in for today." : "Not logged in today."}</p><p class="mute">Registered address: ${esc(S.server_ip)}</p><details><summary>Change account or API key</summary>${account()}</details></div><button class="wide" id="out">Sign out of this app</button>`;
}
function wireSettings() {
  $("#sf").addEventListener("input", () => dirty = true);
  const sub = (id, fn) => { const f = $(id); if (f) form(f.parentElement === main ? { querySelector: s => s === "form" ? f : f.querySelector(s) } : f.parentElement, fn); };
  sub("#sf", async v => { for (const k of ["trend_filter", "trailing_on", "emergency_on"]) v[k] = $(`[name=${k}]`).checked; for (const k in v) if (/entry|off$/.test(k) && typeof v[k] === "string") v[k] = v[k].slice(0, 5);
    toast(await fb.send("settings", v)); dirty = false; redraw(); });
  sub("#tg", async v => { toast(await fb.send("telegram", v, { secret: true, wait: 40000 })); redraw(); }); sub("#ac", async v => { toast(await fb.send("broker", v, { secret: true })); redraw(); });
  $("#cp")?.addEventListener("click", () => navigator.clipboard.writeText(S.server_ip).then(() => toast("Copied")));
  $("#tgoff")?.addEventListener("click", async () => { try { toast(await fb.send("telegram", { token: "" }, { secret: true })); } catch (e) { toast(e.message); } }); $("#out").addEventListener("click", async () => { fb.leave(); });
}
/* Chart: the server's own finished 5-minute candles, plus the candle now forming. Up candles are hollow, down candles solid. */
function chartPage() {
  return `<h1>Nifty 5-minute chart</h1><div class="card" id="chart"><p class="read" id="read"></p><div id="plot"></div>
    <p class="keys"><span><i class="k up"></i>Up</span><span><i class="k dn"></i>Down</span><span><i class="k ef"></i>EMA 9</span><span><i class="k es"></i>EMA 21</span></p><p class="mute" id="note"></p></div>
    <div class="card" id="pos"></div><details class="card"><summary>Signals as a list</summary><div id="siglist"></div></details>`;
}
function series() {
  if (!C) return null; const k = ["t", "o", "h", "l", "c", "fast", "slow"], d = {}; k.forEach(x => d[x] = [...C[x]]);
  const f = !stale() && S.forming, last = d.t[d.t.length - 1];
  if (f && f.t > last && f.t.slice(0, 10) >= last.slice(0, 10)) { ["t", "o", "h", "l", "c"].forEach(x => d[x].push(f[x])); d.fast.push(null); d.slow.push(null); d.live = true; }
  return d;
}
function paint() {
  if (tab !== "chart" || !$("#chart")) return; const d = series(), plot = $("#plot"), p = S.position;
  $("#pos").innerHTML = p ? `<h2>Open trade: ${esc(p.symbol)}</h2><p class="big ${tone(p.pnl)}">${rs(p.pnl)}</p><p class="mute">${p.qty} sold at ${px(p.sold)}, now ${px(p.price)}</p>` : `<h2>No open trade</h2><p class="mute">Result today: ${rs(S.day_pnl)}</p>`;
  if (!d) { plot.innerHTML = `<p>The chart appears after you log in to Angel One and the first candle of the day closes at 9:20 AM.</p>`; $("#read").textContent = $("#note").textContent = ""; $("#siglist").innerHTML = `<p class="mute">No signals yet.</p>`; return; }
  const n = d.t.length, W = Math.max(280, plot.clientWidth), Ht = 330, R = 52, B = 22, T = 16, w = (W - R) / n;
  const vals = [...d.h, ...d.l, ...d.fast, ...d.slow].filter(v => v != null), pad = (Math.max(...vals) - Math.min(...vals)) * .09 || 5, hi = Math.max(...vals) + pad, lo = Math.min(...vals) - pad;
  const x = i => (i + .5) * w, y = v => T + (hi - v) / (hi - lo) * (Ht - T - B), f1 = v => v.toFixed(1); let g = "";
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(m => m * mag).find(m => m >= raw);
  for (let v = Math.ceil(lo / step) * step; v < hi; v += step) g += `<line class="grid" x1="0" x2="${W - R}" y1="${f1(y(v))}" y2="${f1(y(v))}"/><text x="${W - R + 6}" y="${f1(y(v) + 4)}">${Math.round(v).toLocaleString("en-IN")}</text>`;
  let lx = -99; d.t.forEach((t, i) => {
    const nd = i && t.slice(0, 10) !== d.t[i - 1].slice(0, 10); if (nd) g += `<line class="day" x1="${f1(x(i) - w / 2)}" x2="${f1(x(i) - w / 2)}" y1="${T}" y2="${Ht - B}"/><text x="${f1(x(i) + 2)}" y="11">${t.slice(8, 10)}/${t.slice(5, 7)}</text>`;
    if (t.endsWith(":00") && x(i) - lx > 44 && x(i) < W - R - 14) { g += `<text class="mid" x="${f1(x(i))}" y="${Ht - 6}">${t.slice(11)}</text>`; lx = x(i); }
  });
  const bw = Math.max(2, Math.min(9, w * .64));
  for (let i = 0; i < n; i++) { const up = d.c[i] >= d.o[i], a = y(Math.max(d.o[i], d.c[i])), b = y(Math.min(d.o[i], d.c[i])); g += `<g class="${up ? "up" : "dn"}"><line x1="${f1(x(i))}" x2="${f1(x(i))}" y1="${f1(y(d.h[i]))}" y2="${f1(y(d.l[i]))}"/><rect x="${f1(x(i) - bw / 2)}" y="${f1(a)}" width="${f1(bw)}" height="${f1(Math.max(1, b - a))}"/></g>`; }
  for (const k of ["slow", "fast"]) g += `<polyline class="${k}" points="${d[k].map((v, i) => v == null ? "" : f1(x(i)) + "," + f1(y(v))).join(" ")}"/>`;
  C.marks.forEach(m => { const i = d.t.indexOf(m.t); if (i < 0) return; const buy = m.side === "BUY", yy = buy ? Math.min(y(d.l[i]) + 7, Ht - B - 22) : Math.max(y(d.h[i]) - 7, T + 16), s = buy ? 1 : -1, cx = Math.min(Math.max(x(i), 14), W - R - 14);
    g += `<g class="mark ${buy ? "buy" : "sell"}"><path d="M${f1(x(i))} ${f1(yy)}l5 ${8 * s}h-10z"/><text x="${f1(cx)}" y="${f1(yy + (buy ? 19 : -11))}">${m.side}</text></g>`; });
  const at = pick == null ? n - 1 : Math.min(pick, n - 1);
  if (pick != null) g += `<line class="cross" x1="${f1(x(at))}" x2="${f1(x(at))}" y1="${T}" y2="${Ht - B}"/>`;
  const lp = d.c[n - 1], up = d.c[at] >= d.o[at]; g += `<line class="last" x1="0" x2="${W - R}" y1="${f1(y(lp))}" y2="${f1(y(lp))}"/><rect class="tag" x="${W - R + 1}" y="${f1(y(lp) - 10)}" width="${R - 1}" height="20" rx="4"/><text class="tagt" x="${W - R + 6}" y="${f1(y(lp) + 4)}">${Math.round(lp).toLocaleString("en-IN")}</text>`;
  plot.innerHTML = `<svg id="svg" viewBox="0 0 ${W} ${Ht}" width="${W}" height="${Ht}" role="img" aria-label="Nifty 5-minute candles. Latest price ${lp}. ${C.marks.length} signals shown.">${g}</svg>`; plot.dataset.n = n; plot.dataset.w = w;
  $("#read").innerHTML = `<b>${pt(lp)}</b> ${d.live ? "live" : "last close"}<br><span class="mute">${esc(d.t[at].slice(8, 10) + "/" + d.t[at].slice(5, 7) + " " + d.t[at].slice(11))} &nbsp; ${up ? "Up" : "Down"}<br>O ${d.o[at].toFixed(1)} &nbsp;H ${d.h[at].toFixed(1)} &nbsp;L ${d.l[at].toFixed(1)} &nbsp;C ${d.c[at].toFixed(1)}</span>`;
  $("#note").textContent = (S.logged_in ? "" : "Log in to Angel One for today's candles. ") + `The first BUY or SELL after each change of side is marked, with the 15-minute filter ${C.filter ? "on" : "off"}. A signal opens a trade only if the time, VWAP and risk checks also pass.`;
  $("#siglist").innerHTML = [...C.marks].reverse().map(m => `<div class="row"><span>${m.side}</span><span>candle of ${esc(m.t.slice(8, 10) + "/" + m.t.slice(5, 7) + " " + m.t.slice(11))}</span></div>`).join("") || `<p class="mute">No signals yet.</p>`;
}
function wireChart() {
  pick = null; paint(); const el = $("#plot"), mv = e => { const b = el.getBoundingClientRect(); pick = Math.max(0, Math.min(+el.dataset.n - 1, Math.floor((e.clientX - b.left) / +el.dataset.w))); paint(); };
  el.addEventListener("pointerdown", mv); el.addEventListener("pointermove", mv); el.addEventListener("pointerleave", () => { pick = null; paint(); });
}
addEventListener("resize", () => paint());

function trades() {
  if (!H.trades.length) return `<h1>Trades</h1><div class="card"><p>No trades yet. Each closed trade will appear here with its result.</p></div>`;
  return `<h1>Trades</h1><p class="mute">Results are after estimated charges. Each trade also shows how its fills compared with the prices at the moment the bot decided.</p>` + totals() + H.trades.map(t => `<div class="card"><h2>${esc(t.symbol)}</h2><p class="big ${tone(t.net)}">${t.net == null ? "Closed by you" : rs(t.net)}</p>
    <div class="row"><span>${esc(t.day)}, ${hhmm(t.opened_at)} to ${hhmm(t.closed_at)}</span><span>${esc(t.side)} signal</span></div><div class="row"><span>${t.sold_qty} sold at ${px(t.sold_avg)}</span><span>${t.bought_qty ? "bought at " + px(t.bought_avg) : ""}</span></div><div class="row"><span>${esc(t.why)}</span><span>${Math.abs(t.slip) < .05 ? "Fills as expected" : `Fills ${Math.abs(t.slip).toFixed(2)} pts ${t.slip > 0 ? "worse" : "better"}`}</span></div></div>`).join("");
}
function totals() {
  const t = H.totals; if (!t) return ""; const r = (n, v) => `<div class="row"><span>${n}</span><span><b class="${tone(v.net)}">${rs(v.net)}</b><br><span class="mute">${v.n} trades, ${v.wins} won</span></span></div>`;
  return `<div class="card"><h2>Profit and loss</h2><div class="row"><span>Today</span><span><b class="${tone(S.day_pnl)}">${rs(S.day_pnl)}</b></span></div>${r("This month", t.month)}${r("Since the start", t.all)}</div>`;
}
function activity() { return `<h1>Activity</h1><div class="card">${H.log.map(l => `<div class="row"><span>${l.level === "warn" ? "⚠️ " : ""}${esc(l.msg)}</span><span class="mute when">${esc(l.at.slice(8, 10) + "/" + l.at.slice(5, 7))}<br>${esc(l.at.slice(11, 16))}</span></div>`).join("") || "<p>Nothing yet.</p>"}</div>`; }

$("#nav").addEventListener("click", e => { const t = e.target.dataset.tab; if (t) { tab = t; dirty = false; shown = ""; scrollTo(0, 0); draw(true); } });
setInterval(() => draw(), 5000);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { });
boot();
