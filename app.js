(() => {
  'use strict';

  const STORAGE_KEYS = {
    settings: 'sheets_pwa_settings_v1',
    demoData: 'sheets_pwa_demo_data_v1',
    theme: 'sheets_pwa_theme_v1'
  };

  const DEFAULT_HEADERS = ['Дата', 'Назва', 'Категорія', 'Сума', 'Статус', 'Примітка'];
  const DEFAULT_OPTIONS = {
    'Категорія': ['Дохід', 'Витрати', 'Логістика', 'Матеріали', 'Інше'],
    'Статус': ['Виконано', 'В роботі', 'Заплановано', 'Скасовано']
  };

  function getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function createInitialDemoRows() {
    return [
      { _row: 2, 'Дата': '2026-12-20', 'Назва': 'Закупка канцтоварів', 'Категорія': 'Витрати', 'Сума': 850, 'Статус': 'Виконано', 'Примітка': 'Папір А4 та ручки' },
      { _row: 3, 'Дата': '2026-12-21', 'Назва': 'Оплата від клієнта А', 'Категорія': 'Дохід', 'Сума': 4200, 'Статус': 'Виконано', 'Примітка': 'Рахунок №104' },
      { _row: 4, 'Дата': '2026-12-21', 'Назва': 'Доставка замовлення', 'Категорія': 'Логістика', 'Сума': 320, 'Статус': 'В роботі', 'Примітка': 'Нова Пошта ТТН' },
      { _row: 5, 'Дата': '2026-12-22', 'Назва': 'Обслуговування авто', 'Категорія': 'Витрати', 'Сума': 1500, 'Статус': 'Заплановано', 'Примітка': 'Плановий огляд' },
      { _row: 6, 'Дата': '2026-12-22', 'Назва': 'Консультація клієнта Б', 'Категорія': 'Дохід', 'Сума': 1800, 'Статус': 'Виконано', 'Примітка': 'Онлайн-зустріч' }
    ];
  }

  const state = {
    settings: loadSettings(),
    headers: [...DEFAULT_HEADERS],
    options: { ...DEFAULT_OPTIONS },
    sheetName: 'Дані',
    rows: [],
    filterValue: 'Усі',
    searchQuery: '',
    editingRow: null,
    loading: false,
    deferredInstallPrompt: null
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) || '{}');
      return {
        scriptUrl: String(saved.scriptUrl || '').trim(),
        sheetName: String(saved.sheetName || '').trim(),
        secretToken: String(saved.secretToken || '').trim()
      };
    } catch {
      return { scriptUrl: '', sheetName: '', secretToken: '' };
    }
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
  }

  function loadDemoRows() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.demoData);
      if (!raw) {
        const initial = createInitialDemoRows();
        saveDemoRows(initial);
        return initial;
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : createInitialDemoRows();
    } catch {
      return createInitialDemoRows();
    }
  }

  function saveDemoRows(rows) {
    localStorage.setItem(STORAGE_KEYS.demoData, JSON.stringify(rows));
  }

  function isConnectedMode() {
    return Boolean(state.settings.scriptUrl);
  }

  let toastTimer = null;
  function showToast(message, type = '') {
    const el = $('toast');
    el.textContent = message;
    el.className = 'toast visible' + (type ? ` ${type}` : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('visible');
    }, 2900);
  }

  function setStatus(kind, text) {
    const dot = $('statusDot');
    dot.className = 'status-dot' + (kind ? ` ${kind}` : '');
    $('statusText').textContent = text;
  }

  function setLoading(flag) {
    state.loading = flag;
    $('refreshBtn').classList.toggle('spinning', flag);
    $('addSubmitBtn').disabled = flag;
    $('saveEditBtn').disabled = flag;
    $('deleteRecordBtn').disabled = flag;
  }

  // Theme management
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#131c24' : '#0f766e');
    const icon = $('themeIcon');
    if (icon) {
      icon.innerHTML = theme === 'dark'
        ? '<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>'
        : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';
    }
  }

  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    const preferred = saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    applyTheme(preferred);
  }

  // Navigation
  function switchView(viewName) {
    document.querySelectorAll('.view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    $('fabAdd').classList.toggle('hidden', viewName !== 'records');
    if (viewName === 'add') {
      renderFormFields('addFormFields', null, 'add');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Field inference helpers
  function detectFieldKind(header) {
    const h = String(header || '').toLowerCase();
    if (Array.isArray(state.options[header]) && state.options[header].length > 0) return 'select';
    if (/(дата|date|день|термін)/.test(h)) return 'date';
    if (/(сума|ціна|вартість|кількість|к-сть|amount|price|qty|total|дохід|витрат)/.test(h)) return 'number';
    if (/(приміт|комент|опис|нотатк|note|desc)/.test(h)) return 'textarea';
    return 'text';
  }

  function findHeader(patterns) {
    return state.headers.find((h) => patterns.test(h.toLowerCase())) || null;
  }

  function formatNumber(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return String(val ?? '');
    return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(num);
  }

  function statusBadgeClass(val) {
    const v = String(val || '').toLowerCase();
    if (/(виконано|готово|оплачено|done|completed)/.test(v)) return 'badge status-done';
    if (/(робот|процес|progress|active)/.test(v)) return 'badge status-progress';
    if (/(заплан|очіку|planned|pending|new)/.test(v)) return 'badge status-planned';
    if (/(скасов|відмін|cancel)/.test(v)) return 'badge status-cancelled';
    return 'badge';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  // API communication with Google Apps Script
  async function apiGet() {
    const url = new URL(state.settings.scriptUrl);
    if (state.settings.sheetName) url.searchParams.set('sheet', state.settings.sheetName);
    if (state.settings.secretToken) url.searchParams.set('token', state.settings.secretToken);
    url.searchParams.set('_t', String(Date.now()));

    const res = await fetch(url.toString(), { method: 'GET' });
    if (!res.ok) throw new Error(`Помилка HTTP ${res.status}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Помилка читання таблиці');
    return data;
  }

  async function apiPost(payload) {
    const body = {
      ...payload,
      sheet: state.settings.sheetName || undefined,
      token: state.settings.secretToken || undefined
    };
    // text/plain запобігає CORS preflight у Google Apps Script
    const res = await fetch(state.settings.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`Помилка HTTP ${res.status}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Помилка збереження в таблицю');
    return data;
  }

  function applySheetPayload(data) {
    if (Array.isArray(data.headers) && data.headers.length > 0) {
      state.headers = data.headers;
    }
    state.options = data.options && typeof data.options === 'object' ? data.options : {};
    state.sheetName = data.sheetName || state.settings.sheetName || 'Дані';
    state.rows = Array.isArray(data.rows) ? data.rows : [];
    $('activeSheetBadge').textContent = `Аркуш: ${state.sheetName}`;
  }

  async function loadData(silent = false) {
    $('demoBanner').style.display = isConnectedMode() ? 'none' : 'flex';
    $('resetDemoRow').style.display = isConnectedMode() ? 'none' : 'flex';

    if (!isConnectedMode()) {
      state.headers = [...DEFAULT_HEADERS];
      state.options = { ...DEFAULT_OPTIONS };
      state.sheetName = 'Дані (Демо)';
      state.rows = loadDemoRows();
      $('activeSheetBadge').textContent = 'Демо-режим';
      setStatus('', 'Демо-режим (локально)');
      renderAll();
      return;
    }

    setLoading(true);
    try {
      const data = await apiGet();
      applySheetPayload(data);
      setStatus('connected', `Підключено • ${state.sheetName}`);
      renderAll();
      if (!silent) showToast('Дані оновлено', 'success');
    } catch (err) {
      console.error(err);
      setStatus('error', 'Помилка підключення');
      showToast(err.message || 'Не вдалося завантажити дані', 'error');
    } finally {
      setLoading(false);
    }
  }

  // Rendering
  function getFilterHeader() {
    return findHeader(/(категор|category|тип|type)/) || findHeader(/(статус|status)/);
  }

  function getFilteredRows() {
    const q = state.searchQuery.trim().toLowerCase();
    const filterHeader = getFilterHeader();

    return [...state.rows]
      .filter((row) => {
        if (filterHeader && state.filterValue !== 'Усі') {
          if (String(row[filterHeader] ?? '') !== state.filterValue) return false;
        }
        if (!q) return true;
        return state.headers.some((h) => String(row[h] ?? '').toLowerCase().includes(q));
      })
      .sort((a, b) => Number(b._row || 0) - Number(a._row || 0));
  }

  function renderFilterChips() {
    const container = $('filterChips');
    const filterHeader = getFilterHeader();
    if (!filterHeader) {
      container.innerHTML = '';
      return;
    }

    const fromOptions = Array.isArray(state.options[filterHeader]) ? state.options[filterHeader] : [];
    const fromRows = state.rows.map((r) => String(r[filterHeader] ?? '').trim()).filter(Boolean);
    const unique = ['Усі', ...new Set([...fromOptions, ...fromRows])];
    if (!unique.includes(state.filterValue)) state.filterValue = 'Усі';

    container.innerHTML = unique.map((item) => `
      <button type="button" class="chip${item === state.filterValue ? ' active' : ''}" data-filter="${escapeHtml(item)}">
        ${escapeHtml(item)}
      </button>
    `).join('');

    container.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filterValue = btn.dataset.filter;
        renderFilterChips();
        renderSummaryAndList();
      });
    });
  }

  function renderSummaryAndList() {
    const rows = getFilteredRows();
    const sumHeader = findHeader(/(сума|вартість|ціна|amount|total|price)/);
    const dateHeader = findHeader(/(дата|date)/);
    const titleHeader = findHeader(/(назва|запис|клієнт|товар|name|title)/) || state.headers[0];
    const catHeader = findHeader(/(категор|category|тип|type)/);
    const statusHeader = findHeader(/(статус|status)/);
    const noteHeader = findHeader(/(приміт|комент|опис|нотатк|note|desc)/);

    $('summaryCount').textContent = String(rows.length);
    if (sumHeader) {
      const total = rows.reduce((acc, r) => {
        const n = Number(String(r[sumHeader] ?? '').replace(/\s/g, '').replace(',', '.'));
        return acc + (Number.isFinite(n) ? n : 0);
      }, 0);
      $('summarySumLabel').textContent = sumHeader;
      $('summarySum').textContent = formatNumber(total);
    } else {
      $('summarySumLabel').textContent = 'Колонок';
      $('summarySum').textContent = String(state.headers.length);
    }

    const list = $('recordsList');
    if (rows.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="2"></rect>
            <line x1="7" y1="9" x2="17" y2="9"></line>
            <line x1="7" y1="13" x2="13" y2="13"></line>
          </svg>
          <h3>Записів не знайдено</h3>
          <p>${state.searchQuery || state.filterValue !== 'Усі' ? 'Спробуйте змінити пошук або фільтр.' : 'Натисніть кнопку нижче, щоб додати перший запис.'}</p>
          <button class="btn btn-primary" type="button" id="emptyAddBtn">Додати запис</button>
        </div>
      `;
      const btn = $('emptyAddBtn');
      if (btn) btn.addEventListener('click', () => switchView('add'));
      return;
    }

    const used = new Set([titleHeader, sumHeader, dateHeader, catHeader, statusHeader, noteHeader].filter(Boolean));
    const extras = state.headers.filter((h) => !used.has(h));

    list.innerHTML = rows.map((row) => {
      const title = row[titleHeader] || `Запис #${row._row}`;
      const amount = sumHeader && row[sumHeader] !== '' && row[sumHeader] !== undefined
        ? formatNumber(row[sumHeader])
        : '';
      const dateVal = dateHeader ? row[dateHeader] : '';
      const catVal = catHeader ? row[catHeader] : '';
      const statusVal = statusHeader ? row[statusHeader] : '';
      const noteVal = noteHeader ? row[noteHeader] : '';

      const extraHtml = extras
        .filter((h) => row[h] !== '' && row[h] !== undefined && row[h] !== null)
        .map((h) => `<span>${escapeHtml(h)}: <strong>${escapeHtml(row[h])}</strong></span>`)
        .join('');

      return `
        <button type="button" class="record-card" data-row="${escapeHtml(row._row)}">
          <div class="record-top">
            <div class="record-title">${escapeHtml(title)}</div>
            ${amount !== '' ? `<div class="record-amount">${escapeHtml(amount)}</div>` : ''}
          </div>
          <div class="record-meta">
            ${dateVal ? `<span>${escapeHtml(dateVal)}</span>` : ''}
            ${catVal ? `<span class="badge">${escapeHtml(catVal)}</span>` : ''}
            ${statusVal ? `<span class="${statusBadgeClass(statusVal)}">${escapeHtml(statusVal)}</span>` : ''}
          </div>
          ${extraHtml ? `<div class="record-extra">${extraHtml}</div>` : ''}
          ${noteVal ? `<div class="record-note">${escapeHtml(noteVal)}</div>` : ''}
        </button>
      `;
    }).join('');

    list.querySelectorAll('.record-card').forEach((card) => {
      card.addEventListener('click', () => {
        const rowNum = Number(card.dataset.row);
        const record = state.rows.find((r) => Number(r._row) === rowNum);
        if (record) openEditModal(record);
      });
    });
  }

  function renderFormFields(containerId, record, prefix) {
    const container = $(containerId);
    container.innerHTML = state.headers.map((header, idx) => {
      const id = `${prefix}_field_${idx}`;
      const kind = detectFieldKind(header);
      const isTitle = idx === 1 || /(назва|name|title)/.test(header.toLowerCase());
      let val = record ? (record[header] ?? '') : '';
      if (!record && kind === 'date') val = getTodayISO();

      if (kind === 'select') {
        const opts = [...state.options[header]];
        if (val !== '' && !opts.includes(String(val))) opts.unshift(String(val));
        return `
          <div class="field">
            <label for="${id}">${escapeHtml(header)}</label>
            <select class="select" id="${id}" name="${escapeHtml(header)}">
              <option value="">— Оберіть —</option>
              ${opts.map((opt) => `<option value="${escapeHtml(opt)}"${String(val) === String(opt) ? ' selected' : ''}>${escapeHtml(opt)}</option>`).join('')}
            </select>
          </div>
        `;
      }

      if (kind === 'textarea') {
        return `
          <div class="field">
            <label for="${id}">${escapeHtml(header)}</label>
            <textarea class="textarea" id="${id}" name="${escapeHtml(header)}" placeholder="Введіть ${escapeHtml(header.toLowerCase())}…">${escapeHtml(val)}</textarea>
          </div>
        `;
      }

      const inputType = kind === 'date' ? 'date' : (kind === 'number' ? 'number' : 'text');
      const stepAttr = kind === 'number' ? ' step="any" inputmode="decimal"' : '';
      const reqAttr = isTitle ? ' required' : '';
      return `
        <div class="field">
          <label for="${id}">${escapeHtml(header)}${isTitle ? ' *' : ''}</label>
          <input class="input" id="${id}" name="${escapeHtml(header)}" type="${inputType}" value="${escapeHtml(val)}"${stepAttr}${reqAttr} placeholder="Введіть ${escapeHtml(header.toLowerCase())}…">
        </div>
      `;
    }).join('');
  }

  function collectFormValues(formEl) {
    const values = {};
    state.headers.forEach((header) => {
      const el = formEl.elements.namedItem(header);
      if (!el) return;
      const raw = el.value.trim();
      if (detectFieldKind(header) === 'number' && raw !== '') {
        const num = Number(raw.replace(',', '.'));
        values[header] = Number.isFinite(num) ? num : raw;
      } else {
        values[header] = raw;
      }
    });
    return values;
  }

  function renderAll() {
    renderFilterChips();
    renderSummaryAndList();
    renderFormFields('addFormFields', null, 'add');
  }

  // Edit modal
  function openEditModal(record) {
    state.editingRow = record._row;
    $('editModalTitle').textContent = `Редагувати (рядок ${record._row})`;
    renderFormFields('editFormFields', record, 'edit');
    $('editModal').classList.add('open');
  }

  function closeEditModal() {
    $('editModal').classList.remove('open');
    state.editingRow = null;
  }

  // CRUD handlers
  async function handleAddSubmit(e) {
    e.preventDefault();
    const values = collectFormValues($('addForm'));

    if (!isConnectedMode()) {
      const nextRow = state.rows.reduce((max, r) => Math.max(max, Number(r._row || 1)), 1) + 1;
      state.rows.push({ _row: nextRow, ...values });
      saveDemoRows(state.rows);
      renderAll();
      showToast('Запис додано (демо)', 'success');
      switchView('records');
      return;
    }

    setLoading(true);
    try {
      const res = await apiPost({ action: 'add', values });
      if (res.data) applySheetPayload(res.data);
      renderAll();
      showToast('Запис збережено в Google Таблицю', 'success');
      switchView('records');
    } catch (err) {
      showToast(err.message || 'Помилка додавання запису', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!state.editingRow) return;
    const values = collectFormValues($('editForm'));

    if (!isConnectedMode()) {
      const idx = state.rows.findIndex((r) => Number(r._row) === Number(state.editingRow));
      if (idx !== -1) state.rows[idx] = { _row: state.editingRow, ...values };
      saveDemoRows(state.rows);
      closeEditModal();
      renderAll();
      showToast('Запис оновлено (демо)', 'success');
      return;
    }

    setLoading(true);
    try {
      const res = await apiPost({ action: 'update', row: state.editingRow, values });
      if (res.data) applySheetPayload(res.data);
      closeEditModal();
      renderAll();
      showToast('Зміни збережено в таблицю', 'success');
    } catch (err) {
      showToast(err.message || 'Помилка оновлення запису', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteRecord() {
    if (!state.editingRow) return;
    if (!confirm('Видалити цей запис із таблиці?')) return;

    if (!isConnectedMode()) {
      state.rows = state.rows.filter((r) => Number(r._row) !== Number(state.editingRow));
      saveDemoRows(state.rows);
      closeEditModal();
      renderAll();
      showToast('Запис видалено (демо)', 'success');
      return;
    }

    setLoading(true);
    try {
      const res = await apiPost({ action: 'delete', row: state.editingRow });
      if (res.data) applySheetPayload(res.data);
      closeEditModal();
      renderAll();
      showToast('Запис видалено з таблиці', 'success');
    } catch (err) {
      showToast(err.message || 'Помилка видалення запису', 'error');
    } finally {
      setLoading(false);
    }
  }

  // Export CSV
  function exportCsv() {
    const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    const lines = [
      state.headers.map(esc).join(','),
      ...state.rows.map((r) => state.headers.map((h) => esc(r[h])).join(','))
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `oblik-${getTodayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('CSV-файл завантажено', 'success');
  }

  // PWA Install Prompt & Service Worker
  function setupPWA() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service Worker error:', err);
      });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      $('installCard').classList.add('visible');
    });

    $('installBtn').addEventListener('click', async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      const { outcome } = await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      $('installCard').classList.remove('visible');
      if (outcome === 'accepted') showToast('Додаток встановлено!', 'success');
    });

    window.addEventListener('appinstalled', () => {
      $('installCard').classList.remove('visible');
    });
  }

  // Event binding
  function bindEvents() {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    $('fabAdd').addEventListener('click', () => switchView('add'));
    $('goSettingsBtn').addEventListener('click', () => switchView('settings'));
    $('refreshBtn').addEventListener('click', () => loadData(false));

    $('themeBtn').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    $('searchInput').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      $('clearSearchBtn').classList.toggle('visible', state.searchQuery.length > 0);
      renderSummaryAndList();
    });

    $('clearSearchBtn').addEventListener('click', () => {
      state.searchQuery = '';
      $('searchInput').value = '';
      $('clearSearchBtn').classList.remove('visible');
      renderSummaryAndList();
    });

    $('addForm').addEventListener('submit', handleAddSubmit);
    $('editForm').addEventListener('submit', handleEditSubmit);
    $('deleteRecordBtn').addEventListener('click', handleDeleteRecord);
    $('closeModalBtn').addEventListener('click', closeEditModal);
    $('editModal').addEventListener('click', (e) => {
      if (e.target === $('editModal')) closeEditModal();
    });

    $('settingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      state.settings.scriptUrl = $('scriptUrlInput').value.trim();
      state.settings.sheetName = $('sheetNameInput').value.trim();
      state.settings.secretToken = $('secretTokenInput').value.trim();
      saveSettings();
      await loadData(false);
      if (isConnectedMode() && $('statusDot').classList.contains('connected')) {
        switchView('records');
      }
    });

    $('useDemoBtn').addEventListener('click', () => {
      state.settings = { scriptUrl: '', sheetName: '', secretToken: '' };
      saveSettings();
      $('scriptUrlInput').value = '';
      $('sheetNameInput').value = '';
      $('secretTokenInput').value = '';
      loadData(true);
      showToast('Увімкнено демо-режим');
      switchView('records');
    });

    $('exportCsvBtn').addEventListener('click', exportCsv);
    $('resetDemoBtn').addEventListener('click', () => {
      saveDemoRows(createInitialDemoRows());
      loadData(true);
      showToast('Демо-дані скинуто', 'success');
    });
  }

  function init() {
    initTheme();
    $('scriptUrlInput').value = state.settings.scriptUrl;
    $('sheetNameInput').value = state.settings.sheetName;
    $('secretTokenInput').value = state.settings.secretToken;
    bindEvents();
    setupPWA();
    loadData(true);
  }

  init();
})();
