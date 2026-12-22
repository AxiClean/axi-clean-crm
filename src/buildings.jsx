import React, { useEffect, useState } from 'react';
import { ArrowLeft, Building2, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, FileText, ImagePlus, MapPin, Plus } from 'lucide-react';
import { ChecklistLocation, readDeviceLocation } from './checklist-location';
import { ChecklistNote } from './checklist-note';
import { Empty } from './dashboard';
import { companyName, dateKey, shiftDate } from './model';
import { PageHeading } from './records';
import { jsonRequest } from './team';
import { evidenceUrl } from './report-model';
import { allowed, frequencies, scheduledOn } from './workspace-model';

const localDate = (day) => new Date(`${day}T12:00:00`);
const dayLabel = (day) => localDate(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const photoStamp = (value) => new Date(value).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

function useEvidence(api, day, refresh, active) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!active) return undefined;
    const controller = new AbortController();
    Promise.all([api(`checklist-evidence?day=${day}`, { signal: controller.signal }), api(`checklist-notes?day=${day}`, { signal: controller.signal })]).then(([rows, notes]) => {
      if (!controller.signal.aborted) setState({ day, rows, notes });
    }).catch((error) => {
      if (!controller.signal.aborted) setState({ day, error: error.message });
    });
    return () => controller.abort();
  }, [active, api, day, refresh]);
  return state?.day === day ? state : null;
}

async function preparePhoto(file) {
  const supported = ['image/jpeg', 'image/png', 'image/webp'];
  if (supported.includes(file.type) && file.size <= 2 * 1024 * 1024) return file;
  if (file.size > 25 * 1024 * 1024) throw new Error('Choose a photo under 25 MB.');
  if (!supported.includes(file.type) && !['image/heic', 'image/heif'].includes(file.type)) throw new Error('Choose a JPEG, PNG, or WebP photo.');
  let image;
  try { image = await createImageBitmap(file); }
  catch { throw new Error('This photo couldn’t be opened. Try saving it as JPEG first.'); }
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1400 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = 'white'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!result || result.size > 2 * 1024 * 1024) throw new Error('This photo is too large. Try a smaller photo.');
    return result;
  } finally { image.close(); }
}

function ChecklistItem({ item, index, schedule, photos, note, day, api, onNoteSaved, canEdit, upload, photoUrl, includeLocation }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [missingLocation, setMissingLocation] = useState(false);
  async function addPhotos(event) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!files.length) return;
    setBusy(true); setError(''); setMissingLocation(false);
    try {
      if (files.length + photos.length > 6) throw new Error('Attach up to six photos per item for this date.');
      const location = includeLocation ? await readDeviceLocation() : null;
      for (const file of files) {
        await upload(schedule.id, index, await preparePhoto(file), location);
        if (includeLocation && !location) setMissingLocation(true);
      }
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <li className="checklist-item"><div className="checklist-item-head"><span className={photos.length ? 'checklist-icon done' : 'checklist-icon'}>{photos.length ? <CheckCircle2 size={19} aria-label="Complete" /> : index + 1}</span><strong>{item}</strong>
    {canEdit && photos.length < 6 && <label className="btn btn-outline btn-small photo-upload"><ImagePlus size={15} /> {busy ? 'Uploading…' : 'Add photo'}<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple disabled={busy} aria-label={`Add photos for ${item}`} onChange={addPhotos} /></label>}</div>
    <ChecklistNote {...{ api, note, index, item, includeLocation }} editable={canEdit} checklist={schedule.id} date={day} onSaved={onNoteSaved} />
    {!!photos.length && <div className="evidence-list">{photos.map((photo, position) => <figure key={photo.id}><a href={photoUrl(photo.id)} target="_blank" rel="noreferrer"><img src={photoUrl(photo.id)} alt={`Evidence ${position + 1} for ${item}`} loading="lazy" /></a><figcaption><time dateTime={photo.uploadedAt}>{photoStamp(photo.uploadedAt)}</time><small>{photo.uploadedBy}</small><ChecklistLocation location={photo.location} /></figcaption></figure>)}</div>}
    {missingLocation && <p className="feature-message" role="status">Location was unavailable. Photo evidence was saved without a geotag.</p>}
    {error && <p className="feature-message feature-error" role="alert">{error}</p>}
  </li>;
}

function DayChecklist({ schedule, day, api, describeBuilding, canEdit, evidence, notes, upload, photoUrl, onNoteSaved }) {
  const [includeLocation, setIncludeLocation] = useState(false);
  return <article className="day-checklist">
    <div className="day-checklist-head"><div><span>{describeBuilding(schedule.buildingId)}</span><h3>{schedule.title}</h3></div><span className="feature-pill">{new Set(evidence.map((photo) => photo.item)).size}/{schedule.items.length} complete</span></div>
    {canEdit && <label className="checklist-location-choice"><input type="checkbox" checked={includeLocation} onChange={({ target }) => setIncludeLocation(target.checked)} /><span>Include my location with new photos and notes<small>Location is requested when you save and is visible to people with access to this building.</small></span></label>}
    <ol>{schedule.items.map((item, index) => <ChecklistItem key={index} {...{ item, index, schedule, canEdit, includeLocation, upload, photoUrl, day, api, onNoteSaved }} photos={evidence.filter((photo) => photo.item === index)} note={notes.find((note) => note.item === index)} />)}</ol>
  </article>;
}

function groupByField(rows, field) {
  const groups = new Map();
  for (const row of rows) {
    const key = row[field];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

function DailyWork({ day, api, selectedWorkspace, schedules, tasks = [], canEdit, describeBuilding, open }) {
  const [refresh, setRefresh] = useState(0);
  const state = useEvidence(api, day, refresh, schedules.length > 0);
  const photosByChecklist = groupByField(state?.rows ?? [], 'checklistId');
  const notesByChecklist = groupByField(state?.notes ?? [], 'checklistId');
  const photoUrl = (id) => evidenceUrl(id, selectedWorkspace);
  const refreshEvidence = () => setRefresh((value) => value + 1);
  async function upload(id, item, file, location) {
    const headers = { 'Content-Type': file.type };
    if (location) headers['X-Checklist-Location'] = JSON.stringify(location);
    await api(`checklist-evidence/${id}/${day}/${item}`, { method: 'POST', headers, body: file });
    refreshEvidence();
  }
  return <section className="panel feature-panel daily-work" aria-label="Selected day’s work"><div className="feature-title"><CalendarDays size={21} /><div><h2>{dayLabel(day)}</h2><p>Add a work note and up to six photos per item. The first photo marks the item complete for this date.</p></div></div>
    {!schedules.length && !tasks.length && <Empty title="Nothing scheduled" detail="Choose another day or add a checklist from a building card." />}
    {!!schedules.length && (!state ? <p role="status">Loading checklist evidence…</p> : state.error ? <p className="feature-message feature-error" role="alert">{state.error} <button className="text-button" onClick={refreshEvidence}>Try again</button></p> : schedules.map((schedule) => <DayChecklist key={`${schedule.id}/${day}`} {...{ schedule, day, api, describeBuilding, canEdit, upload, photoUrl }} evidence={photosByChecklist.get(schedule.id) ?? []} notes={notesByChecklist.get(schedule.id) ?? []} onNoteSaved={refreshEvidence} />))}
    {!!tasks.length && <div className="day-checklist"><div className="day-checklist-head"><h3>CRM follow-ups</h3></div><ul className="feature-list">{tasks.map((task) => <li key={task.id}><div><strong>{task.title}</strong><small>{task.completedAt ? 'Complete' : 'Open'}</small></div><button className="btn btn-outline btn-small" onClick={() => open('tasks', task)}>Open follow-up</button></li>)}</ul></div>}
  </section>;
}

function OperationsForm({ kind, record, building, clientId, clientChoices, day, api, onSaved, onClose }) {
  const [repeats, setRepeats] = useState(record?.repeats ?? 'once');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const isBuilding = kind === 'buildings';
  async function update(method, values) {
    setError(''); setBusy(true);
    try { await api(record ? `${kind}/${record.id}` : kind, jsonRequest(method, values)); onSaved(method); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (isBuilding) {
      if (clientId) values.clientId = clientId;
    } else {
      values.buildingId = building.id;
      if (!record) values.items = values.items.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    }
    update(record ? 'PATCH' : 'POST', values);
  }
  return <form className="feature-form building-form" onSubmit={submit}>
    <div className="feature-title">{isBuilding ? <Building2 size={22} /> : <ClipboardList size={22} />}<div><h2>{record ? 'Edit' : 'Add'} {isBuilding ? 'building' : 'checklist'}</h2><p>{isBuilding ? 'Name the site and add the address the crew should use.' : `Schedule work at ${building.name}.`}</p></div></div>
    {isBuilding ? <>{!clientId && <label>Client<select name="clientId" defaultValue={clientChoices.length === 1 ? clientChoices[0].id : ''} required><option value="" disabled>Choose a client</option>{clientChoices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}<label>Building name<input name="name" maxLength={140} defaultValue={record?.name} required /></label><label>Building address<input name="address" maxLength={500} placeholder="Street, City, ST ZIP" defaultValue={record?.address} /></label></> : <>
      <label>Checklist title<input name="title" maxLength={180} defaultValue={record?.title} required /></label>
      {!record && <div className="feature-fields"><label>Start date<input type="date" name="startsOn" defaultValue={day} required /></label><label>Repeat<select name="repeats" value={repeats} onChange={({ target }) => setRepeats(target.value)}>{Object.entries(frequencies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>}
      {repeats !== 'once' && <label>End date (optional)<input type="date" name="endsOn" defaultValue={record?.endsOn ?? ''} /></label>}
      {!record ? <label>Checklist items <span className="feature-hint">One item per line, up to 30.</span><textarea name="items" rows={6} required maxLength={7250} placeholder={'Wipe lobby door handles\nClean and restock restrooms\nCheck floors before leaving'} /></label> : <p className="feature-hint">The original items stay attached to photo history. To change the work, end this schedule and create a new checklist.</p>}
    </>}
    {error && <p className="feature-message feature-error" role="alert">{error}</p>}
    <div className="feature-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button className="btn btn-outline" type="button" disabled={busy} onClick={onClose}>Cancel</button>{!isBuilding && record && <button className="text-button feature-danger" disabled={busy} type="button" onClick={() => confirm ? update('DELETE') : setConfirm(true)}>{confirm ? 'Confirm delete' : 'Delete checklist'}</button>}</div>
  </form>;
}

export function BuildingsPage({ data, clientId, api, getContact, selectedWorkspace, refreshWorkspace, notice, open }) {
  const clients = data.clients.length || !data.clientSummaries?.length ? data.clients : data.clientSummaries;
  const [selectedClient, setSelectedClient] = useState('');
  const [day, setDay] = useState(dateKey);
  const [form, setForm] = useState(null);
  const clientChoices = clients.map(({ id, contactId }) => ({ id, name: companyName(getContact(contactId)) }));
  const clientNames = new Map(clientChoices.map(({ id, name }) => [id, name]));
  const id = clientId || (clientNames.has(selectedClient) ? selectedClient : '');
  const name = clientNames.get(id);
  const buildings = id ? data.buildings.filter((building) => building.clientId === id) : data.buildings;
  const editable = allowed(data.access, 'buildings', true);
  const schedules = groupByField(data.schedules, 'buildingId');
  const buildingLabels = new Map(buildings.map((building) => [building.id, !id && clientNames.has(building.clientId) ? `${building.name} · ${clientNames.get(building.clientId)}` : building.name]));
  const eligible = buildings.flatMap((building) => (schedules.get(building.id) ?? []).filter((schedule) => scheduledOn(schedule, day)));
  function renderForm(building) {
    return <OperationsForm key={form.record?.id ?? form.kind} {...form} clientId={building?.clientId ?? id} {...{ clientChoices, building, day, api }} onClose={() => setForm(null)} onSaved={(method) => {
      setForm((current) => current === form ? null : current);
      refreshWorkspace();
      notice(method === 'DELETE' ? 'Checklist deleted.' : 'Saved.');
    }} />;
  }
  return <>{clientId && allowed(data.access, 'clients') && <a className="text-button feature-back" href="#/clients"><ArrowLeft size={16} /> Current clients</a>}
    <PageHeading title={clientId && name ? name : 'Client buildings'} detail="See your buildings, checklist schedules, and dated work evidence in one place." />
    <section className="panel feature-panel"><div className="feature-title"><Building2 size={22} /><div><h2>Buildings & checklists</h2><p>{buildings.length} {buildings.length === 1 ? 'building' : 'buildings'} {name ? `for ${name}` : 'across accessible clients'}</p></div></div>
      <div className="building-toolbar">
        {!clientId && <div className="feature-fields"><label>Client filter<select value={id} onChange={({ target }) => { setSelectedClient(target.value); setForm(null); }}><option value="">All clients</option>{clientChoices.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label></div>}
        <div className="feature-actions">{editable && data.access.buildingIds === null && (id ? !!name : !!clientChoices.length) && <button className="btn btn-primary" onClick={() => setForm({ kind: 'buildings' })}><Plus size={17} /> Add building</button>}<a href={`#/calendar/${day}`} className="btn btn-outline"><CalendarDays size={16} /> Open calendar</a>{id && name && <a href={`#/reports/${id}`} className="btn btn-outline"><FileText size={16} /> Client reports</a>}</div>
      </div>
      {form && !form.buildingId && renderForm()}
      {buildings.length ? <div className="building-directory">{buildings.map((building) => {
        const siteSchedules = schedules.get(building.id) ?? [];
        const clientName = clientNames.get(building.clientId);
        return <article key={building.id} className="building-card">
          <div className="building-card-heading"><div>{!id && clientName && <p className="feature-hint">{clientName}</p>}<h3>{building.name}</h3></div><span className="feature-pill">{siteSchedules.length} {siteSchedules.length === 1 ? 'checklist' : 'checklists'}</span></div>
          {building.address && <p className="building-address"><MapPin size={15} aria-hidden="true" /><span>{building.address}</span></p>}
          {editable && <div className="feature-actions"><button className="btn btn-outline btn-small" aria-label={`Edit building details for ${building.name}`} onClick={() => setForm({ kind: 'buildings', record: building, buildingId: building.id })}>Edit building details</button><button className="btn btn-outline btn-small" aria-label={`Add checklist for ${building.name}`} onClick={() => setForm({ kind: 'checklists', buildingId: building.id })}><Plus size={15} /> Add checklist</button></div>}
          {siteSchedules.length ? <ul className="feature-list">{siteSchedules.map((schedule) => <li key={schedule.id}><div><strong>{schedule.title}</strong><small>{frequencies[schedule.repeats]} · {schedule.startsOn}{schedule.endsOn && ` to ${schedule.endsOn}`}</small></div>{editable && <button className="btn btn-outline btn-small" aria-label={`Edit schedule for ${schedule.title} at ${building.name}`} onClick={() => setForm({ kind: 'checklists', record: schedule, buildingId: building.id })}>Edit schedule</button>}</li>)}</ul> : <p className="feature-hint">No checklists scheduled for this building.</p>}
          {form?.buildingId === building.id && renderForm(building)}
        </article>;
      })}</div> : <Empty title="No buildings to show" detail={id ? 'No accessible buildings are listed for this client.' : 'Buildings you can access appear here.'} />}
    </section>
    {!!buildings.length && <><div className="feature-day-control"><label>Checklist date<input type="date" value={day} onChange={({ target }) => { if (target.value) setDay(target.value); }} /></label></div>
    <DailyWork {...{ day, api, selectedWorkspace }} schedules={eligible} canEdit={editable} describeBuilding={(buildingId) => buildingLabels.get(buildingId)} /></>}
  </>;
}

export function CalendarPage({ data, api, getContact, selectedWorkspace, navigate, initialDay, open }) {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(initialDay ?? '') && Number.isFinite(+localDate(initialDay)) && dateKey(localDate(initialDay)) === initialDay;
  const day = parsed ? initialDay : dateKey();
  const today = dateKey();
  const [filter, setFilter] = useState('');
  const date = localDate(day);
  const first = new Date(date.getFullYear(), date.getMonth(), 1, 12);
  const grid = Array.from({ length: Math.ceil((first.getDay() + new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()) / 7) * 7 }, (_, index) => shiftDate(first, index - first.getDay()));
  const schedules = filter ? data.schedules.filter((schedule) => schedule.buildingId === filter) : data.schedules;
  const followups = filter ? [] : data.tasks;
  const days = (key) => schedules.filter((schedule) => scheduledOn(schedule, key));
  const client = (id) => [...data.clients, ...data.clientSummaries].find((row) => row.id === id);
  function describeBuilding(id) {
    const building = data.buildings.find((row) => row.id === id);
    return building ? `${building.name} · ${companyName(getContact(client(building.clientId)?.contactId))}` : '';
  }
  return <><PageHeading title="Work calendar" detail="See the work scheduled at every building you can access. Open a date to see checklists and attach photo evidence." />
    <section className="panel feature-panel calendar-panel"><div className="calendar-toolbar"><div className="feature-actions"><button className="btn btn-outline btn-small" aria-label="Previous month" onClick={() => navigate(`calendar/${dateKey(new Date(date.getFullYear(), date.getMonth() - 1, 1))}`)}><ChevronLeft size={19} /></button><h2>{date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2><button className="btn btn-outline btn-small" aria-label="Next month" onClick={() => navigate(`calendar/${dateKey(new Date(date.getFullYear(), date.getMonth() + 1, 1))}`)}><ChevronRight size={19} /></button><button className="btn btn-outline btn-small" onClick={() => navigate(`calendar/${today}`)}>Today</button></div><label>Building filter<select value={filter} onChange={({ target }) => setFilter(target.value)}><option value="">All accessible buildings</option>{data.buildings.map((building) => <option key={building.id} value={building.id}>{describeBuilding(building.id)}</option>)}</select></label></div>
      <div className="work-calendar">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => <span className="calendar-weekday" key={label}>{label}</span>)}{grid.map((dateCell) => {
        const key = dateKey(dateCell);
        const count = days(key).length + followups.filter(({ due }) => due === key).length;
        return <button key={key} className={dateCell.getMonth() === date.getMonth() ? '' : 'outside'} aria-pressed={key === day} aria-current={key === today ? 'date' : undefined} aria-label={`${dayLabel(key)}: ${count} scheduled`} onClick={() => navigate(`calendar/${key}`)}><span>{dateCell.getDate()}</span>{count > 0 && <small>{count}<span className="calendar-count-label"> scheduled</span></small>}</button>;
      })}</div>
    </section>
    <DailyWork {...{ day, api, selectedWorkspace, describeBuilding, open }} schedules={days(day)} tasks={followups.filter(({ due }) => due === day)} canEdit={allowed(data.access, 'buildings', true)} />
  </>;
}
