import React, { useEffect, useId, useState } from 'react';
import { PencilLine } from 'lucide-react';
import { ChecklistLocation, readDeviceLocation } from './checklist-location';
import { evidenceTime } from './report-model';
import { jsonRequest } from './team';

export function ChecklistNote({ note, editable, api, checklist, date, index, item, onSaved, includeLocation }) {
  const id = useId();
  const [draft, setDraft] = useState(note?.body ?? '');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [missingLocation, setMissingLocation] = useState(false);
  useEffect(() => { if (!editing) setDraft(note?.body ?? ''); }, [note?.body, editing]);
  async function save(event) {
    event.preventDefault();
    setError(''); setBusy(true); setMissingLocation(false);
    try {
      const locationRequested = Boolean(includeLocation && draft.trim());
      const location = locationRequested ? await readDeviceLocation() : null;
      const result = await api(`checklist-notes/${checklist}/${date}/${index}`, jsonRequest('PATCH', { note: draft, location }));
      onSaved(result.note);
      setMissingLocation(locationRequested && !location);
      setEditing(false);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  if (!note && !editable) return null;
  return <div className="checklist-note">
    {note && !editing && <><p>{note.body}</p><small>Last updated {evidenceTime(note.updatedAt)} · {note.updatedBy}</small><ChecklistLocation location={note.location} showTime /></>}
    {missingLocation && <p className="feature-message" role="status">Location was unavailable. The note was saved without a new geotag.</p>}
    {editing ? <form onSubmit={save}>
      <label htmlFor={id}>Work note <span className="sr-only">for {item}</span><small> Appears in the client PDF.</small></label>
      <textarea id={id} value={draft} onChange={({ target }) => setDraft(target.value)} rows={3} maxLength={2000} placeholder="Describe what was done or note anything the client should know." />
      <div className="feature-actions"><button type="submit" className="btn btn-primary btn-small" disabled={busy}>{busy ? 'Saving…' : 'Save note'}</button><button type="button" className="btn btn-outline btn-small" disabled={busy} onClick={() => { setError(''); setEditing(false); }}>Cancel</button>{note && <small>Clear the text and save to remove this note.</small>}</div>
      {error && <p className="feature-message feature-error" role="alert">{error}</p>}
    </form> : editable && <button type="button" className="text-button" aria-label={`${note ? 'Edit' : 'Add'} note for ${item}`} onClick={() => setEditing(true)}><PencilLine size={14} /> {note ? 'Edit note' : 'Add work note'}</button>}
  </div>;
}
