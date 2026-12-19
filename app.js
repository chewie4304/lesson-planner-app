// Supabase Client Configuration
const SUPABASE_URL = 'https://pnpudjetvfshnmysynmn.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBucHVkamV0dmZzaG5teXN5bm1uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcyNTY5MTksImV4cCI6MjEwMjgzMjkxOX0._XLKuDsEg3OUyJ0fGIQbsvvcLUG3GBvJtUR3tcuwt5M';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// App Version Configuration & GitHub Dynamic Tag Fetcher
const APP_VERSION = 'v2.1.15';

async function loadAppVersion() {
  const versionEl = document.getElementById('app-version');
  if (!versionEl) return;

  try {
    const res = await fetch('https://api.github.com/repos/chewie4304/lesson-planner-app/tags');
    if (res.ok) {
      const tags = await res.json();
      if (tags && tags.length > 0) {
        versionEl.innerText = tags[0].name; // Uses latest git tag automatically
        return;
      }
    }
  } catch (err) {
    // If offline or rate-limited, fall back quietly
  }

  versionEl.innerText = APP_VERSION;
}

let calendar;
let lessonsData = [];
let lessonTemplatesData = [];
let lessonRealtimeChannel = null;
let lessonRealtimeRefreshTimer = null;
let specialNotes = JSON.parse(localStorage.getItem('specialNotes') || '{}');
let gradeStudents = JSON.parse(localStorage.getItem('gradeStudents') || '[]');
let activeNoteDate = null;
let confirmCallback = null;
let loadedPriorLesson = null;
let pendingPriorLessonSaveEvent = null;
let lastSavedLessonPlanSignature = null;
let selectedDupDates = [];
let miniCalCurrentDate = new Date();
let currentEditingLessonId = null;
let draggedSameTimeIndex = null;
let currentAssessGridDate = new Date().toISOString().split('T')[0];
let selectedGradeStudentId = null;
let editingGradeStudentId = null;
let pendingCalendarMoveChoice = null;

// Reactive Form Items State
let currentObjectives = [];
let currentAssessment = [];
let currentMaterialsText = [];
let attachedLinks = [];
let currentProcedure = [];
let currentExtraTimeSlots = [];

// Inline Edit & Drag State Tracker
let editingState = { type: null, idx: null };
let draggedStepIndex = null;
let clearSelections = {};

// Initialize default Grade/Student if not present
function initializeGradeStudents() {
  if (!gradeStudents.length) {
    gradeStudents = [
      { id: 'general', name: 'General', bg: '#4f46e5', border: '#4338ca' }
    ];
    saveGradeStudents();
  }
}

function saveGradeStudents() {
  localStorage.setItem('gradeStudents', JSON.stringify(gradeStudents));
}

function getGradeStudentById(id) {
  if (!id) return gradeStudents.find(g => g.id === 'general') || gradeStudents[0];
  return gradeStudents.find(g => g.id === id || g.name === id || g.name === getFriendlyGradeName(id));
}

function getGradeColorById(id) {
  const gs = getGradeStudentById(id);
  return gs ? { bg: gs.bg, border: gs.border } : { bg: '#4f46e5', border: '#4338ca' };
}

// Legacy color mapping for migration
const LEGACY_GRADE_COLORS = {
  '6': { bg: '#059669', border: '#047857' },
  '7': { bg: '#2563eb', border: '#1d4ed8' },
  '8': { bg: '#7c3aed', border: '#6d28d9' },
  '7a': { bg: '#0891b2', border: '#0e7490' },
  'alg': { bg: '#db2777', border: '#be185d' },
  '678': { bg: '#d97706', border: '#b45309' }
};

// Friendly name mapping for migration
const GRADE_NAME_MAPPING = {
  '6': '6th Grade',
  '7': '7th Grade',
  '8': '8th Grade',
  '678': '678 Combined',
  '7a': '7A',
  'alg': 'Algebra'
};

function getFriendlyGradeName(gradeName) {
  const key = String(gradeName).trim().toLowerCase();
  return GRADE_NAME_MAPPING[key] || gradeName;
}

function getLegacyColor(gradeName) {
  if (!gradeName) return { bg: '#4f46e5', border: '#4338ca' };
  const key = String(gradeName).trim().toLowerCase();
  
  if (LEGACY_GRADE_COLORS[key]) {
    return LEGACY_GRADE_COLORS[key];
  }
  
  const keys = Object.keys(LEGACY_GRADE_COLORS).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    if (key.includes(k)) return LEGACY_GRADE_COLORS[k];
  }
  
  // Hash-based color for unknown grades
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = key.charCodeAt(i) + ((hash << 5) - hash);
  }
  const palette = [
    { bg: '#4f46e5', border: '#4338ca' },
    { bg: '#ea580c', border: '#c2410c' },
    { bg: '#0284c7', border: '#0369a1' }
  ];
  return palette[Math.abs(hash) % palette.length];
}

function discoverGradesFromLessons(lessons) {
  let changed = false;
  for (const lesson of lessons) {
    const grade = lesson.grade;
    if (!grade || getGradeStudentById(grade)) continue;
    const color = getLegacyColor(grade);
    gradeStudents.push({
      id: 'gs_' + Date.now() + '_' + Math.random().toString(36).slice(2),
      name: getFriendlyGradeName(grade),
      bg: color.bg,
      border: color.border
    });
    changed = true;
  }
  if (changed) saveGradeStudents();
}

function getGradeColor(grade) {
  // First try to get by ID (new system)
  if (grade) {
    const gs = getGradeStudentById(grade);
    if (gs) return { bg: gs.bg, border: gs.border };
  }
  // Fallback to default
  return { bg: '#4f46e5', border: '#4338ca' };
}

function renderGradeDropdown(selectedGrade) {
  const select = document.getElementById('lesson-grade');
  if (!select) return;
  
  const currentValue = selectedGrade === undefined ? select.value : selectedGrade;
  
  // Sort grades: General first, then alphabetically
  const sorted = [...gradeStudents].sort((a, b) => {
    if (a.id === 'general') return -1;
    if (b.id === 'general') return 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
  
  select.innerHTML = '<option value="">Select Grade/Student...</option>' + 
    sorted.map(gs => `<option value="${escapeHtml(gs.id === 'general' ? 'general' : gs.name)}">${escapeHtml(gs.name)}</option>`).join('');
  
  if (currentValue && !Array.from(select.options).some(option => option.value === currentValue)) {
    const existing = getGradeStudentById(currentValue);
    const option = document.createElement('option');
    option.value = currentValue;
    option.textContent = existing ? existing.name : currentValue;
    select.appendChild(option);
  }
  select.value = currentValue;
}

function updateGradeColorDisplay() {
  const select = document.getElementById('lesson-grade');
  const colorDiv = document.getElementById('selected-grade-color');
  if (!select || !colorDiv) return;
  
  const gsId = select.value;
  const color = getGradeColor(gsId);
  colorDiv.style.backgroundColor = color.bg;
}

function renderGradeList() {
  const container = document.getElementById('grade-list-container');
  if (!container) return;
  
  container.innerHTML = gradeStudents.map(gs => {
    const isEditing = gs.id === editingGradeStudentId;
    return `
      <div class="flex items-center gap-2 p-2 bg-slate-50 rounded border border-slate-200" data-grade-row="${escapeHtml(gs.id)}">
        <div class="w-6 h-6 rounded-full border-2 shrink-0" style="background-color: ${gs.bg}; border-color: ${gs.border};"></div>
        ${isEditing
          ? `<input type="text" data-grade-name value="${escapeHtml(gs.name)}" class="flex-1 min-w-0 p-1 border rounded text-sm" aria-label="Grade/student name">`
          : `<span class="flex-1 min-w-0 text-sm font-medium text-slate-700 break-all">${escapeHtml(gs.name)}</span>`}
        ${gs.id !== 'general' ? (isEditing
          ? `<button type="button" data-grade-action="save" data-grade-id="${escapeHtml(gs.id)}" class="px-2 py-1 text-xs text-white bg-indigo-600 hover:bg-indigo-700 rounded">Save</button>
             <button type="button" data-grade-action="cancel" class="px-2 py-1 text-xs text-slate-600 hover:bg-slate-200 rounded">Cancel</button>`
          : `<button type="button" data-grade-action="edit" data-grade-id="${escapeHtml(gs.id)}" class="px-2 py-1 text-xs text-slate-700 hover:bg-slate-200 rounded">Rename</button>
             <button type="button" data-grade-action="delete" data-grade-id="${escapeHtml(gs.id)}" class="px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded">Delete</button>`
        ) : ''}
      </div>
    `;
  }).join('');
}

async function deleteGradeStudent(id) {
  if (id === 'general') {
    alert('Cannot delete the General Grade/Student.');
    return;
  }

  const grade = gradeStudents.find(g => g.id === id);
  if (!grade) return;
  if (!confirm(`Delete "${grade.name}"? Lessons assigned to it will be changed to General.`)) return;

  updateStatus('Updating lessons...');
  try {
    const gradeValues = [...new Set([grade.name, grade.id])];
    const { data: assignedLessons, error: lookupError } = await supabaseClient
      .from('lessons')
      .select('id')
      .in('grade', gradeValues);
    if (lookupError) throw lookupError;

    if (assignedLessons.length) {
      const { data: updatedLessons, error: updateError } = await supabaseClient
        .from('lessons')
        .update({ grade: 'general' })
        .in('grade', gradeValues)
        .select('id');
      if (updateError) throw updateError;
      if (updatedLessons.length !== assignedLessons.length) {
        throw new Error(`Supabase updated ${updatedLessons.length} of ${assignedLessons.length} assigned lessons. Check the table UPDATE policy.`);
      }
    }

    if ([grade.name, grade.id].includes(document.getElementById('lesson-grade').value)) {
      document.getElementById('lesson-grade').value = 'general';
    }
    gradeStudents = gradeStudents.filter(g => g.id !== id);
    saveGradeStudents();
    editingGradeStudentId = null;
    renderGradeList();
    renderGradeDropdown();
    updateGradeColorDisplay();
    await loadLessons();
  } catch (error) {
    console.error('Could not delete grade/student:', error);
    updateStatus(`Delete failed: ${error.message || 'Check Supabase permissions.'}`, true);
  }
}

async function saveGradeStudentName(id) {
  const grade = gradeStudents.find(g => g.id === id);
  const row = Array.from(document.querySelectorAll('[data-grade-row]')).find(el => el.dataset.gradeRow === id);
  const name = row?.querySelector('[data-grade-name]')?.value.trim();
  if (!grade || !name) {
    if (!name) alert('Please enter a name for the Grade/Student.');
    return;
  }
  if (gradeStudents.some(g => g.id !== id && g.name.toLowerCase() === name.toLowerCase())) {
    alert('A grade or student with that name already exists.');
    return;
  }

  const oldName = grade.name;
  if (oldName.toLowerCase() === name.toLowerCase()) {
    editingGradeStudentId = null;
    renderGradeList();
    return;
  }

  updateStatus('Updating lessons...');
  try {
    const { error } = await supabaseClient.from('lessons').update({ grade: name }).eq('grade', oldName);
    if (error) throw error;

    grade.name = name;
    saveGradeStudents();
    editingGradeStudentId = null;
    const select = document.getElementById('lesson-grade');
    const selectedGrade = select.value === oldName ? name : select.value;
    renderGradeList();
    renderGradeDropdown(selectedGrade);
    updateGradeColorDisplay();
    await loadLessons();
  } catch (error) {
    console.error('Could not rename grade/student:', error);
    updateStatus('Error renaming grade/student', true);
  }
}

function beginGradeStudentRename(id) {
  editingGradeStudentId = id;
  renderGradeList();
  document.querySelector('[data-grade-name]')?.focus();
}

function addGradeStudent() {
  const name = document.getElementById('new-grade-name').value.trim();
  const color = document.getElementById('new-grade-color').value;
  
  if (!name) {
    alert('Please enter a name for the Grade/Student.');
    return;
  }
  if (gradeStudents.some(gs => gs.name.toLowerCase() === name.toLowerCase())) {
    alert('A grade or student with that name already exists.');
    return;
  }
  
  const id = 'gs_' + Date.now();
  gradeStudents.push({ id, name, bg: color, border: color });
  saveGradeStudents();
  
  document.getElementById('new-grade-name').value = '';
  document.getElementById('new-grade-color').value = '#4f46e5';
  document.getElementById('new-grade-preview').style.backgroundColor = '#4f46e5';
  
  renderGradeList();
  renderGradeDropdown();
}

window.deleteGradeStudent = deleteGradeStudent;

document.addEventListener('DOMContentLoaded', () => {
  loadAppVersion();
  initializeGradeStudents();
  if (typeof FullCalendar === 'undefined') {
    updateStatus('Error: FullCalendar failed to load.', true);
    return;
  }
  initCalendar();
  setupEventListeners();
  subscribeToLessonChanges();
  loadLessons();
});

function formatTimeForInput(timeVal) {
  if (!timeVal) return '';
  let str = String(timeVal).trim();

  if (str.includes('T')) {
    const timePart = str.split('T').at(1);
    if (timePart) return timePart.substring(0, 5);
  }

  if (str.includes(':')) {
    const parts = str.split(':');
    const h = parts.at(0).padStart(2, '0');
    const m = parts.at(1) ? parts.at(1).substring(0, 2) : '00';
    return `${h}:${m}`;
  }

  return str;
}

function getTimeDisplayParts(timeValue) {
  const normalized = formatTimeForInput(timeValue);
  const match = normalized.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return { hour: '', minute: '', meridiem: 'AM' };
  const hour24 = Number(match[1]);
  return {
    hour: String(hour24 % 12 || 12),
    minute: match[2],
    meridiem: hour24 >= 12 ? 'PM' : 'AM'
  };
}

function formatTimeForDisplay(timeValue) {
  const parts = getTimeDisplayParts(timeValue);
  return parts.hour ? `${parts.hour}:${parts.minute} ${parts.meridiem}` : '';
}

function setTimeControlValue(control, timeValue) {
  if (!control) return;
  const parts = getTimeDisplayParts(timeValue);
  const clockInput = control.querySelector('[data-time-clock]');
  const meridiemSelect = control.querySelector('[data-time-meridiem]');
  if (clockInput) clockInput.value = parts.hour ? `${parts.hour}:${parts.minute}` : '';
  if (meridiemSelect) meridiemSelect.value = parts.meridiem;
  control.dataset.meridiemOverridden = 'false';
  if (control.dataset.timeTarget) {
    const target = document.getElementById(control.dataset.timeTarget);
    if (target) target.value = formatTimeForInput(timeValue);
  }
}

function getTimeControlValue(control, normalizeClock = false) {
  const clockInput = control.querySelector('[data-time-clock]');
  const meridiemSelect = control.querySelector('[data-time-meridiem]');
  if (!clockInput || !meridiemSelect) return '';

  const rawClock = clockInput.value.trim();
  const compactClock = rawClock.match(/^\d{3,4}$/);
  const normalizedClock = compactClock
    ? rawClock.padStart(4, '0').replace(/^(\d{2})(\d{2})$/, '$1:$2')
    : rawClock;
  const match = normalizedClock.match(/^(\d{1,2}):?(\d{1,2})?$/);
  if (!match) return '';
  let hour = Number(match[1]);
  const minute = Number(match[2] || '0');
  if (hour > 23 || minute > 59) return '';

  let inferredMeridiem = 'AM';
  if (hour === 0) {
    hour = 12;
    inferredMeridiem = 'PM';
  } else if (hour > 12) {
    hour -= 12;
    inferredMeridiem = 'PM';
  } else if (hour === 12 || hour <= 6) {
    inferredMeridiem = 'PM';
  }

  if (control.dataset.meridiemOverridden !== 'true') {
    meridiemSelect.value = inferredMeridiem;
  }
  if (normalizeClock) clockInput.value = `${hour}:${String(minute).padStart(2, '0')}`;

  const hour24 = (hour % 12) + (meridiemSelect.value === 'PM' ? 12 : 0);
  return `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function updateTimeControl(control, normalizeClock = false) {
  const value = getTimeControlValue(control, normalizeClock);
  if (control.dataset.timeTarget) {
    const target = document.getElementById(control.dataset.timeTarget);
    if (target) target.value = value;
  }
  if (control.dataset.slotField) {
    const slot = currentExtraTimeSlots[Number(control.dataset.slotIndex)];
    if (slot) slot[control.dataset.slotField] = value;
  }
  return value;
}

function renderTimeControlMarkup(value, field, index) {
  const parts = getTimeDisplayParts(value);
  const label = `Additional slot ${index + 1} ${field === 'startTime' ? 'start' : 'end'} time`;
  return `<div data-time-control data-slot-field="${field}" data-slot-index="${index}" class="mt-1 flex min-w-0 gap-1">
    <input type="text" inputmode="numeric" autocomplete="off" data-time-clock required value="${escapeHtml(parts.hour ? `${parts.hour}:${parts.minute}` : '')}"
      class="min-w-0 w-full rounded border border-slate-300 p-1.5 text-sm" aria-label="${label}" placeholder="8:00">
    <select data-time-meridiem aria-label="${label} AM or PM" class="rounded border border-slate-300 bg-white px-1.5 text-sm">
      <option value="AM" ${parts.meridiem === 'AM' ? 'selected' : ''}>AM</option>
      <option value="PM" ${parts.meridiem === 'PM' ? 'selected' : ''}>PM</option>
    </select>
  </div>`;
}

function initCalendar() {
  const calendarEl = document.getElementById('calendar');
  calendar = new FullCalendar.Calendar(calendarEl, {
    initialView: 'timeGridWeek',
    weekends: false,
    allDayText: 'All-day',
    slotDuration: '00:15:00',
    slotLabelInterval: '01:00:00',
    slotEventOverlap: false,
    eventOverlap: true,
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'dayGridMonth,timeGridWeek,timeGridDay'
    },
    slotMinTime: '07:00:00',
    slotMaxTime: '18:00:00',
    expandRows: true,
    selectable: true,
    editable: true,
    eventDurationEditable: false,
    eventOrder: 'sortOrder',
    datesSet: function () {
      setTimeout(renderSpecialNotesRow, 100);
    },
    select: function (info) {
      openModalForNewPlan(info.startStr, info.endStr, info.allDay);
    },
    eventClick: function (info) {
      const lessonId = info.event.extendedProps.lessonId || info.event.id;
      const lesson = lessonsData.find(l => String(l.id) === String(lessonId));
      if (lesson) {
        openModalForEdit(lesson);
      }
    },
    eventDidMount: function (info) {
      info.el.setAttribute('data-lesson-id', String(info.event.extendedProps.lessonId || info.event.id));
      info.el.setAttribute('data-slot-index', String(info.event.extendedProps.slotIndex || 0));
    },
    eventDragStart: function (info) {
      handleCalendarEventDragStart(info);
    },
    eventDragStop: function (info) {
      handleCalendarEventDragRelease(info);
    },
    eventDrop: function (info) {
      handleCalendarEventDragStop(info);
    }
  });
  calendar.render();
  setTimeout(renderSpecialNotesRow, 100);
}

// Load Lessons from Supabase
async function loadLessonTemplates() {
  const { data, error } = await supabaseClient.from('lesson_templates').select('*');
  if (error) return false;
  lessonTemplatesData = data || [];
  return true;
}

async function loadLessons({ silent = false } = {}) {
  if (!silent) updateStatus('Loading lessons...');
  try {
    const { data, error } = await supabaseClient.from('lessons').select('*');
    if (error) throw error;
    lessonsData = data || [];
    const templatesLoaded = await loadLessonTemplates();
    if (!templatesLoaded) console.warn('Lesson standards are unavailable. Apply the lesson_templates SQL setup to enable them.');
    discoverGradesFromLessons(lessonsData);
    renderEventsOnCalendar();
    if (!silent) {
      updateStatus('All changes synced');
      const weeklyObjectivesButton = document.getElementById('open-weekly-objectives-btn');
      if (weeklyObjectivesButton) weeklyObjectivesButton.disabled = false;
    }
  } catch (error) {
    console.error('loadLessons error:', error);
    updateStatus('Error loading lessons from Supabase', true);
  }
}

function subscribeToLessonChanges() {
  if (lessonRealtimeChannel) return;

  lessonRealtimeChannel = supabaseClient
    .channel('lesson-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'lessons' }, () => {
      clearTimeout(lessonRealtimeRefreshTimer);
      lessonRealtimeRefreshTimer = setTimeout(() => loadLessons({ silent: true }), 200);
    })
    .subscribe((status, error) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.error('Lesson realtime subscription failed:', error || status);
        updateStatus('Live updates unavailable; check Supabase Realtime settings', true);
      }
    });
}

function renderEventsOnCalendar() {
  calendar.removeAllEvents();
  const events = lessonsData.flatMap(lesson => {
    let dateStr = '';
    if (lesson.date) {
      dateStr = String(lesson.date).split('T').at(0);
    }
    const gradeId = lesson.grade || 'general';
    const color = getGradeColor(gradeId);
    return getLessonTimeSlots(lesson).map((slot, slotIndex) => {
      const startTime = slot.startTime || (slotIndex === 0 ? '09:00' : '');
      const endTime = slot.endTime || (slotIndex === 0 ? '10:00' : '');
      if (!startTime || !endTime) return null;
      return {
        id: slotIndex === 0 ? String(lesson.id) : `${lesson.id}::slot::${slotIndex}`,
        title: `${lesson.title || 'Untitled'} (${lesson.subject || 'General'})`,
        start: `${dateStr}T${startTime}:00`,
        end: `${dateStr}T${endTime}:00`,
        backgroundColor: color.bg,
        borderColor: color.border,
        sortOrder: getLessonSortOrder(lesson),
        extendedProps: { sortOrder: getLessonSortOrder(lesson), lessonId: String(lesson.id), slotIndex }
      };
    }).filter(Boolean);
  });
  calendar.addEventSource(events.flat());
}

// Serializes any operation that reorders/saves lessons sharing a time slot (calendar
// drags, modal reorder panel) so overlapping async saves can't complete out of order
// and clobber each other's changes when the user reorders quickly in succession.
let lessonMutationQueue = Promise.resolve();
function enqueueLessonMutation(taskFn) {
  const run = lessonMutationQueue.then(taskFn, taskFn);
  lessonMutationQueue = run.catch(() => { });
  return run;
}

// Remembers the same-time-slot lesson order present before a calendar drag begins,
// so drag stop can tell whether the visual left-to-right order actually changed.
let calendarDragOriginalOrder = null;
let calendarDragSlotInfo = null;

function getSameSlotIds(date, time, excludeId) {
  return lessonsData
    .filter(l => {
      if (excludeId !== undefined && String(l.id) === String(excludeId)) return false;
      const d = l.date ? String(l.date).split('T').at(0) : '';
      const t = getLessonTimeSlots(l)[0].startTime || '00:00';
      return d === date && t === time;
    })
    .map(l => String(l.id));
}

function handleCalendarEventDragStart(info) {
  const lessonId = String(info.event.extendedProps.lessonId || info.event.id);
  const slotIndex = Number(info.event.extendedProps.slotIndex || 0);
  const lesson = lessonsData.find(l => String(l.id) === lessonId);
  if (!lesson) { calendarDragOriginalOrder = null; return; }
  const date = lesson.date ? String(lesson.date).split('T').at(0) : '';
  const slot = getLessonTimeSlots(lesson)[slotIndex];
  const time = slot ? slot.startTime : (formatTimeForInput(lesson.startTime) || '00:00');
  const movedId = lessonId;
  calendarDragSlotInfo = { lessonId, slotIndex, date, startTime: time, endTime: slot ? slot.endTime : '' };
  if (slotIndex > 0) {
    calendarDragOriginalOrder = null;
    return;
  }
  const lefts = new Map();
  getSameSlotIds(date, time).forEach(id => {
    const el = id === movedId && info.el ? info.el : document.querySelector(`.fc-event[data-lesson-id="${CSS.escape(id)}"][data-slot-index="0"]`);
    lefts.set(id, el ? el.getBoundingClientRect().left : null);
  });
  // Visible left-to-right order, since lessons with equal sortOrder are laid out by FullCalendar's own tiebreak.
  const ids = [...lefts.keys()].sort((a, b) => {
    if (lefts.get(a) !== null && lefts.get(b) !== null && lefts.get(a) !== lefts.get(b)) return lefts.get(a) - lefts.get(b);
    return getLessonSortOrder(lessonsData.find(l => String(l.id) === a)) - getLessonSortOrder(lessonsData.find(l => String(l.id) === b));
  });
  calendarDragOriginalOrder = { date, time, ids };

  setupCalendarDragIndicator(date, time, info.event.id);
}

// Live drop-position feedback: a vertical bar that tracks the pointer and
// snaps to the gap between same-slot siblings where the lesson would land.
let calendarDragIndicatorEl = null;
let calendarDragMoveHandler = null;
let calendarDragIndicatorRects = null;

function setupCalendarDragIndicator(date, time, movedId) {
  const siblingIds = getSameSlotIds(date, time, movedId);
  if (siblingIds.length === 0) return;

  const rects = siblingIds
    .map(id => document.querySelector(`.fc-event[data-lesson-id="${CSS.escape(id)}"][data-slot-index="0"]`))
    .filter(Boolean)
    .map(el => el.getBoundingClientRect())
    .sort((a, b) => a.left - b.left);
  if (rects.length === 0) return;

  calendarDragIndicatorRects = rects;

  const indicator = document.createElement('div');
  indicator.id = 'calendar-drag-indicator';
  indicator.style.cssText = `position:fixed; top:${rects[0].top}px; height:${rects[0].height}px; width:3px; background:#4f46e5; border-radius:2px; z-index:9999; pointer-events:none; box-shadow:0 0 5px rgba(79,70,229,0.9); display:none;`;
  document.body.appendChild(indicator);
  calendarDragIndicatorEl = indicator;

  calendarDragMoveHandler = (e) => {
    const x = typeof e.clientX === 'number' ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : null);
    if (typeof x !== 'number' || !calendarDragIndicatorRects || !calendarDragIndicatorEl) return;

    let insertIndex = calendarDragIndicatorRects.findIndex(r => x < (r.left + r.right) / 2);
    if (insertIndex === -1) insertIndex = calendarDragIndicatorRects.length;

    const targetX = insertIndex === 0
      ? calendarDragIndicatorRects[0].left
      : insertIndex === calendarDragIndicatorRects.length
        ? calendarDragIndicatorRects[calendarDragIndicatorRects.length - 1].right
        : (calendarDragIndicatorRects[insertIndex - 1].right + calendarDragIndicatorRects[insertIndex].left) / 2;

    calendarDragIndicatorEl.style.left = `${targetX - 1.5}px`;
    calendarDragIndicatorEl.style.display = 'block';
  };
  document.addEventListener('pointermove', calendarDragMoveHandler);
  document.addEventListener('touchmove', calendarDragMoveHandler, { passive: true });
}

function teardownCalendarDragIndicator() {
  if (calendarDragMoveHandler) {
    document.removeEventListener('pointermove', calendarDragMoveHandler);
    document.removeEventListener('touchmove', calendarDragMoveHandler);
    calendarDragMoveHandler = null;
  }
  if (calendarDragIndicatorEl) {
    calendarDragIndicatorEl.remove();
    calendarDragIndicatorEl = null;
  }
  calendarDragIndicatorRects = null;
}

// Handles dragging a lesson event directly on the calendar.
// Moving to an empty slot changes its date/time like a normal drag.
// Dropping onto the same slot as other lessons (including left/right within
// the same time) inserts it among them based on where the mouse was released,
// since FullCalendar's own layout doesn't reflect drop position for same-slot events.
// Extracts the drop details synchronously (FullCalendar's info.event may become
// stale once other queued moves rebuild the calendar) and queues the actual
// reorder/save so overlapping drags can't race and clobber each other's writes.
let calendarPendingRelease = null;

// eventDragStop always fires (with the pointer position) but eventDrop only fires when the
// date/time changed, so a same-slot reorder is applied here if no eventDrop follows.
function handleCalendarEventDragRelease(info) {
  teardownCalendarDragIndicator();

  const dropX = info.jsEvent && typeof info.jsEvent.clientX === 'number'
    ? info.jsEvent.clientX
    : (info.jsEvent && info.jsEvent.changedTouches && info.jsEvent.changedTouches[0] ? info.jsEvent.changedTouches[0].clientX : null);
  const release = {
    movedId: String(info.event.extendedProps.lessonId || info.event.id),
    slotInfo: calendarDragSlotInfo,
    dropX,
    dropped: false
  };
  calendarDragSlotInfo = null;
  calendarPendingRelease = release;

  setTimeout(() => {
    if (calendarPendingRelease === release) calendarPendingRelease = null;
    const priorOrder = calendarDragOriginalOrder;
    if (release.dropped || !priorOrder) return;
    calendarDragOriginalOrder = null;
    enqueueLessonMutation(() => applyCalendarEventMove({
      movedId: release.movedId,
      newDate: priorOrder.date,
      newStartTime: priorOrder.time,
      newEndTime: release.slotInfo ? release.slotInfo.endTime : formatTimeForInput((lessonsData.find(l => String(l.id) === release.movedId) || {}).endTime),
      slotIndex: release.slotInfo ? release.slotInfo.slotIndex : 0,
      slotInfo: release.slotInfo,
      dropX: release.dropX,
      priorOrder
    }));
  }, 0);
}

function handleCalendarEventDragStop(info) {
  teardownCalendarDragIndicator();

  const movedId = String(info.event.extendedProps.lessonId || info.event.id);
  let dropX = null;
  const pendingRelease = calendarPendingRelease && calendarPendingRelease.movedId === movedId
    ? calendarPendingRelease
    : null;
  if (pendingRelease) {
    pendingRelease.dropped = true;
    dropX = pendingRelease.dropX;
  }
  const newDate = info.event.startStr.split('T').at(0);
  const newStartTime = formatTimeForInput(info.event.startStr.split('T').at(1));
  const newEndTime = formatTimeForInput(info.event.endStr ? info.event.endStr.split('T').at(1) : '') || newStartTime;
  const priorOrder = calendarDragOriginalOrder;
  calendarDragOriginalOrder = null;
  const slotInfo = (pendingRelease && pendingRelease.slotInfo) || calendarDragSlotInfo;
  calendarDragSlotInfo = null;
  const lesson = lessonsData.find(item => String(item.id) === movedId);
  const slotIndex = slotInfo ? slotInfo.slotIndex : Number(info.event.extendedProps.slotIndex || 0);
  const effectiveSlotInfo = slotInfo || (lesson ? {
    lessonId: movedId,
    slotIndex,
    date: lesson.date ? String(lesson.date).split('T').at(0) : '',
    startTime: getLessonTimeSlots(lesson)[slotIndex]?.startTime || '',
    endTime: getLessonTimeSlots(lesson)[slotIndex]?.endTime || ''
  } : null);

  const move = { movedId, newDate, newStartTime, newEndTime, dropX, priorOrder, slotIndex, slotInfo: effectiveSlotInfo };
  if (effectiveSlotInfo && effectiveSlotInfo.date && effectiveSlotInfo.date !== newDate) {
    showCalendarMoveChoice(move);
    return;
  }

  enqueueLessonMutation(() => applyCalendarEventMove(move));
}

function getTimeMinuteNumber(time) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

function shiftTimeByMinutes(time, delta) {
  const shifted = (getTimeMinuteNumber(time) + delta + 1440) % 1440;
  return `${String(Math.floor(shifted / 60)).padStart(2, '0')}:${String(shifted % 60).padStart(2, '0')}`;
}

async function applyCalendarEventMove({ movedId, newDate, newStartTime, newEndTime, dropX, priorOrder, slotIndex = 0, slotInfo }) {
  const movedLesson = lessonsData.find(l => String(l.id) === movedId);
  if (!movedLesson) return;

  const existingSlots = getLessonTimeSlots(movedLesson);
  const oldSlot = slotInfo || {
    date: movedLesson.date ? String(movedLesson.date).split('T').at(0) : '',
    startTime: existingSlots[slotIndex] ? existingSlots[slotIndex].startTime : '',
    endTime: existingSlots[slotIndex] ? existingSlots[slotIndex].endTime : ''
  };
  const timeChanged = oldSlot.date !== newDate || oldSlot.startTime !== newStartTime;

  const siblingIds = slotIndex === 0 ? getSameSlotIds(newDate, newStartTime, movedId) : [];
  if (slotIndex > 0 && !timeChanged) return;
  if (slotIndex === 0 && siblingIds.length === 0 && !timeChanged) return;

  // Default to simply appending the lesson to the target slot. This guarantees the
  // date/time move and group membership are always applied even if the fancier
  // drop-position calculation below fails for any reason (it must never block this).
  let orderedIds = slotIndex === 0 ? [...siblingIds, movedId] : [movedId];

  if (slotIndex === 0 && siblingIds.length > 0) {
    try {
      // Wait a frame for FullCalendar to settle sibling column widths after the drop
      await new Promise(resolve => requestAnimationFrame(resolve));

      // Siblings keep their own rendered positions during the drag, so their
      // rects reliably reflect the visual column order to insert the dropped lesson into.
      const siblingRects = siblingIds
        .map(id => {
          const el = document.querySelector(`.fc-event[data-lesson-id="${CSS.escape(id)}"][data-slot-index="0"]`);
          return el ? { id, rect: el.getBoundingClientRect() } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.rect.left - b.rect.left);

      if (siblingRects.length === siblingIds.length) {
        let insertIndex = siblingRects.length;
        if (dropX !== null) {
          insertIndex = siblingRects.findIndex(s => dropX < (s.rect.left + s.rect.right) / 2);
          if (insertIndex === -1) insertIndex = siblingRects.length;
        }
        const positioned = siblingRects.map(s => s.id);
        positioned.splice(insertIndex, 0, movedId);
        orderedIds = positioned;
      }
    } catch (err) {
      console.error('Drop-position calculation failed, appending lesson to the slot instead:', err);
    }
  }

  if (!timeChanged && slotIndex === 0 && priorOrder && JSON.stringify(orderedIds) === JSON.stringify(priorOrder.ids)) return;

  const minuteDelta = getTimeMinuteNumber(newStartTime) - getTimeMinuteNumber(oldSlot.startTime);
  const shiftedSlots = existingSlots.map((slot, index) => index === slotIndex
    ? { startTime: newStartTime, endTime: newEndTime }
    : {
      startTime: shiftTimeByMinutes(slot.startTime, minuteDelta),
      endTime: shiftTimeByMinutes(slot.endTime, minuteDelta)
    });
  movedLesson.date = newDate;
  movedLesson.startTime = shiftedSlots[0].startTime;
  movedLesson.endTime = shiftedSlots[0].endTime;
  const lessonMaterials = parseMaterialsField(movedLesson.materials);
  lessonMaterials.timeSlots = shiftedSlots.slice(1);
  movedLesson.materials = lessonMaterials;

  try {
    const group = slotIndex === 0
      ? orderedIds.map(id => lessonsData.find(l => String(l.id) === id)).filter(Boolean)
      : [movedLesson];

    const payloads = group.map((lesson, index) => {
      const mat = parseMaterialsField(lesson.materials);
      mat.sortOrder = index + 1;

      return {
        id: String(lesson.id),
        title: lesson.title || '',
        subject: lesson.subject || '',
        grade: lesson.grade || '',
        date: lesson.date ? String(lesson.date).split('T').at(0) : '',
        startTime: formatTimeForInput(lesson.startTime),
        endTime: formatTimeForInput(lesson.endTime),
        objectives: parseListField(lesson.objectives),
        procedure: parseProcedureField(lesson.procedure),
        assessment: parseListField(lesson.assessment),
        materials: mat,
        status: lesson.status || 'Scheduled'
      };
    });

    payloads.forEach(updated => {
      const idx = lessonsData.findIndex(l => String(l.id) === String(updated.id));
      if (idx !== -1) {
        // Preserve original lesson structure, only update materials and time fields
        lessonsData[idx].materials = updated.materials;
        lessonsData[idx].date = updated.date;
        lessonsData[idx].startTime = updated.startTime;
        lessonsData[idx].endTime = updated.endTime;
      }
    });

    updateStatus('Saving lesson order...');
    const { error } = await supabaseClient.from('lessons').upsert(payloads);
    if (error) throw error;
    updateStatus('All changes synced');
  } catch (err) {
    console.error('Calendar drag reorder error:', err);
    updateStatus('Error saving lesson order', true);
  } finally {
    // Keep an open edit modal / reorder panel in sync with calendar-driven changes,
    // regardless of whether the fuller group save above succeeded.
    renderEventsOnCalendar();
    renderSameTimeReorderList();
    updateModalNavControls();
  }
}

function showCalendarMoveChoice(move) {
  const lesson = lessonsData.find(item => String(item.id) === move.movedId);
  if (!lesson) {
    renderEventsOnCalendar();
    return;
  }

  pendingCalendarMoveChoice = move;
  const title = lesson.title || 'Untitled lesson';
  const targetDate = new Date(`${move.newDate}T00:00:00`).toLocaleDateString();
  document.getElementById('calendar-move-choice-message').textContent =
    `"${title}" was dropped on ${targetDate} at ${move.newStartTime}. Move the existing plan or create a copy?`;
  document.getElementById('calendar-move-choice-modal').classList.remove('hidden');
  document.getElementById('calendar-move-choice-move').focus();
}

function closeCalendarMoveChoice() {
  document.getElementById('calendar-move-choice-modal').classList.add('hidden');
  pendingCalendarMoveChoice = null;
}

function cancelCalendarMoveChoice() {
  closeCalendarMoveChoice();
  renderEventsOnCalendar();
}

async function moveCalendarPlan(choice) {
  const move = pendingCalendarMoveChoice;
  if (!move) return;
  closeCalendarMoveChoice();

  if (choice === 'move') {
    await enqueueLessonMutation(() => applyCalendarEventMove(move));
    return;
  }

  await enqueueLessonMutation(async () => {
    const source = lessonsData.find(item => String(item.id) === move.movedId);
    if (!source) {
      renderEventsOnCalendar();
      return;
    }

    const sourceSlots = getLessonTimeSlots(source);
    const minuteDelta = getTimeMinuteNumber(move.newStartTime) - getTimeMinuteNumber(move.slotInfo.startTime);
    const shiftedSlots = sourceSlots.map((slot, index) => index === move.slotIndex
      ? { startTime: move.newStartTime, endTime: move.newEndTime }
      : {
        startTime: shiftTimeByMinutes(slot.startTime, minuteDelta),
        endTime: shiftTimeByMinutes(slot.endTime, minuteDelta)
      });
    const materials = parseMaterialsField(source.materials);
    const targetSiblings = getSameSlotIds(move.newDate, shiftedSlots[0].startTime);
      const targetSortOrders = targetSiblings.map(id => getLessonSortOrder(lessonsData.find(item => String(item.id) === id)));
    materials.sortOrder = targetSortOrders.length ? Math.max(...targetSortOrders) + 1 : getLessonSortOrder(source);
    materials.timeSlots = shiftedSlots.slice(1);

    const duplicate = {
      id: `lp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      title: source.title || '',
      subject: source.subject || '',
      grade: source.grade || '',
      date: move.newDate,
      startTime: shiftedSlots[0].startTime,
      endTime: shiftedSlots[0].endTime,
      objectives: [...parseListField(source.objectives)],
      procedure: parseProcedureField(source.procedure).map(step => ({ ...step, completed: false })),
      assessment: [...parseListField(source.assessment)],
      materials: {
        ...materials,
        textList: [...materials.textList],
        links: materials.links.map(link => ({ ...link }))
      },
      status: 'Scheduled'
    };

    updateStatus('Duplicating lesson...');
    try {
      const { error } = await supabaseClient.from('lessons').upsert(duplicate);
      if (error) throw error;
      lessonsData.push(duplicate);
      renderEventsOnCalendar();
      updateStatus('Lesson duplicated');
    } catch (error) {
      console.error('Calendar lesson duplication error:', error);
      renderEventsOnCalendar();
      updateStatus('Error duplicating lesson', true);
    }
  });
}

window.handleCalendarEventDragStart = handleCalendarEventDragStart;
window.handleCalendarEventDragStop = handleCalendarEventDragStop;

// Robust JSON Parsing Helpers
function safeJsonParse(raw) {
  if (!raw) return null;
  let parsed = raw;
  try {
    while (typeof parsed === 'string') {
      let temp = JSON.parse(parsed);
      if (temp === parsed) break;
      parsed = temp;
    }
  } catch (e) {
    return raw;
  }
  return parsed;
}

function parseListField(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  const parsed = safeJsonParse(raw);
  if (Array.isArray(parsed)) return parsed;
  if (typeof parsed === 'string') {
    return parsed.split('\n').map(s => s.trim()).filter(Boolean);
  }
  return [];
}

function parseProcedureField(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map(item => typeof item === 'object' && item !== null ? item : { text: String(item), completed: false });
  }
  const parsed = safeJsonParse(raw);
  if (Array.isArray(parsed)) {
    return parsed.map(item => typeof item === 'object' && item !== null ? item : { text: String(item), completed: false });
  }
  if (typeof parsed === 'string') {
    return parsed.split('\n').map(s => s.trim()).filter(Boolean).map(text => ({ text, completed: false }));
  }
  return [];
}

function parseMaterialsField(raw) {
  if (!raw) return { textList: [], links: [], sortOrder: 1, timeSlots: [], isReusable: false, reusableAt: null };
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    return {
      textList: Array.isArray(raw.textList) ? raw.textList : (raw.text ? [raw.text] : []),
      links: Array.isArray(raw.links) ? raw.links : [],
      sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : 1,
      timeSlots: normalizeExtraTimeSlots(raw.timeSlots),
      isReusable: raw.isReusable === true,
      reusableAt: typeof raw.reusableAt === 'string' ? raw.reusableAt : null
    };
  }
  const parsed = safeJsonParse(raw);
  if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed)) {
      return { textList: parsed.map(String), links: [], sortOrder: 1, timeSlots: [], isReusable: false, reusableAt: null };
    }
    return {
      textList: Array.isArray(parsed.textList) ? parsed.textList : (parsed.text ? [parsed.text] : []),
      links: Array.isArray(parsed.links) ? parsed.links : [],
      sortOrder: typeof parsed.sortOrder === 'number' ? parsed.sortOrder : 1,
      timeSlots: normalizeExtraTimeSlots(parsed.timeSlots),
      isReusable: parsed.isReusable === true,
      reusableAt: typeof parsed.reusableAt === 'string' ? parsed.reusableAt : null
    };
  }
  return { textList: [], links: [], sortOrder: 1, timeSlots: [], isReusable: false, reusableAt: null };
}

function normalizeExtraTimeSlots(slots) {
  if (!Array.isArray(slots)) return [];
  return slots
    .filter(slot => slot && typeof slot === 'object')
    .map(slot => ({
      startTime: formatTimeForInput(slot.startTime),
      endTime: formatTimeForInput(slot.endTime)
    }));
}

function getLessonTimeSlots(lesson) {
  const materials = parseMaterialsField(lesson.materials);
  return [
    { startTime: formatTimeForInput(lesson.startTime), endTime: formatTimeForInput(lesson.endTime) },
    ...materials.timeSlots
  ];
}

function renderExtraTimeSlots() {
  const container = document.getElementById('extra-time-slots-container');
  if (!container) return;
  container.innerHTML = currentExtraTimeSlots.map((slot, index) => `
    <div class="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-md border border-slate-200 bg-white p-2" data-extra-time-slot="${index}">
      <label class="text-[11px] font-medium text-slate-600">Start
        ${renderTimeControlMarkup(slot.startTime, 'startTime', index)}
      </label>
      <label class="text-[11px] font-medium text-slate-600">End
        ${renderTimeControlMarkup(slot.endTime, 'endTime', index)}
      </label>
      <button type="button" data-remove-time-slot="${index}" title="Remove time slot" aria-label="Remove additional time slot ${index + 1}"
        class="mb-0.5 rounded border border-slate-300 px-2 py-1.5 text-sm text-slate-600 hover:bg-red-50 hover:text-red-700">&times;</button>
    </div>
  `).join('');
}

function commitPendingInputs() {
  const objInput = document.getElementById('lesson-objectives-input');
  if (objInput && objInput.value.trim()) {
    currentObjectives.push(objInput.value.trim());
    objInput.value = '';
    renderObjectivesBadges();
  }

  const assessInput = document.getElementById('lesson-assessment-input');
  if (assessInput && assessInput.value.trim()) {
    currentAssessment.push(assessInput.value.trim());
    assessInput.value = '';
    renderAssessmentBadges();
  }

  const matInput = document.getElementById('lesson-materials-input');
  if (matInput && matInput.value.trim()) {
    currentMaterialsText.push(matInput.value.trim());
    matInput.value = '';
    renderMaterialsBadges();
  }

  const procInput = document.getElementById('lesson-procedure-input');
  if (procInput && procInput.value.trim()) {
    currentProcedure.push({ text: procInput.value.trim(), completed: false });
    procInput.value = '';
    renderProcedureChecklist();
  }
}

// Helper to safely extract sortOrder from a lesson object or its materials
function getLessonSortOrder(lesson) {
  if (!lesson) return 1;
  const mat = parseMaterialsField(lesson.materials);
  if (typeof mat.sortOrder === 'number') return mat.sortOrder;
  if (typeof lesson.sortOrder === 'number') return lesson.sortOrder;
  return 1;
}

// Modal Lesson Navigation Helpers
function getSortedLessons() {
  return [...lessonsData].sort((a, b) => {
    const dateA = a.date ? String(a.date).split('T').at(0) : '';
    const dateB = b.date ? String(b.date).split('T').at(0) : '';
    if (dateA !== dateB) return dateA.localeCompare(dateB);

    const timeA = formatTimeForInput(a.startTime) || '00:00';
    const timeB = formatTimeForInput(b.startTime) || '00:00';
    if (timeA !== timeB) return timeA.localeCompare(timeB);

    return getLessonSortOrder(a) - getLessonSortOrder(b);
  });
}

function updateModalNavControls() {
  const counterEl = document.getElementById('lesson-nav-counter');
  const navBox = document.getElementById('modal-nav-controls');
  const prevBtn = document.getElementById('prev-lesson-btn');
  const nextBtn = document.getElementById('next-lesson-btn');

  if (!currentEditingLessonId) {
    if (counterEl) counterEl.classList.add('hidden');
    if (navBox) navBox.classList.add('hidden');
    return;
  }

  const sorted = getSortedLessons();
  const overallIndex = sorted.findIndex(l => String(l.id) === String(currentEditingLessonId));

  if (overallIndex === -1) {
    if (counterEl) counterEl.classList.add('hidden');
    if (navBox) navBox.classList.add('hidden');
    return;
  }

  const group = getSameTimeLessons();
  const slotIndex = group.findIndex(l => String(l.id) === String(currentEditingLessonId));
  const activeSlotIndex = slotIndex !== -1 ? slotIndex : 0;
  const activeGroupCount = group.length > 0 ? group.length : 1;

  if (counterEl) {
    counterEl.innerText = `Lesson ${activeSlotIndex + 1} of ${activeGroupCount} ▾`;
    counterEl.classList.remove('hidden');
  }
  if (navBox) {
    navBox.classList.remove('hidden');
  }

  if (prevBtn) prevBtn.disabled = overallIndex <= 0;
  if (nextBtn) nextBtn.disabled = overallIndex >= sorted.length - 1;
}

function toggleSameTimeReorderPanel() {
  const panel = document.getElementById('same-time-reorder-panel');
  if (!panel) return;
  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) {
    renderSameTimeReorderList();
  }
}

function getSameTimeLessons() {
  if (!currentEditingLessonId) return [];
  const current = lessonsData.find(l => String(l.id) === String(currentEditingLessonId));
  if (!current) return [];

  const curDate = current.date ? String(current.date).split('T').at(0) : '';
  const curTime = formatTimeForInput(current.startTime) || '00:00';

  return getSortedLessons().filter(l => {
    const d = l.date ? String(l.date).split('T').at(0) : '';
    const t = formatTimeForInput(l.startTime) || '00:00';
    return d === curDate && t === curTime;
  });
}

function renderSameTimeReorderList() {
  const container = document.getElementById('same-time-lessons-list');
  if (!container) return;

  const sameTimeLessons = getSameTimeLessons();
  
  if (sameTimeLessons.length <= 1) {
    container.innerHTML = `<p class="text-xs text-slate-400 italic py-1">No other lessons scheduled at this exact time.</p>`;
    return;
  }

  const html = sameTimeLessons.map((lesson, idx) => {
    const gradeStudent = getGradeStudentById(lesson.grade) || gradeStudents.find(g => g.name === 'General');
    const bgColor = gradeStudent?.bg || '#f1f5f9';
    const borderColor = gradeStudent?.border || '#cbd5e1';
    const gradeName = gradeStudent?.name || 'General';
    
    return `
    <div class="same-time-lesson-item flex items-center justify-center p-2 bg-slate-50 border border-slate-200 rounded text-xs cursor-grab active:cursor-grabbing hover:border-indigo-300 ${String(lesson.id) === String(currentEditingLessonId) ? 'ring-1 ring-indigo-500 bg-indigo-50/50' : ''}" data-index="${idx}">
      <span class="text-slate-400 font-bold select-none mr-2">⠿</span>
      <span class="text-sm font-medium px-3 py-1.5 rounded border" style="background-color: ${bgColor}; border-color: ${borderColor}; color: #1e293b;">${escapeHtml(gradeName)}</span>
    </div>
  `;
  }).join('');
  
  container.innerHTML = html;
  
  // Attach drag listeners to all items
  document.querySelectorAll('.same-time-lesson-item').forEach(item => {
    item.draggable = true;
    item.addEventListener('dragstart', (e) => {
      const idx = parseInt(item.dataset.index);
      draggedSameTimeIndex = idx;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/html', item.innerHTML);
      item.style.opacity = '0.5';
    });
    
    item.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      item.style.borderColor = '#4f46e5';
    });
    
    item.addEventListener('dragleave', (e) => {
      item.style.borderColor = '';
    });
    
    item.addEventListener('drop', async (e) => {
      const targetIdx = parseInt(item.dataset.index);
      e.preventDefault();
      e.stopPropagation();
      item.style.borderColor = '';
      
      if (draggedSameTimeIndex === null || draggedSameTimeIndex === targetIdx) {
        return;
      }

      const group = getSameTimeLessons();
      const [moved] = group.splice(draggedSameTimeIndex, 1);
      group.splice(targetIdx, 0, moved);

      // Prepare database payloads storing sortOrder safely inside materials
      const payloads = group.map((lesson, index) => {
        const mat = parseMaterialsField(lesson.materials);
        mat.sortOrder = index + 1;

        return {
          id: String(lesson.id),
          title: lesson.title || '',
          subject: lesson.subject || '',
          grade: lesson.grade || '',
          date: lesson.date ? String(lesson.date).split('T').at(0) : '',
          startTime: formatTimeForInput(lesson.startTime),
          endTime: formatTimeForInput(lesson.endTime),
          objectives: parseListField(lesson.objectives),
          procedure: parseProcedureField(lesson.procedure),
          assessment: parseListField(lesson.assessment),
          materials: mat,
          status: lesson.status || 'Scheduled'
        };
      });

      draggedSameTimeIndex = null;

      // 1. Update local app memory state FIRST - preserve original lesson structure, just update materials
      payloads.forEach(updated => {
        const idx = lessonsData.findIndex(l => String(l.id) === String(updated.id));
        if (idx !== -1) {
          lessonsData[idx].materials = updated.materials;
        }
      });

      // 2. Re-render UI views with the updated order
      renderSameTimeReorderList();
      updateModalNavControls();
      renderEventsOnCalendar();

      // 3. Persist to Supabase
      updateStatus('Saving lesson order...');
      try {
        const { error } = await enqueueLessonMutation(() => supabaseClient.from('lessons').upsert(payloads));
        if (error) throw error;
        updateStatus('Lesson order saved');
      } catch (err) {
        console.error('Reorder error:', err);
        updateStatus('Error saving lesson order', true);
      }
    });
    
    item.addEventListener('dragend', (e) => {
      item.style.opacity = '1';
      item.style.borderColor = '';
      draggedSameTimeIndex = null;
    });
  });
}

function handleSameTimeDragStart(e, idx) {
  draggedSameTimeIndex = idx;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/html', e.currentTarget.innerHTML);
}

function handleSameTimeDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}

async function handleSameTimeDrop(e, targetIdx) {
  e.preventDefault();
  e.stopPropagation();
  if (draggedSameTimeIndex === null || draggedSameTimeIndex === targetIdx) {
    return;
  }

  const group = getSameTimeLessons();
  const [moved] = group.splice(draggedSameTimeIndex, 1);
  group.splice(targetIdx, 0, moved);

  // Prepare database payloads storing sortOrder safely inside materials
  const payloads = group.map((lesson, index) => {
    const mat = parseMaterialsField(lesson.materials);
    mat.sortOrder = index + 1;

    return {
      id: String(lesson.id),
      title: lesson.title || '',
      subject: lesson.subject || '',
      grade: lesson.grade || '',
      date: lesson.date ? String(lesson.date).split('T').at(0) : '',
      startTime: formatTimeForInput(lesson.startTime),
      endTime: formatTimeForInput(lesson.endTime),
      objectives: parseListField(lesson.objectives),
      procedure: parseProcedureField(lesson.procedure),
      assessment: parseListField(lesson.assessment),
      materials: mat,
      status: lesson.status || 'Scheduled'
    };
  });

  draggedSameTimeIndex = null;

  // 1. Update local app memory state FIRST - preserve original lesson structure, just update materials
  payloads.forEach(updated => {
    const idx = lessonsData.findIndex(l => String(l.id) === String(updated.id));
    if (idx !== -1) {
      lessonsData[idx].materials = updated.materials;
    }
  });

  // 2. Re-render UI views with the updated order
  renderSameTimeReorderList();
  updateModalNavControls();
  renderEventsOnCalendar();

  // 3. Persist to Supabase
  updateStatus('Saving lesson order...');
  try {
    const { error } = await enqueueLessonMutation(() => supabaseClient.from('lessons').upsert(payloads));
    if (error) throw error;
    updateStatus('Lesson order saved');
  } catch (err) {
    console.error('Reorder error:', err);
    updateStatus('Error saving lesson order', true);
  }
}

function handleSameTimeDragEnd(e) {
  draggedSameTimeIndex = null;
}

window.toggleSameTimeReorderPanel = toggleSameTimeReorderPanel;
window.handleSameTimeDragStart = handleSameTimeDragStart;
window.handleSameTimeDragOver = handleSameTimeDragOver;
window.handleSameTimeDrop = handleSameTimeDrop;
window.handleSameTimeDragEnd = handleSameTimeDragEnd;
window.renderSameTimeReorderList = renderSameTimeReorderList;

function getClearEntries(section) {
  switch (section) {
    case 'objectives': return currentObjectives.map((text, idx) => ({ key: `item-${idx}`, text }));
    case 'assessment': return currentAssessment.map((text, idx) => ({ key: `item-${idx}`, text }));
    case 'materials': return [
      ...currentMaterialsText.map((text, idx) => ({ key: `item-${idx}`, text })),
      ...attachedLinks.map((link, idx) => ({ key: `link-${idx}`, text: `Link: ${link.title}` }))
    ];
    case 'procedure': return currentProcedure.map((step, idx) => ({ key: `item-${idx}`, text: step.text }));
  }
}

function renderClearSection(section) {
  const renderers = {
    objectives: renderObjectivesBadges,
    assessment: renderAssessmentBadges,
    materials: renderMaterialsBadges,
    procedure: renderProcedureChecklist
  };
  renderers[section]();
}

function renderClearControls(section) {
  const controls = document.getElementById(`${section}-clear-controls`);
  const selection = clearSelections[section];
  const state = selection ? `selecting-${selection.size}` : `idle-${getClearEntries(section).length > 0}`;
  if (controls.dataset.clearState === state) return;
  controls.dataset.clearState = state;
  if (!selection) {
    controls.innerHTML = `<button type="button" onclick="startClearSection('${section}')" ${getClearEntries(section).length ? '' : 'disabled'}
      class="text-xs font-semibold text-red-600 hover:text-red-800 disabled:text-slate-400 disabled:cursor-not-allowed">Clear...</button>`;
    return;
  }
  controls.innerHTML = `
    <div class="flex flex-wrap items-center gap-3 text-xs">
      <span class="text-slate-600">Select items to remove:</span>
      <button type="button" onclick="clearSection('${section}', false)" ${selection.size ? '' : 'disabled'}
        class="font-semibold text-red-600 hover:text-red-800 disabled:text-slate-400 disabled:cursor-not-allowed">Clear selected (${selection.size})</button>
      <button type="button" onclick="clearSection('${section}', true)"
        class="font-semibold text-red-600 hover:text-red-800">Clear all</button>
      <button type="button" onclick="cancelClearSection('${section}')"
        class="font-semibold text-slate-600 hover:text-slate-900">Cancel</button>
    </div>`;
}

function renderClearChoices(section, container) {
  renderClearControls(section);
  const selection = clearSelections[section];
  if (!selection) return false;
  container.innerHTML = getClearEntries(section).map(entry => `
    <label class="flex w-full items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800">
      <input type="checkbox" ${selection.has(entry.key) ? 'checked' : ''}
        onchange="toggleClearSelection('${section}', '${entry.key}', this.checked)"
        class="h-4 w-4 flex-shrink-0 rounded border-slate-300 text-red-600">
      <span class="min-w-0 break-words">${escapeHtml(entry.text)}</span>
    </label>`).join('');
  return true;
}

function startClearSection(section) {
  clearSelections[section] = new Set();
  renderClearSection(section);
}

function cancelClearSection(section) {
  delete clearSelections[section];
  renderClearSection(section);
}

function toggleClearSelection(section, key, checked) {
  if (checked) clearSelections[section].add(key);
  else clearSelections[section].delete(key);
  renderClearControls(section);
}

function clearSection(section, all) {
  const selected = clearSelections[section];
  if (!selected || (!all && !selected.size)) return;
  const keep = (prefix, idx) => !all && !selected.has(`${prefix}-${idx}`);
  switch (section) {
    case 'objectives': currentObjectives = currentObjectives.filter((_, idx) => keep('item', idx)); break;
    case 'assessment': currentAssessment = currentAssessment.filter((_, idx) => keep('item', idx)); break;
    case 'materials':
      currentMaterialsText = currentMaterialsText.filter((_, idx) => keep('item', idx));
      attachedLinks = attachedLinks.filter((_, idx) => keep('link', idx));
      break;
    case 'procedure': currentProcedure = currentProcedure.filter((_, idx) => keep('item', idx)); break;
  }
  cancelClearSection(section);
}

async function navigateLesson(offset) {
  if (!currentEditingLessonId) return;

  const sorted = getSortedLessons();
  const currentIndex = sorted.findIndex(l => String(l.id) === String(currentEditingLessonId));
  if (currentIndex === -1) return;

  const targetIndex = currentIndex + offset;
  if (targetIndex < 0 || targetIndex >= sorted.length) return;

  commitPendingInputs();
  const currentSortOrder = getLessonSortOrder(lessonsData.find(l => String(l.id) === String(document.getElementById('lesson-id').value)) || {});

  const payload = {
    id: document.getElementById('lesson-id').value,
    title: document.getElementById('lesson-title').value,
    subject: document.getElementById('lesson-subject').value,
    grade: document.getElementById('lesson-grade').value,
    date: document.getElementById('lesson-date').value,
    startTime: document.getElementById('lesson-start').value,
    endTime: document.getElementById('lesson-end').value,
    objectives: currentObjectives,
    procedure: currentProcedure,
    assessment: currentAssessment,
    materials: { textList: currentMaterialsText, links: attachedLinks, sortOrder: currentSortOrder, timeSlots: currentExtraTimeSlots },
    status: 'Scheduled'
  };

  updateStatus('Saving & switching lesson...');
  try {
    const { error } = await supabaseClient.from('lessons').upsert(payload);
    if (error) throw error;

    const localIdx = lessonsData.findIndex(l => String(l.id) === String(payload.id));
    if (localIdx !== -1) {
      lessonsData[localIdx] = payload;
    } else {
      lessonsData.push(payload);
    }
    renderEventsOnCalendar();
  } catch (err) {
    console.error('Auto-save failed during navigation:', err);
  }

  const targetLesson = sorted[targetIndex];
  if (targetLesson) {
    openModalForEdit(targetLesson);
  }
}

// --- Objectives Editing & Rendering ---
function editObjectiveItem(e, idx) {
  if (e) e.stopPropagation();
  editingState = { type: 'objective', idx };
  renderObjectivesBadges();
}

function saveObjectiveEdit(idx, val) {
  if (editingState.type !== 'objective' || editingState.idx !== idx) return;
  editingState = { type: null, idx: null };
  const trimmed = val.trim();
  if (trimmed) {
    currentObjectives[idx] = trimmed;
  } else {
    currentObjectives.splice(idx, 1);
  }
  renderObjectivesBadges();
}

function renderObjectivesBadges() {
  const container = document.getElementById('objectives-badges-container');
  if (renderClearChoices('objectives', container)) return;
  if (currentObjectives.length === 0) {
    container.innerHTML = `<span class="text-xs text-slate-400 italic">No objectives added yet.</span>`;
    return;
  }

  container.innerHTML = currentObjectives.map((obj, idx) => {
    if (editingState.type === 'objective' && editingState.idx === idx) {
      return `
        <span class="inline-flex items-center gap-1 px-1.5 py-0.5 bg-sky-50 border border-sky-300 rounded-md">
          <input type="text" id="active-edit-input" value="${escapeHtml(obj)}"
                 class="px-1.5 py-0.5 text-xs border border-sky-300 rounded bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500"
                 onkeydown="if(event.key==='Enter'){ event.preventDefault(); saveObjectiveEdit(${idx}, this.value); }"
                 onblur="saveObjectiveEdit(${idx}, this.value)">
        </span>
      `;
    }
    return `
      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 bg-sky-50 text-sky-800 border border-sky-200 rounded-md text-xs font-medium shadow-sm">
        <span class="cursor-pointer hover:underline" onclick="editObjectiveItem(event, ${idx})" title="Click to edit">🎯 ${escapeHtml(obj)}</span>
        <button type="button" onclick="removeObjectiveItem(${idx})" class="text-sky-400 hover:text-red-600 font-bold text-sm leading-none">&times;</button>
      </span>
    `;
  }).join('');

  if (editingState.type === 'objective') {
    setTimeout(() => {
      const input = document.getElementById('active-edit-input');
      if (input) { input.focus(); input.select(); }
    }, 20);
  }
}

async function generateClassroomSummary() {
  commitPendingInputs();
  const title = document.getElementById('lesson-title').value.trim();
  const lines = [];
  if (title) lines.push(title, '');
  if (currentObjectives.length) {
    lines.push('Objectives:');
    currentObjectives.forEach(o => lines.push(`- ${o}`));
    lines.push('');
  }
  lines.push('Steps:');
  if (currentProcedure.length === 0) lines.push('(No steps added)');
  currentProcedure.forEach((s, i) => lines.push(`${i + 1}. ${s.text}`));

  const text = lines.join('\n');
  const box = document.getElementById('classroom-summary-box');
  const area = document.getElementById('classroom-summary-text');
  const status = document.getElementById('classroom-summary-status');
  area.value = text;
  box.classList.remove('hidden');
  try {
    await navigator.clipboard.writeText(text);
    status.innerText = 'Copied to clipboard.';
  } catch (err) {
    area.select();
    status.innerText = 'Select and copy the text above.';
  }
}
window.generateClassroomSummary = generateClassroomSummary;

function removeObjectiveItem(idx) {
  currentObjectives.splice(idx, 1);
  renderObjectivesBadges();
}

// --- Assessment Editing & Rendering ---
function editAssessmentItem(e, idx) {
  if (e) e.stopPropagation();
  editingState = { type: 'assessment', idx };
  renderAssessmentBadges();
}

function saveAssessmentEdit(idx, val) {
  if (editingState.type !== 'assessment' || editingState.idx !== idx) return;
  editingState = { type: null, idx: null };
  const trimmed = val.trim();
  if (trimmed) {
    currentAssessment[idx] = trimmed;
  } else {
    currentAssessment.splice(idx, 1);
  }
  renderAssessmentBadges();
}

function renderAssessmentBadges() {
  const container = document.getElementById('assessment-badges-container');
  if (renderClearChoices('assessment', container)) return;
  if (currentAssessment.length === 0) {
    container.innerHTML = `<span class="text-xs text-slate-400 italic">No assessment methods added yet.</span>`;
    return;
  }

  container.innerHTML = currentAssessment.map((item, idx) => {
    if (editingState.type === 'assessment' && editingState.idx === idx) {
      return `
        <span class="inline-flex items-center gap-1 px-1.5 py-0.5 bg-purple-50 border border-purple-300 rounded-md">
          <input type="text" id="active-edit-input" value="${escapeHtml(item)}"
                 class="px-1.5 py-0.5 text-xs border border-purple-300 rounded bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-purple-500"
                 onkeydown="if(event.key==='Enter'){ event.preventDefault(); saveAssessmentEdit(${idx}, this.value); }"
                 onblur="saveAssessmentEdit(${idx}, this.value)">
        </span>
      `;
    }
    return `
      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 bg-purple-50 text-purple-800 border border-purple-200 rounded-md text-xs font-medium shadow-sm">
        <span class="cursor-pointer hover:underline" onclick="editAssessmentItem(event, ${idx})" title="Click to edit">📊 ${escapeHtml(item)}</span>
        <button type="button" onclick="removeAssessmentItem(${idx})" class="text-purple-400 hover:text-red-600 font-bold text-sm leading-none">&times;</button>
      </span>
    `;
  }).join('');

  if (editingState.type === 'assessment') {
    setTimeout(() => {
      const input = document.getElementById('active-edit-input');
      if (input) { input.focus(); input.select(); }
    }, 20);
  }
}

function removeAssessmentItem(idx) {
  currentAssessment.splice(idx, 1);
  renderAssessmentBadges();
}

// --- Materials Editing & Rendering ---
function editMaterialTextItem(e, idx) {
  if (e) e.stopPropagation();
  editingState = { type: 'material', idx };
  renderMaterialsBadges();
}

function saveMaterialTextEdit(idx, val) {
  if (editingState.type !== 'material' || editingState.idx !== idx) return;
  editingState = { type: null, idx: null };
  const trimmed = val.trim();
  if (trimmed) {
    currentMaterialsText[idx] = trimmed;
  } else {
    currentMaterialsText.splice(idx, 1);
  }
  renderMaterialsBadges();
}

function renderMaterialsBadges() {
  const container = document.getElementById('materials-badges-container');
  if (renderClearChoices('materials', container)) return;
  if (currentMaterialsText.length === 0 && attachedLinks.length === 0) {
    container.innerHTML = `<span class="text-xs text-slate-400 italic">No materials or web links added yet.</span>`;
    return;
  }

  let html = '';

  html += currentMaterialsText.map((item, idx) => {
    if (editingState.type === 'material' && editingState.idx === idx) {
      return `
        <span class="inline-flex items-center gap-1 px-1.5 py-0.5 bg-emerald-50 border border-emerald-300 rounded-md">
          <input type="text" id="active-edit-input" value="${escapeHtml(item)}"
                 class="px-1.5 py-0.5 text-xs border border-emerald-300 rounded bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                 onkeydown="if(event.key==='Enter'){ event.preventDefault(); saveMaterialTextEdit(${idx}, this.value); }"
                 onblur="saveMaterialTextEdit(${idx}, this.value)">
        </span>
      `;
    }
    return `
      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md text-xs font-medium shadow-sm">
        <span class="cursor-pointer hover:underline" onclick="editMaterialTextItem(event, ${idx})" title="Click to edit">📦 ${escapeHtml(item)}</span>
        <button type="button" onclick="removeMaterialTextItem(${idx})" class="text-emerald-400 hover:text-red-600 font-bold text-sm leading-none">&times;</button>
      </span>
    `;
  }).join('');

  html += attachedLinks.map((item, idx) => `
    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md text-xs font-semibold shadow-sm">
      <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="hover:underline flex items-center gap-1">
        🔗 <span>${escapeHtml(item.title)}</span> ↗
      </a>
      <button type="button" onclick="removeAttachedLink(${idx})" class="text-indigo-400 hover:text-red-600 font-bold text-sm leading-none">&times;</button>
    </span>
  `).join('');

  container.innerHTML = html;

  if (editingState.type === 'material') {
    setTimeout(() => {
      const input = document.getElementById('active-edit-input');
      if (input) { input.focus(); input.select(); }
    }, 20);
  }
}

function removeMaterialTextItem(idx) {
  currentMaterialsText.splice(idx, 1);
  renderMaterialsBadges();
}

function removeAttachedLink(idx) {
  attachedLinks.splice(idx, 1);
  renderMaterialsBadges();
}

// --- Procedure Drag-and-Drop & Inline Editing ---
function handleDragStart(e, idx) {
  if (editingState.type === 'procedure') return;
  draggedStepIndex = idx;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', String(idx));
  e.currentTarget.classList.add('opacity-40');
}

function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}

function handleDrop(e, targetIdx) {
  e.preventDefault();
  e.stopPropagation();
  if (draggedStepIndex === null || draggedStepIndex === targetIdx) return;

  const [movedItem] = currentProcedure.splice(draggedStepIndex, 1);
  if (movedItem) {
    currentProcedure.splice(targetIdx, 0, movedItem);
  }
  draggedStepIndex = null;
  renderProcedureChecklist();
}

function handleDragEnd(e) {
  e.currentTarget.classList.remove('opacity-40');
  draggedStepIndex = null;
}

function editProcedureStep(e, idx) {
  if (e) e.stopPropagation();
  editingState = { type: 'procedure', idx };
  renderProcedureChecklist();
}

function saveProcedureEdit(idx, val) {
  if (editingState.type !== 'procedure' || editingState.idx !== idx) return;
  editingState = { type: null, idx: null };
  const trimmed = val.trim();
  if (trimmed) {
    currentProcedure[idx].text = trimmed;
  } else {
    currentProcedure.splice(idx, 1);
  }
  renderProcedureChecklist();
}

function renderProcedureChecklist() {
  const container = document.getElementById('procedure-checklist-container');
  const countBadge = document.getElementById('procedure-count-badge');

  const completedCount = currentProcedure.filter(p => p && p.completed).length;
  countBadge.innerText = `${completedCount}/${currentProcedure.length} completed`;

  if (renderClearChoices('procedure', container)) return;

  if (currentProcedure.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-400 italic py-4 text-center border-2 border-dashed border-slate-200 rounded-lg">No procedure steps added yet. Type a step above and press Enter.</p>`;
    return;
  }

  container.innerHTML = currentProcedure.map((step, idx) => {
    if (!step) return '';
    if (editingState.type === 'procedure' && editingState.idx === idx) {
      return `
        <div class="flex items-center justify-between p-2.5 bg-indigo-50/50 border border-indigo-300 rounded-md shadow-sm">
          <div class="flex items-center gap-2 flex-1 pr-2">
            <span class="font-bold text-slate-400 text-xs">${idx + 1}.</span>
            <input type="text" id="active-edit-input" value="${escapeHtml(step.text)}"
                   class="w-full p-1 text-xs border border-indigo-300 rounded bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                   onkeydown="if(event.key==='Enter'){ event.preventDefault(); saveProcedureEdit(${idx}, this.value); }"
                   onblur="saveProcedureEdit(${idx}, this.value)">
          </div>
        </div>
      `;
    }
    return `
      <div draggable="true"
           ondragstart="handleDragStart(event, ${idx})"
           ondragover="handleDragOver(event)"
           ondrop="handleDrop(event, ${idx})"
           ondragend="handleDragEnd(event)"
           class="flex items-center justify-between p-2.5 ${step.completed ? 'bg-slate-100/70 border-slate-200' : 'bg-white border-slate-200'} border rounded-md shadow-sm transition-all group hover:border-indigo-200">
        <div class="flex items-center gap-2 min-w-0 flex-1 pr-2">
          <span class="cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-600 font-bold select-none text-xs px-0.5" title="Drag to reorder step">⠿</span>
          <input type="checkbox" ${step.completed ? 'checked' : ''} onchange="toggleProcedureStep(${idx})"
                 class="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer flex-shrink-0">
          <span class="text-xs font-medium ${step.completed ? 'line-through text-slate-400' : 'text-slate-800'} break-words cursor-pointer hover:underline flex-1"
                onclick="editProcedureStep(event, ${idx})" title="Click to edit step">
            <span class="font-bold text-slate-400 mr-1">${idx + 1}.</span>${escapeHtml(step.text)}
          </span>
        </div>
        <button type="button" onclick="removeProcedureStep(${idx})" class="text-slate-300 hover:text-red-500 font-bold text-sm px-1 transition-colors" title="Delete step">&times;</button>
      </div>
    `;
  }).join('');

  if (editingState.type === 'procedure') {
    setTimeout(() => {
      const input = document.getElementById('active-edit-input');
      if (input) { input.focus(); input.select(); }
    }, 20);
  }
}

function toggleProcedureStep(idx) {
  if (currentProcedure[idx]) {
    currentProcedure[idx].completed = !currentProcedure[idx].completed;
    renderProcedureChecklist();
  }
}

function removeProcedureStep(idx) {
  currentProcedure.splice(idx, 1);
  renderProcedureChecklist();
}

// Bind functions to window so inline HTML attributes can invoke them globally
window.editObjectiveItem = editObjectiveItem;
window.saveObjectiveEdit = saveObjectiveEdit;
window.removeObjectiveItem = removeObjectiveItem;
window.editAssessmentItem = editAssessmentItem;
window.saveAssessmentEdit = saveAssessmentEdit;
window.removeAssessmentItem = removeAssessmentItem;
window.editMaterialTextItem = editMaterialTextItem;
window.saveMaterialTextEdit = saveMaterialTextEdit;
window.removeMaterialTextItem = removeMaterialTextItem;
window.editProcedureStep = editProcedureStep;
window.saveProcedureEdit = saveProcedureEdit;
window.removeProcedureStep = removeProcedureStep;
window.handleDragStart = handleDragStart;
window.handleDragOver = handleDragOver;
window.handleDrop = handleDrop;
window.handleDragEnd = handleDragEnd;

function renderMiniCalendar() {
  const container = document.getElementById('dup-mini-calendar-days');
  const titleEl = document.getElementById('dup-month-title');
  if (!container || !titleEl) return;

  const year = miniCalCurrentDate.getFullYear();
  const month = miniCalCurrentDate.getMonth();
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  titleEl.innerText = `${monthNames[month]} ${year}`;

  const firstDayIndex = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let html = '';
  for (let i = 0; i < firstDayIndex; i++) {
    html += `<div class="p-1"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const monthStr = String(month + 1).padStart(2, '0');
    const dayStr = String(day).padStart(2, '0');
    const fullDateIso = `${year}-${monthStr}-${dayStr}`;
    const isSelected = selectedDupDates.includes(fullDateIso);
    const dayOfWeek = new Date(year, month, day).getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    let bgClasses = isSelected
      ? 'bg-amber-500 text-white font-bold border-amber-600 shadow-sm'
      : (isWeekend ? 'bg-slate-50 text-slate-400 border-transparent hover:bg-amber-100' : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-100');

    html += `
      <button type="button" onclick="toggleDupDate('${fullDateIso}')"
              class="p-1 rounded border text-xs text-center transition-colors ${bgClasses}">
        ${day}
      </button>
    `;
  }

  container.innerHTML = html;
  document.getElementById('dup-selected-count').innerText = `${selectedDupDates.length} date(s) selected`;
}

function toggleDupDate(dateStr) {
  const index = selectedDupDates.indexOf(dateStr);
  if (index > -1) {
    selectedDupDates.splice(index, 1);
  } else {
    selectedDupDates.push(dateStr);
  }
  selectedDupDates.sort();
  renderMiniCalendar();
  renderDupDatesList();
}

function showLessonModal() {
  document.getElementById('lesson-modal').classList.remove('hidden');
  document.getElementById('lesson-modal-content').scrollTop = 0;
  document.getElementById('procedure-checklist-container').scrollTop = 0;
}

function openModalForNewPlan(startIso, endIso, isAllDay = false) {
  loadedPriorLesson = null;
  pendingPriorLessonSaveEvent = null;
  lastSavedLessonPlanSignature = null;
  let dateStr = startIso.split('T').at(0);
  let startTimeStr = '09:00';
  let endTimeStr = '10:00';

  if (isAllDay || !startIso.includes('T')) {
    startTimeStr = '07:00';
    endTimeStr = '15:00';
  } else {
    const startDateObj = new Date(startIso);
    const endDateObj = new Date(endIso);
    startTimeStr = startDateObj.toTimeString().substring(0, 5);
    endTimeStr = endDateObj.toTimeString().substring(0, 5);
  }

  document.getElementById('modal-title').innerText = 'New Lesson Plan';
  document.getElementById('classroom-summary-box').classList.add('hidden');
  document.getElementById('lesson-form').reset();
  document.getElementById('lesson-id').value = 'lp_' + Date.now();
  document.getElementById('lesson-date').value = dateStr;
  setTimeControlValue(document.querySelector('[data-time-target="lesson-start"]'), startTimeStr);
  setTimeControlValue(document.querySelector('[data-time-target="lesson-end"]'), endTimeStr);
  document.getElementById('lesson-grade').value = 'general';

  currentObjectives = [];
  currentAssessment = [];
  currentMaterialsText = [];
  attachedLinks = [];
  currentProcedure = [];
  currentExtraTimeSlots = [];
  editingState = { type: null, idx: null };
  clearSelections = {};

  renderObjectivesBadges();
  renderAssessmentBadges();
  renderMaterialsBadges();
  renderProcedureChecklist();
  renderExtraTimeSlots();

  document.getElementById('inline-link-box').classList.add('hidden');
  selectedDupDates = [];
  miniCalCurrentDate = new Date();
  renderMiniCalendar();
  renderDupDatesList();

  currentEditingLessonId = null;
  updateModalNavControls();

  document.getElementById('duplicate-panel').classList.add('hidden');
  document.getElementById('duplicate-btn').classList.add('hidden');
  document.getElementById('delete-btn').classList.add('hidden');
  showLessonModal();
  
  renderGradeDropdown('general');
  updateGradeColorDisplay();
}

function closePriorLessonResults() {
  const results = document.getElementById('prior-lesson-results');
  const titleInput = document.getElementById('lesson-title');
  if (results) results.classList.add('hidden');
  if (titleInput) titleInput.setAttribute('aria-expanded', 'false');
}

function getLessonTemplateKey(title) {
  return String(title || '').trim().toLocaleLowerCase();
}

function getLessonTemplateContent(lesson) {
  const materials = parseMaterialsField(lesson.materials);
  return {
    title: String(lesson.title || '').trim(),
    subject: lesson.subject || '',
    objectives: parseListField(lesson.objectives),
    procedure: parseProcedureField(lesson.procedure).map(step => ({ text: step.text, completed: false })),
    assessment: parseListField(lesson.assessment),
    materials: {
      textList: materials.textList,
      links: materials.links,
      timeSlots: materials.timeSlots
    }
  };
}

function getCurrentLessonTemplateContent() {
  return {
    title: document.getElementById('lesson-title').value.trim(),
    subject: document.getElementById('lesson-subject').value,
    objectives: [...currentObjectives],
    procedure: currentProcedure.map(step => ({ text: step.text, completed: false })),
    assessment: [...currentAssessment],
    materials: {
      textList: [...currentMaterialsText],
      links: attachedLinks.map(link => ({ ...link })),
      timeSlots: currentExtraTimeSlots.map(slot => ({ ...slot }))
    }
  };
}

function getLessonTemplateSignature(template) {
  const content = getLessonTemplateContent(template);
  return JSON.stringify({
    title: content.title,
    subject: content.subject,
    objectives: content.objectives,
    procedure: content.procedure.map(step => step.text),
    assessment: content.assessment,
    materials: content.materials
  });
}

function getAvailableLessonTemplates() {
  const templates = new Map();
  lessonTemplatesData.forEach(template => {
    const key = template.title_key || getLessonTemplateKey(template.title);
    if (key) templates.set(key, { ...template, title_key: key, isStoredTemplate: true });
  });

  const legacyLessons = [...lessonsData].sort((a, b) => {
    const aMaterials = parseMaterialsField(a.materials);
    const bMaterials = parseMaterialsField(b.materials);
    if (aMaterials.isReusable !== bMaterials.isReusable) return aMaterials.isReusable ? -1 : 1;
    if (aMaterials.isReusable) {
      return String(bMaterials.reusableAt || '').localeCompare(String(aMaterials.reusableAt || ''));
    }
    return String(a.date || '').localeCompare(String(b.date || ''));
  });
  legacyLessons.forEach(lesson => {
    const key = getLessonTemplateKey(lesson.title);
    if (key && !templates.has(key)) {
      templates.set(key, {
        ...getLessonTemplateContent(lesson),
        title_key: key,
        legacySourceId: String(lesson.id),
        isStoredTemplate: false
      });
    }
  });
  return [...templates.values()];
}

async function saveLessonTemplate(content) {
  const titleKey = getLessonTemplateKey(content.title);
  const template = {
    title_key: titleKey,
    title: content.title,
    subject: content.subject,
    objectives: content.objectives,
    procedure: content.procedure,
    assessment: content.assessment,
    materials: content.materials,
    updated_at: new Date().toISOString()
  };
  const { error } = await supabaseClient
    .from('lesson_templates')
    .upsert(template, { onConflict: 'title_key' });
  if (error) throw error;

  const index = lessonTemplatesData.findIndex(item => item.title_key === titleKey);
  if (index === -1) lessonTemplatesData.push(template);
  else lessonTemplatesData[index] = template;
}

function renderPriorLessonResults(query) {
  const results = document.getElementById('prior-lesson-results');
  const titleInput = document.getElementById('lesson-title');
  if (!results || !titleInput) return;

  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    closePriorLessonResults();
    return;
  }

  const matches = getAvailableLessonTemplates()
    .filter(template => String(template.title || '').toLocaleLowerCase().includes(normalizedQuery))
    .slice(0, 8);

  results.innerHTML = matches.map(template => {
    const details = [template.subject, template.isStoredTemplate ? 'Standard lesson' : 'Previous plan'].filter(Boolean).join(' · ');
    return `<button type="button" role="option" data-lesson-template-key="${escapeHtml(template.title_key)}"
      class="block w-full border-b border-slate-100 px-3 py-2 text-left last:border-b-0 hover:bg-indigo-50 focus:bg-indigo-50 focus:outline-none">
      <span class="block text-sm font-medium text-slate-800">${escapeHtml(template.title || '')}</span>
      ${details ? `<span class="block mt-0.5 text-xs text-slate-500">${escapeHtml(details)}</span>` : ''}
    </button>`;
  }).join('');

  results.classList.toggle('hidden', matches.length === 0);
  titleInput.setAttribute('aria-expanded', matches.length > 0 ? 'true' : 'false');
}

function usePriorLesson(lesson) {
  if (!lesson) return;

  document.getElementById('lesson-title').value = lesson.title || '';
  document.getElementById('lesson-subject').value = lesson.subject || '';
  currentObjectives = parseListField(lesson.objectives);
  currentAssessment = parseListField(lesson.assessment);
  currentProcedure = parseProcedureField(lesson.procedure).map(step => ({ ...step, completed: false }));

  const parsedMat = parseMaterialsField(lesson.materials);
  currentMaterialsText = [...parsedMat.textList];
  attachedLinks = parsedMat.links.map(link => ({ ...link }));
  currentExtraTimeSlots = [...parsedMat.timeSlots];
  document.getElementById('lesson-objectives-input').value = '';
  document.getElementById('lesson-assessment-input').value = '';
  document.getElementById('lesson-materials-input').value = '';
  document.getElementById('lesson-procedure-input').value = '';

  editingState = { type: null, idx: null };
  clearSelections = {};
  renderObjectivesBadges();
  renderAssessmentBadges();
  renderMaterialsBadges();
  renderProcedureChecklist();
  renderExtraTimeSlots();
  loadedPriorLesson = {
    titleKey: lesson.title_key,
    content: getLessonTemplateContent(lesson),
    signature: getLessonTemplateSignature(lesson),
    isStoredTemplate: lesson.isStoredTemplate === true
  };
  lastSavedLessonPlanSignature = loadedPriorLesson.signature;
  closePriorLessonResults();
}

function openModalForEdit(lesson) {
  loadedPriorLesson = null;
  document.getElementById('modal-title').innerText = 'Edit Lesson Plan';
  document.getElementById('classroom-summary-box').classList.add('hidden');

  let dateStr = '';
  if (lesson.date) {
    dateStr = String(lesson.date).split('T').at(0);
  }

  document.getElementById('lesson-id').value = lesson.id;
  document.getElementById('lesson-title').value = lesson.title || '';
  document.getElementById('lesson-subject').value = lesson.subject || '';
  document.getElementById('lesson-grade').value = lesson.grade || 'general';
  document.getElementById('lesson-date').value = dateStr;
  setTimeControlValue(document.querySelector('[data-time-target="lesson-start"]'), lesson.startTime);
  setTimeControlValue(document.querySelector('[data-time-target="lesson-end"]'), lesson.endTime);

  currentObjectives = parseListField(lesson.objectives);
  currentAssessment = parseListField(lesson.assessment);
  currentProcedure = parseProcedureField(lesson.procedure);

  const parsedMat = parseMaterialsField(lesson.materials);
  currentMaterialsText = parsedMat.textList;
  attachedLinks = parsedMat.links;
  currentExtraTimeSlots = [...parsedMat.timeSlots];

  editingState = { type: null, idx: null };
  clearSelections = {};

  renderObjectivesBadges();
  renderAssessmentBadges();
  renderMaterialsBadges();
  renderProcedureChecklist();
  renderExtraTimeSlots();

  document.getElementById('inline-link-box').classList.add('hidden');
  selectedDupDates = [];
  miniCalCurrentDate = new Date();
  renderMiniCalendar();
  renderDupDatesList();

  currentEditingLessonId = lesson.id;
  updateModalNavControls();

  document.getElementById('duplicate-panel').classList.add('hidden');
  document.getElementById('duplicate-btn').classList.remove('hidden');
  document.getElementById('delete-btn').classList.remove('hidden');
  showLessonModal();
  
  renderGradeDropdown(lesson.grade || 'general');
  updateGradeColorDisplay();
  const matchingTemplate = getAvailableLessonTemplates()
    .find(template => template.title_key === getLessonTemplateKey(lesson.title));
  if (matchingTemplate) {
    loadedPriorLesson = {
      titleKey: matchingTemplate.title_key,
      content: getLessonTemplateContent(matchingTemplate),
      signature: getLessonTemplateSignature(matchingTemplate),
      isStoredTemplate: matchingTemplate.isStoredTemplate === true
    };
  }
  lastSavedLessonPlanSignature = getLessonTemplateSignature(getCurrentLessonTemplateContent());
}

function renderDupDatesList() {
  const container = document.getElementById('dup-dates-list');
  if (selectedDupDates.length === 0) {
    container.innerHTML = `<span class="text-xs text-amber-700 italic">No target dates selected yet.</span>`;
    return;
  }

  container.innerHTML = selectedDupDates.map((d, i) => `
    <span class="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded text-xs font-semibold">
      ${d}
      <button type="button" onclick="removeDupDate(${i})" class="text-amber-700 hover:text-red-600 font-bold ml-1">&times;</button>
    </span>
  `).join('');
}

function removeDupDate(index) {
  selectedDupDates.splice(index, 1);
  renderDupDatesList();
  renderMiniCalendar();
}

// Daily Assignments Grid Modal Helpers
function openAssessmentsGridModal(targetDate) {
  if (targetDate) {
    currentAssessGridDate = targetDate;
  } else {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    currentAssessGridDate = `${year}-${month}-${day}`;
  }
  renderAssessmentsGrid();
  const modal = document.getElementById('assessments-grid-modal');
  if (modal) modal.classList.remove('hidden');
}

function renderAssessmentsGrid() {
  const dateDisplay = document.getElementById('assessments-date-display');
  const container = document.getElementById('assessments-grid-container');
  if (!dateDisplay || !container) return;

  dateDisplay.innerText = currentAssessGridDate;

  const dayLessons = lessonsData.filter(l => {
    const d = l.date ? String(l.date).split('T').at(0) : '';
    return d === currentAssessGridDate;
  });

  if (dayLessons.length === 0) {
    container.innerHTML = `<div class="col-span-full text-center py-8 text-slate-400 italic text-sm">No lessons scheduled for this date.</div>`;
    return;
  }

  let html = '';
  dayLessons.forEach(lesson => {
    const assessList = parseListField(lesson.assessment);
    if (assessList.length === 0) return;

    const gradeColor = getGradeColor(lesson.grade);
    const gradeStudent = getGradeStudentById(lesson.grade);

    html += `
      <div class="p-5 md:p-6 bg-slate-50 border border-slate-200 rounded-lg shadow-sm">
        <div class="flex items-center justify-between mb-2 pb-1 border-b border-slate-200">
          <span class="min-w-0 pr-2 font-bold text-slate-800 text-xl md:text-2xl">${escapeHtml(lesson.subject || 'General')}</span>
          <span class="shrink-0 text-base md:text-lg font-semibold text-white px-2 py-0.5 rounded border" style="background-color: ${gradeColor.bg}; border-color: ${gradeColor.border};">${escapeHtml(gradeStudent ? gradeStudent.name : (lesson.grade || ''))}</span>
        </div>
        <div class="text-lg md:text-xl font-semibold text-indigo-700 mb-3">${escapeHtml(lesson.title || 'Untitled')}</div>
        <ul class="list-disc list-inside text-lg md:text-2xl text-slate-700 space-y-2">
          ${assessList.map(a => `<li>${escapeHtml(a)}</li>`).join('')}
        </ul>
      </div>
    `;
  });

  if (!html) {
    container.innerHTML = `<div class="col-span-full text-center py-8 text-slate-400 italic text-sm">No assessments entered for lessons on this date.</div>`;
    return;
  }

  container.innerHTML = html;
}

function navigateAssessmentsGrid(offset) {
  const currentDate = new Date(currentAssessGridDate + 'T00:00:00');
  currentDate.setDate(currentDate.getDate() + offset);
  const year = currentDate.getFullYear();
  const month = String(currentDate.getMonth() + 1).padStart(2, '0');
  const day = String(currentDate.getDate()).padStart(2, '0');
  currentAssessGridDate = `${year}-${month}-${day}`;
  renderAssessmentsGrid();
}

function getWeeklyObjectivesRange() {
  const view = calendar.view;
  const start = new Date(view.type === 'timeGridWeek' ? view.activeStart : calendar.getDate());
  if (view.type !== 'timeGridWeek') {
    const daysSinceMonday = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - daysSinceMonday);
  }
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 5);
  return { start, end };
}

function formatLocalDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function generateWeeklyObjectivesSummary() {
  const { start, end } = getWeeklyObjectivesRange();
  const startDate = formatLocalDate(start);
  const endDate = new Date(end);
  endDate.setDate(endDate.getDate() - 1);
  const endDisplayDate = formatLocalDate(endDate);
  const endExclusiveDate = formatLocalDate(end);
  const groupedObjectives = new Map();

  lessonsData.forEach(lesson => {
    const lessonDate = lesson.date ? String(lesson.date).split('T').at(0) : '';
    if (lessonDate < startDate || lessonDate >= endExclusiveDate) return;

    const subject = String(lesson.subject || 'General').trim() || 'General';
    const gradeRecord = getGradeStudentById(lesson.grade);
    const grade = gradeRecord ? gradeRecord.name : getFriendlyGradeName(lesson.grade || 'Unassigned grade');
    const key = `${subject.toLowerCase()}\u0000${grade.toLowerCase()}`;
    if (!groupedObjectives.has(key)) groupedObjectives.set(key, { subject, grade, objectives: [] });

    const group = groupedObjectives.get(key);
    parseListField(lesson.objectives).forEach(objective => {
      const text = String(objective).trim().replace(/[.!?;]+$/, '');
      if (text && !group.objectives.some(existing => existing.toLowerCase() === text.toLowerCase())) {
        group.objectives.push(text);
      }
    });
  });

  const groups = [...groupedObjectives.values()]
    .filter(group => group.objectives.length)
    .sort((a, b) => a.subject.localeCompare(b.subject) || a.grade.localeCompare(b.grade));
  const lines = groups.length
    ? groups.map(group => `Across this week's ${group.subject} lessons for ${group.grade}, students worked on the following objectives: ${group.objectives.join('; ')}.`)
    : ['No learning objectives were entered for lessons scheduled this week.'];

  document.getElementById('weekly-objectives-dates').textContent = `${startDate} to ${endDisplayDate}`;
  document.getElementById('weekly-objectives-text').value = lines.join('\n\n');
  document.getElementById('weekly-objectives-status').textContent = '';
  document.getElementById('weekly-objectives-modal').classList.remove('hidden');
}

function setupEventListeners() {
  const modal = document.getElementById('lesson-modal');
  const form = document.getElementById('lesson-form');
  const titleInput = document.getElementById('lesson-title');
  const priorLessonResults = document.getElementById('prior-lesson-results');

  document.getElementById('add-time-slot-btn').addEventListener('click', () => {
    currentExtraTimeSlots.push({ startTime: '', endTime: '' });
    renderExtraTimeSlots();
  });
  const updateTimeControlFromEvent = (event) => {
    const control = event.target.closest('[data-time-control]');
    if (!control) return;
    if (event.target.matches('[data-time-meridiem]')) control.dataset.meridiemOverridden = 'true';
    updateTimeControl(control, event.type === 'change' && event.target.matches('[data-time-clock]'));
  };
  modal.addEventListener('input', updateTimeControlFromEvent);
  modal.addEventListener('change', updateTimeControlFromEvent);
  document.getElementById('extra-time-slots-container').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-time-slot]');
    if (!button) return;
    currentExtraTimeSlots.splice(Number(button.dataset.removeTimeSlot), 1);
    renderExtraTimeSlots();
  });

  titleInput.addEventListener('input', () => renderPriorLessonResults(titleInput.value));
  titleInput.addEventListener('focus', async () => {
    await loadLessonTemplates();
    renderPriorLessonResults(titleInput.value);
  });
  priorLessonResults.addEventListener('click', (event) => {
    const option = event.target.closest('[data-lesson-template-key]');
    if (!option) return;
    const template = getAvailableLessonTemplates()
      .find(item => item.title_key === option.dataset.lessonTemplateKey);
    usePriorLesson(template);
  });
  document.addEventListener('click', (event) => {
    if (!titleInput.parentElement.contains(event.target)) closePriorLessonResults();
  });

  document.getElementById('close-modal').onclick = () => modal.classList.add('hidden');
  document.getElementById('cancel-btn').onclick = () => modal.classList.add('hidden');

  // Close same-time reorder panel when clicking outside (document level)
  document.addEventListener('click', (e) => {
    const panel = document.getElementById('same-time-reorder-panel');
    const counter = document.getElementById('lesson-nav-counter');
    
    if (panel && !panel.classList.contains('hidden')) {
      // Close if click is outside both panel and counter button
      const isClickInPanel = panel.contains(e.target);
      const isClickOnCounter = counter && counter.contains(e.target);
      
      if (!isClickInPanel && !isClickOnCounter) {
        panel.classList.add('hidden');
      }
    }
  }, true); // Use capture phase to ensure it fires first

  // Auto-convert '--' to '–' (en-dash) and '---' to '—' (em-dash) in input fields
  if (modal) {
    modal.addEventListener('input', (e) => {
      const target = e.target;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        const val = target.value;
        const cursorPos = target.selectionStart;

        if (val.includes('---')) {
          target.value = val.replace(/---/g, '—');
          if (cursorPos !== null) target.setSelectionRange(cursorPos - 2, cursorPos - 2);
        } else if (val.includes('--')) {
          target.value = val.replace(/--/g, '–');
          if (cursorPos !== null) target.setSelectionRange(cursorPos - 1, cursorPos - 1);
        }
      }
    });
  }

  // Navigation Button Handlers
  const prevBtn = document.getElementById('prev-lesson-btn');
  if (prevBtn) prevBtn.onclick = () => navigateLesson(-1);

  const nextBtn = document.getElementById('next-lesson-btn');
  if (nextBtn) nextBtn.onclick = () => navigateLesson(1);

  // Keyboard Arrow Hotkeys
  document.addEventListener('keydown', async (e) => {
    const modalEl = document.getElementById('lesson-modal');
    if (!modalEl || modalEl.classList.contains('hidden')) return;

    const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
    if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      await navigateLesson(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      await navigateLesson(1);
    }
  });

  document.getElementById('lesson-objectives-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value.trim();
      if (val) {
        currentObjectives.push(val);
        e.target.value = '';
        renderObjectivesBadges();
      }
    }
  });

  document.getElementById('lesson-assessment-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value.trim();
      if (val) {
        currentAssessment.push(val);
        e.target.value = '';
        renderAssessmentBadges();
      }
    }
  });

  document.getElementById('lesson-materials-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value.trim();
      if (val) {
        currentMaterialsText.push(val);
        e.target.value = '';
        renderMaterialsBadges();
      }
    }
  });

  document.getElementById('lesson-procedure-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value.trim();
      if (val) {
        currentProcedure.push({ text: val, completed: false });
        e.target.value = '';
        renderProcedureChecklist();
      }
    }
  });

  const inlineLinkBox = document.getElementById('inline-link-box');
  document.getElementById('toggle-add-link-btn').onclick = () => {
    document.getElementById('link-title-input').value = '';
    document.getElementById('link-url-input').value = '';
    inlineLinkBox.classList.toggle('hidden');
  };

  document.getElementById('cancel-link-btn').onclick = () => inlineLinkBox.classList.add('hidden');

  document.getElementById('confirm-link-btn').onclick = () => {
    const titleInput = document.getElementById('link-title-input');
    const urlInput = document.getElementById('link-url-input');
    const titleVal = titleInput.value.trim();
    let urlVal = urlInput.value.trim();

    if (!titleVal || !urlVal) {
      alert('Please enter both a link title and a URL.');
      return;
    }

    if (!/^https?:\/\//i.test(urlVal)) {
      urlVal = 'https://' + urlVal;
    }

    attachedLinks.push({ title: titleVal, url: urlVal });
    titleInput.value = '';
    urlInput.value = '';
    inlineLinkBox.classList.add('hidden');
    renderMaterialsBadges();
  };

  document.getElementById('prev-dup-month-btn').onclick = () => {
    miniCalCurrentDate.setMonth(miniCalCurrentDate.getMonth() - 1);
    renderMiniCalendar();
  };

  document.getElementById('next-dup-month-btn').onclick = () => {
    miniCalCurrentDate.setMonth(miniCalCurrentDate.getMonth() + 1);
    renderMiniCalendar();
  };

  document.getElementById('clear-dup-dates-btn').onclick = () => {
    selectedDupDates = [];
    renderMiniCalendar();
    renderDupDatesList();
  };

  document.getElementById('add-range-btn').onclick = () => {
    const startVal = document.getElementById('dup-range-start').value;
    const endVal = document.getElementById('dup-range-end').value;

    if (!startVal || !endVal) {
      alert('Please select both a Start Date and an End Date for the range.');
      return;
    }

    let current = new Date(startVal + 'T00:00:00');
    const end = new Date(endVal + 'T00:00:00');

    if (current > end) {
      alert('Start Date must be before or equal to End Date.');
      return;
    }

    while (current <= end) {
      const year = current.getFullYear();
      const month = String(current.getMonth() + 1).padStart(2, '0');
      const day = String(current.getDate()).padStart(2, '0');
      const dateStr = `${year}-${month}-${day}`;

      if (!selectedDupDates.includes(dateStr)) {
        selectedDupDates.push(dateStr);
      }
      current.setDate(current.getDate() + 1);
    }

    selectedDupDates.sort();
    document.getElementById('dup-range-start').value = '';
    document.getElementById('dup-range-end').value = '';
    renderMiniCalendar();
    renderDupDatesList();
  };

  document.getElementById('duplicate-btn').onclick = () => {
    const panel = document.getElementById('duplicate-panel');
    panel.classList.toggle('hidden');
    
    if (!panel.classList.contains('hidden')) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // Duplication Logic
  document.getElementById('confirm-dup-btn').onclick = async () => {
    commitPendingInputs();
    if (selectedDupDates.length === 0) {
      alert('Please select at least one target date on the calendar.');
      return;
    }

    const basePayload = {
      title: document.getElementById('lesson-title').value,
      subject: document.getElementById('lesson-subject').value,
      grade: document.getElementById('lesson-grade').value,
      startTime: document.getElementById('lesson-start').value,
      endTime: document.getElementById('lesson-end').value,
      objectives: currentObjectives,
      procedure: currentProcedure,
      assessment: currentAssessment,
      materials: {
        textList: currentMaterialsText,
        links: attachedLinks,
        timeSlots: currentExtraTimeSlots
      },
      status: 'Scheduled'
    };

    modal.classList.add('hidden');
    updateStatus(`Duplicating plan to ${selectedDupDates.length} date(s)...`);

    try {
      const payloads = selectedDupDates.map((targetDate, i) => ({
        ...basePayload,
        id: 'lp_' + Date.now() + '_' + i,
        date: targetDate
      }));

      const { error } = await supabaseClient.from('lessons').upsert(payloads);
      if (error) throw error;

      await loadLessons();
      updateStatus('Duplication complete! All changes synced');
    } catch (err) {
      console.error(err);
      updateStatus('Error duplicating plan', true);
    }
  };

let pendingSaveEvent = null;
let pendingSavePayload = null;

  // Grade/Student Management Event Listeners
  document.getElementById('lesson-grade').addEventListener('change', updateGradeColorDisplay);
  document.getElementById('grade-list-container').addEventListener('click', (event) => {
    const button = event.target.closest('[data-grade-action]');
    if (!button) return;
    const { gradeAction: action, gradeId } = button.dataset;
    if (action === 'edit') beginGradeStudentRename(gradeId);
    if (action === 'save') saveGradeStudentName(gradeId);
    if (action === 'cancel') {
      editingGradeStudentId = null;
      renderGradeList();
    }
    if (action === 'delete') deleteGradeStudent(gradeId);
  });
  document.getElementById('grade-list-container').addEventListener('keydown', (event) => {
    if (event.target.matches('[data-grade-name]') && event.key === 'Enter') {
      event.preventDefault();
      event.target.closest('[data-grade-row]')?.querySelector('[data-grade-action="save"]')?.click();
    }
    if (event.target.matches('[data-grade-name]') && event.key === 'Escape') {
      editingGradeStudentId = null;
      renderGradeList();
    }
  });
  
  document.getElementById('grade-manage-btn').onclick = () => {
    renderGradeList();
    document.getElementById('grade-manage-modal').classList.remove('hidden');
  };
  
  document.getElementById('grade-manage-close-btn').onclick = () => {
    document.getElementById('grade-manage-modal').classList.add('hidden');
  };
  
  document.getElementById('new-grade-color').addEventListener('input', (e) => {
    document.getElementById('new-grade-preview').style.backgroundColor = e.target.value;
  });
  
  document.getElementById('add-grade-btn').onclick = addGradeStudent;

  document.getElementById('calendar-move-choice-move').onclick = () => moveCalendarPlan('move');
  document.getElementById('calendar-move-choice-duplicate').onclick = () => moveCalendarPlan('duplicate');
  document.getElementById('calendar-move-choice-cancel').onclick = cancelCalendarMoveChoice;
  const calendarMoveChoiceModal = document.getElementById('calendar-move-choice-modal');
  calendarMoveChoiceModal.addEventListener('click', (event) => {
    if (event.target === calendarMoveChoiceModal) cancelCalendarMoveChoice();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !calendarMoveChoiceModal.classList.contains('hidden')) {
      cancelCalendarMoveChoice();
    }
  });

  // Save / Save & Close Logic
  form.onsubmit = async (e) => {
    e.preventDefault();
    commitPendingInputs();
    modal.querySelectorAll('[data-time-control]').forEach(control => updateTimeControl(control, true));

    const startTime = document.getElementById('lesson-start').value;
    const endTime = document.getElementById('lesson-end').value;
    const timeSlots = [{ startTime, endTime }, ...currentExtraTimeSlots];
    const invalidSlot = timeSlots.find(slot => !slot.startTime || !slot.endTime || slot.startTime >= slot.endTime);
    if (invalidSlot) {
      alert('Each time slot must have a start time before its end time.');
      return;
    }

    const outsideSchoolHours = timeSlots.find(slot => getTimeMinuteNumber(slot.startTime) < 420 || getTimeMinuteNumber(slot.endTime) > 900);
    if (outsideSchoolHours) {
      document.getElementById('time-warning-start').innerText = formatTimeForDisplay(outsideSchoolHours.startTime);
      document.getElementById('time-warning-end').innerText = formatTimeForDisplay(outsideSchoolHours.endTime);
      pendingSaveEvent = e;
      document.getElementById('time-warning-modal').classList.remove('hidden');
      return;
    }

    // If time is valid, proceed with save
    await performSave(e);
  };

  async function resolvePriorLessonSave(makeStandard) {
    const event = pendingPriorLessonSaveEvent;
    pendingPriorLessonSaveEvent = null;
    document.getElementById('loaded-lesson-choice-modal').classList.add('hidden');
    if (event) await performSave(event, makeStandard, true);
  }

  document.getElementById('loaded-lesson-choice-overwrite').onclick = () => resolvePriorLessonSave(true);
  document.getElementById('loaded-lesson-choice-plan-only').onclick = () => resolvePriorLessonSave(false);
  document.getElementById('loaded-lesson-choice-cancel').onclick = () => {
    pendingPriorLessonSaveEvent = null;
    document.getElementById('loaded-lesson-choice-modal').classList.add('hidden');
  };

  async function performSave(e, makeStandard = false, choiceResolved = false) {
    const currentTemplate = getCurrentLessonTemplateContent();
    const currentSignature = getLessonTemplateSignature(currentTemplate);
    const titleKey = getLessonTemplateKey(currentTemplate.title);
    const matchingTemplate = getAvailableLessonTemplates()
      .find(template => template.title_key === titleKey);
    const comparisonTemplate = loadedPriorLesson?.titleKey === titleKey
      ? loadedPriorLesson
      : matchingTemplate ? {
        titleKey,
        content: getLessonTemplateContent(matchingTemplate),
        signature: getLessonTemplateSignature(matchingTemplate),
        isStoredTemplate: matchingTemplate.isStoredTemplate === true
      } : null;

    const planBaselineSignature = lastSavedLessonPlanSignature
      || (comparisonTemplate && comparisonTemplate.signature)
      || currentSignature;
    if (!choiceResolved && comparisonTemplate
      && currentSignature !== planBaselineSignature
      && currentSignature !== comparisonTemplate.signature) {
      pendingPriorLessonSaveEvent = e;
      loadedPriorLesson = comparisonTemplate;
      document.getElementById('loaded-lesson-choice-title').textContent = `Change the standard for "${currentTemplate.title}"?`;
      document.getElementById('loaded-lesson-choice-message').textContent = 'Make this the standard version pre-loaded for lessons with this title, or save this as a one-time plan?';
      document.getElementById('loaded-lesson-choice-overwrite').textContent = 'Make this the standard';
      document.getElementById('loaded-lesson-choice-plan-only').textContent = 'Save as one-time plan';
      document.getElementById('loaded-lesson-choice-modal').classList.remove('hidden');
      return;
    }

    const isSaveAndClose = e.submitter ? e.submitter.id === 'save-close-btn' : true;
    const currentSortOrder = getLessonSortOrder(lessonsData.find(l => String(l.id) === String(document.getElementById('lesson-id').value)) || {});

    const payload = {
      id: document.getElementById('lesson-id').value,
      title: document.getElementById('lesson-title').value,
      subject: document.getElementById('lesson-subject').value,
      grade: document.getElementById('lesson-grade').value,
      date: document.getElementById('lesson-date').value,
      startTime: document.getElementById('lesson-start').value,
      endTime: document.getElementById('lesson-end').value,
      objectives: currentObjectives,
      procedure: currentProcedure,
      assessment: currentAssessment,
      materials: {
        textList: currentMaterialsText,
        links: attachedLinks,
        sortOrder: currentSortOrder,
        timeSlots: currentExtraTimeSlots
      },
      status: 'Scheduled'
    };

    if (isSaveAndClose) {
      modal.classList.add('hidden');
    }

    updateStatus('Saving to Supabase...');

    try {
      const { error } = await supabaseClient.from('lessons').upsert(payload);
      if (error) throw error;

      let templateSaveError = null;
      const standardToPersist = makeStandard || !comparisonTemplate
        ? currentTemplate
        : !comparisonTemplate.isStoredTemplate ? comparisonTemplate.content : null;
      if (standardToPersist) {
        try {
          await saveLessonTemplate(standardToPersist);
          if (comparisonTemplate && standardToPersist === comparisonTemplate.content) {
            comparisonTemplate.isStoredTemplate = true;
          }
        } catch (error) {
          templateSaveError = error;
          console.error('Lesson plan saved, but its standard could not be saved:', error);
        }
      }

      if (makeStandard || !comparisonTemplate) {
        loadedPriorLesson = {
          titleKey,
          content: currentTemplate,
          signature: currentSignature,
          isStoredTemplate: !templateSaveError
        };
      } else {
        loadedPriorLesson = comparisonTemplate;
      }
      lastSavedLessonPlanSignature = currentSignature;
      await loadLessons();

      if (templateSaveError) {
        updateStatus('Plan saved, but its standard was not saved. Check the lesson_templates setup.', true);
      } else if (!isSaveAndClose) {
        updateStatus('Lesson saved successfully');
      }
    } catch (err) {
      console.error(err);
      updateStatus('Error saving plan', true);
    }
  }

  // Time Warning Modal Handlers
  document.getElementById('time-warning-change-btn').onclick = () => {
    document.getElementById('time-warning-modal').classList.add('hidden');
    pendingSaveEvent = null;
    // Focus on the start time input to encourage user to change it
    document.getElementById('lesson-start').focus();
    document.getElementById('lesson-start').select();
  };

  document.getElementById('time-warning-schedule-btn').onclick = async () => {
    document.getElementById('time-warning-modal').classList.add('hidden');
    if (pendingSaveEvent) {
      await performSave(pendingSaveEvent);
      pendingSaveEvent = null;
    }
  };

  // Delete Logic
  document.getElementById('delete-btn').onclick = () => {
    const id = document.getElementById('lesson-id').value;
    showConfirmModal(
      'Delete Lesson Plan?',
      'Are you sure you want to delete this lesson plan from your schedule?',
      async () => {
        modal.classList.add('hidden');
        updateStatus('Deleting plan...');

        try {
          const { error } = await supabaseClient.from('lessons').delete().eq('id', id);
          if (error) throw error;

          await loadLessons();
        } catch (err) {
          console.error(err);
          updateStatus('Error deleting plan', true);
        }
      }
    );
  };

  document.getElementById('confirm-cancel-btn').onclick = hideConfirmModal;
  document.getElementById('confirm-action-btn').onclick = () => {
    if (confirmCallback) confirmCallback();
    hideConfirmModal();
  };

  const noteModal = document.getElementById('note-modal');
  document.getElementById('close-note-modal').onclick = () => noteModal.classList.add('hidden');
  document.getElementById('done-note-btn').onclick = () => noteModal.classList.add('hidden');

  document.getElementById('note-form').onsubmit = (e) => {
    e.preventDefault();
    const input = document.getElementById('new-note-input');
    const noteText = input.value.trim();

    if (noteText && activeNoteDate) {
      const notes = getNotesForDate(activeNoteDate);
      notes.push(noteText);
      specialNotes[activeNoteDate] = notes;
      localStorage.setItem('specialNotes', JSON.stringify(specialNotes));
      input.value = '';
      renderNoteListModal();
      renderSpecialNotesRow();
    }
  };
  // Daily Assignments Grid Modal
  const openAssessBtn = document.getElementById('open-assessments-grid-btn');
  if (openAssessBtn) openAssessBtn.onclick = () => openAssessmentsGridModal();

  const openWeeklyObjectivesBtn = document.getElementById('open-weekly-objectives-btn');
  if (openWeeklyObjectivesBtn) openWeeklyObjectivesBtn.onclick = generateWeeklyObjectivesSummary;

  const closeWeeklyObjectivesBtn = document.getElementById('close-weekly-objectives-modal');
  if (closeWeeklyObjectivesBtn) {
    closeWeeklyObjectivesBtn.onclick = () => document.getElementById('weekly-objectives-modal').classList.add('hidden');
  }

  const copyWeeklyObjectivesBtn = document.getElementById('copy-weekly-objectives-btn');
  if (copyWeeklyObjectivesBtn) {
    copyWeeklyObjectivesBtn.onclick = async () => {
      const textArea = document.getElementById('weekly-objectives-text');
      const status = document.getElementById('weekly-objectives-status');
      try {
        await navigator.clipboard.writeText(textArea.value);
        status.textContent = 'Copied to clipboard.';
      } catch (error) {
        textArea.select();
        status.textContent = 'Select and copy the summary above.';
      }
    };
  }

  const closeAssessModal = document.getElementById('close-assessments-modal');
  if (closeAssessModal) {
    closeAssessModal.onclick = () => {
      const modal = document.getElementById('assessments-grid-modal');
      if (modal) modal.classList.add('hidden');
    };
  }

  const doneAssessModal = document.getElementById('done-assessments-modal');
  if (doneAssessModal) {
    doneAssessModal.onclick = () => {
      const modal = document.getElementById('assessments-grid-modal');
      if (modal) modal.classList.add('hidden');
    };
  }

  const assessPrevBtn = document.getElementById('assess-prev-day-btn');
  if (assessPrevBtn) assessPrevBtn.onclick = () => navigateAssessmentsGrid(-1);

  const assessNextBtn = document.getElementById('assess-next-day-btn');
  if (assessNextBtn) assessNextBtn.onclick = () => navigateAssessmentsGrid(1);

  const assessTodayBtn = document.getElementById('assess-today-btn');
  if (assessTodayBtn) {
    assessTodayBtn.onclick = () => {
      const today = new Date();
      const year = today.getFullYear();
      const month = String(today.getMonth() + 1).padStart(2, '0');
      const day = String(today.getDate()).padStart(2, '0');
      currentAssessGridDate = `${year}-${month}-${day}`;
      renderAssessmentsGrid();
    };
  }
}

function showConfirmModal(title, message, onConfirm) {
  document.getElementById('confirm-modal-title').innerText = title;
  document.getElementById('confirm-modal-message').innerText = message;
  confirmCallback = onConfirm;
  document.getElementById('confirm-modal').classList.remove('hidden');
}

function hideConfirmModal() {
  document.getElementById('confirm-modal').classList.add('hidden');
  confirmCallback = null;
}

function updateStatus(message, isError = false) {
  const statusEl = document.getElementById('sync-status');
  statusEl.innerText = `Status: ${message}`;
  statusEl.className = `text-sm font-medium ${isError ? 'text-red-500' : 'text-slate-500'}`;
}

function getNotesForDate(dateStr) {
  const val = specialNotes[dateStr];
  if (!val) return [];
  if (Array.isArray(val)) return val;
  return [val];
}

function openNoteModal(dateStr) {
  activeNoteDate = dateStr;
  document.getElementById('note-modal-subtitle').innerText = `Date: ${dateStr}`;
  document.getElementById('new-note-input').value = '';
  renderNoteListModal();
  document.getElementById('note-modal').classList.remove('hidden');
}

function renderNoteListModal() {
  const container = document.getElementById('note-list');
  const notes = getNotesForDate(activeNoteDate);

  if (notes.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-400 italic py-2">No special notes added for this day yet.</p>`;
    return;
  }

  container.innerHTML = notes.map((note, idx) => `
    <div class="flex items-center justify-between p-2 bg-slate-50 rounded-md border border-slate-200 text-sm">
      <span class="text-slate-800 font-medium">${escapeHtml(note)}</span>
      <button type="button" onclick="deleteNoteAtIndex(${idx})" class="text-red-400 hover:text-red-600 font-bold p-1 hover:bg-red-50 rounded text-xs transition-colors" title="Delete note">&times; Remove</button>
    </div>
  `).join('');
}

function deleteNoteAtIndex(index) {
  if (!activeNoteDate) return;
  const notes = getNotesForDate(activeNoteDate);
  notes.splice(index, 1);

  if (notes.length > 0) {
    specialNotes[activeNoteDate] = notes;
  } else {
    delete specialNotes[activeNoteDate];
  }

  localStorage.setItem('specialNotes', JSON.stringify(specialNotes));
  renderNoteListModal();
  renderSpecialNotesRow();
}

function renderSpecialNotesRow() {
  const headerTable = document.querySelector('.fc-col-header');
  if (!headerTable) {
    setTimeout(renderSpecialNotesRow, 100);
    return;
  }

  const thead = headerTable.querySelector('thead');
  if (!thead) return;

  let trEl = document.getElementById('special-notes-tr');
  if (!trEl) {
    trEl = document.createElement('tr');
    trEl.id = 'special-notes-tr';
    trEl.className = 'border-t border-slate-200 bg-white';
    thead.appendChild(trEl);

    trEl.addEventListener('click', (e) => {
      const cell = e.target.closest('[data-note-date]');
      if (cell) {
        openNoteModal(cell.getAttribute('data-note-date'));
      }
    });
  }

  const dayCells = headerTable.querySelectorAll('th.fc-col-header-cell[data-date]');
  const visibleDates = Array.from(dayCells).map(cell => cell.getAttribute('data-date')).filter(Boolean);

  if (visibleDates.length === 0) return;

  let html = `
    <th class="fc-timegrid-axis fc-scrollgrid-shrink bg-white border-r border-slate-200 text-right">
      <div class="fc-timegrid-axis-frame fc-scrollgrid-shrink-frame flex items-center justify-end pr-2 text-right">
        <a class="fc-timegrid-axis-cushion fc-scrollgrid-shrink-cushion font-normal text-right">Note</a>
      </div>
    </th>
  `;

  visibleDates.forEach(dateStr => {
    const notes = getNotesForDate(dateStr);
    html += `
      <td data-note-date="${dateStr}" class="p-1 text-center cursor-pointer hover:bg-indigo-50/50 transition-colors bg-white border-l border-slate-200 align-middle group"
          title="Click to manage notes for ${dateStr}">
        <div class="flex flex-wrap gap-1 items-center justify-center min-h-[28px]">
          ${notes.length > 0
        ? notes.map(n => `<span class="px-1.5 py-0.5 bg-amber-100 text-amber-800 border border-amber-300 rounded font-semibold text-[11px] shadow-sm">${escapeHtml(n)}</span>`).join('')
        : `<span class="text-slate-300 group-hover:text-indigo-600 text-[11px] font-normal">+ Add note</span>`
      }
        </div>
      </td>
    `;
  });

  trEl.innerHTML = html;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
