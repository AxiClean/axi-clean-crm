import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, Calculator, Camera, Check, ClipboardCheck, CloudUpload, Copy, Eye, FileDown, FileSignature, Images, Link2, Link2Off, Mail, Palette, Plus, Save, Send, Settings2, Trash2, X } from 'lucide-react';
import { PageHeading } from './records';
import { Empty, Status } from './dashboard';
import { jsonRequest } from './team';
import { companyName, money, shortDate } from './model';
import {
  brandPalette, clientProposalView, defaultProductionRate, defaultProposalSettings, defaultTerms, floorTypes, maxAreas, maxPhotosPerArea, maxPhotosPerProposal, maxTasksPerArea, newArea, newProposal,
  photoSlotHints, pricedOptions, propertyLabel, propertyTemplates, proposalTitle, proposalTotals, scopeCount, senderFrom, suggestedHours, templateAreas, visitsLabel,
} from './proposal-model';
import { downloadProposalPdf } from './proposal-pdf';
import { BrandingForm, BrandPreview, logoSrc } from './branding';
import './proposals.css';

const steps = ['Property', 'Walkthrough', 'Photos', 'Pricing', 'Options', 'Review & send'];
const reviewStep = steps.length - 1;
const lockedStatuses = ['Accepted', 'Declined'];
const payloadFields = ['contactId', 'propertyType', 'propertyName', 'address', 'squareFeet', 'floorType', 'clientName', 'clientEmail', 'areas', 'pricing', 'options', 'coverLetter', 'terms', 'validUntil'];
const shareUrl = (token) => `${window.location.origin}/#/view-proposal/${token}`;
const numberValue = (value) => value === '' ? '' : Number(value);
const centsFromDollars = (value) => Math.max(0, Math.round(Number(value || 0) * 100));
const dollars = (value) => money(Math.round(value) * 100);
const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

function Field({ label, hint, children, className = '' }) {
  return <label className={`field ${className}`}><span>{label}</span>{children}{hint && <small className="proposal-hint">{hint}</small>}</label>;
}

async function compressPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('This photo couldn’t be prepared.')), 'image/jpeg', 0.82));
  } catch { throw new Error('Choose a JPEG, PNG, or WebP photo.'); }
  finally { URL.revokeObjectURL(url); }
}

export function ProposalDocument({ view, photoUrl, logoUrl, selected, onSelect, disabled }) {
  const longDate = (value) => value ? new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString('en-US', { dateStyle: 'long' }) : '';
  const taskCount = view.areas.reduce((total, area) => total + area.tasks.length, 0);
  const facts = [['Property type', view.propertyType], ['Address', view.address], ['Square footage', view.squareFeet ? `${view.squareFeet.toLocaleString('en-US')} sq ft` : ''], ['Primary floor', view.floorType]].filter(([, value]) => value);
  const choosing = Boolean(onSelect);
  const { sender } = view;
  const palette = brandPalette(sender);
  const brandStyle = { '--brand-heading': palette.heading, '--brand-rule': palette.brand, '--brand-accent': palette.accent, '--brand-accent-text': palette.accentText, '--brand-pale': palette.pale };
  return <article className="proposal-doc" style={brandStyle} aria-label={`Proposal for ${view.propertyName}`}>
    <div className="proposal-letterhead">
      <div className="proposal-identity">{logoUrl && <img src={logoUrl} alt={sender.company ? `${sender.company} logo` : 'Company logo'} />}{(!logoUrl || sender.company) && <strong>{sender.company || 'Your company name'}</strong>}{sender.tagline && <small>{sender.tagline}</small>}</div>
      <div className="proposal-sender">{[sender.address, sender.email, sender.phone, sender.website].filter(Boolean).map((line) => <small key={line}>{line}</small>)}</div>
    </div>
    <header className="proposal-doc-head">
      <div><span className="proposal-kicker">CLEANING PROPOSAL</span><h2>{view.propertyName}</h2>
        <p>{view.clientName ? `Prepared for ${view.clientName}` : 'Prepared for the property team'} · {longDate(view.sentAt) || longDate(new Date().toISOString())}{view.validUntil && ` · Valid until ${longDate(view.validUntil)}`}</p></div>
    </header>
    {view.coverLetter && <p className="proposal-letter">{view.coverLetter}</p>}
    {facts.length > 0 && <dl className="proposal-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    <section className="proposal-doc-section"><h3>Scope of work</h3><p className="proposal-doc-sub">{taskCount} tasks across {view.areas.length} {view.areas.length === 1 ? 'area' : 'areas'}</p>
      <div className="proposal-areas">{view.areas.map((area) => <div className="proposal-area" key={area.id}>
        <h4>{area.name}{area.floor && <small>{area.floor}</small>}</h4>
        {area.tasks.length ? <ul>{area.tasks.map((task, index) => <li key={index}><Check size={13} aria-hidden="true" />{task}</li>)}</ul> : <p className="proposal-doc-sub">Scope to be confirmed for this area.</p>}
        {photoUrl && area.photos.length > 0 && <div className="proposal-photos">{area.photos.map((id, index) => <img key={id} src={photoUrl(id)} alt={`${area.name}, site photo ${index + 1}`} loading="lazy" />)}</div>}
      </div>)}</div>
    </section>
    <section className="proposal-doc-section"><h3 id="proposal-options-title">Service options</h3><p className="proposal-doc-sub">Every option includes the full scope of work above.</p>
      <div className="proposal-option-grid" role={choosing ? 'radiogroup' : undefined} aria-labelledby={choosing ? 'proposal-options-title' : undefined}>{view.options.map((option) => {
        const accepted = view.acceptedOption?.id === option.id;
        const body = <><span className="proposal-option-top"><strong>{option.name}</strong>{option.recommended && <em>Recommended</em>}{accepted && <em className="accepted">Accepted</em>}</span>
          <span className="proposal-option-price">{money(option.amount)}<small>/mo</small></span><span className="proposal-option-visits">{visitsLabel(option.visits)}</span>
          <ul>{lines(option.extras).map((line, index) => <li key={index}><Check size={12} aria-hidden="true" />{line}</li>)}</ul></>;
        return choosing ? <label key={option.id} className={`proposal-option selectable${selected === option.id ? ' selected' : ''}`}><input type="radio" name="proposal-option" value={option.id} checked={selected === option.id} disabled={disabled} onChange={() => onSelect(option.id)} className="sr-only" />{body}</label>
          : <div key={option.id} className={`proposal-option${accepted ? ' selected' : ''}`}>{body}</div>;
      })}</div>
    </section>
    {view.terms && <section className="proposal-doc-section"><h3>Terms & conditions</h3><p className="proposal-terms">{view.terms}</p></section>}
    {view.status === 'Accepted' && view.acceptedOption && <section className="proposal-signed"><BadgeCheck size={18} /><div><strong>Accepted online by {view.signerName}{view.signerTitle ? `, ${view.signerTitle}` : ''}</strong><small>{view.acceptedOption.name} · {visitsLabel(view.acceptedOption.visits)} · {money(view.acceptedOption.amount)}/mo · {longDate(view.respondedAt)}</small></div></section>}
  </article>;
}

export function ClientProposalPage({ token }) {
  const [view, setView] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [message, setMessage] = useState('');
  const photoUrl = (id) => `/api/proposal-view/${encodeURIComponent(token)}/photos/${id}`;
  const logoUrl = view?.sender.logo ? `/api/proposal-view/${encodeURIComponent(token)}/logo?v=${encodeURIComponent(view.sender.logo)}` : null;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/proposal-view/${encodeURIComponent(token || '')}`, { signal: controller.signal }).then(async (response) => {
      const body = await response.json().catch(() => null);
      if (!response.ok || !body) throw new Error(body?.error || 'This proposal couldn’t be loaded.');
      setView(body);
      setSelected((body.options.find(({ recommended }) => recommended) ?? body.options[0])?.id ?? '');
    }).catch((reason) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [token]);

  useEffect(() => { if (view) document.title = `Proposal · ${view.propertyName}`; }, [view]);

  async function respond(event, action) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/proposal-view/${encodeURIComponent(token)}`, jsonRequest('POST', action === 'accept'
        ? { action, optionId: selected, signerName: fields.signerName, signerTitle: fields.signerTitle, note: fields.note, agree: fields.agree === 'on' }
        : { action, signerName: fields.signerName, note: fields.note }));
      const body = await response.json().catch(() => null);
      if (!response.ok || !body) throw new Error(body?.error || 'Your response couldn’t be saved. Please try again.');
      setView(body);
    } catch (reason) { setMessage(reason.message); }
    finally { setBusy(false); }
  }

  async function download() {
    setMessage('Preparing PDF…');
    try { await downloadProposalPdf({ view, photoUrl, logoUrl }); setMessage(''); }
    catch (reason) { setMessage(reason.message); }
  }

  if (error) return <main className="client-proposal"><section className="panel client-proposal-state"><Empty icon={FileSignature} title="Proposal unavailable" detail={error} /></section></main>;
  if (!view) return <main className="client-proposal"><div className="client-proposal-state" role="status" aria-busy="true">Loading proposal…</div></main>;
  const responding = view.status === 'Sent' && !view.expired;
  return <main className="client-proposal">
    <div className="client-proposal-bar"><span className="client-proposal-brand">{logoUrl && <img src={logoUrl} alt="" />}<strong>{view.sender.company || 'Cleaning proposal'}</strong></span><button type="button" className="btn btn-outline btn-small" onClick={download}><FileDown size={15} /> Download PDF</button></div>
    {view.status === 'Accepted' && <p className="proposal-banner success" role="status"><BadgeCheck size={17} /> Thank you. This proposal was accepted{view.respondedAt ? ` on ${shortDate(view.respondedAt)}` : ''}. {view.sender.company || 'The sender'} will be in touch to confirm a start date.</p>}
    {view.status === 'Declined' && <p className="proposal-banner" role="status">This proposal was declined. Thank you for letting us know.</p>}
    {view.status === 'Sent' && view.expired && <p className="proposal-banner warning" role="status">This proposal has expired. Ask {view.sender.company || 'the sender'} for an updated proposal.</p>}
    <ProposalDocument view={view} photoUrl={photoUrl} logoUrl={logoUrl} selected={selected} onSelect={responding ? setSelected : undefined} disabled={busy} />
    {responding && !declining && <form className="panel client-proposal-response" onSubmit={(event) => respond(event, 'accept')}>
      <h2>Accept this proposal</h2>
      <p>Selected option: <strong>{view.options.find(({ id }) => id === selected)?.name}</strong> · {money(view.options.find(({ id }) => id === selected)?.amount ?? 0)}/mo</p>
      <div className="proposal-form-columns"><Field label="Your full name"><input name="signerName" required maxLength={140} autoComplete="name" /></Field><Field label="Title (optional)"><input name="signerTitle" maxLength={140} autoComplete="organization-title" /></Field></div>
      <Field label="Note to the sender (optional)"><textarea name="note" rows={2} maxLength={1000} /></Field>
      <label className="proposal-check"><input type="checkbox" name="agree" required /> I have read the scope of work and terms, and I accept this proposal on behalf of {view.propertyName}.</label>
      <div className="proposal-actions"><button className="btn btn-primary" disabled={busy || !selected}><FileSignature size={15} /> {busy ? 'Saving…' : 'Accept proposal'}</button><button type="button" className="btn btn-outline" onClick={() => setDeclining(true)}>Decline</button></div>
      <p className="proposal-notice" role="status">{message}</p>
    </form>}
    {responding && declining && <form className="panel client-proposal-response" onSubmit={(event) => respond(event, 'decline')}>
      <h2>Decline this proposal</h2>
      <div className="proposal-form-columns"><Field label="Your name (optional)"><input name="signerName" maxLength={140} autoComplete="name" /></Field></div>
      <Field label="Anything we should know? (optional)"><textarea name="note" rows={3} maxLength={1000} /></Field>
      <div className="proposal-actions"><button className="btn btn-danger" disabled={busy}>{busy ? 'Saving…' : 'Decline proposal'}</button><button type="button" className="btn btn-outline" onClick={() => setDeclining(false)}>Back</button></div>
      <p className="proposal-notice" role="status">{message}</p>
    </form>}
    {!responding && message && <p className="proposal-notice" role="status">{message}</p>}
    <p className="client-proposal-foot">Sent with Axi Clean CRM</p>
  </main>;
}

function ProposalDefaults({ settings, api, demo, askSignIn, canEdit, onSaved, onClose, onBranding }) {
  const values = { ...defaultProposalSettings, ...(settings ?? {}) };
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (demo) return askSignIn();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setMessage('');
    try {
      const saved = await api('proposalSettings', jsonRequest('PATCH', {
        ...senderFrom(values), terms: fields.terms,
        rate: centsFromDollars(fields.rate), payrollTax: Math.round(Number(fields.payrollTax || 0)), overhead: centsFromDollars(fields.overhead), margin: Number(fields.margin),
      }));
      onSaved(saved);
      setMessage('Proposal defaults saved.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <form className="panel proposal-defaults" onSubmit={submit}>
    <div className="panel-head"><div><h2>Proposal defaults</h2><p>Set these once. New proposals use your labor numbers and terms. Your company details and logo are under <button type="button" className="text-button" onClick={onBranding}>Logo & branding</button>.</p></div><button type="button" className="icon-button" aria-label="Close proposal defaults" onClick={onClose}><X size={17} /></button></div>
    <fieldset className="proposal-defaults-body" disabled={busy || !canEdit}>
      <div className="proposal-form-columns four">
        <Field label="Labor rate ($/hr)"><input name="rate" type="number" min="0" step="0.5" defaultValue={values.rate / 100} required /></Field>
        <Field label="Payroll tax (%)"><input name="payrollTax" type="number" min="0" max="100" step="1" defaultValue={values.payrollTax} required /></Field>
        <Field label="Overhead ($/mo per account)"><input name="overhead" type="number" min="0" step="10" defaultValue={values.overhead / 100} required /></Field>
        <Field label="Target margin (%)"><select name="margin" defaultValue={values.margin}>{[20, 25, 30, 35, 40, 45, 50, 55, 60].map((value) => <option key={value} value={value}>{value}%</option>)}</select></Field>
      </div>
      <Field label="Terms & conditions" hint="Review these with your own advisor. They appear on every proposal and the client agrees to them when accepting."><textarea name="terms" rows={6} maxLength={8000} defaultValue={values.terms} /></Field>
      <div className="proposal-actions"><button className="btn btn-primary"><Save size={15} /> {busy ? 'Saving…' : 'Save defaults'}</button></div>
      <p className="proposal-notice" role="status">{message}</p>
    </fieldset>
  </form>;
}

function NewProposalPicker({ data, seed, onStart, onCancel }) {
  const [type, setType] = useState('office');
  const [contactId, setContactId] = useState('');
  const contacts = [...(data.contacts ?? [])].sort((first, second) => companyName(first).localeCompare(companyName(second)));
  return <section className="panel proposal-picker" aria-labelledby="proposal-picker-title">
    <div className="panel-head"><div><h2 id="proposal-picker-title">Start a walkthrough</h2><p>Pick the property type. Areas and cleaning tasks for that type load automatically, and you can change everything as you walk.</p></div></div>
    {seed && <div className="proposal-seed" role="status"><Calculator size={17} aria-hidden="true" /><div><strong>Starting from your bid{seed.label ? `: ${seed.label}` : ''}</strong>
      <small>{money(Math.ceil(seed.recommended / 5) * 500)}/mo · {visitsLabel(seed.visits)} · {seed.pricing.crew} {seed.pricing.crew === 1 ? 'cleaner' : 'cleaners'} × {seed.pricing.hoursPerCleaner} hrs · ${(seed.pricing.rate / 100).toFixed(2)}/hr · {seed.pricing.margin}% margin. These numbers fill in the Pricing and Options steps.</small></div></div>}
    <div className="proposal-type-grid" role="radiogroup" aria-label="Property type">{Object.entries(propertyTemplates).map(([key, template]) => <label key={key} className={`proposal-type${type === key ? ' selected' : ''}`}>
      <input type="radio" name="property-type" value={key} checked={type === key} onChange={() => setType(key)} className="sr-only" />
      <strong>{template.label}</strong><small>{template.areas.length} {template.areas.length === 1 ? 'area' : 'areas'} · {template.areas.reduce((total, area) => total + area.tasks.length, 0)} tasks</small>
    </label>)}</div>
    <div className="proposal-picker-foot">
      <Field label="Link a CRM contact (optional)" hint="Fills in the client and property details from the contact."><select value={contactId} onChange={(event) => setContactId(event.target.value)}><option value="">No linked contact</option>{contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.person ? `${contact.person}${contact.company ? ` · ${contact.company}` : ''}` : companyName(contact)}</option>)}</select></Field>
      <div className="proposal-actions"><button type="button" className="btn btn-outline" onClick={onCancel}>Cancel</button><button type="button" className="btn btn-primary" onClick={() => onStart(type, contacts.find(({ id }) => id === contactId))}>Start walkthrough <ArrowRight size={15} /></button></div>
    </div>
  </section>;
}

// Premade photo slots for one area. Photos added before the proposal is saved stay in this browser tab and upload with the next save.
function AreaPhotos({ area, queued = [], locked, photoUrl, onAdd, onRemove, uploading, roomLeft, compact = false }) {
  const filled = [...area.photos.map((id) => ({ id, url: photoUrl(id), pending: false })), ...queued.map(({ key, url }) => ({ id: key, url, pending: true }))];
  const open = Math.max(0, Math.min(maxPhotosPerArea - filled.length, roomLeft));
  const empty = locked ? 0 : Math.max(0, maxPhotosPerArea - filled.length);
  const inputId = `photo-${area.id}${compact ? '-grid' : ''}`;
  const label = area.name || 'this area';
  return <div className={`proposal-photo-slots${compact ? ' compact' : ''}`}>
    {!locked && open > 0 && <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={uploading}
      onChange={(event) => { const files = [...event.target.files]; event.target.value = ''; if (files.length) onAdd(area, files); }} />}
    {filled.map((photo, index) => <figure key={photo.id} className={photo.pending ? 'pending' : ''}>
      {photo.url ? <img src={photo.url} alt={`${label}, site photo ${index + 1}`} /> : <span className="proposal-photo-missing">Photo</span>}
      {photo.pending && <figcaption><CloudUpload size={11} aria-hidden="true" /> Not saved yet</figcaption>}
      {!locked && <button type="button" className="icon-button" aria-label={`Remove photo ${index + 1} from ${label}`} onClick={() => onRemove(area, photo.id)} disabled={uploading}><Trash2 size={13} /></button>}
    </figure>)}
    {Array.from({ length: empty }, (_, slot) => {
      const hint = photoSlotHints[filled.length + slot] ?? 'Extra photo';
      return slot === 0 && open > 0
        ? <label key={slot} htmlFor={inputId} className={`proposal-photo-add${uploading ? ' busy' : ''}`}><Camera size={18} aria-hidden="true" /><span>{uploading ? 'Adding…' : 'Add photo'}</span><small>{hint}</small><span className="sr-only"> for {label}</span></label>
        : <span key={slot} className="proposal-photo-slot" aria-hidden="true"><small>{hint}</small></span>;
    })}
    {locked && !filled.length && <p className="proposal-hint">No photos for this area.</p>}
  </div>;
}

function AreaEditor({ area, index, total, locked, onChange, onRemove, photoSlots }) {
  const [task, setTask] = useState('');
  const checked = area.tasks.filter(({ included }) => included).length;
  const setTasks = (tasks) => onChange({ ...area, tasks });
  function addTask(event) {
    event.preventDefault();
    const label = task.trim();
    if (!label || area.tasks.length >= maxTasksPerArea) return;
    setTasks([...area.tasks, { label, included: true }]);
    setTask('');
  }
  return <section className="panel proposal-area-editor" aria-labelledby={`area-${area.id}-title`}>
    <div className="panel-head"><div><span className="proposal-step-tag">Area {index + 1} of {total}</span><h2 id={`area-${area.id}-title`}>{area.name || 'New area'}</h2><p>Check what needs cleaning. Checked tasks go into the scope of work.</p></div>
      <span className="proposal-count">{checked}/{area.tasks.length}</span></div>
    <div className="proposal-area-body">
      <div className="proposal-form-columns"><Field label="Area name"><input value={area.name} maxLength={140} required onChange={(event) => onChange({ ...area, name: event.target.value })} placeholder="e.g. Second floor restrooms" /></Field>
        <Field label="Floor type"><select value={area.floor} onChange={(event) => onChange({ ...area, floor: event.target.value })}>{[...new Set([...floorTypes, area.floor].filter(Boolean))].map((floor) => <option key={floor}>{floor}</option>)}</select></Field></div>
      <fieldset className="proposal-tasks"><legend>Cleaning tasks</legend>
        {area.tasks.length ? <ul>{area.tasks.map((entry, taskIndex) => <li key={taskIndex} className={entry.included ? 'included' : ''}>
          <label><input type="checkbox" checked={entry.included} onChange={() => setTasks(area.tasks.map((current, position) => position === taskIndex ? { ...current, included: !current.included } : current))} /><span>{entry.label}</span></label>
          {!locked && <button type="button" className="icon-button" aria-label={`Remove task: ${entry.label}`} onClick={() => setTasks(area.tasks.filter((_, position) => position !== taskIndex))}><X size={14} /></button>}
        </li>)}</ul> : <p className="proposal-hint">No tasks yet. Add what this area needs below.</p>}
        <div className="proposal-add-task"><label className="sr-only" htmlFor={`task-${area.id}`}>New task for {area.name || 'this area'}</label><input id={`task-${area.id}`} value={task} maxLength={200} onChange={(event) => setTask(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') addTask(event); }} placeholder="Add a task, e.g. Clean interior glass partitions" /><button type="button" className="btn btn-outline btn-small" onClick={addTask} disabled={!task.trim() || area.tasks.length >= maxTasksPerArea}><Plus size={14} /> Add task</button></div>
      </fieldset>
      <Field label="Walkthrough notes (internal, not shown to the client)"><textarea rows={2} maxLength={2000} value={area.notes} onChange={(event) => onChange({ ...area, notes: event.target.value })} placeholder="Conditions, access, problem spots, special requests" /></Field>
      <div className="proposal-photo-block"><div><strong>Photos for this area</strong><small>Tagged to this area and placed next to its scope in the proposal. Up to {maxPhotosPerArea}. You can add them before saving.</small></div>
        {photoSlots}</div>
      {!locked && <button type="button" className="text-button proposal-remove-area" onClick={onRemove} disabled={total <= 1}><Trash2 size={14} /> Remove this area</button>}
    </div>
  </section>;
}

function PhotosStep({ form, locked, renderSlots, queuedFor, totalPhotos, queuedCount }) {
  const covered = form.areas.filter((area) => area.photos.length || queuedFor(area.id).length).length;
  return <section className="panel" aria-labelledby="photos-title">
    <div className="panel-head"><div><h2 id="photos-title">Site photos by area</h2><p>Every area you are cleaning has its own photo slots. Photos show next to that area’s scope in the proposal and the PDF.</p></div>
      <span className="proposal-count">{covered}/{form.areas.length} areas</span></div>
    <div className="proposal-photo-areas">
      {form.areas.map((area) => <section key={area.id} className="proposal-photo-area" aria-labelledby={`photos-${area.id}-title`}>
        <div className="proposal-photo-area-head"><h3 id={`photos-${area.id}-title`}>{area.name || 'New area'}</h3><small>{[area.floor, `${area.tasks.filter(({ included }) => included).length} tasks`].filter(Boolean).join(' · ')}</small></div>
        {renderSlots(area, true)}
      </section>)}
    </div>
    <p className="proposal-hint proposal-photo-total">{totalPhotos} of {maxPhotosPerProposal} photos used{queuedCount ? ` · ${queuedCount} ${queuedCount === 1 ? 'photo uploads' : 'photos upload'} when you save` : !locked && !form.id ? ' · Add photos now, before saving. They upload with the draft' : ''}.</p>
  </section>;
}

function PricingStep({ form, setPricing, locked }) {
  const { pricing } = form;
  const [rate, setRate] = useState(defaultProductionRate);
  const suggestion = suggestedHours(form.squareFeet, rate, pricing.crew);
  const quotes = pricedOptions(form);
  const featured = quotes.find(({ recommended }) => recommended) ?? quotes[0];
  const quote = featured?.quote;
  return <div className="proposal-pricing">
    <section className="panel" aria-labelledby="pricing-title"><div className="panel-head"><div><h2 id="pricing-title">Bid calculator</h2><p>Your labor numbers drive every option price. Defaults come from your proposal settings.</p></div></div>
      <fieldset className="proposal-pricing-fields" disabled={locked}>
        <div className="proposal-form-columns"><Field label="Crew size (cleaners on site)"><input type="number" min="1" max="50" step="1" value={pricing.crew} onChange={(event) => setPricing({ crew: Math.max(1, Math.round(Number(event.target.value) || 1)) })} /></Field>
          <Field label="Hours per cleaner per visit"><input type="number" min="0" max="24" step="0.25" value={pricing.hoursPerCleaner} onChange={(event) => setPricing({ hoursPerCleaner: numberValue(event.target.value) })} /></Field></div>
        {form.squareFeet ? <div className="proposal-suggest"><Field label="Production rate (sq ft per hour)"><input type="number" min="500" max="10000" step="100" value={rate} onChange={(event) => setRate(Number(event.target.value) || defaultProductionRate)} /></Field>
          <p>{form.squareFeet.toLocaleString('en-US')} sq ft at {rate.toLocaleString('en-US')} sq ft/hr ≈ <strong>{suggestion} hrs</strong> per cleaner per visit.</p>
          <button type="button" className="btn btn-outline btn-small" onClick={() => setPricing({ hoursPerCleaner: suggestion })} disabled={!suggestion || suggestion === pricing.hoursPerCleaner}>Use {suggestion} hrs</button></div>
          : <p className="proposal-hint">Add the square footage on the Property step to get an hours-per-visit suggestion.</p>}
        <div className="proposal-form-columns"><Field label="Labor rate ($/hr)"><input type="number" min="0" step="0.5" value={pricing.rate / 100} onChange={(event) => setPricing({ rate: centsFromDollars(event.target.value) })} /></Field>
          <Field label="Payroll tax (%)"><input type="number" min="0" max="100" step="1" value={pricing.payrollTax} onChange={(event) => setPricing({ payrollTax: Math.min(100, Math.max(0, Math.round(Number(event.target.value) || 0))) })} /></Field></div>
        <Field label="Overhead for this account ($/mo)" hint="Supplies, equipment, insurance share, and admin time."><input type="number" min="0" step="10" value={pricing.overhead / 100} onChange={(event) => setPricing({ overhead: centsFromDollars(event.target.value) })} /></Field>
        <Field label={`Target margin: ${pricing.margin}%`}><input type="range" min="20" max="60" step="5" value={pricing.margin} aria-valuetext={`${pricing.margin}%`} onChange={(event) => setPricing({ margin: Number(event.target.value) })} /></Field>
      </fieldset>
    </section>
    {quote && <section className="panel proposal-quote" aria-labelledby="quote-title">
      <div className="proposal-quote-main"><span id="quote-title">{featured.name} option · {visitsLabel(featured.visits)}</span><strong aria-live="polite">{money(quote.amount)}<small>/mo</small></strong><small>{pricing.margin}% margin · rounded up to the nearest $5</small></div>
      <dl>
        <div><dt>Monthly labor hours</dt><dd>{quote.monthlyHours.toFixed(1)} hrs</dd></div>
        <div><dt>Labor incl. payroll tax</dt><dd>{dollars(quote.totalLabor)}</dd></div>
        <div><dt>Overhead</dt><dd>{dollars(quote.overhead)}</dd></div>
        <div><dt>Total monthly cost</dt><dd>{dollars(quote.totalCost)}</dd></div>
        <div><dt>Expected profit</dt><dd>{dollars(quote.estimatedProfit / 100)}</dd></div>
      </dl>
      <p className="proposal-hint">Check the result against the scope and your local market before you send it.</p>
    </section>}
  </div>;
}

function OptionsStep({ form, setOptions, locked }) {
  const quotes = pricedOptions(form);
  const update = (id, patch) => setOptions(form.options.map((option) => option.id === id ? { ...option, ...patch } : option));
  return <section className="panel" aria-labelledby="options-title">
    <div className="panel-head"><div><h2 id="options-title">Good / Better / Premium options</h2><p>Give the client up to three choices. Each price uses your bid calculator with that option’s visits and extra time.</p></div></div>
    <fieldset className="proposal-option-editors" disabled={locked}>{quotes.map((option) => <div key={option.id} className={`proposal-option-editor${option.recommended ? ' recommended' : ''}`}>
      <div className="proposal-option-editor-head"><strong>{money(option.quote.amount)}<small>/mo</small></strong>
        {form.options.length > 1 && <button type="button" className="icon-button" aria-label={`Remove ${option.name || 'option'}`} onClick={() => setOptions(form.options.filter(({ id }) => id !== option.id))}><Trash2 size={14} /></button>}</div>
      <Field label="Option name"><input value={option.name} maxLength={60} required onChange={(event) => update(option.id, { name: event.target.value })} /></Field>
      <div className="proposal-form-columns"><Field label="Visits"><select value={option.visits} onChange={(event) => update(option.id, { visits: Number(event.target.value) })}><option value={0}>Every other week</option>{[1, 2, 3, 4, 5, 6, 7].map((visits) => <option key={visits} value={visits}>{visits}× per week</option>)}</select></Field>
        <Field label="Extra hours per visit"><input type="number" min="0" max="12" step="0.25" value={option.extraHours} onChange={(event) => update(option.id, { extraHours: Math.max(0, Number(event.target.value) || 0) })} /></Field></div>
      <Field label="Added services (one per line)" hint="Shown to the client on top of the full scope."><textarea rows={3} maxLength={1000} value={option.extras} onChange={(event) => update(option.id, { extras: event.target.value })} /></Field>
      <label className="proposal-check"><input type="radio" name="recommended-option" checked={option.recommended} onChange={() => setOptions(form.options.map((entry) => ({ ...entry, recommended: entry.id === option.id })))} /> Mark as recommended</label>
      <small className="proposal-hint">{option.quote.monthlyHours.toFixed(1)} labor hrs/mo · profit {money(option.quote.estimatedProfit)}/mo</small>
    </div>)}
      {form.options.length < 3 && <button type="button" className="proposal-option-add" onClick={() => setOptions([...form.options, { id: newArea().id, name: 'Custom', visits: form.options.at(-1)?.visits ?? 5, extraHours: 0, extras: '', recommended: false }])}><Plus size={18} /> Add option</button>}
    </fieldset>
  </section>;
}

function ProposalBuilder({ initial, data, demo, api, navigate, upsert, removeLocal, askSignIn, canEdit, open, notice, selectedWorkspace, settings, onCreated, openBranding }) {
  const [form, setForm] = useState(initial);
  const [step, setStep] = useState(() => initial.id && initial.status !== 'Draft' ? reviewStep : 0);
  const [areaIndex, setAreaIndex] = useState(0);
  const [dirty, setDirty] = useState(!initial.id);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  // Photos added before saving: { [areaId]: [{ key, blob, url }] }. Kept in memory only and uploaded on the next save.
  const [queued, setQueued] = useState({});
  const queuedRef = useRef(queued);
  queuedRef.current = queued;
  const [savedAreaIds, setSavedAreaIds] = useState(() => new Set(initial.id ? initial.areas.map(({ id }) => id) : []));
  const locked = lockedStatuses.includes(form.status) || !canEdit;
  const workspaceQuery = selectedWorkspace ? `?workspace=${encodeURIComponent(selectedWorkspace)}` : '';
  const photoUrl = (id) => form.id && !demo ? `/api/proposals/${form.id}/photos/${id}${workspaceQuery}` : null;
  const queuedUrls = useMemo(() => new Map(Object.values(queued).flat().map(({ key, url }) => [key, url])), [queued]);
  const previewUrl = (id) => queuedUrls.get(id) ?? photoUrl(id);
  // Drafts pick up branding changes on their next save, so show the current branding. Sent proposals keep what the client was sent.
  const sender = form.status === 'Draft' && (!demo || settings) ? senderFrom(settings) : { ...senderFrom(null), ...(form.sender ?? {}) };
  const logoUrl = demo ? null : logoSrc(sender.logo, selectedWorkspace);
  const view = useMemo(() => clientProposalView({
    ...form, sender,
    areas: form.areas.map((entry) => ({ ...entry, photos: [...entry.photos, ...(queued[entry.id] ?? []).map(({ key }) => key)].filter((id) => queuedUrls.has(id) || photoUrl(id)) })),
  }), [form, settings, queued, queuedUrls, demo, workspaceQuery, JSON.stringify(sender)]);
  const contacts = data.contacts ?? [];
  const area = form.areas[Math.min(areaIndex, form.areas.length - 1)];
  const queuedFor = (areaId) => queued[areaId] ?? [];
  const queuedCount = form.areas.reduce((total, entry) => total + queuedFor(entry.id).length, 0);
  const totalPhotos = form.areas.reduce((total, entry) => total + entry.photos.length, 0) + queuedCount;
  const unsaved = dirty || queuedCount > 0;
  const bid = form.bidId ? (data.bids ?? []).find(({ id }) => id === form.bidId) : null;

  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  useEffect(() => () => Object.values(queuedRef.current).flat().forEach(({ url }) => URL.revokeObjectURL(url)), []);

  // Drop queued photos for areas that were removed or replaced.
  useEffect(() => {
    const ids = new Set(form.areas.map(({ id }) => id));
    const stale = Object.keys(queuedRef.current).filter((id) => !ids.has(id));
    if (!stale.length) return;
    stale.forEach((id) => queuedRef.current[id].forEach(({ url }) => URL.revokeObjectURL(url)));
    setQueued((current) => Object.fromEntries(Object.entries(current).filter(([id]) => ids.has(id))));
  }, [form.areas]);

  const change = (patch) => { setForm((current) => ({ ...current, ...patch })); setDirty(true); };
  const setPricing = (patch) => change({ pricing: { ...form.pricing, ...patch } });
  const setArea = (next) => change({ areas: form.areas.map((entry) => entry.id === next.id ? next : entry) });
  const keepSaved = (saved) => { setForm(saved); setSavedAreaIds(new Set(saved.areas.map(({ id }) => id))); };
  // Photo routes return the stored proposal; take only its photo lists so unsaved edits stay in place.
  const mergePhotos = (saved) => setForm((current) => ({ ...current, updatedAt: saved.updatedAt, areas: current.areas.map((entry) => {
    const match = saved.areas.find(({ id }) => id === entry.id);
    return match ? { ...entry, photos: match.photos } : entry;
  }) }));
  const unqueue = (areaId, keys) => {
    const done = new Set(keys);
    (queuedRef.current[areaId] ?? []).forEach((item) => { if (done.has(item.key)) URL.revokeObjectURL(item.url); });
    setQueued((current) => ({ ...current, [areaId]: (current[areaId] ?? []).filter(({ key }) => !done.has(key)) }));
  };

  async function uploadItems(proposalId, areaId, items) {
    const uploaded = [];
    let error = '';
    for (const item of items) {
      try {
        mergePhotos(upsert(await api(`proposals/${proposalId}/photos/${areaId}`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: item.blob })));
        uploaded.push(item.key);
      } catch (failure) { error = failure.message; }
    }
    return { uploaded, failed: items.length - uploaded.length, error };
  }

  async function uploadQueued(saved) {
    const totals = { uploaded: 0, failed: 0, error: '' };
    for (const { id } of saved.areas) {
      const items = queuedRef.current[id] ?? [];
      if (!items.length) continue;
      const result = await uploadItems(saved.id, id, items);
      unqueue(id, result.uploaded);
      totals.uploaded += result.uploaded.length; totals.failed += result.failed; totals.error ||= result.error;
    }
    return totals;
  }

  async function persist({ quiet = false } = {}) {
    if (demo) { askSignIn(); return null; }
    const payload = Object.fromEntries(payloadFields.map((key) => [key, form[key]]));
    payload.squareFeet = payload.squareFeet === '' ? null : payload.squareFeet;
    payload.pricing = { ...payload.pricing, hoursPerCleaner: Number(payload.pricing.hoursPerCleaner || 0) };
    payload.validUntil = payload.validUntil || null;
    setBusy('save'); setMessage('');
    try {
      const response = await api(form.id ? `proposals/${form.id}` : 'proposals', jsonRequest(form.id ? 'PATCH' : 'POST', payload));
      const saved = upsert(response);
      keepSaved(saved); setDirty(false);
      if (!form.id) { onCreated(saved.id); navigate(`proposals/${saved.id}`); }
      const photos = await uploadQueued(saved);
      const notes = [];
      if (!quiet) notes.push(response.bid ? 'Proposal saved and updated in the bid pipeline.' : 'Proposal saved. Link a CRM contact to add it to the bid pipeline.');
      if (photos.uploaded) notes.push(`${photos.uploaded} ${photos.uploaded === 1 ? 'photo' : 'photos'} uploaded.`);
      if (photos.failed) notes.push(`${photos.failed} ${photos.failed === 1 ? 'photo' : 'photos'} couldn’t upload: ${photos.error} ${photos.failed === 1 ? 'It stays' : 'They stay'} on the walkthrough, so save again to retry.`);
      setMessage(notes.join(' '));
      return saved;
    } catch (error) { setMessage(error.message); return null; }
    finally { setBusy(''); }
  }

  async function action(path, success) {
    if (demo) return askSignIn();
    if (unsaved && !lockedStatuses.includes(form.status) && !(await persist({ quiet: true }))) return;
    setBusy(path); setMessage('');
    try {
      const saved = upsert(await api(`proposals/${form.id}/${path}`, jsonRequest('POST', {})));
      if (path === 'duplicate') { notice('Copy created as a new draft.'); navigate(`proposals/${saved.id}`); return; }
      keepSaved(saved); setDirty(false); setMessage(success);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }

  async function addPhotos(target, files) {
    if (locked) return;
    const room = Math.min(maxPhotosPerArea - target.photos.length - queuedFor(target.id).length, maxPhotosPerProposal - totalPhotos);
    const chosen = files.slice(0, Math.max(0, room));
    if (!chosen.length) return setMessage(room <= 0 && totalPhotos >= maxPhotosPerProposal ? `A proposal can include up to ${maxPhotosPerProposal} photos.` : `Each area can include up to ${maxPhotosPerArea} photos.`);
    setBusy(`photo-${target.id}`); setMessage('');
    const prepared = [];
    let note = files.length > chosen.length ? `Only ${chosen.length} of ${files.length} photos were added. Each area holds up to ${maxPhotosPerArea}.` : '';
    try {
      for (const file of chosen) {
        const blob = await compressPhoto(file);
        prepared.push({ key: `queued-${newArea().id}`, blob, url: URL.createObjectURL(blob) });
      }
    } catch (failure) { note = failure.message; }
    let waiting = prepared;
    // A saved area takes the photo right away. Otherwise it waits in this tab until the proposal is saved.
    if (prepared.length && !demo && form.id && savedAreaIds.has(target.id)) {
      const result = await uploadItems(form.id, target.id, prepared);
      prepared.forEach((item) => { if (result.uploaded.includes(item.key)) URL.revokeObjectURL(item.url); });
      waiting = prepared.filter(({ key }) => !result.uploaded.includes(key));
      if (result.failed) note = `${result.error} The photo stays here and uploads when you save.`;
    }
    if (waiting.length) setQueued((current) => ({ ...current, [target.id]: [...(current[target.id] ?? []), ...waiting] }));
    setMessage(note || (waiting.length ? `${waiting.length === 1 ? 'Photo' : 'Photos'} added. ${form.id ? 'Save to upload.' : 'Save the draft to upload.'}` : ''));
    setBusy('');
  }

  async function removePhoto(target, photoId) {
    if (queuedFor(target.id).some(({ key }) => key === photoId)) return unqueue(target.id, [photoId]);
    if (demo) return askSignIn();
    setBusy(`photo-${target.id}`); setMessage('');
    try { mergePhotos(upsert(await api(`proposals/${form.id}/photos/${photoId}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' } }))); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }

  const renderSlots = (entry, compact = false) => <AreaPhotos area={entry} queued={queuedFor(entry.id)} locked={locked} photoUrl={photoUrl} onAdd={addPhotos} onRemove={removePhoto}
    uploading={busy === `photo-${entry.id}`} roomLeft={maxPhotosPerProposal - totalPhotos} compact={compact} />;

  async function remove() {
    if (demo) return askSignIn();
    if (!window.confirm(`Delete the proposal for ${proposalTitle(form)}? Its photos and client link are removed too. Its bid pipeline entry is kept.`)) return;
    setBusy('delete');
    try {
      await api(`proposals/${form.id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' } });
      removeLocal(form.id); notice('Proposal deleted.'); navigate('proposals');
    } catch (error) { setMessage(error.message); setBusy(''); }
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(shareUrl(form.shareToken)); setMessage('Client link copied.'); }
    catch { setMessage('Your browser blocked clipboard access. Select the link and copy it.'); }
  }

  function emailClient() {
    const subject = encodeURIComponent(`Cleaning proposal for ${proposalTitle(form)}`);
    const body = encodeURIComponent(`${form.coverLetter}\n\nView the full proposal, choose an option, and accept online:\n${shareUrl(form.shareToken)}\n\n${settings?.company || ''}`.trim());
    window.location.href = `mailto:${encodeURIComponent(form.clientEmail || '')}?subject=${subject}&body=${body}`;
  }

  async function downloadPdf() {
    setBusy('pdf'); setMessage('Preparing PDF…');
    try { await downloadProposalPdf({ view, photoUrl: previewUrl, logoUrl }); setMessage(''); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }

  function linkContact(id) {
    const contact = contacts.find((entry) => entry.id === id);
    const business = contact?.businessId ? contacts.find((entry) => entry.id === contact.businessId) : null;
    change({
      contactId: id || null,
      ...(contact ? {
        clientName: contact.person || form.clientName, clientEmail: contact.email || form.clientEmail,
        propertyName: form.propertyName || contact.company || business?.company || '', address: form.address || (contact.address || business?.address || '').replace(/\n/g, ', '),
      } : {}),
    });
  }

  const totalTasks = scopeCount(form.areas);
  const canSave = !locked && form.propertyName.trim() && form.areas.every(({ name }) => name.trim()) && form.options.every(({ name }) => name.trim());
  const contactOptions = [...contacts].sort((first, second) => companyName(first).localeCompare(companyName(second)));

  return <div className="proposal-builder">
    <header className="page-heading proposal-builder-head">
      <div><a className="text-button" href="#/proposals"><ArrowLeft size={14} /> All proposals</a><h1>{proposalTitle(form)}</h1>
        <p>{propertyLabel(form.propertyType)} · {form.areas.length} {form.areas.length === 1 ? 'area' : 'areas'} · {totalTasks} tasks {form.id && <Status value={form.status} />}{bid && <a className="proposal-pipeline-chip" href="#/pipeline"><Link2 size={12} aria-hidden="true" /> In bid pipeline · {bid.status}</a>}{unsaved && !locked && <span className="proposal-unsaved">{queuedCount && !dirty ? `${queuedCount} ${queuedCount === 1 ? 'photo' : 'photos'} not uploaded` : 'Unsaved changes'}</span>}</p></div>
      {!locked && <button type="button" className="btn btn-primary" onClick={() => persist()} disabled={!canSave || Boolean(busy)}><Save size={15} /> {busy === 'save' ? 'Saving…' : 'Save draft'}</button>}
    </header>
    {lockedStatuses.includes(form.status) && <p className={`proposal-banner${form.status === 'Accepted' ? ' success' : ''}`} role="status">
      {form.status === 'Accepted' ? <><BadgeCheck size={17} /> Accepted by {form.signerName}{form.signerTitle ? `, ${form.signerTitle}` : ''} on {shortDate(form.respondedAt)} · {form.acceptedOption?.name} at {money(form.acceptedOption?.amount ?? 0)}/mo.</> : <>Declined{form.signerName ? ` by ${form.signerName}` : ''} on {shortDate(form.respondedAt)}.</>}
      {form.clientNote && <span className="proposal-client-note">Client note: “{form.clientNote}”</span>} Duplicate this proposal to make a new version.</p>}
    {!canEdit && <p className="proposal-banner">You have view access only for proposals.</p>}

    <nav className="proposal-steps" aria-label="Proposal steps"><ol>{steps.map((label, index) => <li key={label}><button type="button" className={index === step ? 'current' : index < step ? 'done' : ''} aria-current={index === step ? 'step' : undefined} onClick={() => setStep(index)}><span>{index < step ? <Check size={13} /> : index + 1}</span>{label}</button></li>)}</ol></nav>

    {step === 0 && <section className="panel" aria-labelledby="property-title"><div className="panel-head"><div><h2 id="property-title">Property details</h2><p>What you are bidding and who the proposal is for.</p></div></div>
      <fieldset className="proposal-form" disabled={locked}>
        <div className="proposal-form-columns"><Field label="Property name"><input value={form.propertyName} maxLength={140} required onChange={(event) => change({ propertyName: event.target.value })} placeholder="e.g. Riverside Medical Center" /></Field>
          <Field label="Property type"><select value={form.propertyType} onChange={(event) => change({ propertyType: event.target.value })}>{Object.entries(propertyTemplates).map(([key, template]) => <option key={key} value={key}>{template.label}</option>)}</select></Field></div>
        {!form.id && <button type="button" className="text-button" onClick={() => { change({ areas: templateAreas(form.propertyType) }); setAreaIndex(0); }}>Reload the standard areas for {propertyLabel(form.propertyType)}</button>}
        <Field label="Address"><input value={form.address} maxLength={300} onChange={(event) => change({ address: event.target.value })} /></Field>
        <div className="proposal-form-columns"><Field label="Square footage"><input type="number" min="1" max="10000000" step="1" value={form.squareFeet ?? ''} onChange={(event) => change({ squareFeet: event.target.value === '' ? null : Math.max(1, Math.round(Number(event.target.value))) })} /></Field>
          <Field label="Primary floor type"><select value={form.floorType} onChange={(event) => change({ floorType: event.target.value })}>{[...new Set([...floorTypes, form.floorType].filter(Boolean))].map((floor) => <option key={floor}>{floor}</option>)}</select></Field></div>
        <Field label="Linked CRM contact"><select value={form.contactId ?? ''} onChange={(event) => linkContact(event.target.value)}><option value="">No linked contact</option>{contactOptions.map((contact) => <option key={contact.id} value={contact.id}>{contact.person ? `${contact.person}${contact.company ? ` · ${contact.company}` : ''}` : companyName(contact)}</option>)}</select></Field>
        <div className="proposal-form-columns"><Field label="Client name"><input value={form.clientName} maxLength={140} autoComplete="off" onChange={(event) => change({ clientName: event.target.value })} /></Field>
          <Field label="Client email"><input type="email" value={form.clientEmail} maxLength={254} autoComplete="off" onChange={(event) => change({ clientEmail: event.target.value })} /></Field></div>
        <Field label="Valid until (optional)" hint="After this date the client can no longer accept the proposal online."><input type="date" value={form.validUntil ?? ''} onChange={(event) => change({ validUntil: event.target.value || null })} /></Field>
      </fieldset>
    </section>}

    {step === 1 && area && <div className="proposal-walk">
      <nav className="proposal-area-tabs" aria-label="Areas">{form.areas.map((entry, index) => <button type="button" key={entry.id} className={entry.id === area.id ? 'current' : ''} aria-current={entry.id === area.id ? 'true' : undefined} onClick={() => setAreaIndex(index)}>{entry.name || 'New area'}<small>{entry.tasks.filter(({ included }) => included).length}/{entry.tasks.length}{entry.photos.length + queuedFor(entry.id).length ? ` · ${entry.photos.length + queuedFor(entry.id).length} photo${entry.photos.length + queuedFor(entry.id).length === 1 ? '' : 's'}` : ''}</small></button>)}
        {!locked && form.areas.length < maxAreas && <button type="button" className="proposal-area-new" onClick={() => { change({ areas: [...form.areas, newArea()] }); setAreaIndex(form.areas.length); }}><Plus size={14} /> Add area</button>}</nav>
      <fieldset disabled={locked} className="proposal-plain-fieldset"><AreaEditor key={area.id} area={area} index={form.areas.indexOf(area)} total={form.areas.length} locked={locked} onChange={setArea}
        onRemove={() => { change({ areas: form.areas.filter(({ id }) => id !== area.id) }); setAreaIndex(Math.max(0, areaIndex - 1)); }} photoSlots={renderSlots(area)} /></fieldset>
      <p className="proposal-hint proposal-walk-total">{totalTasks} tasks checked across {form.areas.length} areas.</p>
    </div>}

    {step === 2 && <PhotosStep form={form} locked={locked} renderSlots={renderSlots} queuedFor={queuedFor} totalPhotos={totalPhotos} queuedCount={queuedCount} />}
    {step === 3 && <PricingStep form={form} setPricing={setPricing} locked={locked} />}
    {step === 4 && <OptionsStep form={form} setOptions={(options) => change({ options })} locked={locked} />}

    {step === reviewStep && <div className="proposal-review">
      <div className="proposal-review-side">
        <section className="panel proposal-send" aria-labelledby="send-title"><div className="panel-head"><div><h2 id="send-title">Send to the client</h2><p>The client opens a private link, picks an option, and accepts online. No account needed.</p></div></div>
          <div className="proposal-send-body">
            {!form.id ? <p className="proposal-hint">Save the draft to create a client link.</p>
              : lockedStatuses.includes(form.status) && !form.shareToken ? <p className="proposal-hint">The client’s response is recorded. Duplicate this proposal to send a new version.</p>
              : form.shareToken ? <><Field label="Client link"><input readOnly value={shareUrl(form.shareToken)} onFocus={(event) => event.target.select()} /></Field>
                <div className="proposal-actions"><button type="button" className="btn btn-outline btn-small" onClick={copyLink}><Copy size={14} /> Copy link</button><button type="button" className="btn btn-outline btn-small" onClick={emailClient}><Mail size={14} /> Email client</button><a className="btn btn-outline btn-small" href={`#/view-proposal/${form.shareToken}`} target="_blank" rel="noreferrer"><Eye size={14} /> Open client view</a></div>
                {['Sent', 'Viewed'].includes(form.status) && <p className="proposal-hint">{form.status === 'Viewed' ? `Opened by the client ${shortDate(form.viewedAt)}.` : `Sent ${shortDate(form.sentAt)}. Not opened yet.`} Edits you save now appear on the client link.</p>}
                {['Sent', 'Viewed'].includes(form.status) && canEdit && <button type="button" className="text-button" onClick={() => action('withdraw', 'Link turned off. The proposal is back in draft.')} disabled={Boolean(busy)}><Link2Off size={14} /> Turn off link and return to draft</button>}</>
              : <button type="button" className="btn btn-primary" disabled={!canEdit || Boolean(busy) || !canSave} onClick={() => action('send', 'Client link created. Copy it or email it to the client.')}><Send size={15} /> {busy === 'send' ? 'Creating link…' : 'Create client link'}</button>}
          </div>
        </section>
        <section className="panel" aria-labelledby="more-title"><div className="panel-head"><div><h2 id="more-title">More actions</h2></div></div>
          <div className="proposal-actions proposal-more">
            <button type="button" className="btn btn-outline btn-small" onClick={downloadPdf} disabled={Boolean(busy)}><FileDown size={14} /> {busy === 'pdf' ? 'Preparing…' : 'Download PDF'}</button>
            {bid && <button type="button" className="btn btn-outline btn-small" onClick={() => open('bids', bid)}><Link2 size={14} /> Open in bid pipeline</button>}
            {form.id && canEdit && <button type="button" className="btn btn-outline btn-small" onClick={() => action('duplicate')} disabled={Boolean(busy)}><Copy size={14} /> Duplicate</button>}
            {form.id && canEdit && <button type="button" className="btn btn-outline btn-small proposal-delete" onClick={remove} disabled={Boolean(busy)}><Trash2 size={14} /> Delete</button>}
          </div>
          <p className="proposal-hint proposal-more-note">{bid ? `Saved in the bid pipeline as “${bid.title}” (${bid.status}). Saving this proposal keeps its price and profit up to date, and a client decision marks it Won or Lost.`
            : form.id ? 'Link a CRM contact and save to add this proposal to the bid pipeline.' : 'Saving adds this proposal to the bid pipeline.'}</p>
        </section>
        <section className="panel proposal-brand-panel" aria-labelledby="brand-title"><div className="panel-head"><div><h2 id="brand-title">Logo & branding</h2><p>{form.status === 'Draft' ? 'Your current logo, colors, and company details.' : 'The branding this proposal was sent with. Save it to apply your current branding.'}</p></div></div>
          <div className="proposal-brand-body"><BrandPreview sender={sender} logoUrl={logoUrl} />
            <button type="button" className="btn btn-outline btn-small" onClick={openBranding}><Palette size={14} /> {sender.logo ? 'Edit logo & branding' : 'Add your logo & branding'}</button></div>
        </section>
        <section className="panel" aria-labelledby="letter-title"><div className="panel-head"><div><h2 id="letter-title">Scope review</h2><p>Reword anything before the client sees it.</p></div></div>
          <fieldset className="proposal-form" disabled={locked}>
            <Field label="Cover letter"><textarea rows={7} maxLength={4000} value={form.coverLetter} onChange={(event) => change({ coverLetter: event.target.value })} /></Field>
            <Field label="Terms & conditions"><textarea rows={7} maxLength={8000} value={form.terms} onChange={(event) => change({ terms: event.target.value })} /></Field>
            {!locked && <button type="button" className="text-button" onClick={() => change({ terms: settings?.terms || defaultTerms })}>Use my default terms</button>}
          </fieldset>
        </section>
      </div>
      <div className="proposal-preview"><span className="proposal-preview-label"><Eye size={14} /> What the client sees</span><ProposalDocument view={view} photoUrl={previewUrl} logoUrl={logoUrl} /></div>
    </div>}

    <p className="proposal-notice" role="status">{message}</p>
    <footer className="proposal-step-nav">
      <button type="button" className="btn btn-outline" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}><ArrowLeft size={15} /> Back</button>
      {step === 1 && areaIndex < form.areas.length - 1 ? <>
        <button type="button" className="btn btn-outline" onClick={() => { setStep(2); window.scrollTo(0, 0); }}>Skip to photos</button>
        <button type="button" className="btn btn-primary" onClick={() => { setAreaIndex(areaIndex + 1); window.scrollTo(0, 0); }}>Next area: {form.areas[areaIndex + 1].name || 'New area'} <ArrowRight size={15} /></button>
      </> : step < steps.length - 1 && <button type="button" className="btn btn-primary" onClick={() => { setStep(step + 1); window.scrollTo(0, 0); }}>{step === 1 ? 'All areas done, review photos' : step === 2 ? 'Photos done, price it' : `Next: ${steps[step + 1]}`} <ArrowRight size={15} /></button>}
    </footer>
  </div>;
}

export function ProposalsPage({ data, demo, api, navigate, updateData, askSignIn, canEdit, open, notice, selectedWorkspace, recordId, seed, clearSeed, openBranding }) {
  const [draft, setDraft] = useState(null);
  // Keeps the builder mounted when a new draft is first saved and the route moves to its id.
  const [createdId, setCreatedId] = useState(null);
  // A bid handed over from the Bidding page only applies to the next new proposal started here.
  useEffect(() => () => clearSeed?.(), []);
  const [panel, setPanel] = useState('');
  const showDefaults = panel === 'defaults';
  const setShowDefaults = (show) => setPanel(show ? 'defaults' : '');
  const [filter, setFilter] = useState('All');
  const rows = data.proposals ?? [];
  const settings = data.proposalSettings;
  const editable = canEdit('proposals');
  // Proposal saves also return the bid pipeline entry they updated and any contact created for it.
  const upsert = ({ bid, contact, ...saved }) => {
    const replace = (list = [], row) => list.some(({ id }) => id === row.id) ? list.map((entry) => entry.id === row.id ? row : entry) : [row, ...list];
    updateData((current) => ({
      ...current, proposals: [saved, ...(current.proposals ?? []).filter(({ id }) => id !== saved.id)],
      ...(bid ? { bids: replace(current.bids, bid) } : {}), ...(contact ? { contacts: replace(current.contacts, contact) } : {}),
    }));
    return saved;
  };
  const removeLocal = (id) => updateData((current) => ({ ...current, proposals: (current.proposals ?? []).filter((row) => row.id !== id) }));
  const builderProps = { data, demo, api, navigate, upsert, removeLocal, askSignIn, canEdit: editable, open, notice, selectedWorkspace, settings, onCreated: setCreatedId, openBranding };
  const saveSettings = (saved) => updateData((current) => ({ ...current, proposalSettings: saved }));

  if (recordId === 'new') {
    if (!editable && !demo) return <section className="panel workspace-error"><Empty title="View access only" detail="Ask your moderator for edit access to create proposals." /></section>;
    return draft ? <ProposalBuilder key="new" initial={draft} {...builderProps} />
      : <><PageHeading title="New proposal" detail="Walk the property, price it with your numbers, and send a proposal the client can accept online." />
        <NewProposalPicker data={data} seed={seed} onCancel={() => { clearSeed?.(); navigate(seed ? 'bidding' : 'proposals'); }} onStart={(type, contact) => { setDraft(newProposal(type, settings, contact, seed)); clearSeed?.(); }} /></>;
  }
  if (recordId) {
    const record = rows.find(({ id }) => id === recordId);
    return record ? <ProposalBuilder key={record.id === createdId ? 'new' : record.id} initial={record} {...builderProps} />
      : <section className="panel workspace-error"><Empty title="Proposal not found" detail="This proposal is not in the current workspace." /><button className="btn btn-outline" onClick={() => navigate('proposals')}>Back to proposals</button></section>;
  }

  const totals = proposalTotals(rows);
  const filters = { All: () => true, Drafts: ({ status }) => status === 'Draft', Awaiting: ({ status }) => ['Sent', 'Viewed'].includes(status), Accepted: ({ status }) => status === 'Accepted', Declined: ({ status }) => status === 'Declined' };
  const shown = rows.filter(filters[filter]);
  const start = () => { setDraft(null); navigate('proposals/new'); };
  return <div className="proposals-page">
    <PageHeading title="Proposals" detail="Walk a property area by area, price it with your labor numbers, and send a proposal your client can accept online." label={editable || demo ? 'New proposal' : undefined} onClick={demo ? askSignIn : start} icon={FileSignature} />
    <div className="proposal-metrics">
      <div className="panel"><span>Awaiting response</span><strong>{totals.open}</strong><small>{money(totals.openValue)}/mo at recommended prices</small></div>
      <div className="panel"><span>Accepted monthly value</span><strong>{money(totals.acceptedValue)}</strong><small>{totals.accepted} accepted {totals.accepted === 1 ? 'proposal' : 'proposals'}</small></div>
      <div className="panel"><span>Close rate</span><strong>{totals.closeRate === null ? '—' : `${totals.closeRate}%`}</strong><small>Of proposals with a client decision</small></div>
      <div className="panel"><span>Drafts</span><strong>{totals.drafts}</strong><small>Not sent yet</small></div>
    </div>
    {panel === 'branding' ? <section className="panel brand-panel"><BrandingForm settings={settings} api={api} demo={demo} askSignIn={askSignIn} canEdit={editable || demo} selectedWorkspace={selectedWorkspace} onClose={() => setPanel('')} onSaved={saveSettings} /></section>
      : showDefaults ? <ProposalDefaults key={JSON.stringify(settings)} settings={settings} api={api} demo={demo} askSignIn={askSignIn} canEdit={editable || demo} onClose={() => setShowDefaults(false)} onBranding={() => setPanel('branding')}
      onSaved={saveSettings} />
      : !settings?.company && !settings?.logoId && !demo && editable && <p className="proposal-banner"><Palette size={16} /> Add your logo, company name, and colors so every proposal and PDF carries your brand. <button type="button" className="text-button" onClick={() => setPanel('branding')}>Add logo & branding</button> <button type="button" className="text-button" onClick={() => setShowDefaults(true)}>Set labor defaults</button></p>}
    <section className="panel">
      <div className="list-tools"><div className="tabs" aria-label="Filter proposals">{Object.keys(filters).map((label) => <button key={label} className={label === filter ? 'selected' : ''} aria-pressed={label === filter} onClick={() => setFilter(label)}>{label}</button>)}</div>
        <div className="proposal-list-actions">{panel !== 'branding' && <button type="button" className="btn btn-outline btn-small" onClick={() => setPanel('branding')}><Palette size={14} /> Logo & branding</button>}
          {!showDefaults && <button type="button" className="btn btn-outline btn-small" onClick={() => setShowDefaults(true)}><Settings2 size={14} /> Proposal defaults</button>}</div></div>
      {!shown.length ? <Empty icon={ClipboardCheck} title={rows.length ? 'No proposals in this view' : 'No proposals yet'} detail={rows.length ? 'Choose another filter to see more proposals.' : 'Start a walkthrough to build your first proposal. It takes a few minutes on site.'} action={!rows.length && (editable || demo) ? 'New proposal' : undefined} onClick={demo ? askSignIn : start} />
        : <div className="table-scroll"><table><thead><tr><th>Property</th><th>Status</th><th>Scope</th><th>Price</th><th>Updated</th><th><span className="sr-only">Open</span></th></tr></thead>
          <tbody>{shown.map((proposal) => {
            const quotes = pricedOptions(proposal);
            const amounts = quotes.map(({ quote }) => quote.amount);
            return <tr key={proposal.id}>
              <td><a className="proposal-row-link" href={`#/proposals/${proposal.id}`}><strong>{proposalTitle(proposal)}</strong><small>{proposal.clientName || propertyLabel(proposal.propertyType)}</small></a></td>
              <td><Status value={proposal.status} /></td>
              <td>{proposal.areas.length} areas · {scopeCount(proposal.areas)} tasks</td>
              <td>{proposal.acceptedOption ? <>{money(proposal.acceptedOption.amount)}/mo <small className="proposal-cell-note">{proposal.acceptedOption.name}</small></> : amounts.length > 1 ? `${money(Math.min(...amounts))}–${money(Math.max(...amounts))}/mo` : `${money(amounts[0] ?? 0)}/mo`}</td>
              <td>{shortDate(proposal.updatedAt ?? proposal.createdAt)}</td>
              <td><a className="btn btn-outline btn-small" href={`#/proposals/${proposal.id}`}>Open <ArrowRight size={13} /></a></td>
            </tr>;
          })}</tbody></table></div>}
    </section>
  </div>;
}

