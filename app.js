(function () {
  'use strict';

  const STORAGE_KEY = 'mon_plan_finance_v1';
  const THEME_KEY = 'mon_plan_finance_apparence';
  const DAILY_CATEGORY = 'Vie courante & Sorties';
  const FIXED_CATEGORY = 'Fixes & Logement';
  const SAVINGS_CATEGORY = 'Épargne';

  const ENVELOPE_PALETTE = ['#147A56', '#2563EB', '#C87A14', '#0D9488', '#D63638', '#767680'];

  const FIXED_GROUPS = [
    { key: 'logement', label: 'Logement', color: 'var(--grp-logement)' },
    { key: 'abonnement', label: 'Abonnements', color: 'var(--grp-abonnement)' },
    { key: 'assurance', label: 'Assurances', color: 'var(--grp-assurance)' },
    { key: 'credit', label: 'Crédit', color: 'var(--grp-credit)' },
    { key: 'autres', label: 'Autres', color: 'var(--grp-autres)' }
  ];
  const FIXED_GROUP_KEYS = FIXED_GROUPS.map((g) => g.key);
  const FIXED_GROUP_MAP = Object.fromEntries(FIXED_GROUPS.map((g) => [g.key, g]));

  const TAB_TITLES = { mois: 'Dépenses', historique: 'Historique', budget: 'Budget' };
  const TABS = Object.keys(TAB_TITLES);
  const RING_CIRC = 163.36;

  const DEFAULT_STATE = {
    patrimoine: 5000,
    patrimoineGoal: 0,
    overdraft: 0,
    cycleStart: '',
    epargneAsFixedMigrated: true,
    incomes: [{ id: 1, name: 'Salaire', amount: 2000 }],
    expenses: [
      { id: 101, name: 'Loyer', category: FIXED_CATEGORY, group: 'logement', amount: 700 },
      { id: 102, name: 'Épargne', category: SAVINGS_CATEGORY, amount: 690 },
      { id: 103, name: 'Transports', category: FIXED_CATEGORY, group: 'abonnement', amount: 80 },
      { id: 104, name: 'Téléphone & Internet', category: FIXED_CATEGORY, group: 'abonnement', amount: 50 },
      { id: 105, name: 'Salle de sport', category: FIXED_CATEGORY, group: 'abonnement', amount: 30 },
      { id: 106, name: 'Courses', category: DAILY_CATEGORY, amount: 300, real: 0 },
      { id: 107, name: 'Sorties & Resto', category: DAILY_CATEGORY, amount: 150, real: 0 }
    ],
    history: [],
    archives: [],
    savingsAddedMonth: '',
    lastExport: ''
  };

  // ---------- Helpers ----------

  const $ = (id) => document.getElementById(id);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const pad2 = (n) => String(n).padStart(2, '0');
  const round2 = (n) => Math.round(n * 100) / 100;

  function parseAmount(v) {
    const p = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.'));
    return isFinite(p) ? p : 0;
  }

  function formatEur(v) {
    const n = round2(Number(v) || 0);
    const d = Number.isInteger(n) ? 0 : 2;
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  }

  const formatInputAmount = (v) => String(round2(Number(v) || 0)).replace('.', ',');
  const escapeHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const sumAmounts = (list) => list.reduce((t, i) => t + (Number(i.amount) || 0), 0);
  const yearMonth = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  const todayIso = () => { const d = new Date(); return `${yearMonth(d)}-${pad2(d.getDate())}`; };

  function parseLocalIso(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(y, mo - 1, d);
    return (!isNaN(dt.getTime()) && dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) ? dt : null;
  }

  function addOneMonthLocal(date) {
    const last = new Date(date.getFullYear(), date.getMonth() + 2, 0).getDate();
    return new Date(date.getFullYear(), date.getMonth() + 1, Math.min(date.getDate(), last));
  }

  function diffLocalDays(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }

  function formatMonthLabel(ym) {
    try {
      const [y, m] = String(ym || '').split('-').map(Number);
      if (!y || !m) return String(ym || '');
      const l = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      return l.charAt(0).toUpperCase() + l.slice(1);
    } catch (e) { return String(ym || ''); }
  }

  function formatShortDate(iso) {
    try {
      const d = iso ? new Date(iso) : new Date();
      return isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    } catch (e) { return ''; }
  }

  function formatFriendlyDay(iso) {
    try {
      const d = iso ? new Date(iso) : new Date();
      if (isNaN(d.getTime())) return '';
      const diff = diffLocalDays(d, new Date());
      if (diff === 0) return 'Aujourd’hui';
      if (diff === 1) return 'Hier';
      const l = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
      return l.charAt(0).toUpperCase() + l.slice(1);
    } catch (e) { return ''; }
  }

  function formatCycleArchiveLabel(s, e) {
    const st = formatShortDate(s + 'T12:00:00');
    const en = formatShortDate(e + 'T12:00:00');
    if (!st) return formatMonthLabel(String(e || '').slice(0, 7));
    return (!en || s === e) ? `Cycle du ${st}` : `${st} → ${en}`;
  }

  const normalizeText = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function inferFixedGroup(name) {
    const t = normalizeText(name);
    if (!t) return 'autres';
    if (/\b(assur\w*|mutuelle|prevoyance|apple\s*care|applecare|garantie)\b/.test(t)) return 'assurance';
    if (/\b(credit\w*|pret\w*|emprunt\w*|mensualit\w*|remboursement\w*|leasing|loa|lld|dette\w*|cofidis|cetelem|sofinco|floa)\b/.test(t)) return 'credit';
    if (/\b(loyer|logement|appart\w*|maison|electricit\w*|edf|engie|eau|veolia|gaz|chauffage|energie|syndic|copro\w*|charges?\s*(loc|copro|immeuble)|taxe\s*(habitation|fonciere)|foncier\w*|parking|garage|box\s*auto)\b/.test(t)) return 'logement';
    if (/\b(abonnement\w*|abo|telephone|tel|mobile|forfait|free|sfr|orange|bouygues|sosh|red|b&you|internet|fibre|wifi|box|salle|sport|fitness|basic\s*fit|gym|prime|amazon|youtube|spotify|deezer|netflix|disney|canal|apple\s*(music|tv|one)|icloud|google\s*one|chatgpt|openai|claude|bevel|whoop|strava|transport\w*|navigo|metro|ratp|sncf|pass|streaming|presse|journal)\b/.test(t)) return 'abonnement';
    return 'autres';
  }

  const isSavingsName = (n) => /\b(epargne|livret|pea|cto|pel|cel|invest\w*|bourse|etf|crypto|cote)\b/.test(normalizeText(n));

  function isSavingsExpense(item) {
    if (!item || item.category === DAILY_CATEGORY) return false;
    if (item.category === SAVINGS_CATEGORY || item.group === 'epargne') return true;
    if (FIXED_GROUP_KEYS.includes(item.group)) return false;
    return isSavingsName(item.name);
  }

  const getFixedGroup = (item) => (item && FIXED_GROUP_KEYS.includes(item.group)) ? item.group : inferFixedGroup(item && item.name);

  function ensureFixedGroups(expenses) {
    let changed = false;
    if (!Array.isArray(expenses)) return false;
    expenses.forEach((item) => {
      if (!item || item.category === DAILY_CATEGORY) return;
      if (isSavingsExpense(item)) {
        if (item.category !== SAVINGS_CATEGORY) { item.category = SAVINGS_CATEGORY; changed = true; }
        if ('group' in item) { delete item.group; changed = true; }
        return;
      }
      if (!FIXED_GROUP_KEYS.includes(item.group)) { item.group = inferFixedGroup(item.name); changed = true; }
    });
    return changed;
  }

  // ---------- State ----------

  let state = loadState();
  let currentTab = 'mois';
  let histTab = 'current';
  let budgetFilter = 'all';
  let logFilter = 'all';
  let monthBannerDismissed = false;
  let preselectedEnvId = null;
  let adjustingEnvId = null;
  let budgetEditCtx = null; // { mode: 'edit'|'add', listName, category, id, group, groupManual }
  let currentTheme = 'auto';
  let idSeq = 0;
  let confirmResolver = null;
  let toastTimer = null;
  let toastActionHandler = null;
  let lastDeletedLog = null;

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Array.isArray(saved.incomes) && Array.isArray(saved.expenses)) {
        const merged = Object.assign(clone(DEFAULT_STATE), saved);
        if (!Array.isArray(merged.history)) merged.history = [];
        if (!Array.isArray(merged.archives)) merged.archives = [];
        merged.patrimoineGoal = Math.max(0, round2(Number(merged.patrimoineGoal) || 0));
        merged.overdraft = Math.max(0, round2(Number(merged.overdraft) || 0));
        merged.cycleStart = parseLocalIso(merged.cycleStart) ? merged.cycleStart : '';
        if (typeof merged.savingsAddedMonth !== 'string') merged.savingsAddedMonth = '';
        if (typeof merged.lastExport !== 'string') merged.lastExport = '';
        let dirty = false;
        if (!saved.epargneAsFixedMigrated) {
          if (!merged.expenses.some(isSavingsExpense)) {
            const free = Math.max(0, round2(sumAmounts(merged.incomes) - sumAmounts(merged.expenses)));
            merged.expenses.unshift({ id: Date.now(), name: 'Épargne', category: SAVINGS_CATEGORY, amount: free });
          }
          merged.epargneAsFixedMigrated = true;
          dirty = true;
        }
        if (ensureFixedGroups(merged.expenses)) dirty = true;
        if (dirty) try { localStorage.setItem(STORAGE_KEY, JSON.stringify(merged)); } catch (e) {}
        return merged;
      }
    } catch (e) {}
    return clone(DEFAULT_STATE);
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  const getDailyEnvelopes = () => state.expenses.filter((x) => x.category === DAILY_CATEGORY);
  const getSavingsExpenses = () => state.expenses.filter(isSavingsExpense);
  const getFixedExpenses = () => state.expenses.filter((x) => x.category !== DAILY_CATEGORY && !isSavingsExpense(x));
  const getOverdraft = () => Math.max(0, round2(Number(state.overdraft) || 0));
  const nextId = () => { idSeq = (idSeq + 1) % 1000; return Date.now() * 1000 + idSeq; };
  const findItem = (listName, id) => state[listName].find((x) => String(x.id) === String(id));

  function getEnvelopeColorMap() {
    const map = {};
    getDailyEnvelopes().forEach((env, idx) => {
      const col = ENVELOPE_PALETTE[idx % ENVELOPE_PALETTE.length];
      map[String(env.id)] = col;
      map[env.name] = col;
    });
    return map;
  }

  function getCycleInfo(now) {
    const ref = now || new Date();
    const start = parseLocalIso(state.cycleStart);
    if (start) {
      const next = addOneMonthLocal(start);
      const totalDays = Math.max(28, diffLocalDays(start, next));
      const dayNum = Math.max(0, diffLocalDays(start, ref)) + 1;
      return { isCustom: true, startIso: state.cycleStart, dayNum, totalDays, pace: Math.min(1, dayNum / totalDays) };
    }
    const totalDays = new Date(ref.getFullYear(), ref.getMonth() + 1, 0).getDate();
    const dayNum = ref.getDate();
    return { isCustom: false, startIso: '', dayNum, totalDays, pace: dayNum / totalDays };
  }

  function getPaceStatus(spent, planned, pace) {
    if (spent > planned + 0.004) return { level: 'bad' };
    if (planned > 0 && spent + 0.004 < planned && spent > planned * pace + planned * 0.1) return { level: 'warn' };
    return { level: 'ok' };
  }

  function buildMeterHtml(spent, planned, pace, level) {
    const cls = level === 'bad' ? ' is-bad' : level === 'warn' ? ' is-warn' : '';
    const pct = planned > 0 ? Math.min(100, (spent / planned) * 100) : 0;
    return `<span class="meter${cls}"><i style="width:${pct}%"></i><u style="left:${pace * 100}%"></u></span>`;
  }

  function needsBackup() {
    const hasData = (state.history && state.history.length > 0) || (state.archives && state.archives.length > 0);
    if (!hasData) return false;
    if (!state.lastExport) return true;
    const last = new Date(state.lastExport + 'T00:00:00');
    return isNaN(last.getTime()) || (Date.now() - last.getTime()) / 86400000 >= 14;
  }

  // ---------- Sheets, Theme & Toast ----------

  function syncBodyLock() {
    const open = ['quickAddSheet', 'envelopeSheet', 'overdraftSheet', 'budgetItemSheet', 'settingsSheet', 'confirmSheet']
      .some((id) => $(id) && !$(id).hidden);
    document.body.style.overflow = open ? 'hidden' : '';
  }

  function setSheetOpen(id, open) {
    const el = $(id);
    if (!el) return;
    el.hidden = !open;
    if (id === 'settingsSheet' && $('menuBtn')) $('menuBtn').setAttribute('aria-expanded', String(!!open));
    syncBodyLock();
  }

  function askConfirm({ title, message, confirmLabel = 'Confirmer', danger = false }) {
    $('confirmTitle').textContent = title || 'Confirmer';
    $('confirmMsg').textContent = message || '';
    const okBtn = $('confirmOkBtn');
    okBtn.textContent = confirmLabel;
    okBtn.className = 'btn' + (danger ? ' is-danger' : '');
    $('confirmSheet').hidden = false;
    syncBodyLock();
    okBtn.focus();
    return new Promise((r) => { confirmResolver = r; });
  }

  function resolveConfirm(ans) {
    $('confirmSheet').hidden = true;
    syncBodyLock();
    if (confirmResolver) { const fn = confirmResolver; confirmResolver = null; fn(!!ans); }
  }

  function showToast(msg, action) {
    const el = $('toast');
    if (!el || !msg) return;
    toastActionHandler = action && typeof action.onClick === 'function' ? action.onClick : null;
    el.innerHTML = toastActionHandler
      ? `<span>${escapeHtml(msg)}</span><button type="button" class="toast-action" id="toastActionBtn">${escapeHtml(action.label || 'Annuler')}</button>`
      : escapeHtml(msg);
    el.hidden = false;
    el.classList.remove('is-show');
    void el.offsetWidth;
    el.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-show');
      setTimeout(() => { if (!el.classList.contains('is-show')) { el.hidden = true; toastActionHandler = null; } }, 220);
    }, toastActionHandler ? 4600 : 2200);
  }

  function setTheme(mode) {
    mode = (mode === 'light' || mode === 'dark') ? mode : 'auto';
    if (mode === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', mode);
    currentTheme = mode;
    try { localStorage.setItem(THEME_KEY, mode); } catch (e) {}
    document.querySelectorAll('[data-look]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.look === mode)));
    const isDark = mode === 'dark' || (mode === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      m.setAttribute('content', mode === 'auto' ? (/dark/.test(m.media) ? '#000000' : '#F2F2F7') : (isDark ? '#000000' : '#F2F2F7'));
    });
  }

  function renderHeaderDate() {
    const raw = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    $('date').textContent = raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  function renderBackupHint() {
    const due = needsBackup();
    $('bkHint').textContent = state.lastExport
      ? `Dernière : ${formatShortDate(state.lastExport + 'T12:00:00')}${due ? ' · À sauvegarder' : ''}`
      : (due ? 'Sauvegarde recommandée' : 'Sauvegarde JSON');
    $('menuBtn').classList.toggle('has-dot', due);
  }

  function syncHeaderScroll() {
    $('topHeader').classList.toggle('is-scrolled', window.scrollY > 12);
  }
  window.addEventListener('scroll', syncHeaderScroll, { passive: true });

  // ---------- Rendering ----------

  function renderMoisAndHist() {
    const now = new Date();
    const cycle = getCycleInfo(now);
    const daysLeft = Math.max(1, cycle.totalDays - cycle.dayNum + 1);
    if (!state.month) { state.month = yearMonth(now); saveState(); }

    const envelopes = getDailyEnvelopes();
    const colorMap = getEnvelopeColorMap();
    const plannedDaily = sumAmounts(envelopes);
    const overdraft = getOverdraft();
    const netPlanned = round2(plannedDaily - overdraft);
    const spentDaily = envelopes.reduce((a, x) => a + (Number(x.real) || 0), 0);
    const remaining = round2(netPlanned - spentDaily);

    if (!cycle.isCustom && state.month !== yearMonth(now) && spentDaily === 0 && overdraft === 0 && !(state.history || []).length) {
      state.month = yearMonth(now); saveState();
    }

    const showBanner = !cycle.isCustom && state.month !== yearMonth(now) && !monthBannerDismissed;
    $('monthBanner').hidden = !showBanner;
    if (showBanner) $('monthTitle').textContent = `Nouveau mois (${now.toLocaleDateString('fr-FR', { month: 'long' })})`;

    const st = getPaceStatus(spentDaily, netPlanned, cycle.pace);
    $('heroCard').dataset.status = st.level;
    $('leftLab').textContent = cycle.isCustom
      ? `${st.level === 'bad' ? 'Dépassé' : 'Reste'} · depuis le ${formatShortDate(cycle.startIso + 'T12:00:00')}`
      : (st.level === 'bad' ? 'Budget dépassé de' : 'Reste à dépenser');

    $('leftBig').textContent = formatEur(Math.abs(remaining));
    $('leftBig').className = 'hero-big' + (st.level === 'bad' ? ' bad' : '');
    $('dayPill').textContent = `J${cycle.dayNum}/${cycle.totalDays}`;
    $('startCycleBtn').classList.toggle('is-due', cycle.isCustom && cycle.dayNum > cycle.totalDays);

    $('allMeter').className = 'meter' + (st.level === 'bad' ? ' is-bad' : st.level === 'warn' ? ' is-warn' : '');
    const meterPct = (remaining < -0.004 || (overdraft > 0 && netPlanned <= 0)) ? 100 : (netPlanned > 0 ? Math.min(100, (spentDaily / netPlanned) * 100) : 0);
    $('allMeter').firstElementChild.style.width = meterPct + '%';
    $('allMeter').lastElementChild.style.left = (cycle.pace * 100) + '%';

    const remPct = netPlanned > 0 ? Math.max(0, Math.min(100, Math.round((remaining / netPlanned) * 100))) : 0;
    const ringFill = st.level === 'bad' ? 100 : remPct;
    $('financeRing').style.strokeDashoffset = (RING_CIRC * (1 - ringFill / 100)).toFixed(2);
    $('financeRing').setAttribute('class', 'ring-fg' + (netPlanned <= 0 && remaining >= 0 ? ' is-empty' : '') + (st.level === 'bad' ? ' is-bad' : st.level === 'warn' ? ' is-warn' : ''));
    $('ringPct').textContent = st.level === 'bad' ? '!' : `${remPct}%`;

    $('heroDaily').textContent = `${formatEur(remaining > 0 ? remaining / daysLeft : 0)}/j`;
    $('heroSpent').textContent = `${formatEur(spentDaily)}`;
    $('overdraftVal').textContent = overdraft > 0 ? `−${formatEur(overdraft)}` : '0 €';
    $('overdraftBtn').classList.toggle('is-active', overdraft > 0);
    $('overdraftBtn').disabled = !envelopes.length;

    if (!envelopes.length) {
      $('allLine').hidden = false;
      $('allLine').textContent = 'Ajoute un poste dans Budget pour démarrer.';
    } else if (netPlanned <= 0 && remaining < -0.004) {
      $('allLine').hidden = false;
      $('allLine').textContent = `Découvert (${formatEur(overdraft)}) supérieur au budget (${formatEur(plannedDaily)})`;
    } else {
      $('allLine').hidden = true;
    }

    $('linesHead').hidden = !envelopes.length;
    $('lines').hidden = !envelopes.length;
    $('noEnvelopesState').hidden = envelopes.length > 0;

    $('lines').innerHTML = envelopes.map((env) => {
      const spent = Number(env.real) || 0;
      const planned = Number(env.amount) || 0;
      const rem = round2(planned - spent);
      const envSt = getPaceStatus(spent, planned, cycle.pace);
      const col = colorMap[String(env.id)] || 'var(--accent)';
      const remTxt = rem >= -0.004 ? `Reste ${formatEur(Math.max(0, rem))}` : `Dépassé ${formatEur(-rem)}`;
      return `<div class="env-card">
        <button type="button" class="env-main" data-line="${env.id}">
          <div class="env-top">
            <span class="env-name"><i class="env-dot" style="background:${col}"></i><span>${escapeHtml(env.name)}</span></span>
            <span class="env-rem${rem < -0.004 ? ' bad' : ''}">${remTxt}</span>
          </div>
          ${buildMeterHtml(spent, planned, cycle.pace, envSt.level)}
          <div class="env-foot">
            <span>${formatEur(spent)} / ${formatEur(planned)}</span>
            <span>Ajuster ›</span>
          </div>
        </button>
        <button type="button" class="env-quick-btn" data-quick-env="${env.id}" aria-label="Ajouter dans ${escapeHtml(env.name)}">
          <svg class="ic" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        </button>
      </div>`;
    }).join('');

    // Aperçu des 3 dernières dépenses
    const history = Array.isArray(state.history) ? state.history : [];
    const recent = history.slice(-3).reverse();
    $('recentOpsCard').hidden = recent.length === 0;
    $('recentOpsList').innerHTML = recent.map((entry) => {
      const isPos = !!(entry.isPatrimoineTransfer || entry.isFixedSavingsTransfer);
      const col = colorMap[String(entry.expenseId)] || colorMap[entry.postName] || 'var(--accent)';
      return `<div class="log-item">
        <i class="log-dot" style="background:${col}"></i>
        <div class="log-txt">
          <div class="log-title">${escapeHtml(entry.postName)}</div>
          <div class="log-note">${escapeHtml(formatFriendlyDay(entry.date))}${entry.note ? ` · ${escapeHtml(entry.note)}` : ''}</div>
        </div>
        <span class="log-amt${isPos ? ' pos' : ''}">${isPos ? '+' : '−'}${formatEur(entry.amount)}</span>
      </div>`;
    }).join('');

    // Quick add envelope choices
    renderQuickAddChoices();

    // Historique complet
    const archives = Array.isArray(state.archives) ? state.archives : [];
    $('histArchivesTabBtn').textContent = archives.length > 0 ? `Archives (${archives.length})` : 'Archives';
    document.querySelectorAll('[data-hist-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.histTab === histTab)));
    $('histCurrentPane').hidden = histTab !== 'current';
    $('histArchivesPane').hidden = histTab !== 'archives';

    $('histTotalVal').textContent = formatEur(spentDaily);
    $('logCount').textContent = `${history.length} op${history.length > 1 ? 's' : ''}`;
    $('newMonthBtn').hidden = !(history.length > 0 || spentDaily > 0 || overdraft > 0);

    const posts = [];
    history.forEach((h) => { if (h.postName && !posts.includes(h.postName)) posts.push(h.postName); });
    if (logFilter !== 'all' && !posts.includes(logFilter)) logFilter = 'all';
    $('logFilters').hidden = posts.length <= 1;
    if (posts.length > 1) {
      $('logFilters').innerHTML = `<button type="button" class="ctx-pill" data-logfilter="all" aria-pressed="${logFilter === 'all'}">Tous</button>` +
        posts.map((p) => `<button type="button" class="ctx-pill" data-logfilter="${escapeHtml(p)}" aria-pressed="${logFilter === p}">${escapeHtml(p)}</button>`).join('');
    }

    const filtered = logFilter === 'all' ? history : history.filter((h) => h.postName === logFilter);
    if (logFilter !== 'all' && filtered.length > 0) {
      const sub = round2(filtered.reduce((a, h) => a + (Number(h.amount) || 0), 0));
      $('logFilterSub').hidden = false;
      $('logFilterSub').textContent = `${filtered.length} opération${filtered.length > 1 ? 's' : ''} · Total : ${formatEur(sub)}`;
    } else $('logFilterSub').hidden = true;

    if (!filtered.length) {
      $('monthLogList').innerHTML = `<div class="empty-state"><h3>Aucune dépense</h3><p>Tes opérations de la période apparaîtront ici.</p></div>`;
    } else {
      const groups = [];
      filtered.slice().reverse().forEach((entry) => {
        const label = formatFriendlyDay(entry.date) || 'Opérations';
        let g = groups.find((x) => x.label === label);
        if (!g) { g = { label, items: [] }; groups.push(g); }
        g.items.push(entry);
      });
      $('monthLogList').innerHTML = groups.map((g) => `
        <div class="log-day-group">
          <p class="sec-label">${escapeHtml(g.label)}</p>
          <div class="grouped-card">${g.items.map((entry) => {
            const isPos = !!(entry.isPatrimoineTransfer || entry.isFixedSavingsTransfer);
            const col = colorMap[String(entry.expenseId)] || colorMap[entry.postName] || 'var(--accent)';
            return `<div class="log-item">
              <i class="log-dot" style="background:${col}"></i>
              <div class="log-txt">
                <div class="log-title">${escapeHtml(entry.postName)}</div>
                ${entry.note ? `<div class="log-note">${escapeHtml(entry.note)}</div>` : ''}
              </div>
              <div class="log-right">
                <span class="log-amt${isPos ? ' pos' : ''}">${isPos ? '+' : '−'}${formatEur(entry.amount)}</span>
                <button type="button" class="del-icon-btn" data-del-log="${entry.id}" aria-label="Supprimer">
                  <svg class="ic" width="14" height="14" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
              </div>
            </div>`;
          }).join('')}</div>
        </div>`).join('');
    }

    // Archives
    $('clearArchivesBtn').hidden = archives.length < 2;
    if (!archives.length) {
      $('archivesList').innerHTML = `<div class="empty-state"><h3>Aucune archive</h3><p>Les périodes clôturées apparaîtront ici.</p></div>`;
    } else {
      $('archivesList').innerHTML = archives.slice().reverse().map((a, revIdx) => {
        const origIdx = archives.length - 1 - revIdx;
        const od = Math.max(0, round2(Number(a.overdraft) || 0));
        const diff = round2((Number(a.planned) || 0) - od - (Number(a.spent) || 0));
        const title = a.label || formatMonthLabel(a.month);
        return `<div class="arch-card">
          <div class="arch-body">
            <div class="arch-top"><strong>${escapeHtml(title)}</strong><span class="${diff >= 0 ? 'pos' : 'bad'}"><b>${diff >= 0 ? `Reste ${formatEur(diff)}` : `Dépassé ${formatEur(-diff)}`}</b></span></div>
            <div class="arch-sub">Dépensé : ${formatEur(a.spent)} / ${formatEur(a.planned)}${od > 0 ? ` · Découvert : ${formatEur(od)}` : ''}</div>
          </div>
          <button type="button" class="del-icon-btn" data-del-arch="${origIdx}" aria-label="Supprimer ${escapeHtml(title)}">
            <svg class="ic" width="14" height="14" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>`;
      }).join('');
    }
  }

  function renderQuickAddChoices() {
    const envelopes = getDailyEnvelopes();
    const colorMap = getEnvelopeColorMap();
    $('addChips').innerHTML = envelopes.map((env) => {
      const rem = round2((Number(env.amount) || 0) - (Number(env.real) || 0));
      const col = colorMap[String(env.id)] || 'var(--accent)';
      const isPre = preselectedEnvId && String(preselectedEnvId) === String(env.id);
      return `<button type="button" class="env-pick-btn${isPre ? ' is-preselected' : ''}" data-add="${env.id}">
        <span class="env-pick-top"><i class="env-dot" style="background:${col}"></i><span>${escapeHtml(env.name)}</span></span>
        <span class="env-pick-rem${rem < -0.004 ? ' is-bad' : ''}">${rem >= -0.004 ? `Reste ${formatEur(Math.max(0, rem))}` : `Dépassé ${formatEur(-rem)}`}</span>
      </button>`;
    }).join('');

    const primary = $('quickAddPrimaryBtn');
    const preEnv = preselectedEnvId ? findItem('expenses', preselectedEnvId) : null;
    if (preEnv) {
      primary.hidden = false;
      primary.textContent = `Ajouter dans ${preEnv.name}`;
    } else {
      primary.hidden = true;
    }
  }

  function renderBudget() {
    const totalIncome = sumAmounts(state.incomes);
    const daily = getDailyEnvelopes();
    const fixed = getFixedExpenses();
    const savings = getSavingsExpenses();

    const totalDaily = sumAmounts(daily);
    const totalFixed = sumAmounts(fixed);
    const totalSavings = sumAmounts(savings);
    const totalOut = round2(totalDaily + totalFixed + totalSavings);
    const balance = round2(totalIncome - totalOut);

    $('b-in').textContent = formatEur(totalIncome);
    $('b-out').textContent = formatEur(totalOut);
    if (Math.abs(balance) < 0.005) {
      $('b-bal').textContent = formatEur(0);
      $('b-bal').className = 'pos';
      $('b-balHint').textContent = 'Budget équilibré à 0 € ✓';
    } else if (balance > 0) {
      $('b-bal').textContent = '+' + formatEur(balance);
      $('b-bal').className = 'warn';
      $('b-balHint').textContent = 'À allouer pour atteindre 0 €';
    } else {
      $('b-bal').textContent = formatEur(balance);
      $('b-bal').className = 'bad';
      $('b-balHint').textContent = 'Sorties supérieures aux revenus';
    }

    const denom = Math.max(totalIncome, totalOut);
    $('budgetBar').hidden = denom <= 0;
    $('budgetLegend').hidden = denom <= 0;
    if (denom > 0) {
      $('barFix').style.width = (totalFixed / denom) * 100 + '%';
      $('barSav').style.width = (totalSavings / denom) * 100 + '%';
      $('barVar').style.width = (totalDaily / denom) * 100 + '%';
      const legItems = [];
      if (totalFixed > 0) legItems.push({ cls: 'bseg-fix', label: 'Fixes', val: totalFixed });
      if (totalSavings > 0) legItems.push({ cls: 'bseg-sav', label: 'Épargne', val: totalSavings });
      if (totalDaily > 0) legItems.push({ cls: 'bseg-var', label: 'Quotidien', val: totalDaily });
      if (balance > 0.005) legItems.push({ cls: 'bseg-free', label: 'Libre', val: balance });
      const legTotal = legItems.reduce((acc, item) => acc + item.val, 0);
      const exactPcts = legItems.map((item) => (item.val / legTotal) * 100);
      const pcts = exactPcts.map((x) => Math.floor(x));
      let remPct = 100 - pcts.reduce((a, b) => a + b, 0);
      exactPcts
        .map((x, idx) => ({ idx, frac: x - pcts[idx] }))
        .sort((a, b) => b.frac - a.frac)
        .forEach(({ idx }) => {
          if (remPct > 0) { pcts[idx] += 1; remPct -= 1; }
        });
      $('budgetLegend').innerHTML = legItems
        .map((item, idx) => `<span><i class="bdot ${item.cls}"></i>${item.label} ${pcts[idx]} %</span>`)
        .join('');
    }

    document.querySelectorAll('[data-bfilter]').forEach((b) => {
      const act = b.dataset.bfilter === budgetFilter;
      b.classList.toggle('is-selected', act);
      b.setAttribute('aria-pressed', String(act));
    });

    const colorMap = getEnvelopeColorMap();
    const renderSimpleRow = (listName, item, dotColor, sub) => `
      <button type="button" class="budget-row" data-edit-budget="${listName}|${item.id}">
        <span class="budget-row-dot" style="background:${dotColor}"></span>
        <span class="budget-row-main">
          <span class="budget-row-name">${escapeHtml(item.name)}</span>
          ${sub ? `<span class="budget-row-sub">${escapeHtml(sub)}</span>` : ''}
        </span>
        <span class="budget-row-amt">${formatEur(item.amount)}</span>
        <svg class="ic chev" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
      </button>`;

    const blocks = [];
    if (budgetFilter === 'all' || budgetFilter === 'daily') {
      blocks.push(`<section class="budget-section">
        <div class="budget-sec-head">
          <div class="budget-sec-title"><h2>Quotidien</h2><span class="status-pill">${formatEur(totalDaily)}</span></div>
          <button type="button" class="budget-add-btn" data-add-budget="daily">+ Ajouter</button>
        </div>
        <div class="grouped-card">${daily.length ? daily.map((x) => renderSimpleRow('expenses', x, colorMap[String(x.id)] || 'var(--accent)', 'Suivi au jour le jour')).join('') : '<div class="budget-row"><span class="section-sub">Aucun poste quotidien.</span></div>'}</div>
      </section>`);
    }

    if (budgetFilter === 'all' || budgetFilter === 'fixed') {
      let fixedHtml = '';
      if (!fixed.length) {
        fixedHtml = '<div class="budget-row"><span class="section-sub">Aucune charge fixe.</span></div>';
      } else {
        const grouped = Object.fromEntries(FIXED_GROUP_KEYS.map((k) => [k, []]));
        fixed.forEach((x) => grouped[getFixedGroup(x)].push(x));
        fixedHtml = FIXED_GROUPS.filter((g) => grouped[g.key].length > 0).map((g) => {
          const items = grouped[g.key];
          return `<div class="fix-group-header"><span>${escapeHtml(g.label)}</span><span>${formatEur(sumAmounts(items))}</span></div>` +
            items.map((x) => renderSimpleRow('expenses', x, g.color, '')).join('');
        }).join('');
      }
      blocks.push(`<section class="budget-section">
        <div class="budget-sec-head">
          <div class="budget-sec-title"><h2>Charges fixes</h2><span class="status-pill">${formatEur(totalFixed)}</span></div>
          <button type="button" class="budget-add-btn" data-add-budget="fixed">+ Ajouter</button>
        </div>
        <div class="grouped-card">${fixedHtml}</div>
      </section>`);
    }

    if (budgetFilter === 'all' || budgetFilter === 'savings') {
      blocks.push(`<section class="budget-section">
        <div class="budget-sec-head">
          <div class="budget-sec-title"><h2>Épargne</h2><span class="status-pill">${formatEur(totalSavings)}</span></div>
          <button type="button" class="budget-add-btn" data-add-budget="savings">+ Ajouter</button>
        </div>
        <div class="grouped-card">${savings.length ? savings.map((x) => renderSimpleRow('expenses', x, 'var(--accent)', 'Mis de côté chaque mois')).join('') : '<div class="budget-row"><span class="section-sub">Aucune épargne mensuelle.</span></div>'}</div>
      </section>`);
    }

    if (budgetFilter === 'all' || budgetFilter === 'income') {
      blocks.push(`<section class="budget-section">
        <div class="budget-sec-head">
          <div class="budget-sec-title"><h2>Revenus</h2><span class="status-pill">${formatEur(totalIncome)}</span></div>
          <button type="button" class="budget-add-btn" data-add-budget="income">+ Ajouter</button>
        </div>
        <div class="grouped-card">${state.incomes.length ? state.incomes.map((x) => renderSimpleRow('incomes', x, 'var(--accent)', 'Entrée mensuelle')).join('') : '<div class="budget-row"><span class="section-sub">Aucun revenu.</span></div>'}</div>
      </section>`);
    }

    $('budgetSections').innerHTML = blocks.join('');
  }

  function renderAll() {
    renderBackupHint();
    renderMoisAndHist();
    renderBudget();
  }

  function goToTab(tabName) {
    if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
    setSheetOpen('settingsSheet', false);
    currentTab = TABS.includes(tabName) ? tabName : 'mois';
    try { if (window.history && history.replaceState) history.replaceState(null, '', '#' + currentTab); } catch (e) {}
    TABS.forEach((t) => { $('view-' + t).hidden = t !== currentTab; });
    document.querySelectorAll('.tab').forEach((b) => {
      if (b.dataset.tab === currentTab) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    $('screenTitle').textContent = TAB_TITLES[currentTab];
    renderAll();
    window.scrollTo(0, 0);
    syncHeaderScroll();
  }

  // ---------- Actions ----------

  function openQuickAdd(envId) {
    if (!getDailyEnvelopes().length) {
      goToTab('budget');
      showToast('Ajoute d’abord une enveloppe quotidienne');
      return;
    }
    preselectedEnvId = envId || null;
    $('addAmt').value = '';
    $('addNote').value = '';
    $('addHint').hidden = true;
    $('clearAmtBtn').hidden = true;
    renderQuickAddChoices();
    setSheetOpen('quickAddSheet', true);
    setTimeout(() => $('addAmt').focus(), 80);
  }

  function addDailyExpense(envelopeId) {
    const env = findItem('expenses', envelopeId);
    const amount = round2(parseAmount($('addAmt').value));
    const note = ($('addNote').value || '').trim();
    if (!env) return;
    if (!(amount > 0)) {
      $('addHint').hidden = false;
      $('addHint').textContent = 'Tape d’abord un montant supérieur à 0 €.';
      $('addAmt').focus();
      return;
    }
    env.real = round2((Number(env.real) || 0) + amount);
    if (!Array.isArray(state.history)) state.history = [];
    const entry = { id: nextId(), expenseId: env.id, postName: env.name, amount, note, date: new Date().toISOString() };
    state.history.push(entry);
    preselectedEnvId = null;
    setSheetOpen('quickAddSheet', false);
    saveState();
    renderAll();
    showToast(`${formatEur(amount)} → ${env.name}`, {
      label: 'Annuler',
      onClick: () => deleteHistoryEntry(entry.id, false)
    });
  }

  function deleteHistoryEntry(logId, allowUndo) {
    if (!Array.isArray(state.history)) return;
    const idx = state.history.findIndex((h) => String(h.id) === String(logId));
    if (idx < 0) return;
    const entry = state.history[idx];
    if (entry.isPatrimoineTransfer) {
      state.patrimoine = Math.max(0, round2((Number(state.patrimoine) || 0) - (Number(entry.amount) || 0)));
      if (Array.isArray(entry.snapshots)) {
        entry.snapshots.forEach((s) => {
          const e = findItem('expenses', s.id);
          if (e) e.real = Math.max(0, round2((Number(e.real) || 0) - (Number(s.added) || 0)));
        });
      }
    } else if (entry.isFixedSavingsTransfer) {
      state.patrimoine = Math.max(0, round2((Number(state.patrimoine) || 0) - (Number(entry.amount) || 0)));
      if (entry.month && state.savingsAddedMonth === entry.month) state.savingsAddedMonth = '';
    } else {
      const env = findItem('expenses', entry.expenseId);
      if (env) env.real = Math.max(0, round2((Number(env.real) || 0) - (Number(entry.amount) || 0)));
    }
    state.history.splice(idx, 1);
    saveState();
    renderAll();
    if (allowUndo && !entry.isPatrimoineTransfer && !entry.isFixedSavingsTransfer) {
      lastDeletedLog = { entry: clone(entry), index: idx };
      showToast('Opération supprimée', {
        label: 'Annuler',
        onClick: () => {
          if (!lastDeletedLog) return;
          const r = lastDeletedLog.entry;
          const e = findItem('expenses', r.expenseId);
          if (e) e.real = round2((Number(e.real) || 0) + (Number(r.amount) || 0));
          state.history.splice(Math.min(lastDeletedLog.index, state.history.length), 0, r);
          lastDeletedLog = null;
          saveState();
          renderAll();
          showToast('Opération restaurée');
        }
      });
    } else if (!allowUndo) {
      showToast('Opération annulée');
    }
  }

  function resetMonthCounters(options) {
    const startNewCycle = !!(options && options.startNewCycle);
    const envelopes = getDailyEnvelopes();
    const plannedDaily = sumAmounts(envelopes);
    const overdraft = getOverdraft();
    const spentDaily = envelopes.reduce((a, x) => a + (Number(x.real) || 0), 0);
    const prevMonth = state.month || yearMonth(new Date());
    const prevCycleStart = parseLocalIso(state.cycleStart) ? state.cycleStart : '';
    const todayStr = todayIso();

    if (spentDaily > 0 || overdraft > 0 || (state.history || []).length > 0) {
      if (!Array.isArray(state.archives)) state.archives = [];
      const cycleKey = prevCycleStart || prevMonth;
      const arch = { month: prevMonth, cycleKey, planned: round2(plannedDaily), overdraft: round2(overdraft), spent: round2(spentDaily), patrimoine: round2(Number(state.patrimoine) || 0) };
      if (prevCycleStart) arch.label = formatCycleArchiveLabel(prevCycleStart, todayStr);
      const idx = state.archives.findIndex((a) => a.cycleKey ? a.cycleKey === cycleKey : (!prevCycleStart && a.month === prevMonth));
      if (idx >= 0) state.archives[idx] = arch; else state.archives.push(arch);
      if (state.archives.length > 24) state.archives.splice(0, state.archives.length - 24);
    }

    state.expenses.forEach((x) => { x.real = 0; });
    state.overdraft = 0;
    state.history = [];
    state.month = yearMonth(new Date());
    if (startNewCycle) { state.cycleStart = todayStr; monthBannerDismissed = true; }
    logFilter = 'all';
    saveState();
    renderAll();
    showToast(startNewCycle ? 'Nouveau cycle démarré (J1)' : 'Période archivée · compteurs à 0');
  }

  async function startSalaryCycle() {
    const hasActivity = getDailyEnvelopes().reduce((a, x) => a + (Number(x.real) || 0), 0) > 0 || getOverdraft() > 0 || (state.history || []).length > 0;
    if (hasActivity) {
      const ok = await askConfirm({
        title: 'Démarrer un nouveau cycle ?',
        message: 'La période en cours sera archivée et tes compteurs repartiront à zéro à partir d’aujourd’hui (J1).',
        confirmLabel: 'Démarrer (J1)'
      });
      if (ok) resetMonthCounters({ startNewCycle: true });
      return;
    }
    const todayStr = todayIso();
    if (state.cycleStart === todayStr) { showToast('Le cycle a déjà démarré aujourd’hui'); return; }
    const ok = await askConfirm({ title: 'Salaire reçu ?', message: 'Démarrer ton cycle budgétaire mensuel à partir d’aujourd’hui (J1).', confirmLabel: 'Démarrer (J1)' });
    if (!ok) return;
    state.cycleStart = todayStr;
    state.month = yearMonth(new Date());
    monthBannerDismissed = true;
    saveState();
    renderAll();
    showToast('Nouveau cycle démarré (J1)');
  }

  function openEnvelopeAdjust(envId) {
    const env = findItem('expenses', envId);
    if (!env) return;
    adjustingEnvId = env.id;
    $('envSheetTitle').textContent = env.name;
    $('envSheetSub').textContent = `Budget prévu : ${formatEur(env.amount)}`;
    $('envSheetInput').value = formatInputAmount(Number(env.real) || 0);
    setSheetOpen('envelopeSheet', true);
    setTimeout(() => { $('envSheetInput').focus(); $('envSheetInput').select(); }, 80);
  }

  function openOverdraftSheet() {
    const od = getOverdraft();
    $('overdraftIn').value = od > 0 ? formatInputAmount(od) : '';
    setSheetOpen('overdraftSheet', true);
    setTimeout(() => $('overdraftIn').focus(), 80);
  }

  function renderBudgetGroupChips() {
    if (!budgetEditCtx || budgetEditCtx.category !== FIXED_CATEGORY) return;
    $('bItemGroupChips').innerHTML = FIXED_GROUPS.map((g) => `<button type="button" class="type-chip${g.key === budgetEditCtx.group ? ' is-selected' : ''}" data-bgroup-pick="${g.key}">${escapeHtml(g.label)}</button>`).join('');
  }

  function openBudgetSheet(opts) {
    if (opts.mode === 'edit') {
      const item = findItem(opts.listName, opts.id);
      if (!item) return;
      const cat = opts.listName === 'incomes' ? 'income' : (isSavingsExpense(item) ? SAVINGS_CATEGORY : item.category);
      budgetEditCtx = { mode: 'edit', listName: opts.listName, id: item.id, category: cat, group: getFixedGroup(item), groupManual: true };
      $('budgetSheetTitle').textContent = 'Modifier la ligne';
      $('bItemSubmitBtn').textContent = 'Enregistrer';
      $('bItemDeleteBtn').hidden = false;
      $('bItemName').value = item.name;
      $('bItemAmt').value = formatInputAmount(item.amount);
    } else {
      const kindMap = {
        daily: { listName: 'expenses', category: DAILY_CATEGORY, title: 'Nouvelle enveloppe' },
        fixed: { listName: 'expenses', category: FIXED_CATEGORY, title: 'Nouvelle charge fixe' },
        savings: { listName: 'expenses', category: SAVINGS_CATEGORY, title: 'Nouvelle épargne' },
        income: { listName: 'incomes', category: 'income', title: 'Nouveau revenu' }
      };
      const cfg = kindMap[opts.kind] || kindMap.daily;
      budgetEditCtx = { mode: 'add', listName: cfg.listName, id: null, category: cfg.category, group: 'logement', groupManual: false };
      $('budgetSheetTitle').textContent = cfg.title;
      $('bItemSubmitBtn').textContent = 'Ajouter';
      $('bItemDeleteBtn').hidden = true;
      $('bItemName').value = '';
      $('bItemAmt').value = '';
    }
    const showGroups = budgetEditCtx.category === FIXED_CATEGORY;
    $('bItemGroupWrap').hidden = !showGroups;
    if (showGroups) renderBudgetGroupChips();
    setSheetOpen('budgetItemSheet', true);
    setTimeout(() => $('bItemName').focus(), 80);
  }

  async function deliverFile(content, filename, mimeType) {
    try {
      const file = new File([content], filename, { type: mimeType });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        showToast('Sauvegarde exportée');
        return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Sauvegarde exportée');
  }

  function importJSON(file) {
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!parsed || !Array.isArray(parsed.incomes) || !Array.isArray(parsed.expenses)) throw new Error('Invalid');
        const ok = await askConfirm({ title: 'Importer cette sauvegarde ?', message: 'Tes données actuelles seront remplacées.', confirmLabel: 'Remplacer' });
        if (!ok) return;
        const theme = parsed.theme;
        const clean = Object.assign({}, parsed); delete clean.theme;
        state = Object.assign(clone(DEFAULT_STATE), clean);
        state.patrimoine = Math.max(0, round2(Number(state.patrimoine) || 0));
        state.patrimoineGoal = Math.max(0, round2(Number(state.patrimoineGoal) || 0));
        state.overdraft = Math.max(0, round2(Number(state.overdraft) || 0));
        state.cycleStart = parseLocalIso(state.cycleStart) ? state.cycleStart : '';
        if (!Array.isArray(state.history)) state.history = [];
        if (!Array.isArray(state.archives)) state.archives = [];
        ensureFixedGroups(state.expenses);
        if (theme === 'light' || theme === 'dark' || theme === 'auto') setTheme(theme);
        logFilter = 'all';
        monthBannerDismissed = false;
        saveState();
        renderAll();
        showToast('Sauvegarde importée');
      } catch (e) { showToast('Fichier JSON non reconnu'); }
    };
    reader.readAsText(file);
  }

  // ---------- Events ----------

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const d = btn.dataset;

    if (btn.id === 'confirmOkBtn') { resolveConfirm(true); return; }
    if (btn.id === 'confirmCancelBtn' || btn.id === 'confirmScrim') { resolveConfirm(false); return; }
    if (btn.id === 'toastActionBtn') { if (toastActionHandler) { const fn = toastActionHandler; toastActionHandler = null; fn(); } return; }

    if (btn.id === 'menuBtn') { setSheetOpen('settingsSheet', $('settingsSheet').hidden); return; }
    if (btn.id === 'settingsScrim' || btn.id === 'settingsCloseBtn') { setSheetOpen('settingsSheet', false); return; }

    if (btn.id === 'fabAddExpense') { openQuickAdd(null); return; }
    if (btn.id === 'quickAddScrim' || btn.id === 'quickAddCloseBtn') { setSheetOpen('quickAddSheet', false); return; }
    if (d.quickEnv) { openQuickAdd(d.quickEnv); return; }
    if (btn.id === 'clearAmtBtn') { $('addAmt').value = ''; $('clearAmtBtn').hidden = true; $('addHint').hidden = true; return; }
    if (d.qamt) {
      const next = round2(Math.max(0, parseAmount($('addAmt').value)) + Number(d.qamt));
      $('addAmt').value = formatInputAmount(next);
      $('clearAmtBtn').hidden = false;
      $('addHint').hidden = true;
      return;
    }
    if (d.add) { addDailyExpense(d.add); return; }

    if (d.line) { openEnvelopeAdjust(d.line); return; }
    if (btn.id === 'envSheetScrim' || btn.id === 'envSheetCloseBtn') { setSheetOpen('envelopeSheet', false); return; }
    if (btn.id === 'envSheetZeroBtn' && adjustingEnvId) {
      const env = findItem('expenses', adjustingEnvId);
      if (env) {
        env.real = 0;
        state.history = (state.history || []).filter((h) => String(h.expenseId) !== String(env.id));
        saveState(); renderAll(); showToast(`${env.name} remis à 0 €`);
      }
      setSheetOpen('envelopeSheet', false);
      return;
    }

    if (btn.id === 'overdraftBtn') { openOverdraftSheet(); return; }
    if (btn.id === 'overdraftScrim' || btn.id === 'overdraftCloseBtn') { setSheetOpen('overdraftSheet', false); return; }
    if (btn.id === 'overdraftZeroBtn') {
      state.overdraft = 0;
      setSheetOpen('overdraftSheet', false);
      saveState(); renderAll(); showToast('Découvert remis à 0 €');
      return;
    }

    if (btn.id === 'budgetSheetScrim' || btn.id === 'budgetSheetCloseBtn') { setSheetOpen('budgetItemSheet', false); return; }
    if (d.addBudget) { openBudgetSheet({ mode: 'add', kind: d.addBudget }); return; }
    if (d.editBudget) { const [ln, id] = d.editBudget.split('|'); openBudgetSheet({ mode: 'edit', listName: ln, id }); return; }
    if (d.bgroupPick && budgetEditCtx) { budgetEditCtx.group = d.bgroupPick; budgetEditCtx.groupManual = true; renderBudgetGroupChips(); return; }
    if (btn.id === 'bItemDeleteBtn' && budgetEditCtx && budgetEditCtx.mode === 'edit') {
      const item = findItem(budgetEditCtx.listName, budgetEditCtx.id);
      if (item) {
        const ok = await askConfirm({ title: `Supprimer « ${item.name} » ?`, message: 'Cette ligne sera retirée du budget mensuel.', confirmLabel: 'Supprimer', danger: true });
        if (ok) {
          state[budgetEditCtx.listName] = state[budgetEditCtx.listName].filter((x) => x !== item);
          if (logFilter === item.name) logFilter = 'all';
          setSheetOpen('budgetItemSheet', false);
          saveState(); renderAll(); showToast(`${item.name} supprimé`);
        }
      }
      return;
    }

    if (d.tab) { goToTab(d.tab); return; }
    if (d.histTab) { histTab = d.histTab; renderMoisAndHist(); return; }
    if (d.logfilter != null) { logFilter = d.logfilter; renderMoisAndHist(); return; }
    if (d.bfilter) { budgetFilter = d.bfilter; renderBudget(); return; }
    if (d.delLog) { deleteHistoryEntry(d.delLog, true); return; }
    if (d.delArch != null) {
      const idx = Number(d.delArch);
      if (Number.isInteger(idx) && state.archives[idx]) {
        const title = state.archives[idx].label || formatMonthLabel(state.archives[idx].month);
        const ok = await askConfirm({ title: 'Supprimer cette archive ?', message: `La période « ${title} » sera supprimée.`, confirmLabel: 'Supprimer', danger: true });
        if (ok) { state.archives.splice(idx, 1); saveState(); renderAll(); showToast('Archive supprimée'); }
      }
      return;
    }
    if (btn.id === 'clearArchivesBtn') {
      const ok = await askConfirm({ title: 'Effacer les archives ?', message: 'Toutes les périodes archivées seront supprimées.', confirmLabel: 'Tout effacer', danger: true });
      if (ok) { state.archives = []; saveState(); renderAll(); showToast('Archives effacées'); }
      return;
    }
    if (btn.id === 'newMonthBtn') {
      const ok = await askConfirm({ title: 'Archiver cette période ?', message: 'Les dépenses actuelles seront archivées et tous les compteurs repartiront à zéro.', confirmLabel: 'Archiver et remettre à zéro', danger: true });
      if (ok) resetMonthCounters();
      return;
    }
    if (btn.id === 'startCycleBtn') { startSalaryCycle(); return; }
    if (d.month === 'reset') { resetMonthCounters(); return; }
    if (d.month === 'keep') { state.month = yearMonth(new Date()); monthBannerDismissed = true; saveState(); renderAll(); return; }
    if (d.look) { setTheme(d.look); return; }

    if (btn.id === 'menuExportBtn') {
      setSheetOpen('settingsSheet', false);
      const todayStr = todayIso();
      state.lastExport = todayStr;
      saveState(); renderBackupHint();
      deliverFile(JSON.stringify(Object.assign({ theme: currentTheme }, state), null, 2), `mon-plan-finance-${todayStr}.json`, 'application/json');
      return;
    }
    if (btn.id === 'menuImportBtn') { setSheetOpen('settingsSheet', false); $('imp').click(); return; }
    if (btn.id === 'resetBtn') {
      setSheetOpen('settingsSheet', false);
      const ok = await askConfirm({ title: 'Réinitialiser l’app ?', message: 'Toutes tes données reviendront aux valeurs de départ.', confirmLabel: 'Tout réinitialiser', danger: true });
      if (ok) { state = clone(DEFAULT_STATE); logFilter = 'all'; saveState(); renderAll(); showToast('Application réinitialisée'); }
    }
  });

  $('addAmt').addEventListener('input', () => {
    $('clearAmtBtn').hidden = !$('addAmt').value.trim();
    if (parseAmount($('addAmt').value) > 0) $('addHint').hidden = true;
  });

  $('addForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const envs = getDailyEnvelopes();
    const targetId = preselectedEnvId || (envs.length === 1 ? envs[0].id : null);
    if (targetId) addDailyExpense(targetId);
    else if (parseAmount($('addAmt').value) > 0) { $('addAmt').blur(); $('addNote').blur(); }
  });

  $('envAdjustForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const env = findItem('expenses', adjustingEnvId);
    if (env) {
      env.real = Math.max(0, round2(parseAmount($('envSheetInput').value)));
      saveState(); renderAll(); showToast(`${env.name} mis à jour`);
    }
    setSheetOpen('envelopeSheet', false);
  });

  $('overdraftEdit').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = round2(Math.abs(parseAmount($('overdraftIn').value)));
    state.overdraft = val;
    setSheetOpen('overdraftSheet', false);
    saveState(); renderAll();
    showToast(val > 0 ? `Découvert de ${formatEur(val)} déduit` : 'Découvert remis à 0 €');
  });

  $('bItemName').addEventListener('input', () => {
    if (budgetEditCtx && budgetEditCtx.category === FIXED_CATEGORY && !budgetEditCtx.groupManual) {
      const g = inferFixedGroup($('bItemName').value);
      if (g !== budgetEditCtx.group) { budgetEditCtx.group = g; renderBudgetGroupChips(); }
    }
  });

  $('budgetItemForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!budgetEditCtx) return;
    const name = $('bItemName').value.trim();
    const amount = Math.max(0, round2(parseAmount($('bItemAmt').value)));
    if (!name) { $('bItemName').focus(); return; }

    if (budgetEditCtx.mode === 'edit') {
      const item = findItem(budgetEditCtx.listName, budgetEditCtx.id);
      if (item) {
        item.name = name;
        item.amount = amount;
        if (budgetEditCtx.category === FIXED_CATEGORY) item.group = budgetEditCtx.group;
        showToast(`${name} mis à jour`);
      }
    } else {
      const obj = { id: nextId(), name, amount };
      if (budgetEditCtx.listName === 'expenses') {
        obj.category = budgetEditCtx.category;
        if (budgetEditCtx.category === DAILY_CATEGORY) obj.real = 0;
        if (budgetEditCtx.category === FIXED_CATEGORY) obj.group = budgetEditCtx.group || inferFixedGroup(name);
      }
      state[budgetEditCtx.listName].push(obj);
      showToast(`${name} ajouté`);
    }
    setSheetOpen('budgetItemSheet', false);
    saveState(); renderAll();
  });

  $('imp').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) importJSON(file);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('confirmSheet').hidden) resolveConfirm(false);
    else if (!$('budgetItemSheet').hidden) setSheetOpen('budgetItemSheet', false);
    else if (!$('overdraftSheet').hidden) setSheetOpen('overdraftSheet', false);
    else if (!$('envelopeSheet').hidden) setSheetOpen('envelopeSheet', false);
    else if (!$('quickAddSheet').hidden) setSheetOpen('quickAddSheet', false);
    else if (!$('settingsSheet').hidden) setSheetOpen('settingsSheet', false);
  });

  // ---------- Boot ----------
  let initTheme = 'auto';
  try { initTheme = localStorage.getItem(THEME_KEY) || 'auto'; } catch (e) {}
  setTheme(initTheme);
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if (currentTheme === 'auto') setTheme('auto'); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
  renderHeaderDate();
  const hashTab = (location.hash || '').replace('#', '');
  goToTab(TABS.includes(hashTab) ? hashTab : 'mois');

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { renderHeaderDate(); renderAll(); }
  });
})();
