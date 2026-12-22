import React, { useEffect, useState } from 'react';
import { campaignPhone, campaignTime } from './campaign-model.js';
import { companyName } from './model.js';

const post = (data) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
const dateTime = (value) => new Date(value).toLocaleString();
const countsLabel = { queued: 'queued', sending: 'in progress', submitted: 'accepted by Twilio', failed: 'failed', skipped: 'skipped', unknown: 'unconfirmed — not retried' };

function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function Panel({ title, detail, children }) {
  return <section className="panel operations-panel"><div className="panel-head"><div><h2>{title}</h2><p>{detail}</p></div></div><div className="operations-body">{children}</div></section>;
}

function useResource(api, route) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!route) return;
    const request = new AbortController();
    api(`campaigns/${route}`, { signal: request.signal }).then((result) => { if (!request.signal.aborted) setData(result); }).catch((failure) => { if (!request.signal.aborted) setError(failure.message); });
    return () => request.abort();
  }, [api, route, version]);
  return { data, error, refresh: () => { setError(''); setVersion((current) => current + 1); } };
}

function useAction(api) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function submit(action, payload, success, done) {
    setBusy(true); setError(''); setNotice('');
    try { const result = await api(`campaigns/${action}`, post(payload)); setNotice(success); done?.(result); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return { busy, error, setError, notice, submit };
}

function Status({ error, notice }) {
  return <>{error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-success" role="status">{notice}</p>}</>;
}

function scheduledTime(raw, minutes) {
  const date = new Date(raw);
  return Number.isFinite(date.getTime()) && campaignTime(date.toISOString(), minutes) ? date.toISOString() : null;
}

function Texts({ api, contacts }) {
  const texts = useResource(api, 'texts');
  const action = useAction(api);
  const [consentContactId, setConsentContactId] = useState('');
  const [consentNote, setConsentNote] = useState('');
  const [campaignId, setCampaignId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(null);
  const [cancel, setCancel] = useState('');
  const contact = contacts.find(({ id }) => id === consentContactId);
  const optedIn = new Set(texts.data?.optedIn ?? []);
  const audience = contacts.filter(({ id }) => optedIn.has(id));
  function consent(event) {
    event.preventDefault();
    if (!contact) return;
    action.submit('consent', { contactId: contact.id, phone: contact.phone, evidence: consentNote, granted: !optedIn.has(contact.id) }, optedIn.has(contact.id) ? 'Permission removed.' : 'Permission recorded for this number.', () => { setConsentNote(''); texts.refresh(); });
  }
  function preview(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const dueAt = scheduledTime(form.get('time'), 2);
    const contactIds = form.getAll('recipient');
    if (!dueAt || !contactIds.length || contactIds.length > 50) { action.setError('Choose 1–50 recipients and a time at least two minutes away.'); return; }
    action.setError('');
    setPending({ id: campaignId, name: form.get('name'), message: form.get('message'), contactIds, dueAt });
  }
  return <><Status error={texts.error || action.error} notice={action.notice} />
    {!texts.data ? <div>{texts.error ? <button className="btn btn-outline" onClick={texts.refresh}>Retry</button> : <p>Loading text campaigns…</p>}</div> : <>
      <form className="operations-block" onSubmit={consent}><h3>Text permission</h3><p>Record permission only after the contact has explicitly agreed to receive automated marketing texts at this number.</p>
        <div className="operations-fields"><Field label="Contact"><select value={consentContactId} required onChange={(event) => { setConsentContactId(event.target.value); setConsentNote(''); }}><option value="">Choose a contact</option>{contacts.map((record) => <option key={record.id} value={record.id}>{companyName(record)} · {campaignPhone(record.phone)}</option>)}</select></Field>
          {contact && !optedIn.has(contact.id) && <Field label="How and when permission was given"><input required value={consentNote} onChange={(event) => setConsentNote(event.target.value)} maxLength={300} placeholder="e.g. Signed web form on Nov 1" /></Field>}</div>
        <div><button className="btn btn-outline" disabled={action.busy || !contact}>{optedIn.has(contact?.id) ? 'Remove permission' : 'Record opt-in'}</button></div>
      </form>
      {audience.length > 0 && <form key={campaignId} className="operations-block" onSubmit={preview}><h3>New text campaign</h3><p>Include your business name. The CRM adds “Reply STOP to opt out.”</p>
        <fieldset className="operations-fields" disabled={!!pending || action.busy}><Field label="Campaign name"><input name="name" required maxLength={100} /></Field><Field label="Send at (your local time)"><input type="datetime-local" name="time" required /></Field></fieldset>
        <fieldset disabled={!!pending || action.busy} className="campaign-recipients"><legend>Opted-in recipients</legend>{audience.map((record) => <label key={record.id}><input type="checkbox" name="recipient" value={record.id} /> {companyName(record)} · {campaignPhone(record.phone)}</label>)}</fieldset>
        <fieldset className="operations-fields" disabled={!!pending || action.busy}><Field label="Text message"><textarea name="message" rows={3} required maxLength={450} /></Field></fieldset>
        {pending ? <><p><strong>{pending.name}</strong> · {pending.contactIds.length} selected · {dateTime(pending.dueAt)}. Duplicate phone numbers get one text.</p><div className="operations-actions"><button className="btn btn-primary" type="button" disabled={action.busy} onClick={() => action.submit('schedule', pending, 'Text campaign queued.', () => { setPending(null); setCampaignId(crypto.randomUUID()); texts.refresh(); })}>Confirm and schedule</button><button className="text-button" type="button" disabled={action.busy} onClick={() => setPending(null)}>Keep editing</button></div></> : <div><button className="btn btn-primary" disabled={action.busy}>Review text campaign</button></div>}
      </form>}
      <div className="operations-actions"><strong>Scheduled texts</strong><button type="button" className="text-button" onClick={texts.refresh}>Refresh</button></div>
      {texts.data.campaigns.length > 0 ? <ul className="operations-list">{texts.data.campaigns.map((campaign) => <li key={campaign.id}><span><strong>{campaign.name}</strong><small>{campaign.canceled ? 'Canceled · ' : ''}{dateTime(campaign.dueAt)} · {campaign.counts.map(({ count, state }) => `${count} ${countsLabel[state]}`).join(', ')}</small></span>{!campaign.canceled && campaign.counts.some(({ state }) => state === 'queued') && <div className="operations-actions"><button className="text-button" disabled={action.busy} onClick={() => cancel === campaign.id ? action.submit('cancel', { id: campaign.id }, 'Remaining queued texts canceled. Texts already in progress may still send.', () => { setCancel(''); texts.refresh(); }) : setCancel(campaign.id)}>{cancel === campaign.id ? 'Confirm cancellation' : 'Cancel remaining'}</button>{cancel === campaign.id && <button className="text-button" onClick={() => setCancel('')}>Keep campaign</button>}</div>}</li>)}</ul> : <p>No text campaigns yet.</p>}
    </>}
  </>;
}

function Emails({ api }) {
  const audiences = useResource(api, 'audiences');
  const emails = useResource(api, 'emails');
  const action = useAction(api);
  const [draftId, setDraftId] = useState('');
  function draft(event) {
    event.preventDefault();
    const form = event.currentTarget;
    action.submit('email-draft', Object.fromEntries(new FormData(form)), 'Draft saved to Mailchimp. Review the draft before scheduling.', ({ id }) => { form.reset(); setDraftId(id); emails.refresh(); });
  }
  function schedule(event) {
    event.preventDefault();
    const dueAt = scheduledTime(new FormData(event.currentTarget).get('time'), 20);
    if (!dueAt || new Date(dueAt).getUTCMinutes() % 15) { action.setError('Choose a 15-minute time slot at least 20 minutes away.'); return; }
    action.submit('email-schedule', { id: draftId, dueAt }, 'Mailchimp accepted the schedule. Manage or cancel the send in Mailchimp.', () => { setDraftId(''); emails.refresh(); });
  }
  return <><Status error={audiences.error || emails.error || action.error} notice={action.notice} />
    {audiences.error && <div><button className="btn btn-outline" onClick={audiences.refresh}>Retry audiences</button></div>}
    {audiences.data?.audiences.length ? <form className="operations-block" onSubmit={draft}><h3>New email draft</h3><p>Mailchimp sends to eligible subscribers in the selected audience and handles unsubscribes. This does not subscribe any CRM contacts.</p>
      <fieldset className="operations-fields" disabled={action.busy}><Field label="Mailchimp audience"><select name="audience" required><option value="">Choose an audience</option>{audiences.data.audiences.map((audience) => <option value={audience.id} key={audience.id}>{audience.name} · {audience.subscribers} subscribed</option>)}</select></Field><Field label="Sender name"><input name="from" required maxLength={100} /></Field><Field label="Reply-to email"><input name="replyTo" type="email" required maxLength={254} /></Field><Field label="Subject"><input name="subject" required maxLength={150} /></Field><Field label="Email message"><textarea name="message" rows={5} required maxLength={8000} /></Field></fieldset>
      <div><button className="btn btn-primary" disabled={action.busy}>Save draft in Mailchimp</button></div>
    </form> : <p>{audiences.data ? 'Create a subscribed audience in Mailchimp to get started.' : !audiences.error ? 'Loading Mailchimp audiences…' : 'Mailchimp audiences are unavailable.'}</p>}
    <div className="operations-actions"><strong>Email campaign drafts and schedules</strong><button type="button" className="text-button" onClick={emails.refresh}>Refresh</button></div>
    {emails.data?.campaigns.length ? <ul className="operations-list">{emails.data.campaigns.map((record) => <li key={record.id}><span><strong>{record.name}</strong><small>{record.dueAt ? `Scheduled in Mailchimp for ${dateTime(record.dueAt)}` : 'Mailchimp draft'}</small></span>{!record.dueAt && <button className="text-button" disabled={action.busy} onClick={() => setDraftId(record.id)}>Set send time</button>}</li>)}</ul> : <p>{emails.data ? 'No email campaigns created here yet.' : 'Loading email campaigns…'}</p>}
    {draftId && <form className="operations-block" key={draftId} onSubmit={schedule}><h3>Schedule {emails.data?.campaigns.find(({ id }) => id === draftId)?.name || 'email draft'}</h3><p>Review the content and audience in Mailchimp before confirming. Use a 15-minute time slot.</p><div className="operations-fields"><Field label="Send at (your local time)"><input type="datetime-local" step={900} name="time" required /></Field></div><div className="operations-actions"><button className="btn btn-primary" disabled={action.busy}>Confirm Mailchimp schedule</button><button type="button" className="text-button" disabled={action.busy} onClick={() => setDraftId('')}>Keep as draft</button></div></form>}
  </>;
}

export function Campaigns({ contacts, demo, askSignIn, api }) {
  const status = useResource(api, demo ? null : 'status');
  const unavailable = (provider) => demo ? <div><button className="btn btn-outline" onClick={askSignIn}>Sign in to manage campaigns</button></div> : status.error ? <><Status error={status.error} /><div><button className="btn btn-outline" onClick={status.refresh}>Retry</button></div></> : <p>{status.data ? `${provider} is not connected for this workspace.` : `Checking ${provider} connection…`}</p>;
  return <><Panel title="Text campaigns" detail="Schedule Twilio texts for contacts who gave permission.">{status.data?.sms ? <Texts {...{ api, contacts }} /> : unavailable('Twilio')}</Panel><Panel title="Email campaigns" detail="Create and schedule email in Mailchimp, separately from your Gmail inbox.">{status.data?.email ? <Emails api={api} /> : unavailable('Mailchimp')}</Panel></>;
}
