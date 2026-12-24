const STORAGE_KEY = 'aqsa_schedule_state_v1';
const DAYS_AR = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const COUNTRY_CODES = [
  { code: '20', label: 'مصر (+20)' },
  { code: '966', label: 'السعودية (+966)' },
  { code: '971', label: 'الإمارات (+971)' },
  { code: '965', label: 'الكويت (+965)' },
  { code: '974', label: 'قطر (+974)' },
  { code: '962', label: 'الأردن (+962)' },
];

const toArabicDigits = (v) => String(v).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

function toMinutes(hour12, minute, period) {
  return ((period === 'ص' ? hour12 % 12 : (hour12 % 12) + 12) * 60) + Number(minute);
}

function formatTime(minutes) {
  const safe = ((Number(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(safe / 60);
  const mm = safe % 60;
  const period = h24 < 12 ? 'ص' : 'م';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${toArabicDigits(h12)}:${toArabicDigits(String(mm).padStart(2, '0'))} ${period}`;
}

function nextDateForDay(dayIndex) {
  const now = new Date();
  const todayIndex = (now.getDay() + 1) % 7;
  const diff = (dayIndex - todayIndex + 7) % 7;
  const d = new Date(now);
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function normalizePhone(code, raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (code === '20') {
    const local = digits.startsWith('20') ? digits.slice(2) : digits;
    const normalized = local.startsWith('0') ? local.slice(1) : local;
    if (!/^1[0125]\d{8}$/.test(normalized)) return null;
    return `20${normalized}`;
  }
  const clean = digits.startsWith(code) ? digits : `${code}${digits}`;
  return clean.length >= 9 && clean.length <= 15 ? clean : null;
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (raw && Array.isArray(raw.folders) && Array.isArray(raw.sessions)) return raw;
  } catch {}
  return {
    isAdmin: true,
    folders: [
      { id: 'f-male-default', section: 'male', parentId: null, name: 'الفولدر العام للمعلمين' },
      { id: 'f-female-default', section: 'female', parentId: null, name: 'الفولدر العام للمعلمات' },
    ],
    sessions: [],
  };
}

let state = loadState();
let currentSection = 'male';
let currentFolderId = null;

const saveState = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

const compareSessions = (a, b) =>
  a.dayIndex - b.dayIndex ||
  a.timeMinutes - b.timeMinutes ||
  new Intl.Collator('ar-EG').compare(a.teacherName, b.teacherName);

function buildWaUrl(code, raw, infoText) {
  const phone = normalizePhone(code, raw);
  if (!phone) return null;
  const msg = `السلام عليكم، موعد الحلقة التجريبية في أكاديمية الأقصى${infoText ? ` (${infoText})` : ''}.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

function syncPhoneUi(codeEl, inputEl, btnEl, errEl) {
  const raw = inputEl.value.trim();
  if (!raw) {
    btnEl.classList.add('hidden');
    errEl.classList.add('hidden');
    return;
  }
  const url = buildWaUrl(codeEl.value, raw, '');
  if (url) {
    btnEl.href = url;
    btnEl.classList.remove('hidden');
    errEl.classList.add('hidden');
  } else {
    btnEl.classList.add('hidden');
    errEl.classList.remove('hidden');
  }
}

function renderCodes() {
  const options = COUNTRY_CODES.map((c) => `<option value="${c.code}">${c.label}</option>`).join('');
  document.getElementById('teacherCode').innerHTML = options;
  document.getElementById('studentCode').innerHTML = options;
}

function renderDaysForm() {
  const wrap = document.getElementById('daysRows');
  wrap.innerHTML = DAYS_AR.map((day, idx) => `
    <div class="day-row">
      <label style="flex-direction:row;align-items:center;gap:8px;margin:0">
        <input type="checkbox" class="day-enabled" data-index="${idx}" />
        <span>${day}</span>
      </label>
      <input type="date" class="day-date" value="${nextDateForDay(idx)}" />
      <div class="phone-row">
        <select class="day-hour">
          ${[1,2,3,4,5,6,7,8,9,10,11,12].map((h) => `<option value="${h}" ${h === 7 ? 'selected' : ''}>${toArabicDigits(h)}</option>`).join('')}
        </select>
        <select class="day-minute">
          ${[0,15,30,45].map((m) => `<option value="${m}">${toArabicDigits(String(m).padStart(2, '0'))}</option>`).join('')}
        </select>
        <select class="day-period">
          <option value="ص">ص</option>
          <option value="م">م</option>
        </select>
      </div>
    </div>
  `).join('');
}

function renderHomeCounts() {
  const maleCount = state.sessions.filter((s) => s.section === 'male').length;
  const femaleCount = state.sessions.filter((s) => s.section === 'female').length;
  document.getElementById('maleCount').textContent = `${toArabicDigits(maleCount)} مواعيد`;
  document.getElementById('femaleCount').textContent = `${toArabicDigits(femaleCount)} مواعيد`;
}

function renderBreadcrumbs() {
  const bar = document.getElementById('breadcrumbBar');
  const chain = [];
  let cursor = currentFolderId;
  while (cursor) {
    const f = state.folders.find((item) => item.id === cursor);
    if (!f) break;
    chain.unshift(f);
    cursor = f.parentId;
  }
  bar.innerHTML = [
    `<button class="btn ghost" data-folder="" type="button">الجذر</button>`,
    ...chain.map((f) => `<button class="btn ghost" data-folder="${f.id}" type="button">${f.name}</button>`),
  ].join(' / ');
  bar.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      currentFolderId = b.dataset.folder || null;
      renderWorkspace();
    });
  });
}

function renderFolders() {
  const list = document.getElementById('foldersList');
  const visible = state.folders.filter((f) => f.section === currentSection && f.parentId === currentFolderId);
  if (!visible.length) {
    list.innerHTML = '<div class="glass folder-chip">لا توجد فولدرات فرعية هنا — أضف فولدرًا جديدًا</div>';
    return;
  }
  list.innerHTML = visible.map((f) => {
    const count = state.sessions.filter((s) => s.folderId === f.id).length;
    return `
      <div class="glass folder-chip" data-open="${f.id}">
        <div>
          <strong>${f.name}</strong>
          <div style="font-size:.85rem;color:#C9A227">${toArabicDigits(count)} مواعيد</div>
        </div>
        ${state.isAdmin ? `<button class="btn ghost" data-del-folder="${f.id}" type="button">حذف</button>` : ''}
      </div>
    `;
  }).join('');

  list.querySelectorAll('[data-open]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-del-folder]')) return;
      currentFolderId = el.dataset.open;
      renderWorkspace();
    });
  });

  list.querySelectorAll('[data-del-folder]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.folders = state.folders.filter((f) => f.id !== btn.dataset.delFolder && f.parentId !== btn.dataset.delFolder);
      state.sessions = state.sessions.filter((s) => s.folderId !== btn.dataset.delFolder);
      saveState();
      renderWorkspace();
    });
  });
}

function renderSessions() {
  const list = document.getElementById('sessionsList');
  const rows = state.sessions
    .filter((s) => s.section === currentSection && (!currentFolderId || s.folderId === currentFolderId))
    .sort(compareSessions);

  document.getElementById('folderStats').textContent = `عدد المواعيد: ${toArabicDigits(rows.length)}`;
  const todayISO = new Date().toISOString().slice(0, 10);
  const todayCount = rows.filter((r) => r.date === todayISO).length;
  document.getElementById('todayBadge').textContent = todayCount ? `مواعيد النهارده: ${toArabicDigits(todayCount)}` : '';

  if (!rows.length) {
    list.innerHTML = '<p>مفيش مواعيد في الفولدر ده لسه</p>';
    return;
  }

  list.innerHTML = rows.map((s) => {
    const info = `${s.teacherName} - الطالب: ${s.studentName} - ${DAYS_AR[s.dayIndex]} ${formatTime(s.timeMinutes)}`;
    const tUrl = buildWaUrl(s.teacherCode, s.teacherPhone, info);
    const sUrl = buildWaUrl(s.studentCode, s.studentPhone, info);
    return `
      <article class="session-card">
        <div class="time-circle">${formatTime(s.timeMinutes)}</div>
        <div style="flex:1">
          <h3>${s.teacherName}</h3>
          <div>الطالب: ${s.studentName}</div>
          <div class="gold-text">${DAYS_AR[s.dayIndex]} — ${toArabicDigits(s.date)}</div>
          <div class="phone-row" style="margin-top:8px">
            <span dir="ltr">+${s.teacherCode} ${s.teacherPhone}</span>
            ${tUrl ? `<a class="wa-btn" href="${tUrl}" target="_blank" rel="noopener noreferrer">واتساب المعلم</a>` : ''}
            ${s.studentPhone ? `<span dir="ltr">+${s.studentCode} ${s.studentPhone}</span>` : ''}
            ${sUrl ? `<a class="wa-btn" href="${sUrl}" target="_blank" rel="noopener noreferrer">واتساب الطالب</a>` : ''}
          </div>
        </div>
        ${state.isAdmin ? `<button class="btn ghost" data-del-session="${s.id}" type="button">حذف الموعد</button>` : ''}
      </article>
    `;
  }).join('');

  list.querySelectorAll('[data-del-session]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!window.confirm('متأكد إنك عايز تحذف الموعد ده؟')) return;
      state.sessions = state.sessions.filter((s) => s.id !== btn.dataset.delSession);
      saveState();
      renderWorkspace();
    });
  });
}

function renderWorkspace() {
  document.getElementById('homeView').classList.add('hidden');
  document.getElementById('workspaceView').classList.remove('hidden');
  document.getElementById('sectionTitle').textContent =
    currentSection === 'male' ? 'الحلقة التجريبية للمعلمين' : 'الحلقة التجريبية للمعلمات';
  document.getElementById('sessionForm').classList.toggle('hidden', !state.isAdmin);
  renderBreadcrumbs();
  renderFolders();
  renderSessions();
  renderHomeCounts();
}

document.addEventListener('DOMContentLoaded', () => {
  renderCodes();
  renderDaysForm();
  renderHomeCounts();

  document.querySelectorAll('.section-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentSection = btn.dataset.section;
      const firstFolder = state.folders.find((f) => f.section === currentSection && f.parentId === null);
      currentFolderId = firstFolder ? firstFolder.id : null;
      renderWorkspace();
    });
  });

  document.getElementById('btnBackHome').addEventListener('click', () => {
    document.getElementById('workspaceView').classList.add('hidden');
    document.getElementById('homeView').classList.remove('hidden');
  });

  document.getElementById('btnToggleAdmin').addEventListener('click', (e) => {
    state.isAdmin = !state.isAdmin;
    e.currentTarget.textContent = state.isAdmin ? 'وضع الإدارة مفعل' : 'دخول الإدارة';
    saveState();
    renderWorkspace();
  });

  document.getElementById('btnAddFolder').addEventListener('click', () => {
    const input = document.getElementById('folderNameInput');
    const name = input.value.trim();
    if (!name) return;
    const created = { id: uid(), section: currentSection, parentId: currentFolderId, name };
    state.folders.push(created);
    currentFolderId = created.id;
    input.value = '';
    saveState();
    renderWorkspace();
  });

  const tCode = document.getElementById('teacherCode');
  const tPhone = document.getElementById('teacherPhone');
  const sCode = document.getElementById('studentCode');
  const sPhone = document.getElementById('studentPhone');
  [tCode, tPhone].forEach((el) => el.addEventListener('input', () => syncPhoneUi(tCode, tPhone, document.getElementById('teacherWaBtn'), document.getElementById('teacherPhoneError'))));
  [sCode, sPhone].forEach((el) => el.addEventListener('input', () => syncPhoneUi(sCode, sPhone, document.getElementById('studentWaBtn'), document.getElementById('studentPhoneError'))));

  document.getElementById('sessionForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const teacherName = document.getElementById('teacherName').value.trim();
    const studentName = document.getElementById('studentName').value.trim();
    if (!teacherName || !studentName) {
      window.alert('لازم تكتب اسم المعلم واسم الطالب');
      return;
    }
    if (!normalizePhone(tCode.value, tPhone.value)) {
      window.alert('الرقم ده مش صحيح، راجع كود الدولة والأرقام');
      return;
    }

    const rowEls = [...document.querySelectorAll('.day-row')];
    const activeRows = rowEls.filter((r) => r.querySelector('.day-enabled').checked);
    if (!activeRows.length) {
      window.alert('اختار وقت لليوم اللي عايز تضيف فيه موعد');
      return;
    }

    const targetFolderId = currentFolderId || state.folders.find((f) => f.section === currentSection)?.id;
    const newSessions = activeRows.map((r) => ({
      id: uid(),
      section: currentSection,
      folderId: targetFolderId,
      teacherName,
      studentName,
      teacherCode: tCode.value,
      teacherPhone: tPhone.value.trim(),
      studentCode: sCode.value,
      studentPhone: sPhone.value.trim(),
      dayIndex: Number(r.querySelector('.day-enabled').dataset.index),
      date: r.querySelector('.day-date').value,
      timeMinutes: toMinutes(
        Number(r.querySelector('.day-hour').value),
        Number(r.querySelector('.day-minute').value),
        r.querySelector('.day-period').value
      ),
    }));

    state.sessions.push(...newSessions);
    saveState();
    e.target.reset();
    renderDaysForm();
    renderWorkspace();
  });

  document.getElementById('btnExportReport').addEventListener('click', () => {
    const win = window.open('', '_blank');
    if (!win) return;
    const makeTable = (sec, label) => {
      const rows = state.sessions.filter((s) => s.section === sec).sort(compareSessions);
      return `
        <h2>${label} (${toArabicDigits(rows.length)})</h2>
        <table border="1" cellspacing="0" cellpadding="6" width="100%">
          <tr><th>م</th><th>اليوم</th><th>التاريخ</th><th>الوقت</th><th>المعلم</th><th>الطالب</th><th>رقم المعلم</th></tr>
          ${rows.map((s, i) => `
            <tr>
              <td>${toArabicDigits(i + 1)}</td>
              <td>${DAYS_AR[s.dayIndex]}</td>
              <td>${toArabicDigits(s.date)}</td>
              <td>${formatTime(s.timeMinutes)}</td>
              <td>${s.teacherName}</td>
              <td>${s.studentName}</td>
              <td dir="ltr">+${s.teacherCode} ${s.teacherPhone}</td>
            </tr>
          `).join('')}
        </table>
      `;
    };
    win.document.write(`<html lang="ar" dir="rtl"><body style="font-family:Tahoma"><h1>مواعيد الحلقات التجريبية الخاصة بأكاديمية الأقصى</h1>${makeTable('male','الحلقة التجريبية للمعلمين')}${makeTable('female','الحلقة التجريبية للمعلمات')}<script>window.print();<\/script></body></html>`);
    win.document.close();
  });
});