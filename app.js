/* ==========================================================================
   Mon Plan Finance — Logique Apple Natif Premium (app.js)
   Parcours épuré en 2 onglets + menu glass :
   1. Dépenses (Carte Wallet, métriques live, saisie Apple Cash, postes & historique)
   2. Budget (Répartition échelle réelle, Quotidien, Charges fixes, Épargne, Revenus)
   ========================================================================== */

(function () {
  'use strict';

  // ==========================================================================
  // 1. CONFIGURATION & DONNÉES PAR DÉFAUT
  // ==========================================================================

  const STORAGE_KEY = 'mon_plan_finance_v1';
  const THEME_KEY = 'mon_plan_finance_apparence';

  const DAILY_CATEGORY = 'Vie courante & Sorties';
  const FIXED_CATEGORY = 'Fixes & Logement';
  const SAVINGS_CATEGORY = 'Épargne';

  const ENVELOPE_PALETTE = [
    '#B88B3B',
    '#1B7A5D',
    '#3B628F',
    '#C46D2E',
    '#B0444C',
    '#676E7A'
  ];

  const FIXED_GROUPS = [
    {
      key: 'logement',
      label: 'Logement',
      icon: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/>'
    },
    {
      key: 'abonnement',
      label: 'Abonnements',
      icon: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'
    },
    {
      key: 'assurance',
      label: 'Assurances',
      icon: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"/>'
    },
    {
      key: 'credit',
      label: 'Crédit',
      icon: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18"/>'
    },
    {
      key: 'autres',
      label: 'Autres',
      icon: '<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>'
    }
  ];

  const FIXED_GROUP_KEYS = FIXED_GROUPS.map((g) => g.key);
  const FIXED_GROUP_MAP = Object.fromEntries(FIXED_GROUPS.map((g) => [g.key, g]));

  const TAB_TITLES = {
    mois: 'Mes dépenses',
    historique: 'Historique',
    budget: 'Mon budget'
  };

  const TABS = Object.keys(TAB_TITLES);
  const RING_CIRC = 163.36;

  const DEFAULT_STATE = {
    patrimoine: 5000,
    patrimoineGoal: 0,
    overdraft: 0,
    cycleStart: '',
    epargneAsFixedMigrated: true,
    incomes: [
      { id: 1, name: 'Salaire', amount: 2000 }
    ],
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

  // ==========================================================================
  // 2. FONCTIONS UTILITAIRES
  // ==========================================================================

  const $ = (id) => document.getElementById(id);
  const clone = (obj) => JSON.parse(JSON.stringify(obj));
  const pad2 = (n) => String(n).padStart(2, '0');
  const round2 = (n) => Math.round(n * 100) / 100;

  function parseAmount(value) {
    const cleaned = String(value == null ? '' : value)
      .replace(/\s/g, '')
      .replace(',', '.');
    const parsed = parseFloat(cleaned);
    return isFinite(parsed) ? parsed : 0;
  }

  function formatEur(value) {
    const num = round2(Number(value) || 0);
    const decimals = Number.isInteger(num) ? 0 : 2;
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(num);
  }

  function formatInputAmount(value) {
    return String(round2(Number(value) || 0)).replace('.', ',');
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sumAmounts(list) {
    return list.reduce((total, item) => total + (Number(item.amount) || 0), 0);
  }

  function yearMonth(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1);
  }

  function todayIso() {
    const d = new Date();
    return `${yearMonth(d)}-${pad2(d.getDate())}`;
  }

  function parseLocalIso(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const dt = new Date(y, m - 1, d);
    if (isNaN(dt.getTime()) || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      return null;
    }
    return dt;
  }

  function addOneMonthLocal(date) {
    const y = date.getFullYear();
    const m = date.getMonth();
    const d = date.getDate();
    const lastDayNext = new Date(y, m + 2, 0).getDate();
    return new Date(y, m + 1, Math.min(d, lastDayNext));
  }

  function diffLocalDays(fromDate, toDate) {
    const utcFrom = Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
    const utcTo = Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
    return Math.round((utcTo - utcFrom) / 86400000);
  }

  function formatMonthLabel(ym) {
    try {
      const [y, m] = String(ym || '').split('-').map(Number);
      if (!y || !m) return String(ym || '');
      const label = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', {
        month: 'long',
        year: 'numeric'
      });
      return label.charAt(0).toUpperCase() + label.slice(1);
    } catch (e) {
      return String(ym || '');
    }
  }

  function formatShortDate(isoString) {
    try {
      const d = isoString ? new Date(isoString) : new Date();
      if (isNaN(d.getTime())) return '';
      return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    } catch (e) {
      return '';
    }
  }

  function formatFriendlyDay(isoString) {
    try {
      const d = isoString ? new Date(isoString) : new Date();
      if (isNaN(d.getTime())) return '';
      const now = new Date();
      const diff = diffLocalDays(d, now);
      if (diff === 0) return 'Aujourd’hui';
      if (diff === 1) return 'Hier';
      const label = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
      return label.charAt(0).toUpperCase() + label.slice(1);
    } catch (e) {
      return '';
    }
  }

  function formatCycleArchiveLabel(startIso, endIso) {
    const startTxt = formatShortDate(startIso + 'T12:00:00');
    const endTxt = formatShortDate(endIso + 'T12:00:00');
    if (!startTxt) return formatMonthLabel(String(endIso || '').slice(0, 7));
    if (!endTxt || startIso === endIso) return `Cycle du ${startTxt}`;
    return `${startTxt} → ${endTxt}`;
  }

  function normalizeText(str) {
    return String(str == null ? '' : str)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  function inferFixedGroup(name) {
    const t = normalizeText(name);
    if (!t) return 'autres';
    if (/\b(assur\w*|mutuelle|prevoyance|apple\s*care|applecare|garantie)\b/.test(t)) {
      return 'assurance';
    }
    if (/\b(credit\w*|pret\w*|emprunt\w*|mensualit\w*|remboursement\w*|leasing|loa|lld|dette\w*|cofidis|cetelem|sofinco|floa)\b/.test(t)) {
      return 'credit';
    }
    if (/\b(loyer|logement|appart\w*|maison|electricit\w*|edf|engie|eau|veolia|gaz|chauffage|energie|syndic|copro\w*|charges?\s*(loc|copro|immeuble)|taxe\s*(habitation|fonciere)|foncier\w*|parking|garage|box\s*auto)\b/.test(t)) {
      return 'logement';
    }
    if (/\b(abonnement\w*|abo|telephone|tel|mobile|forfait|free|sfr|orange|bouygues|sosh|red|b&you|internet|fibre|wifi|box|salle|sport|fitness|basic\s*fit|gym|prime|amazon|youtube|spotify|deezer|netflix|disney|canal|apple\s*(music|tv|one)|icloud|google\s*one|chatgpt|openai|claude|bevel|whoop|strava|transport\w*|navigo|metro|ratp|sncf|pass|streaming|presse|journal)\b/.test(t)) {
      return 'abonnement';
    }
    return 'autres';
  }

  function isSavingsName(name) {
    return /\b(epargne|livret|pea|cto|pel|cel|invest\w*|bourse|etf|crypto|cote)\b/.test(
      normalizeText(name)
    );
  }

  function isSavingsExpense(item) {
    if (!item || item.category === DAILY_CATEGORY) return false;
    if (item.category === SAVINGS_CATEGORY) return true;
    if (item.group === 'epargne') return true;
    if (FIXED_GROUP_KEYS.includes(item.group)) return false;
    return isSavingsName(item.name);
  }

  function getFixedGroup(item) {
    if (item && FIXED_GROUP_KEYS.includes(item.group)) return item.group;
    return inferFixedGroup(item && item.name);
  }

  function ensureFixedGroups(expenses) {
    let changed = false;
    if (!Array.isArray(expenses)) return false;
    expenses.forEach((item) => {
      if (!item || item.category === DAILY_CATEGORY) return;
      if (isSavingsExpense(item)) {
        if (item.category !== SAVINGS_CATEGORY) {
          item.category = SAVINGS_CATEGORY;
          changed = true;
        }
        if ('group' in item) {
          delete item.group;
          changed = true;
        }
        return;
      }
      if (!FIXED_GROUP_KEYS.includes(item.group)) {
        item.group = inferFixedGroup(item.name);
        changed = true;
      }
    });
    return changed;
  }

  function renderHeaderDate() {
    const rawDate = new Date().toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    });
    if ($('date')) $('date').textContent = rawDate.charAt(0).toUpperCase() + rawDate.slice(1);
  }

  // ==========================================================================
  // 3. FEUILLE DE CONFIRMATION iOS (REMPLACE confirm())
  // ==========================================================================

  let confirmResolver = null;

  function askConfirm({ title, message, confirmLabel = 'Confirmer', danger = false }) {
    const wrap = $('confirmSheet');
    if (!wrap) return Promise.resolve(window.confirm(message || title));
    $('confirmTitle').textContent = title || 'Confirmer';
    $('confirmMsg').textContent = message || '';
    const okBtn = $('confirmOkBtn');
    okBtn.textContent = confirmLabel;
    okBtn.className = 'btn' + (danger ? ' is-danger' : '');
    wrap.hidden = false;
    okBtn.focus();
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  function resolveConfirm(answer) {
    const wrap = $('confirmSheet');
    if (wrap) wrap.hidden = true;
    if (confirmResolver) {
      const fn = confirmResolver;
      confirmResolver = null;
      fn(!!answer);
    }
  }

  // ==========================================================================
  // 4. ÉTAT DE L'APPLICATION (LOCALSTORAGE)
  // ==========================================================================

  let state = loadState();
  let currentTab = 'mois';
  let openEnvelopeId = null;
  let overdraftOpen = false;
  let logFilter = 'all';
  let lastAction = null;
  let lastDeletedLog = null;
  let monthBannerDismissed = false;
  const collapsedFixedGroups = new Set();
  let selectedFixGroup = 'logement';
  let fixGroupManual = false;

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
          const hasSavingsLine = merged.expenses.some(isSavingsExpense);
          if (!hasSavingsLine) {
            const unallocated = Math.max(
              0,
              round2(sumAmounts(merged.incomes) - sumAmounts(merged.expenses))
            );
            merged.expenses.unshift({
              id: Date.now(),
              name: 'Épargne',
              category: SAVINGS_CATEGORY,
              amount: unallocated
            });
          }
          merged.epargneAsFixedMigrated = true;
          dirty = true;
        }
        if (ensureFixedGroups(merged.expenses)) dirty = true;
        if (dirty) {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
          } catch (e) {}
        }
        return merged;
      }
    } catch (e) {}
    return clone(DEFAULT_STATE);
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function getDailyEnvelopes() {
    return state.expenses.filter((x) => x.category === DAILY_CATEGORY);
  }

  function getEnvelopeColorMap() {
    const map = {};
    getDailyEnvelopes().forEach((env, idx) => {
      const color = ENVELOPE_PALETTE[idx % ENVELOPE_PALETTE.length];
      map[String(env.id)] = color;
      map[env.name] = color;
    });
    return map;
  }

  function getSavingsExpenses() {
    return state.expenses.filter(isSavingsExpense);
  }

  function getFixedExpenses() {
    return state.expenses.filter((x) => x.category !== DAILY_CATEGORY && !isSavingsExpense(x));
  }

  function getOverdraft() {
    return Math.max(0, round2(Number(state.overdraft) || 0));
  }

  function getCycleInfo(now) {
    const ref = now || new Date();
    const startDate = parseLocalIso(state.cycleStart);
    if (startDate) {
      const nextDate = addOneMonthLocal(startDate);
      const totalDays = Math.max(28, diffLocalDays(startDate, nextDate));
      const elapsed = Math.max(0, diffLocalDays(startDate, ref));
      const dayNum = elapsed + 1;
      return {
        isCustom: true,
        startIso: state.cycleStart,
        dayNum,
        totalDays,
        pace: Math.min(1, dayNum / totalDays)
      };
    }
    const totalDays = new Date(ref.getFullYear(), ref.getMonth() + 1, 0).getDate();
    const dayNum = ref.getDate();
    return {
      isCustom: false,
      startIso: '',
      dayNum,
      totalDays,
      pace: dayNum / totalDays
    };
  }

  let idSeq = 0;
  function nextId() {
    idSeq = (idSeq + 1) % 1000;
    return Date.now() * 1000 + idSeq;
  }

  function findItem(listName, id) {
    return state[listName].find((x) => String(x.id) === String(id));
  }

  function needsBackup() {
    const hasData =
      (Array.isArray(state.history) && state.history.length > 0) ||
      (Array.isArray(state.archives) && state.archives.length > 0);
    if (!hasData) return false;
    if (!state.lastExport) return true;
    const last = new Date(state.lastExport + 'T00:00:00');
    if (isNaN(last.getTime())) return true;
    const diffDays = (Date.now() - last.getTime()) / 86400000;
    return diffDays >= 14;
  }

  function renderBackupHint() {
    const due = needsBackup();
    if ($('bkHint')) {
      if (state.lastExport) {
        $('bkHint').textContent = due
          ? `Dernière : ${formatShortDate(state.lastExport + 'T12:00:00')} · À sauvegarder`
          : `Dernière : ${formatShortDate(state.lastExport + 'T12:00:00')}`;
      } else {
        $('bkHint').textContent = due ? 'Sauvegarde recommandée' : 'Sauvegarde JSON';
      }
    }
    if ($('menuBtn')) {
      $('menuBtn').classList.toggle('has-dot', due);
    }
  }

  // ==========================================================================
  // 5. THÈME, TOAST & SCROLL HEADER
  // ==========================================================================

  let currentTheme = 'auto';

  function setTheme(mode) {
    if (mode === 'light' || mode === 'dark') {
      document.documentElement.setAttribute('data-theme', mode);
    } else {
      mode = 'auto';
      document.documentElement.removeAttribute('data-theme');
    }
    currentTheme = mode;

    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch (e) {}

    document.querySelectorAll('[data-look]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.look === mode));
    });

    const isDark =
      mode === 'dark' ||
      (mode === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);

    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      const color =
        mode === 'auto'
          ? /dark/.test(meta.media)
            ? '#090B0E'
            : '#EFECE6'
          : isDark
          ? '#090B0E'
          : '#EFECE6';
      meta.setAttribute('content', color);
    });
  }

  if (window.matchMedia) {
    const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSchemeChange = () => {
      if (currentTheme === 'auto') setTheme('auto');
    };
    if (darkMq.addEventListener) darkMq.addEventListener('change', onSchemeChange);
    else if (darkMq.addListener) darkMq.addListener(onSchemeChange);
  }

  let toastTimer = null;
  let toastActionHandler = null;
  function showToast(msg, action) {
    const el = $('toast');
    if (!el || !msg) return;
    toastActionHandler = action && typeof action.onClick === 'function' ? action.onClick : null;
    if (toastActionHandler) {
      el.innerHTML =
        `<span>${escapeHtml(msg)}</span>` +
        `<button type="button" class="toast-action" id="toastActionBtn">${escapeHtml(action.label || 'Annuler')}</button>`;
    } else {
      el.textContent = msg;
    }
    el.hidden = false;
    el.classList.remove('is-show');
    void el.offsetWidth;
    el.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-show');
      setTimeout(() => {
        if (!el.classList.contains('is-show')) {
          el.hidden = true;
          toastActionHandler = null;
        }
      }, 240);
    }, toastActionHandler ? 4500 : 2100);
  }

  let initialTheme = 'auto';
  try {
    initialTheme = localStorage.getItem(THEME_KEY) || 'auto';
  } catch (e) {}
  setTheme(initialTheme);

  function syncHeaderScroll() {
    const hdr = $('topHeader');
    if (hdr) hdr.classList.toggle('is-scrolled', window.scrollY > 14);
  }
  window.addEventListener('scroll', syncHeaderScroll, { passive: true });

  // ==========================================================================
  // 6. ONGLET 1 : « DÉPENSES » (CE MOIS)
  // ==========================================================================

  function getPaceStatus(spent, planned, monthPace) {
    if (spent > planned + 0.004) {
      return { level: 'bad', text: `Dépassé de ${formatEur(spent - planned)}` };
    }
    if (planned > 0 && spent + 0.004 < planned && spent > planned * monthPace + planned * 0.1) {
      return { level: 'warn', text: `Reste ${formatEur(planned - spent)}` };
    }
    return { level: 'ok', text: `Reste ${formatEur(Math.max(0, planned - spent))}` };
  }

  function buildMeterHtml(spent, planned, monthPace, level) {
    const toneClass = level === 'bad' ? ' is-bad' : level === 'warn' ? ' is-warn' : '';
    const fillPercent = planned > 0 ? Math.min(100, (spent / planned) * 100) : 0;
    const pacePercent = monthPace * 100;
    return (
      `<span class="meter${toneClass}">` +
      `<i style="width:${fillPercent}%"></i>` +
      `<u style="left:${pacePercent}%"></u>` +
      `</span>`
    );
  }

  function renderMoisView() {
    const now = new Date();
    const cycle = getCycleInfo(now);
    const todayNum = cycle.dayNum;
    const monthPace = cycle.pace;
    const daysLeft = Math.max(1, cycle.totalDays - todayNum + 1);

    if (!state.month) {
      state.month = yearMonth(now);
      saveState();
    }

    const envelopes = getDailyEnvelopes();
    const colorMap = getEnvelopeColorMap();
    const plannedDaily = sumAmounts(envelopes);
    const overdraft = getOverdraft();
    const netPlannedDaily = round2(plannedDaily - overdraft);
    const spentDaily = envelopes.reduce((acc, x) => acc + (Number(x.real) || 0), 0);
    const remainingDaily = round2(netPlannedDaily - spentDaily);

    if (
      !cycle.isCustom &&
      state.month !== yearMonth(now) &&
      spentDaily === 0 &&
      overdraft === 0 &&
      (!state.history || !state.history.length)
    ) {
      state.month = yearMonth(now);
      saveState();
    }

    const showMonthBanner = !cycle.isCustom && state.month !== yearMonth(now) && !monthBannerDismissed;
    $('monthBanner').hidden = !showMonthBanner;
    if (showMonthBanner) {
      const monthName = now.toLocaleDateString('fr-FR', { month: 'long' });
      $('monthTitle').textContent = `Nouveau mois (${monthName})`;
    }

    const globalStatus = getPaceStatus(spentDaily, netPlannedDaily, monthPace);
    if ($('heroCard')) {
      $('heroCard').setAttribute('data-status', globalStatus.level);
    }

    if (cycle.isCustom) {
      const startShort = formatShortDate(cycle.startIso + 'T12:00:00');
      $('leftLab').textContent =
        globalStatus.level === 'bad'
          ? `Dépassé · depuis le ${startShort}`
          : `Reste à dépenser · depuis le ${startShort}`;
    } else {
      $('leftLab').textContent =
        globalStatus.level === 'bad' ? 'Budget dépassé de' : 'Reste à dépenser';
    }
    $('leftBig').textContent = formatEur(Math.abs(remainingDaily));
    $('leftBig').className = 'big' + (globalStatus.level === 'bad' ? ' bad' : '');
    $('dayPill').textContent = `J${todayNum} / ${cycle.totalDays}`;
    if ($('startCycleBtn')) {
      $('startCycleBtn').classList.toggle('is-due', cycle.isCustom && cycle.dayNum > cycle.totalDays);
    }

    // Barre de rythme (dépensé vs avancement du mois)
    $('allMeter').className =
      'meter' +
      (globalStatus.level === 'bad' ? ' is-bad' : globalStatus.level === 'warn' ? ' is-warn' : '');
    const meterPct =
      remainingDaily < -0.004 || (overdraft > 0 && netPlannedDaily <= 0)
        ? 100
        : netPlannedDaily > 0
        ? Math.min(100, (spentDaily / netPlannedDaily) * 100)
        : 0;
    $('allMeter').firstElementChild.style.width = meterPct + '%';
    $('allMeter').lastElementChild.style.left = monthPace * 100 + '%';

    // Anneau Apple Activity : % de budget disponible restant
    const remPct =
      netPlannedDaily > 0
        ? Math.max(0, Math.min(100, Math.round((remainingDaily / netPlannedDaily) * 100)))
        : 0;
    if ($('financeRing')) {
      const ringFill = globalStatus.level === 'bad' ? 100 : remPct;
      $('financeRing').style.strokeDashoffset = (RING_CIRC * (1 - ringFill / 100)).toFixed(2);
      $('financeRing').setAttribute(
        'class',
        'ring-fg' +
          (netPlannedDaily <= 0 && remainingDaily >= 0 ? ' is-empty' : '') +
          (globalStatus.level === 'bad' ? ' is-bad' : globalStatus.level === 'warn' ? ' is-warn' : '')
      );
    }
    if ($('ringPct')) {
      $('ringPct').textContent = globalStatus.level === 'bad' ? '!' : `${remPct}%`;
    }

    // 3 métriques dans la Wallet Card
    if ($('heroSpent')) {
      $('heroSpent').textContent = `${formatEur(spentDaily)} / ${formatEur(Math.max(0, netPlannedDaily))}`;
    }
    if ($('heroDaily')) {
      const dailyBudget = remainingDaily > 0 ? remainingDaily / daysLeft : 0;
      $('heroDaily').textContent = `${formatEur(dailyBudget)}/j`;
    }

    if (!envelopes.length) {
      $('allLine').hidden = false;
      $('allLine').textContent = 'Ajoute un poste dans l’onglet Budget pour commencer.';
    } else if (netPlannedDaily <= 0 && remainingDaily < -0.004) {
      $('allLine').hidden = false;
      $('allLine').textContent = `Découvert (${formatEur(overdraft)}) supérieur au budget (${formatEur(plannedDaily)})`;
    } else {
      $('allLine').hidden = true;
    }

    // Découvert
    const overdraftWrap = $('overdraftWrap');
    const toggleBtn = $('overdraftToggle');
    if (toggleBtn) {
      toggleBtn.disabled = !envelopes.length;
      toggleBtn.classList.toggle('is-active', overdraft > 0);
      toggleBtn.setAttribute('aria-expanded', String(overdraftOpen));
      $('overdraftLab').textContent = overdraft > 0 ? 'Découvert' : 'Découvert';
      $('overdraftVal').textContent = overdraft > 0 ? `−${formatEur(overdraft)}` : '0 €';
    }
    if (overdraftWrap) {
      overdraftWrap.hidden = !envelopes.length || !overdraftOpen;
      if ($('overdraftEdit')) $('overdraftEdit').hidden = !overdraftOpen;
      if ($('overdraftZeroBtn')) $('overdraftZeroBtn').hidden = !(overdraft > 0);
    }

    const hasEnvelopes = envelopes.length > 0;
    $('addCard').hidden = !hasEnvelopes;
    if ($('linesLabel')) $('linesLabel').hidden = !hasEnvelopes;
    $('lines').hidden = !hasEnvelopes;

    // Boutons d'ajout 1-tap enrichis (avec reste par poste)
    $('addChips').innerHTML = envelopes
      .map((env) => {
        const rem = round2((Number(env.amount) || 0) - (Number(env.real) || 0));
        const dotColor = colorMap[String(env.id)] || 'var(--on)';
        const remTxt = rem >= -0.004 ? `Reste ${formatEur(Math.max(0, rem))}` : `Dépassé ${formatEur(-rem)}`;
        return (
          `<button type="button" class="chip" data-add="${env.id}">` +
          `<span class="chip-top"><i class="chip-dot" style="background:${dotColor}"></i><span class="chip-name">${escapeHtml(env.name)}</span></span>` +
          `<span class="chip-rem${rem < -0.004 ? ' is-bad' : ''}">${remTxt}</span>` +
          `</button>`
        );
      })
      .join('');

    $('undoRow').hidden = !lastAction;
    if (lastAction) {
      $('undoText').textContent = `${formatEur(lastAction.amount)} → ${lastAction.name}`;
    }

    // Jauges par poste
    $('lines').innerHTML = envelopes
      .map((env) => {
        const spent = Number(env.real) || 0;
        const planned = Number(env.amount) || 0;
        const status = getPaceStatus(spent, planned, monthPace);
        const isOpen = String(openEnvelopeId) === String(env.id);
        const dotColor = colorMap[String(env.id)] || 'var(--on)';

        const rem = round2(planned - spent);
        const remHtml =
          rem >= -0.004
            ? `<b>Reste ${formatEur(Math.max(0, rem))}</b>`
            : `<b class="bad">Dépassé de ${formatEur(-rem)}</b>`;
        const footSub =
          status.level === 'warn'
            ? `Rythme rapide · ${formatEur(spent)} / ${formatEur(planned)}`
            : `${formatEur(spent)} / ${formatEur(planned)}`;

        return (
          `<button type="button" class="line" data-line="${env.id}" aria-expanded="${isOpen}">` +
          `<span class="line-top">` +
          `<span class="line-name"><i class="line-dot" style="background:${dotColor}"></i>${escapeHtml(env.name)}</span>` +
          `<span class="line-amt">${remHtml}</span>` +
          `</span>` +
          buildMeterHtml(spent, planned, monthPace, status.level) +
          `<span class="line-foot">` +
          `<span class="line-sub${
            status.level === 'bad' ? ' bad' : status.level === 'warn' ? ' warn' : ''
          }">${footSub}</span>` +
          `<span class="line-hint">${isOpen ? 'Fermer' : 'Ajuster'}</span>` +
          `</span>` +
          `</button>` +
          (isOpen
            ? `<form class="line-edit" data-line-form="${env.id}">` +
              `<label for="lineIn">Total dépensé pour « ${escapeHtml(env.name)} »</label>` +
              `<span class="amt"><input type="text" inputmode="decimal" autocomplete="off" id="lineIn" value="${formatInputAmount(
                spent
              )}"><span>€</span></span>` +
              `<button type="submit" class="btn">OK</button>` +
              `<button type="button" class="ghost-btn" data-line-zero="${env.id}">0 €</button>` +
              `</form>`
            : '')
        );
      })
      .join('');

    // Historique (toujours visible dans son onglet)
    const history = Array.isArray(state.history) ? state.history : [];
    const hasActivity = history.length > 0 || spentDaily > 0 || overdraft > 0;
    $('monthLogCard').hidden = false;
    $('logCount').textContent = history.length
      ? `${history.length} opération${history.length > 1 ? 's' : ''}`
      : '0 opération';
    if ($('newMonthBtn')) $('newMonthBtn').hidden = !hasActivity;

    const distinctPosts = [];
    history.forEach((h) => {
      if (h.postName && !distinctPosts.includes(h.postName)) distinctPosts.push(h.postName);
    });
    if (logFilter !== 'all' && !distinctPosts.includes(logFilter)) logFilter = 'all';

    if ($('logFilters')) {
      const showFilters = distinctPosts.length > 1;
      $('logFilters').hidden = !showFilters;
      if (showFilters) {
        $('logFilters').innerHTML =
          `<button type="button" class="log-chip" data-logfilter="all" aria-pressed="${logFilter === 'all'}">Tous</button>` +
          distinctPosts
            .map(
              (name) =>
                `<button type="button" class="log-chip" data-logfilter="${escapeHtml(name)}" aria-pressed="${logFilter === name}">${escapeHtml(name)}</button>`
            )
            .join('');
      }
    }

    const filteredHistory =
      logFilter === 'all' ? history : history.filter((h) => h.postName === logFilter);

    if ($('logFilterSub')) {
      if (logFilter !== 'all' && filteredHistory.length > 0) {
        const subTotal = round2(filteredHistory.reduce((a, h) => a + (Number(h.amount) || 0), 0));
        $('logFilterSub').hidden = false;
        $('logFilterSub').textContent = `${filteredHistory.length} opération${
          filteredHistory.length > 1 ? 's' : ''
        } · Total : ${formatEur(subTotal)}`;
      } else {
        $('logFilterSub').hidden = true;
      }
    }

    let lastDayGroup = '';
    $('monthLogList').innerHTML =
      filteredHistory.length > 0
        ? filteredHistory
            .slice()
            .reverse()
            .map((entry) => {
              const dayLabel = formatFriendlyDay(entry.date);
              const dayHeader =
                dayLabel && dayLabel !== lastDayGroup
                  ? `<div class="log-day-head">${escapeHtml(dayLabel)}</div>`
                  : '';
              lastDayGroup = dayLabel;
              const noteHtml = entry.note ? ` <span>· ${escapeHtml(entry.note)}</span>` : '';
              const isPos = !!(entry.isPatrimoineTransfer || entry.isFixedSavingsTransfer);
              const amtPrefix = isPos ? '+' : '−';
              const amtClass = isPos ? 'log-amt pos' : 'log-amt';
              const dotColor = colorMap[String(entry.expenseId)] || colorMap[entry.postName] || 'var(--on)';
              return (
                dayHeader +
                `<div class="log-item">` +
                `<div class="log-info">` +
                `<i class="log-dot" style="background:${dotColor}"></i>` +
                `<div class="log-txt">` +
                `<div class="log-title">${escapeHtml(entry.postName)}${noteHtml}</div>` +
                `</div>` +
                `</div>` +
                `<div class="log-right">` +
                `<span class="${amtClass}">${amtPrefix}${formatEur(entry.amount)}</span>` +
                `<button type="button" class="del-btn" data-del-log="${entry.id}" aria-label="Supprimer">×</button>` +
                `</div>` +
                `</div>`
              );
            })
            .join('')
        : '<p class="empty-log-msg">Aucune dépense enregistrée pour cette période.</p>';
  }

  // ==========================================================================
  // 7. ONGLET 2 : « BUDGET »
  // ==========================================================================

  function buildSimpleRowHtml(listName, item) {
    const rowKey = listName + '|' + item.id;
    return (
      `<div class="erow">` +
      `<input class="name" type="text" autocomplete="off" value="${escapeHtml(
        item.name
      )}" data-edit="${rowKey}|name" aria-label="Nom">` +
      `<span class="amt"><input type="text" inputmode="decimal" autocomplete="off" value="${formatInputAmount(
        item.amount
      )}" data-edit="${rowKey}|amount" aria-label="Montant"><span>€</span></span>` +
      `<button type="button" class="del-btn" data-del="${rowKey}" aria-label="Supprimer ${escapeHtml(
        item.name
      )}">×</button>` +
      `</div>`
    );
  }

  function buildFixedRowHtml(item) {
    const rowKey = 'expenses|' + item.id;
    const groupKey = getFixedGroup(item);
    const optionsHtml = FIXED_GROUPS.map(
      (g) =>
        `<option value="${g.key}"${g.key === groupKey ? ' selected' : ''}>${escapeHtml(
          g.label
        )}</option>`
    ).join('');
    return (
      `<div class="erow">` +
      `<input class="name" type="text" autocomplete="off" value="${escapeHtml(
        item.name
      )}" data-edit="${rowKey}|name" aria-label="Nom">` +
      `<span class="amt"><input type="text" inputmode="decimal" autocomplete="off" value="${formatInputAmount(
        item.amount
      )}" data-edit="${rowKey}|amount" aria-label="Montant"><span>€</span></span>` +
      `<label class="group-pick" title="Changer de section">` +
      `<svg class="ic" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h11M11 4l4 3-4 3M20 17H9M13 14l-4 3 4 3"/></svg>` +
      `<select data-edit-group="${rowKey}" aria-label="Section pour ${escapeHtml(item.name)}">` +
      optionsHtml +
      `</select>` +
      `</label>` +
      `<button type="button" class="del-btn" data-del="${rowKey}" aria-label="Supprimer ${escapeHtml(
        item.name
      )}">×</button>` +
      `</div>`
    );
  }

  function renderFixGroupChips() {
    const host = $('fixGroupChips');
    if (!host) return;
    host.innerHTML = FIXED_GROUPS.map(
      (g) =>
        `<button type="button" class="fix-chip" data-fix-pick="${g.key}" aria-pressed="${
          g.key === selectedFixGroup
        }"><i></i>${escapeHtml(g.label)}</button>`
    ).join('');
  }

  function renderBudgetLists() {
    const dailyList = getDailyEnvelopes();
    const fixedList = getFixedExpenses();
    const savingsList = getSavingsExpenses();

    $('dailyExpensesList').innerHTML =
      dailyList.map((x) => buildSimpleRowHtml('expenses', x)).join('') ||
      '<p class="hint">Aucun poste quotidien.</p>';

    if (!fixedList.length) {
      $('fixedExpensesList').innerHTML = '<p class="hint">Aucune charge fixe.</p>';
    } else {
      const grouped = Object.fromEntries(FIXED_GROUP_KEYS.map((k) => [k, []]));
      fixedList.forEach((item) => {
        grouped[getFixedGroup(item)].push(item);
      });
      $('fixedExpensesList').innerHTML = FIXED_GROUPS.filter((g) => grouped[g.key].length > 0)
        .map((g) => {
          const items = grouped[g.key];
          const subtotal = sumAmounts(items);
          const isCollapsed = collapsedFixedGroups.has(g.key);
          return (
            `<div class="fix-group${isCollapsed ? ' is-collapsed' : ''}" data-group="${g.key}">` +
            `<button type="button" class="fix-group-head" data-fix-toggle="${g.key}" aria-expanded="${!isCollapsed}">` +
            `<span class="fix-group-left">` +
            `<span class="fix-group-ic"><svg class="ic" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">${g.icon}</svg></span>` +
            `<span class="fix-group-title">${escapeHtml(g.label)}</span>` +
            `<span class="fix-group-count">${items.length}</span>` +
            `</span>` +
            `<span class="fix-group-right">` +
            `<span class="fix-group-total" data-fix-group-total="${g.key}">${formatEur(subtotal)}</span>` +
            `<svg class="ic fix-group-chev" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>` +
            `</span>` +
            `</button>` +
            `<div class="fix-group-body">` +
            items.map(buildFixedRowHtml).join('') +
            `</div>` +
            `</div>`
          );
        })
        .join('');
    }

    renderFixGroupChips();

    if ($('savingsExpensesList')) {
      $('savingsExpensesList').innerHTML =
        savingsList.map((x) => buildSimpleRowHtml('expenses', x)).join('') ||
        '<p class="hint">Aucune épargne mensuelle.</p>';
    }

    $('incomes').innerHTML =
      state.incomes.map((x) => buildSimpleRowHtml('incomes', x)).join('') ||
      '<p class="hint">Aucun revenu.</p>';

    renderDerivedNumbers();
  }

  function renderDerivedNumbers() {
    const totalIncome = sumAmounts(state.incomes);
    const dailyEnvelopes = getDailyEnvelopes();
    const fixedExpenses = getFixedExpenses();
    const savingsExpenses = getSavingsExpenses();

    const totalDailyPlanned = sumAmounts(dailyEnvelopes);
    const totalFixedPlanned = sumAmounts(fixedExpenses);
    const fixedSavings = sumAmounts(savingsExpenses);
    const totalOutPlanned = round2(totalDailyPlanned + totalFixedPlanned + fixedSavings);
    const budgetBalance = round2(totalIncome - totalOutPlanned);

    $('b-in').textContent = formatEur(totalIncome);
    $('b-out').textContent = formatEur(totalOutPlanned);

    if (Math.abs(budgetBalance) < 0.005) {
      $('b-bal').textContent = formatEur(0);
      $('b-bal').className = 'pos';
      if ($('b-balHint')) $('b-balHint').textContent = 'Budget équilibré à 0 € ✓';
    } else if (budgetBalance > 0) {
      $('b-bal').textContent = '+' + formatEur(budgetBalance);
      $('b-bal').className = 'warn';
      if ($('b-balHint')) $('b-balHint').textContent = 'À allouer pour atteindre l’équilibre à 0 €';
    } else {
      $('b-bal').textContent = formatEur(budgetBalance);
      $('b-bal').className = 'bad';
      if ($('b-balHint')) $('b-balHint').textContent = 'Budget dépassé par rapport aux revenus';
    }

    // Barre proportionnelle à l'échelle réelle (max entrées / sorties)
    if ($('budgetBar') && $('budgetLegend')) {
      const denom = Math.max(totalIncome, totalOutPlanned);
      const hasBudgetData = denom > 0;
      $('budgetBar').hidden = !hasBudgetData;
      $('budgetLegend').hidden = !hasBudgetData;
      if (hasBudgetData) {
        const pFix = Math.round((totalFixedPlanned / denom) * 100);
        const pSav = Math.round((fixedSavings / denom) * 100);
        const pVar = Math.round((totalDailyPlanned / denom) * 100);
        if ($('barFix')) $('barFix').style.width = (totalFixedPlanned / denom) * 100 + '%';
        if ($('barSav')) $('barSav').style.width = (fixedSavings / denom) * 100 + '%';
        if ($('barVar')) $('barVar').style.width = (totalDailyPlanned / denom) * 100 + '%';
        const parts = [];
        if (totalFixedPlanned > 0) parts.push(`<span><i class="bdot bseg-fix"></i>Fixes ${pFix} %</span>`);
        if (fixedSavings > 0) parts.push(`<span><i class="bdot bseg-sav"></i>Épargne ${pSav} %</span>`);
        if (totalDailyPlanned > 0) parts.push(`<span><i class="bdot bseg-var"></i>Quotidien ${pVar} %</span>`);
        if (budgetBalance > 0.005) {
          const pFree = Math.max(1, Math.round((budgetBalance / denom) * 100));
          parts.push(`<span><i class="bdot bseg-free"></i>Libre ${pFree} %</span>`);
        }
        $('budgetLegend').innerHTML = parts.join('');
      }
    }

    $('varTotal').textContent = formatEur(totalDailyPlanned);
    $('fixTotal').textContent = formatEur(totalFixedPlanned);
    if ($('savTotal')) $('savTotal').textContent = formatEur(fixedSavings);
    $('incTotal').textContent = formatEur(totalIncome);

    const groupTotals = Object.fromEntries(FIXED_GROUP_KEYS.map((k) => [k, 0]));
    fixedExpenses.forEach((item) => {
      const key = getFixedGroup(item);
      groupTotals[key] = round2((groupTotals[key] || 0) + (Number(item.amount) || 0));
    });
    document.querySelectorAll('[data-fix-group-total]').forEach((el) => {
      const key = el.dataset.fixGroupTotal;
      if (key in groupTotals) el.textContent = formatEur(groupTotals[key]);
    });

    // Archives
    const archives = Array.isArray(state.archives) ? state.archives : [];
    if ($('archivesCard')) {
      $('archivesCard').hidden = archives.length === 0;
      if ($('archivesCount')) {
        $('archivesCount').textContent = `${archives.length} période${archives.length > 1 ? 's' : ''}`;
      }
      if ($('clearArchivesBtn')) {
        $('clearArchivesBtn').hidden = archives.length < 2;
      }
      if ($('archivesList')) {
        $('archivesList').innerHTML = archives
          .slice()
          .reverse()
          .map((a, revIdx) => {
            const origIdx = archives.length - 1 - revIdx;
            const archOverdraft = Math.max(0, round2(Number(a.overdraft) || 0));
            const diff = round2((Number(a.planned) || 0) - archOverdraft - (Number(a.spent) || 0));
            const diffTxt =
              diff >= 0
                ? `<span class="pos">Reste ${formatEur(diff)}</span>`
                : `<span class="bad">Dépassé de ${formatEur(-diff)}</span>`;
            const odTxt = archOverdraft > 0 ? ` · Découvert : ${formatEur(archOverdraft)}` : '';
            const archTitle = a.label || formatMonthLabel(a.month);
            return (
              `<div class="arch-item">` +
              `<div class="arch-body">` +
              `<div class="arch-top"><b>${escapeHtml(archTitle)}</b>${diffTxt}</div>` +
              `<div class="arch-sub">Dépensé : ${formatEur(a.spent)} / ${formatEur(a.planned)}${odTxt}</div>` +
              `</div>` +
              `<button type="button" class="del-btn" data-del-arch="${origIdx}" aria-label="Supprimer ${escapeHtml(archTitle)}">×</button>` +
              `</div>`
            );
          })
          .join('');
      }
    }

    renderBackupHint();
    if (currentTab === 'mois' || currentTab === 'historique') renderMoisView();
  }

  function syncClearAmtBtn() {
    if ($('clearAmtBtn') && $('addAmt')) {
      $('clearAmtBtn').hidden = !$('addAmt').value.trim();
    }
    if ($('addCard') && $('addAmt')) {
      $('addCard').classList.toggle('has-amount', parseAmount($('addAmt').value) > 0);
    }
  }

  // ==========================================================================
  // 8. NAVIGATION, ACTIONS & ÉVÉNEMENTS
  // ==========================================================================

  function setMenuOpen(open) {
    const m = $('appMenu');
    const b = $('menuBtn');
    if (m) m.hidden = !open;
    if (b) b.setAttribute('aria-expanded', String(!!open));
  }

  function goToTab(tabName) {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    setMenuOpen(false);
    currentTab = TABS.includes(tabName) ? tabName : 'mois';
    try {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', '#' + currentTab);
      }
    } catch (e) {}
    TABS.forEach((t) => {
      $('view-' + t).hidden = t !== currentTab;
    });
    document.querySelectorAll('.tab, .menu-item').forEach((btn) => {
      if (btn.dataset.tab === currentTab) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
    $('screenTitle').textContent = TAB_TITLES[currentTab];
    if (currentTab === 'budget') renderBudgetLists();
    else renderDerivedNumbers();
    window.scrollTo(0, 0);
    syncHeaderScroll();
  }

  function addDailyExpense(envelopeId) {
    const envelope = findItem('expenses', envelopeId);
    const amount = round2(parseAmount($('addAmt').value));
    const note = ($('addNote').value || '').trim();

    if (!envelope) return;
    if (!(amount > 0)) {
      $('addHint').hidden = false;
      $('addHint').textContent = 'Tape d’abord le montant ci-dessus.';
      $('addAmt').focus();
      return;
    }

    envelope.real = round2((Number(envelope.real) || 0) + amount);

    if (!Array.isArray(state.history)) state.history = [];
    const logEntry = {
      id: nextId(),
      expenseId: envelope.id,
      postName: envelope.name,
      amount: amount,
      note: note,
      date: new Date().toISOString()
    };
    state.history.push(logEntry);

    lastAction = {
      logId: logEntry.id,
      expenseId: envelope.id,
      amount: amount,
      name: envelope.name
    };

    $('addAmt').value = '';
    $('addNote').value = '';
    syncClearAmtBtn();
    $('addAmt').blur();
    $('addNote').blur();
    $('addHint').hidden = true;

    saveState();
    renderDerivedNumbers();
    showToast(`${formatEur(amount)} ajouté dans ${envelope.name}`);
  }

  function deleteHistoryEntry(logId, allowUndo) {
    if (!Array.isArray(state.history)) return;
    const idx = state.history.findIndex((h) => String(h.id) === String(logId));
    if (idx < 0) return;
    const entry = state.history[idx];

    if (entry.isPatrimoineTransfer) {
      state.patrimoine = Math.max(
        0,
        round2((Number(state.patrimoine) || 0) - (Number(entry.amount) || 0))
      );
      if (Array.isArray(entry.snapshots)) {
        entry.snapshots.forEach((s) => {
          const env = findItem('expenses', s.id);
          if (env) {
            env.real = Math.max(0, round2((Number(env.real) || 0) - (Number(s.added) || 0)));
          }
        });
      }
    } else if (entry.isFixedSavingsTransfer) {
      state.patrimoine = Math.max(
        0,
        round2((Number(state.patrimoine) || 0) - (Number(entry.amount) || 0))
      );
      if (entry.month && state.savingsAddedMonth === entry.month) {
        state.savingsAddedMonth = '';
      }
    } else {
      const envelope = findItem('expenses', entry.expenseId);
      if (envelope) {
        envelope.real = Math.max(0, round2((Number(envelope.real) || 0) - (Number(entry.amount) || 0)));
      }
    }

    state.history.splice(idx, 1);
    if (lastAction && String(lastAction.logId) === String(logId)) {
      lastAction = null;
    }

    saveState();
    renderDerivedNumbers();

    if (allowUndo && !entry.isPatrimoineTransfer && !entry.isFixedSavingsTransfer) {
      lastDeletedLog = { entry: clone(entry), index: idx };
      showToast('Opération supprimée', {
        label: 'Annuler',
        onClick: () => {
          if (!lastDeletedLog) return;
          const restored = lastDeletedLog.entry;
          const env = findItem('expenses', restored.expenseId);
          if (env) {
            env.real = round2((Number(env.real) || 0) + (Number(restored.amount) || 0));
          }
          state.history.splice(Math.min(lastDeletedLog.index, state.history.length), 0, restored);
          lastDeletedLog = null;
          saveState();
          renderDerivedNumbers();
          showToast('Opération restaurée');
        }
      });
    }
  }

  function resetMonthCounters(options) {
    const startNewCycle = !!(options && options.startNewCycle);
    const envelopes = getDailyEnvelopes();
    const plannedDaily = sumAmounts(envelopes);
    const overdraft = getOverdraft();
    const spentDaily = envelopes.reduce((a, x) => a + (Number(x.real) || 0), 0);
    const hasHistory = Array.isArray(state.history) && state.history.length > 0;
    const prevMonth = state.month || yearMonth(new Date());
    const prevCycleStart = parseLocalIso(state.cycleStart) ? state.cycleStart : '';
    const todayStr = todayIso();

    if (spentDaily > 0 || overdraft > 0 || hasHistory) {
      if (!Array.isArray(state.archives)) state.archives = [];
      const cycleKey = prevCycleStart || prevMonth;
      const archEntry = {
        month: prevMonth,
        cycleKey: cycleKey,
        planned: round2(plannedDaily),
        overdraft: round2(overdraft),
        spent: round2(spentDaily),
        patrimoine: round2(Number(state.patrimoine) || 0)
      };
      if (prevCycleStart) {
        archEntry.label = formatCycleArchiveLabel(prevCycleStart, todayStr);
      }
      const idx = state.archives.findIndex((a) =>
        a.cycleKey ? a.cycleKey === cycleKey : !prevCycleStart && a.month === prevMonth
      );
      if (idx >= 0) state.archives[idx] = archEntry;
      else state.archives.push(archEntry);
      if (state.archives.length > 24) state.archives.splice(0, state.archives.length - 24);
    }

    state.expenses.forEach((x) => {
      x.real = 0;
    });
    state.overdraft = 0;
    state.history = [];
    state.month = yearMonth(new Date());
    if (startNewCycle) {
      state.cycleStart = todayStr;
      monthBannerDismissed = true;
    }
    lastAction = null;
    openEnvelopeId = null;
    overdraftOpen = false;
    logFilter = 'all';
    saveState();
    renderDerivedNumbers();
    showToast(
      startNewCycle
        ? 'Salaire reçu · nouveau cycle (J1)'
        : 'Période archivée · compteurs à zéro'
    );
  }

  async function startSalaryCycle() {
    const envelopes = getDailyEnvelopes();
    const spentDaily = envelopes.reduce((a, x) => a + (Number(x.real) || 0), 0);
    const overdraft = getOverdraft();
    const hasHistory = Array.isArray(state.history) && state.history.length > 0;
    const hasActivity = spentDaily > 0 || overdraft > 0 || hasHistory;
    const todayStr = todayIso();

    if (hasActivity) {
      const ok = await askConfirm({
        title: 'Démarrer un nouveau cycle ?',
        message: 'La période en cours sera archivée et tes compteurs repartiront à zéro à partir d’aujourd’hui (J1).',
        confirmLabel: 'Démarrer le cycle (J1)'
      });
      if (ok) resetMonthCounters({ startNewCycle: true });
      return;
    }

    if (state.cycleStart === todayStr) {
      showToast('Le cycle a déjà démarré aujourd’hui (J1)');
      return;
    }

    const ok = await askConfirm({
      title: 'Salaire reçu ?',
      message: 'Démarrer ton cycle budgétaire mensuel à partir d’aujourd’hui (J1).',
      confirmLabel: 'Démarrer (J1)'
    });
    if (!ok) return;
    state.cycleStart = todayStr;
    state.month = yearMonth(new Date());
    monthBannerDismissed = true;
    saveState();
    renderDerivedNumbers();
    showToast('Nouveau cycle démarré (J1)');
  }

  async function deliverFile(content, filename, mimeType) {
    try {
      const file = new File([content], filename, { type: mimeType });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        showToast('Sauvegarde exportée');
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }

    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Sauvegarde exportée');
  }

  function importJSON(file) {
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        if (!parsed || !Array.isArray(parsed.incomes) || !Array.isArray(parsed.expenses)) {
          throw new Error('Invalid format');
        }
        const ok = await askConfirm({
          title: 'Importer cette sauvegarde ?',
          message: 'Tes données actuelles seront remplacées par le contenu de ce fichier JSON.',
          confirmLabel: 'Remplacer mes données'
        });
        if (!ok) return;

        const importedTheme = parsed.theme;
        const cleanData = Object.assign({}, parsed);
        delete cleanData.theme;

        state = Object.assign(clone(DEFAULT_STATE), cleanData);
        state.patrimoine = Math.max(0, round2(Number(state.patrimoine) || 0));
        state.patrimoineGoal = Math.max(0, round2(Number(state.patrimoineGoal) || 0));
        state.overdraft = Math.max(0, round2(Number(state.overdraft) || 0));
        state.cycleStart = parseLocalIso(state.cycleStart) ? state.cycleStart : '';
        if (!Array.isArray(state.history)) state.history = [];
        if (!Array.isArray(state.archives)) state.archives = [];
        if (typeof state.savingsAddedMonth !== 'string') state.savingsAddedMonth = '';
        if (typeof state.lastExport !== 'string') state.lastExport = '';
        ensureFixedGroups(state.expenses);
        lastAction = null;
        openEnvelopeId = null;
        overdraftOpen = false;
        logFilter = 'all';
        monthBannerDismissed = false;

        if (importedTheme === 'light' || importedTheme === 'dark' || importedTheme === 'auto') {
          setTheme(importedTheme);
        }
        saveState();
        renderBudgetLists();
        showToast('Sauvegarde importée');
      } catch (err) {
        showToast('Fichier JSON non reconnu');
      }
    };
    reader.readAsText(file);
  }

  // --- Clics ---
  document.addEventListener('click', async (event) => {
    if (event.target && event.target.id === 'menuBackdrop') {
      setMenuOpen(false);
      return;
    }
    if (event.target && event.target.id === 'confirmScrim') {
      resolveConfirm(false);
      return;
    }
    const btn = event.target.closest('button');
    if (!btn) return;

    if (btn.id === 'confirmOkBtn') {
      resolveConfirm(true);
      return;
    }
    if (btn.id === 'confirmCancelBtn') {
      resolveConfirm(false);
      return;
    }
    if (btn.id === 'toastActionBtn') {
      if (toastActionHandler) {
        const fn = toastActionHandler;
        toastActionHandler = null;
        fn();
      }
      return;
    }
    if (btn.id === 'menuBtn') {
      const m = $('appMenu');
      setMenuOpen(m ? m.hidden : false);
      return;
    }
    const data = btn.dataset;

    if (data.tab) {
      goToTab(data.tab);
    } else if (btn.id === 'clearAmtBtn') {
      $('addAmt').value = '';
      $('addHint').hidden = true;
      syncClearAmtBtn();
    } else if (data.qamt) {
      const cur = Math.max(0, round2(parseAmount($('addAmt').value)));
      const next = round2(cur + Number(data.qamt));
      $('addAmt').value = formatInputAmount(next);
      $('addHint').hidden = true;
      syncClearAmtBtn();
    } else if (data.add) {
      addDailyExpense(data.add);
    } else if (data.logfilter != null) {
      logFilter = data.logfilter;
      renderMoisView();
    } else if (btn.id === 'undoBtn') {
      if (lastAction && lastAction.logId) {
        const undoLogId = lastAction.logId;
        lastAction = null;
        deleteHistoryEntry(undoLogId, false);
      } else {
        lastAction = null;
        renderMoisView();
      }
      showToast('Opération annulée');
    } else if (data.delLog) {
      deleteHistoryEntry(data.delLog, true);
    } else if (data.delArch != null) {
      const idx = Number(data.delArch);
      if (Array.isArray(state.archives) && Number.isInteger(idx) && idx >= 0 && idx < state.archives.length) {
        const target = state.archives[idx];
        const title = target.label || formatMonthLabel(target.month);
        const ok = await askConfirm({
          title: 'Supprimer cette archive ?',
          message: `La période « ${title} » sera retirée définitivement.`,
          confirmLabel: 'Supprimer',
          danger: true
        });
        if (ok) {
          state.archives.splice(idx, 1);
          saveState();
          renderDerivedNumbers();
          showToast('Archive supprimée');
        }
      }
    } else if (btn.id === 'clearArchivesBtn') {
      if (Array.isArray(state.archives) && state.archives.length > 0) {
        const ok = await askConfirm({
          title: 'Effacer les archives ?',
          message: 'Toutes les périodes archivées seront définitivement supprimées.',
          confirmLabel: 'Tout effacer',
          danger: true
        });
        if (ok) {
          state.archives = [];
          saveState();
          renderDerivedNumbers();
          showToast('Archives effacées');
        }
      }
    } else if (data.line) {
      openEnvelopeId = String(openEnvelopeId) === data.line ? null : data.line;
      renderMoisView();
      if (openEnvelopeId && $('lineIn')) {
        $('lineIn').focus();
        $('lineIn').select();
      }
    } else if (data.lineZero) {
      const env = findItem('expenses', data.lineZero);
      if (env) {
        env.real = 0;
        if (Array.isArray(state.history)) {
          state.history = state.history.filter((h) => String(h.expenseId) !== String(env.id));
        }
        lastAction = null;
        openEnvelopeId = null;
        saveState();
        renderDerivedNumbers();
        showToast(`${env.name} remis à 0 €`);
      }
    } else if (btn.id === 'startCycleBtn') {
      startSalaryCycle();
    } else if (btn.id === 'overdraftToggle') {
      overdraftOpen = !overdraftOpen;
      renderMoisView();
      if (overdraftOpen && $('overdraftIn')) {
        const od = getOverdraft();
        $('overdraftIn').value = od > 0 ? formatInputAmount(od) : '';
        $('overdraftIn').focus();
      }
    } else if (btn.id === 'overdraftZeroBtn') {
      state.overdraft = 0;
      overdraftOpen = false;
      saveState();
      renderDerivedNumbers();
      showToast('Découvert remis à 0 €');
    } else if (btn.id === 'newMonthBtn') {
      const ok = await askConfirm({
        title: 'Archiver cette période ?',
        message: 'Les dépenses actuelles seront archivées et tous les compteurs repartiront à zéro.',
        confirmLabel: 'Archiver et remettre à zéro',
        danger: true
      });
      if (ok) resetMonthCounters();
    } else if (data.month === 'reset') {
      resetMonthCounters();
    } else if (data.month === 'keep') {
      state.month = yearMonth(new Date());
      monthBannerDismissed = true;
      saveState();
      renderMoisView();
    } else if (data.del) {
      const [listName, id] = data.del.split('|');
      const item = findItem(listName, id);
      if (item) {
        const ok = await askConfirm({
          title: `Supprimer « ${item.name} » ?`,
          message: 'Cette ligne sera retirée de ton budget mensuel.',
          confirmLabel: 'Supprimer',
          danger: true
        });
        if (ok) {
          state[listName] = state[listName].filter((y) => y !== item);
          if (String(openEnvelopeId) === String(item.id)) openEnvelopeId = null;
          if (logFilter === item.name) logFilter = 'all';
          saveState();
          renderBudgetLists();
          showToast(`${item.name} supprimé`);
        }
      }
    } else if (data.fixToggle) {
      const key = data.fixToggle;
      const box = btn.closest('.fix-group');
      if (collapsedFixedGroups.has(key)) {
        collapsedFixedGroups.delete(key);
        if (box) box.classList.remove('is-collapsed');
        btn.setAttribute('aria-expanded', 'true');
      } else {
        collapsedFixedGroups.add(key);
        if (box) box.classList.add('is-collapsed');
        btn.setAttribute('aria-expanded', 'false');
      }
    } else if (data.fixPick && FIXED_GROUP_KEYS.includes(data.fixPick)) {
      selectedFixGroup = data.fixPick;
      fixGroupManual = true;
      renderFixGroupChips();
    } else if (data.look) {
      setTheme(data.look);
    } else if (btn.id === 'exportJson' || btn.id === 'menuExportBtn') {
      setMenuOpen(false);
      const todayStr = todayIso();
      state.lastExport = todayStr;
      saveState();
      renderBackupHint();
      const payload = Object.assign({ theme: currentTheme }, state);
      deliverFile(
        JSON.stringify(payload, null, 2),
        `mon-plan-finance-${todayStr}.json`,
        'application/json'
      );
    } else if (btn.id === 'importBtn' || btn.id === 'menuImportBtn') {
      setMenuOpen(false);
      $('imp').click();
    } else if (btn.id === 'resetBtn') {
      setMenuOpen(false);
      const ok = await askConfirm({
        title: 'Réinitialiser l’app ?',
        message: 'Toutes tes dépenses, archives et lignes de budget reviendront aux valeurs de départ.',
        confirmLabel: 'Tout réinitialiser',
        danger: true
      });
      if (ok) {
        state = clone(DEFAULT_STATE);
        lastAction = null;
        openEnvelopeId = null;
        overdraftOpen = false;
        logFilter = 'all';
        saveState();
        renderBudgetLists();
        showToast('Application réinitialisée');
      }
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if ($('confirmSheet') && !$('confirmSheet').hidden) {
        resolveConfirm(false);
        return;
      }
      const m = $('appMenu');
      if (m && !m.hidden) setMenuOpen(false);
      let needMois = false;
      if (overdraftOpen) {
        overdraftOpen = false;
        needMois = true;
      }
      if (openEnvelopeId !== null) {
        openEnvelopeId = null;
        needMois = true;
      }
      if (needMois) renderMoisView();
    }
  });

  // --- Saisies en direct ---
  document.addEventListener('input', (event) => {
    const el = event.target;
    if (el.id === 'addAmt') {
      syncClearAmtBtn();
      if (parseAmount(el.value) > 0) $('addHint').hidden = true;
    } else if (el.dataset.edit) {
      const [listName, id, field] = el.dataset.edit.split('|');
      const item = findItem(listName, id);
      if (!item) return;
      item[field] = field === 'amount' ? Math.max(0, round2(parseAmount(el.value))) : el.value;
      saveState();
      renderDerivedNumbers();
    } else if (el.id === 'f-n' && !fixGroupManual) {
      const val = el.value.trim();
      if (val) {
        const guessed = inferFixedGroup(val);
        if (guessed !== selectedFixGroup) {
          selectedFixGroup = guessed;
          renderFixGroupChips();
        }
      }
    }
  });

  document.addEventListener('change', (event) => {
    const el = event.target;
    if (el.id === 'imp') {
      const file = el.files && el.files[0];
      el.value = '';
      if (file) importJSON(file);
    } else if (el.dataset && el.dataset.editGroup) {
      const [listName, id] = el.dataset.editGroup.split('|');
      const item = findItem(listName, id);
      const nextGroup = el.value;
      if (item && FIXED_GROUP_KEYS.includes(nextGroup)) {
        item.group = nextGroup;
        collapsedFixedGroups.delete(nextGroup);
        saveState();
        renderBudgetLists();
        showToast(`${item.name} → ${FIXED_GROUP_MAP[nextGroup].label}`);
      }
    }
  });

  document.addEventListener('focusout', (event) => {
    const el = event.target;
    if (el.dataset && el.dataset.edit && el.dataset.edit.endsWith('|amount')) {
      el.value = formatInputAmount(parseAmount(el.value));
    }
  });

  $('lines').addEventListener('submit', (event) => {
    const form = event.target.closest('form[data-line-form]');
    if (!form) return;
    event.preventDefault();
    const env = findItem('expenses', form.dataset.lineForm);
    const input = form.querySelector('#lineIn');
    if (env && input) {
      env.real = Math.max(0, round2(parseAmount(input.value)));
      input.blur();
      lastAction = null;
      openEnvelopeId = null;
      saveState();
      renderDerivedNumbers();
      showToast(`${env.name} mis à jour`);
    }
  });

  $('addForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const envelopes = getDailyEnvelopes();
    if (envelopes.length === 1) {
      addDailyExpense(envelopes[0].id);
    } else if (parseAmount($('addAmt').value) > 0) {
      $('addAmt').blur();
      $('addNote').blur();
    }
  });

  if ($('overdraftEdit')) {
    $('overdraftEdit').addEventListener('submit', (event) => {
      event.preventDefault();
      const val = round2(Math.abs(parseAmount($('overdraftIn').value)));
      state.overdraft = val;
      overdraftOpen = false;
      $('overdraftIn').blur();
      saveState();
      renderDerivedNumbers();
      showToast(val > 0 ? `Découvert de ${formatEur(val)} déduit` : 'Découvert remis à 0 €');
    });
  }

  $('varExpForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $('v-n').value.trim();
    const amount = Math.max(0, round2(parseAmount($('v-a').value)));
    if (!name) return;
    state.expenses.push({ id: nextId(), name, category: DAILY_CATEGORY, amount, real: 0 });
    $('v-n').value = '';
    $('v-a').value = '';
    $('v-n').blur();
    $('v-a').blur();
    saveState();
    renderBudgetLists();
    showToast(`${name} ajouté`);
  });

  $('fixExpForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $('f-n').value.trim();
    const amount = Math.max(0, round2(parseAmount($('f-a').value)));
    if (!name) return;
    const group = FIXED_GROUP_KEYS.includes(selectedFixGroup) ? selectedFixGroup : inferFixedGroup(name);
    state.expenses.push({ id: nextId(), name, category: FIXED_CATEGORY, group, amount });
    collapsedFixedGroups.delete(group);
    $('f-n').value = '';
    $('f-a').value = '';
    $('f-n').blur();
    $('f-a').blur();
    fixGroupManual = false;
    saveState();
    renderBudgetLists();
    showToast(`${name} · ${FIXED_GROUP_MAP[group].label}`);
  });

  if ($('savExpForm')) {
    $('savExpForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const name = $('s-n').value.trim();
      const amount = Math.max(0, round2(parseAmount($('s-a').value)));
      if (!name) return;
      state.expenses.push({ id: nextId(), name, category: SAVINGS_CATEGORY, amount });
      $('s-n').value = '';
      $('s-a').value = '';
      $('s-n').blur();
      $('s-a').blur();
      saveState();
      renderBudgetLists();
      showToast(`${name} ajouté en Épargne`);
    });
  }

  $('incForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $('i-n').value.trim();
    const amount = Math.max(0, round2(parseAmount($('i-a').value)));
    if (!name) return;
    state.incomes.push({ id: nextId(), name, amount });
    $('i-n').value = '';
    $('i-a').value = '';
    $('i-n').blur();
    $('i-a').blur();
    saveState();
    renderBudgetLists();
    showToast(`${name} ajouté`);
  });

  if ($('budgetFilterRail')) {
    $('budgetFilterRail').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-bfilter]');
      if (!btn) return;
      const filter = btn.dataset.bfilter || 'all';
      $('budgetFilterRail').querySelectorAll('[data-bfilter]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      document.querySelectorAll('#view-budget .budget-fold[data-bsec]').forEach((sec) => {
        const show = filter === 'all' || sec.dataset.bsec === filter;
        sec.hidden = !show;
        if (filter !== 'all' && show) sec.open = true;
      });
    });
  }

  // --- Démarrage ---
  renderHeaderDate();
  syncClearAmtBtn();
  const initialHashTab = (location.hash || '').replace('#', '');
  goToTab(TABS.includes(initialHashTab) ? initialHashTab : 'mois');

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      renderHeaderDate();
      renderDerivedNumbers();
    }
  });
})();
