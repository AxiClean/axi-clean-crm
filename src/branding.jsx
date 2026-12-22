import React, { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Save, Trash2 } from 'lucide-react';
import { jsonRequest } from './team';
import { brandColorPresets, brandPalette, contrastOnWhite, defaultBrandColors, defaultProposalSettings, hexColorPattern, maxLogoBytes, senderFrom } from './proposal-model';

// Address of the saved logo for the signed-in workspace. Image tags can't send headers, so the shared workspace goes in the query.
export const logoSrc = (logoId, selectedWorkspace) => logoId ? `/api/proposalSettings/logo/${logoId}${selectedWorkspace ? `?workspace=${encodeURIComponent(selectedWorkspace)}` : ''}` : null;

// Shrinks the logo and keeps transparency. Falls back to WebP if the PNG is still too large.
async function prepareLogo(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPEG, or WebP logo.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 800 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const encode = (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    const png = await encode('image/png');
    if (png && png.size <= maxLogoBytes) return png;
    const webp = await encode('image/webp', 0.9);
    if (webp?.type === 'image/webp' && webp.size <= maxLogoBytes) return webp;
    throw new Error('This logo is too detailed to use. Choose a smaller image.');
  } catch (error) {
    throw error instanceof Error && error.message.startsWith('This logo') ? error : new Error('This image couldn’t be read. Choose a PNG, JPEG, or WebP logo.');
  } finally { URL.revokeObjectURL(url); }
}

function ColorField({ label, value, fallback, onChange, hint }) {
  const [text, setText] = useState(value || fallback);
  useEffect(() => setText(value || fallback), [value, fallback]);
  const id = `brand-${label.toLowerCase().replace(/\W+/g, '-')}`;
  return <div className="field brand-color-field">
    <label htmlFor={id}>{label}</label>
    <div className="brand-color-input">
      <input type="color" aria-label={`${label} picker`} value={value || fallback} onChange={(event) => onChange(event.target.value)} />
      <input id={id} value={text} maxLength={7} spellCheck={false} autoComplete="off" onChange={(event) => {
        const next = event.target.value.trim();
        setText(next);
        if (hexColorPattern.test(next)) onChange(next.toLowerCase());
      }} onBlur={() => setText(value || fallback)} aria-describedby={hint ? `${id}-hint` : undefined} />
    </div>
    {hint && <small id={`${id}-hint`} className="proposal-hint">{hint}</small>}
  </div>;
}

// Letterhead preview that mirrors the top of the proposal PDF.
export function BrandPreview({ sender, logoUrl }) {
  const palette = brandPalette(sender);
  const details = [sender.address, sender.email, sender.phone, sender.website].filter(Boolean);
  return <div className="brand-preview" style={{ '--brand-heading': palette.heading, '--brand-rule': palette.brand, '--brand-accent': palette.accent, '--brand-accent-text': palette.accentText }} aria-label="Proposal letterhead preview">
    <div className="brand-preview-head">
      <div className="brand-preview-identity">{logoUrl && <img src={logoUrl} alt="Your logo" />}{(!logoUrl || sender.company) && <strong>{sender.company || 'Your company name'}</strong>}{sender.tagline && <small>{sender.tagline}</small>}</div>
      <div className="brand-preview-details">{details.length ? details.map((line) => <small key={line}>{line}</small>) : <small>Contact details appear here</small>}</div>
    </div>
    <div className="brand-preview-rule" aria-hidden="true"><span /></div>
    <span className="brand-preview-kicker">CLEANING PROPOSAL</span>
    <strong className="brand-preview-title">Riverside Medical Center</strong>
    <div className="brand-preview-table" aria-hidden="true"><span>Option</span><span>Monthly price</span></div>
  </div>;
}

export function BrandingForm({ settings, api, demo, askSignIn, canEdit, onSaved, onClose, selectedWorkspace, showHeading = true }) {
  const values = { ...defaultProposalSettings, ...(settings ?? {}) };
  const [form, setForm] = useState(() => ({
    company: values.company, tagline: values.tagline, email: values.email, phone: values.phone, website: values.website, address: values.address,
    brandColor: values.brandColor, accentColor: values.accentColor,
  }));
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const logoUrl = logoSrc(values.logoId, selectedWorkspace);
  const sender = useMemo(() => ({ ...senderFrom(values), ...form }), [form, values.logoId]);
  const change = (patch) => setForm((current) => ({ ...current, ...patch }));
  const brand = form.brandColor || defaultBrandColors.brandColor;
  const accent = form.accentColor || defaultBrandColors.accentColor;
  const preset = brandColorPresets.find(([, first, second]) => first === brand && second === accent)?.[0] ?? '';
  const locked = !canEdit || Boolean(busy);

  async function submit(event) {
    event.preventDefault();
    if (demo) return askSignIn();
    setBusy('save'); setMessage('');
    try {
      const saved = await api('proposalSettings', jsonRequest('PATCH', {
        ...form, terms: values.terms, rate: values.rate, payrollTax: values.payrollTax, overhead: values.overhead, margin: values.margin,
      }));
      onSaved(saved);
      setMessage('Branding saved. New and re-saved proposals use it, and drafts show it right away.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }

  async function uploadLogo(event) {
    const [file] = event.target.files ?? [];
    event.target.value = '';
    if (!file) return;
    if (demo) return askSignIn();
    setBusy('logo'); setMessage('Uploading logo…');
    try {
      const blob = await prepareLogo(file);
      onSaved(await api('proposalSettings/logo', { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob }));
      setMessage('Logo saved.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }

  async function removeLogo() {
    if (demo) return askSignIn();
    setBusy('logo'); setMessage('');
    try {
      onSaved(await api('proposalSettings/logo', { method: 'DELETE', headers: { 'Content-Type': 'application/json' } }));
      setMessage('Logo removed.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(''); }
  }

  const lowContrast = (color) => contrastOnWhite(color) < 4.5 ? 'This color is light, so text uses your darker color instead. It still colors lines and fills.' : '';

  return <form className="brand-form" onSubmit={submit} aria-labelledby={showHeading ? 'brand-form-title' : undefined}>
    {showHeading && <div className="panel-head"><div><h2 id="brand-form-title">Logo & branding</h2><p>Your logo, colors, and company details appear on every proposal, client link, and PDF.</p></div>
      {onClose && <button type="button" className="btn btn-outline btn-small" onClick={onClose}>Close</button>}</div>}
    <div className="brand-form-body">
      <div className="brand-form-fields">
        <fieldset className="brand-logo" disabled={locked}>
          <legend>Logo</legend>
          <div className="brand-logo-row">
            <div className="brand-logo-frame">{logoUrl ? <img src={logoUrl} alt="Current logo" /> : <span>No logo yet</span>}</div>
            <div className="brand-logo-actions">
              <input id="brand-logo-file" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={uploadLogo} disabled={locked} />
              <label htmlFor="brand-logo-file" className={`btn btn-outline btn-small${locked ? ' disabled' : ''}`} aria-disabled={locked}><ImagePlus size={14} /> {busy === 'logo' ? 'Saving…' : logoUrl ? 'Replace logo' : 'Upload logo'}</label>
              {logoUrl && <button type="button" className="text-button brand-logo-remove" onClick={removeLogo}><Trash2 size={13} /> Remove</button>}
              <small className="proposal-hint">PNG with a transparent background works best. JPEG and WebP also work. Saves as soon as you choose it.</small>
            </div>
          </div>
        </fieldset>
        <fieldset className="brand-fieldset" disabled={!canEdit || busy === 'save'}>
          <legend>Company details</legend>
          <div className="proposal-form-columns">
            <label className="field"><span>Company name</span><input value={form.company} maxLength={140} onChange={(event) => change({ company: event.target.value })} placeholder="Shown at the top of every proposal" /></label>
            <label className="field"><span>Tagline (optional)</span><input value={form.tagline} maxLength={160} onChange={(event) => change({ tagline: event.target.value })} placeholder="e.g. Commercial cleaning you can count on" /></label>
          </div>
          <div className="proposal-form-columns three">
            <label className="field"><span>Reply email</span><input type="email" value={form.email} maxLength={254} onChange={(event) => change({ email: event.target.value })} /></label>
            <label className="field"><span>Phone</span><input type="tel" value={form.phone} maxLength={50} onChange={(event) => change({ phone: event.target.value })} /></label>
            <label className="field"><span>Website</span><input value={form.website} maxLength={200} inputMode="url" onChange={(event) => change({ website: event.target.value })} placeholder="www.example.com" /></label>
          </div>
          <label className="field"><span>Business address (optional)</span><input value={form.address} maxLength={300} onChange={(event) => change({ address: event.target.value })} /></label>
        </fieldset>
        <fieldset className="brand-fieldset" disabled={!canEdit || busy === 'save'}>
          <legend>Colors</legend>
          <div className="brand-presets" role="radiogroup" aria-label="Color presets">{brandColorPresets.map(([name, first, second]) => <label key={name} className={`brand-preset${preset === name ? ' selected' : ''}`}>
            <input type="radio" name="brand-preset" className="sr-only" checked={preset === name} onChange={() => change({ brandColor: first, accentColor: second })} />
            <span className="brand-swatch" aria-hidden="true"><i style={{ background: first }} /><i style={{ background: second }} /></span>{name}
          </label>)}</div>
          <div className="proposal-form-columns">
            <ColorField label="Main color" value={form.brandColor} fallback={defaultBrandColors.brandColor} onChange={(brandColor) => change({ brandColor })} hint={lowContrast(brand) || 'Titles, headings, and the line under your letterhead.'} />
            <ColorField label="Accent color" value={form.accentColor} fallback={defaultBrandColors.accentColor} onChange={(accentColor) => change({ accentColor })} hint={lowContrast(accent) || 'Labels, highlights, and the pricing table.'} />
          </div>
        </fieldset>
      </div>
      <div className="brand-form-preview"><span className="proposal-preview-label">Preview</span><BrandPreview sender={sender} logoUrl={logoUrl} /></div>
    </div>
    <div className="brand-form-foot">
      {!canEdit && !demo && <p className="proposal-hint">You have view access only, so you can’t change the branding.</p>}
      <p className="proposal-notice" role="status">{message}</p>
      <div className="proposal-actions"><button className="btn btn-primary" disabled={!canEdit || Boolean(busy)}><Save size={15} /> {busy === 'save' ? 'Saving…' : 'Save branding'}</button></div>
    </div>
  </form>;
}
