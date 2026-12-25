import {createTimetableTab} from './timetable-ui-040.mjs';
const STATUS = {
  proposed: 'Proposed', confirmed: 'Confirmed', completed: 'Completed',
  missed: 'Missed', cancelled: 'Cancelled',
};
const PENDING = new Set(['proposed', 'confirmed']);
const VIEWS = [
  ['upcoming', 'Upcoming'],
  ['protected', 'Protected'],
  ['review', 'Review'],
  ['history', 'History'],
];

function node(tag, props = {}, children = []) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === 'text') el.textContent = value;
    else if (name in el) el[name] = value;
    else el.setAttribute(name, value);
  }
  el.append(...children);
  return el;
}
function action(text, fn, className = '') {
  const button = node('button', { type: 'button', text, className: 'st-event-action ' + className });
  button.addEventListener('click', fn);
  return button;
}
function compare(a, b) {
  return String(a.date ?? '').localeCompare(String(b.date ?? ''))
    || String(a.time || '00:00').localeCompare(String(b.time || '00:00'))
    || String(a.title).localeCompare(String(b.title));
}
function dateLabel(date) {
  const [year, month, day] = String(date ?? '').split('-').map(Number);
  if (!year || !month || !day) return String(date ?? '');
  const dt = new Date(0);
  dt.setUTCFullYear(year, month - 1, day);
  return new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }).format(dt);
}
function field(label, input, hint = '') {
  const title = node('span', { id: 'st-event-label-' + input.name, text: label });
  input.setAttribute('aria-labelledby', title.id);
  const pieces = [title, input];
  if (hint) {
    const note = node('small', { id: 'st-event-hint-' + input.name, text: hint });
    input.setAttribute('aria-describedby', note.id);
    pieces.push(note);
  }
  return node('label', { className: 'st-event-field' }, pieces);
}

/**
 * The host owns account/chat state, chronology, and persistence.
 * No extensions' saved files or chat messages are modified here.
 */
export function mountEventsUI({ getState, saveEvent, confirmReview, onExport, onImport, onOpen, onMigrate, timetable }) {
  let view = 'upcoming';
  let form = null;
  let rendered = '';
  let busy = false;
  let snapshotScope;
  let activeList;
  let timetableEditing=false;
  const tt=timetable?createTimetableTab(timetable):null;
  const count = node('span', { className: 'st-event-badge', hidden: true, 'aria-hidden': 'true' });
  const button = action('Events', open, 'st-event-launch');
  button.id = 'st-lab-events';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'st-server-event-dialog');
  button.append(count);
  const dateLine = node('p', { className: 'st-event-clock' });
  const notice = node('p', { className: 'st-event-notice' });
  const body = node('div', { className: 'st-event-body' });
  const live = node('p', { className: 'st-event-live', role: 'status', 'aria-live': 'polite' });
  const close = action('Close', () => dialog.close());
  const header = node('header', { className: 'st-event-dialog-head' }, [
    node('div', {}, [node('h2', { id: 'st-server-event-heading', text: 'Events' }), dateLine]),
    close,
  ]);
  const dialog = node('dialog', { id: 'st-server-event-dialog', 'aria-labelledby': 'st-server-event-heading' }, [
    node('div', { className: 'st-event-panel' }, [header, notice, live, body]),
  ]);
  dialog.addEventListener('cancel', e => {
    if (busy) e.preventDefault();
  });
  dialog.addEventListener('close', () => {
    form = null;
    timetableEditing=false;tt?.reset();
    rendered = '';
    live.textContent = '';
    if (button.isConnected && !button.hidden && snapshotScope === get().scopeKey) button.focus({ preventScroll: true });
  });
  document.body.append(dialog);

  function get() {
    return getState() ?? { enabled: false };
  }
  function editable(s) {
    return s.enabled !== false && s.canSave !== false && Boolean(s.date);
  }
  function open() {
    const s = get();
    if (s.enabled === false || dialog.open) return;
    snapshotScope = s.scopeKey;
    view = 'upcoming';
    rendered = '';
    dialog.showModal();
    void onOpen?.();
    render();
    close.focus();
  }
  function render() {
    const s = get();
    button.hidden = s.enabled === false;
    const due = Math.max(0, Math.floor(Number(s.dueCount) || 0));
    count.hidden = due === 0;
    const badge = due > 99 ? '99+' : String(due);
    if (count.textContent !== badge) count.textContent = badge;
    const label = due ? 'Events, ' + due + ' due soon' : 'Events';
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
    if (!dialog.open) return;
    if (s.enabled === false || snapshotScope !== s.scopeKey) {
      dialog.close();
      return;
    }
    const clock = s.date
      ? 'Story time: ' + dateLabel(s.date) + (s.time ? ', ' + s.time : '')
      : 'Story time not set';
    if (dateLine.textContent !== clock) dateLine.textContent = clock;
    const notification = s.notice || (s.date ? '' : 'Accept a dated story scene before saving events.');
    if (notice.textContent !== notification) notice.textContent = notification;
    notice.hidden = !notification;
    if (form) {
      const changed = form.revisionKey !== s.revisionKey;
      form.submit.disabled = busy || !editable(s) || changed;
      if (changed && live.textContent !== 'The story changed while this form was open. Return to Events and reopen it to save on the current timeline.') {
        live.textContent = 'The story changed while this form was open. Return to Events and reopen it to save on the current timeline.';
      }
      return;
    }
    const events = Array.isArray(s.events) ? s.events : [];
    const renderKey = JSON.stringify([view, editable(s), s.date, s.time, events,s.editorVersion,s.revisionKey,timetableEditing]);
    if (renderKey === rendered) return;
    const active = dialog.contains(document.activeElement) ? document.activeElement?.dataset.eventFocus : null;
    const scroll = activeList?.scrollTop || 0;
    rendered = renderKey;
    drawList(s, events);
    if (activeList) activeList.scrollTop = scroll;
    if (active) {
      const match = [...body.querySelectorAll('[data-event-focus]')].find(el => el.dataset.eventFocus === active);
      match?.focus({ preventScroll: true });
    }
  }
  function setView(next) {
    if(view==='timetable'&&next!==view){tt?.reset();timetableEditing=false;}
    view = next;
    rendered = '';
    live.textContent = '';
    render();
    body.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  function drawList(s, events) {
    const reviewCount = events.filter(e => e.needsReview).length;
    const tabs = node('nav', { 'aria-label': 'Event views', className: 'st-event-tabs' });
    for (const [id, title] of [...VIEWS,...(tt&&s.timetableEnabled?[['timetable','Timetable']]:[])]) {
      const text = id === 'review' && reviewCount ? title + ' (' + reviewCount + ')' : title;
      const el = action(text, () => setView(id));
      el.setAttribute('aria-pressed', String(view === id));
      el.dataset.eventFocus = 'view-' + id;
      tabs.append(el);
    }
    if(view==='timetable'&&tt){
      const host=node('div',{className:'st-event-body'});body.replaceChildren(tabs,host);
      tt.render(host,s,{rerender:()=>{rendered='';render();},run,onEditing:x=>{timetableEditing=x;}});
      activeList=host;return;
    }
    const add = action('Add event', () => editEvent(null, 'add'), 'st-event-primary');
    add.disabled = !editable(s) || busy;
    add.dataset.eventFocus = 'add';
    const info = view === 'protected'
      ? 'Confirmed protected events get a heads-up before an automatic skip. You can still choose to miss one.'
      : view === 'review'
      ? 'These events came from story content that is no longer selected. Review and explicitly keep only what belongs in this timeline.'
      : view === 'history'
      ? 'Completed, missed, cancelled and past-due events live here. Passing a date does not mark an event missed.'
      : '';
    const items = node('div', { className: 'st-event-list' });
    activeList = items;
    const list = node('ul', { 'aria-label': VIEWS.find(([id]) => id === view)?.[1] ?? 'Events' });
    const pick = events.filter(e => {
      if (view === 'review') return e.needsReview;
      if (e.needsReview) return false;
      const past = Boolean(e.pastDue ?? (s.date && (e.date < s.date ||
        (e.date === s.date && Boolean(e.time && s.time) && e.time < s.time))));
      if (view === 'protected') return !past && e.status === 'confirmed' && Boolean(e.protected);
      if (view === 'history') return past || !PENDING.has(e.status);
      return !past && PENDING.has(e.status);
    }).sort((a, b) => view === 'history' ? compare(b, a) : compare(a, b));
    for (const e of pick) list.append(eventCard(s, e));
    const empty = {
      upcoming: 'No upcoming events.',
      protected: 'No upcoming protected events.',
      review: 'Nothing to review.',
      history: 'No past events.',
    };
    items.append(pick.length ? list : node('p', { className: 'st-event-empty', text: empty[view] }));
    body.replaceChildren(tabs, node('div', { className: 'st-event-list-tools' }, [add]),
      ...(info ? [node('p', { className: 'st-event-help', text: info })] : []), items);
    if (onExport || onImport || onMigrate) {
      const transfers = node('footer', { className: 'st-event-transfers' });
      if (onExport) {
        const exportButton = action('Export events', async () => run(() => onExport(), 'Events exported.'));
        exportButton.disabled = busy;
        transfers.append(exportButton);
      }
      if (onImport) {
        const file = node('input', { type: 'file', accept: '.json,application/json', hidden: true });
        const importButton = action('Import events', () => file.click());
        importButton.disabled = !editable(s) || busy;
        file.addEventListener('change', async () => {
          const selected = file.files?.[0];
          if (selected) await run(() => onImport(selected), 'Event import finished.');
        });
        transfers.append(importButton, file);
      }
      if(onMigrate){ const migrate=action('Copy events from this browser',()=>run(onMigrate,'Browser events copied. Original browser data kept.')); migrate.disabled=!editable(s)||busy; transfers.append(migrate); }
      body.append(transfers);
    }
  }
  function eventCard(s, e) {
    const li = node('li', { className: 'st-event-card' });
    const start = dateLabel(e.date) + (e.time ? ', ' + e.time : ' · Time TBD');
    const labels = [STATUS[e.status] ?? 'Confirmed'];
    if (e.academy) labels.push(e.defaultAcademy ? 'Academy calendar' : 'Playthrough edit');
    if(e.academicEffect==='closure')labels.push('Academic closure');
    if (e.protected && e.status === 'confirmed' && !e.needsReview) labels.push('Protected');
    if (e.dueSoon && !e.needsReview) labels.push('Due soon');
    if (e.needsReview) labels.push('Needs timeline review');
    li.append(node('div', { className: 'st-event-card-head' }, [
      node('h3', { text: String(e.title ?? 'Untitled event') }),
      node('span', { className: 'st-event-status', text: labels.join(' · ') }),
    ]), node('p', { className: 'st-event-card-date', text: start + (e.location ? ' · ' + e.location : '') }));
    if (e.description) li.append(node('p', { className: 'st-event-card-description', text: e.description }));
    if (e.reviewReason) li.append(node('p', { className: 'st-event-help', text: e.reviewReason }));
    if (e.readOnly) return li;
    const controls = node('div', { className: 'st-event-card-actions' });
    const addControl = (name, kind) => {
      const control = action(name, () => editEvent(e, kind));
      control.disabled = !editable(s) || busy;
      control.setAttribute('aria-label', name + ': ' + String(e.title ?? 'Untitled event'));
      control.dataset.eventFocus = String(e.id) + '-' + kind;
      controls.append(control);
    };
    if (e.needsReview) addControl('Review timeline', 'review');
    else {
      addControl('Edit', 'edit');
      if (PENDING.has(e.status) && !e.reviewReason) {
        addControl('Reschedule', 'reschedule');
        addControl('Complete', 'complete');
        addControl('Cancel event', 'cancel');
      }
    }
    li.append(controls);
    return li;
  }
  function editEvent(e, kind) {
    const s = get();
    if (!editable(s) || busy || snapshotScope !== s.scopeKey) return;
    const data = { ...e };
    const title = node('input', { name: 'title', value: data.title ?? '', required: true, maxLength: 100 });
    const date = node('input', { type: 'date', name: 'date', value: data.date ?? s.date, required: true });
    const time = node('input', { type: 'time', name: 'time', value: data.time ?? '' });
    const location = node('input', { name: 'location', value: data.location ?? '', maxLength: 120 });
    const description = node('textarea', { name: 'description', value: data.description ?? '', rows: 4, maxLength: 600 });
    const reminder = node('input', { type: 'number', name: 'reminderHours',
      value: String(data.reminderHours ?? 24), min: '0', max: '720', step: '1', required: true });
    const status = node('select', { name: 'status' });
    for (const [value, text] of Object.entries(STATUS)) status.append(node('option', { value, text }));
    status.value = kind === 'complete' ? 'completed' : kind === 'cancel' ? 'cancelled' : data.status ?? 'proposed';
    const academicEffect=node('select',{name:'academicEffect'});
    academicEffect.append(node('option',{value:'none',text:'Does not change regular instruction'}),node('option',{value:'closure',text:'No regular instruction on this date'}));
    academicEffect.value=data.academicEffect==='closure'?'closure':'none';
    const noSkip = node('input', { type: 'checkbox', name: 'protected', checked: Boolean(data.protected) });
    const protectedField = node('label', { className: 'st-event-toggle' }, [
      noSkip,
      node('span', {}, [
        node('strong', { text: 'Prevent automatic time skips past this event' }),
        node('small', { text: 'Takes effect when confirmed. Reminds the Narrator, but never forces Richard to attend or prevents a skip you choose.' }),
      ]),
    ]);
    const f = node('form', { className: 'st-event-form' });
    const submit = node('button', { type: 'submit', className: 'st-event-action st-event-primary',
      text: kind === 'review' ? 'Keep in current timeline' : kind === 'complete' ? 'Mark completed'
        : kind === 'cancel' ? 'Save cancellation' : kind === 'add' ? 'Save event' : 'Save changes' });
    const heading = {
      add: 'Add event', edit: 'Edit event', reschedule: 'Reschedule event',
      complete: 'Complete event', cancel: 'Cancel event', review: 'Review timeline',
    };
    const back = action('Back to events', () => {
      form = null;
      live.textContent = '';
      rendered = '';
      render();
      body.querySelector('[aria-pressed="true"]')?.focus();
    });
    f.append(node('h3', { text: heading[kind] }),
      ...(kind === 'review' ? [node('p', { className: 'st-event-help', text: 'This event is not part of the selected timeline. Saving it here records a new decision; it does not restore discarded story content.' })] : []),
      field('Title', title), node('div', { className: 'st-event-dates' }, [
        field('In-world date', date), field('Time (optional)', time),
      ]), field('Location (optional)', location), field('Description', description),
      node('div', { className: 'st-event-dates' }, [
        field('Remind ahead (story hours)', reminder, '0 means when the event is due.'), field('Status', status),
      ]), ...(timetable&&s.timetableEnabled?[field('Academic calendar exception',academicEffect,'A confirmed closure applies to the entire in-world date; it does not change the recurring timetable.')]:[]), protectedField, node('div', { className: 'st-event-form-actions' }, [submit, back]));
    form = { submit, revisionKey: s.revisionKey, scope: s.scopeKey, editorVersion: s.editorVersion };
    body.replaceChildren(f);
    live.textContent = '';
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (busy || !form) return;
      const now = get();
      if (!editable(now) || now.scopeKey !== form.scope || now.revisionKey !== form.revisionKey) {
        render();
        return;
      }
      const record = { id: data.id, revisionToken: data.revisionToken, title: title.value.trim(), date: date.value,
        time: time.value || '', location: location.value.trim(), description: description.value.trim(),
        reminderHours: Number(reminder.value), status: status.value, protected: noSkip.checked, academicEffect:academicEffect.value };
      if (!record.title) {
        live.textContent = 'Enter an event title.';
        title.focus();
        return;
      }
      const fn = kind === 'review' ? confirmReview : saveEvent;
      if (typeof fn !== 'function') {
        live.textContent = 'Event saving is unavailable.';
        return;
      }
      await run(async () => {
        await fn(record,form.editorVersion);
        if (!dialog.open || snapshotScope !== get().scopeKey) return;
        form = null;
        view = ['completed', 'cancelled', 'missed'].includes(record.status) ? 'history' : 'upcoming';
      }, kind === 'review' ? 'Event kept in this timeline.' : 'Event saved.');
    });
    if (kind === 'reschedule') date.focus();
    else if (kind === 'cancel' || kind === 'complete' || kind === 'review') status.focus();
    else title.focus();
  }
  async function run(fn, success) {
    if (busy) return;
    busy = true;
    close.disabled = true;
    const start = snapshotScope;
    live.textContent = '';
    if (form) form.submit.disabled = true;
    try {
      const result = await fn();
      if (dialog.open && start === snapshotScope) live.textContent =
        typeof result === 'string' ? result : success;
    } catch (error) {
      if (dialog.open && start === snapshotScope) live.textContent =
        error?.message || 'Could not save events.';
    } finally {
      busy = false;
      close.disabled = false;
      rendered = '';
      render();
    }
  }
  render();
  return {
    button,
    render,
    destroy() {
      if (dialog.open) dialog.close();
      dialog.remove();
      button.remove();
    },
  };
}
