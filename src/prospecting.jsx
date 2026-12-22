import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Building2, ExternalLink, Mail, Phone, Plus, Search, UsersRound } from 'lucide-react';
import './prospecting.css';

const providers = { apollo: 'Apollo.io', zoominfo: 'ZoomInfo', seamless: 'Seamless.AI' };
const request = (method, body, signal) => ({ method, signal, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
const normalize = (value) => value?.trim().replace(/\s+/g, ' ').toLowerCase() || '';

function useConnection(api, enabled) {
  const [provider, setProvider] = useState(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api('prospecting/connection', { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setProvider(data.provider);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, enabled, attempt]);
  return { provider, setProvider, loading, error, retry: () => setAttempt((previous) => previous + 1) };
}

function ConnectionEditor({ api, provider, onChange }) {
  const [selected, setSelected] = useState(provider || 'apollo');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  async function update(event, disconnect = false) {
    event?.preventDefault();
    const form = event?.currentTarget;
    const values = form ? new FormData(form) : null;
    setBusy(true);
    setError('');
    try {
      const data = await api('prospecting/connection', request(disconnect ? 'DELETE' : 'PUT', disconnect ? {} : { provider: selected, clientId: values.get('clientId'), key: values.get('key') }));
      form?.reset();
      onChange(data.provider);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); setConfirmDisconnect(false); }
  }

  return <div className="lookup-connection">
    <p>{provider ? `Connected to ${providers[provider]}. Switching providers replaces this connection but keeps saved contacts.` : 'Apollo is the default. Connect your own account to run searches from CRM profiles.'} The provider may use credits for lookups.</p>
    <form key={selected} onSubmit={update}>
      <label className="field"><span>Lookup provider</span><select value={selected} onChange={(event) => setSelected(event.target.value)} disabled={busy}><option value="apollo">Apollo.io (default)</option><option value="zoominfo">ZoomInfo</option><option value="seamless">Seamless.AI</option></select></label>
      {selected === 'zoominfo' && <label className="field"><span>ZoomInfo client ID</span><input name="clientId" autoComplete="off" required maxLength={256} disabled={busy} /></label>}
      <label className="field"><span>{selected === 'zoominfo' ? 'ZoomInfo client secret' : `${providers[selected]} API key`}</span><input name="key" type="password" autoComplete="new-password" spellCheck={false} maxLength={2048} required disabled={busy} /></label>
      <div className="lookup-actions"><button className="btn btn-primary btn-small" disabled={busy}>{busy ? 'Checking connection…' : `Connect ${providers[selected]}`}</button>
        {provider && !confirmDisconnect && <button type="button" className="btn btn-outline btn-small" disabled={busy} onClick={() => setConfirmDisconnect(true)}>Disconnect</button>}
        {confirmDisconnect && <><button type="button" className="btn btn-outline btn-small" disabled={busy} onClick={() => update(null, true)}>Confirm disconnect</button><button type="button" className="text-button" disabled={busy} onClick={() => setConfirmDisconnect(false)}>Cancel</button></>}
      </div>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}

export function ProspectingSettings({ api }) {
  const connection = useConnection(api, true);
  return <section className="panel lookup-panel">
    <div className="panel-head"><div><h2>Contact lookup provider</h2><p>Find work contact details and decision-makers from CRM profiles.</p></div></div>
    <div className="lookup-body">{connection.loading ? <p role="status">Checking the provider connection…</p> : connection.error ? <><p className="form-error" role="alert">{connection.error}</p><button className="btn btn-outline btn-small" onClick={connection.retry}>Try again</button></> : <ConnectionEditor key={connection.provider || 'default'} api={api} provider={connection.provider} onChange={connection.setProvider} />}</div>
  </section>;
}

export function ReachLinks({ email, phone, linkedin }) {
  const validEmail = typeof email === 'string' && /^[^\s@:?&#%]+@[^\s@:?&#%]+\.[^\s@:?&#%]+$/.test(email);
  const number = typeof phone === 'string' && phone.replace(/\s*(?:x|ext\.?)\s*(\d+)$/i, ';ext=$1').replace(/[^\d+;=a-z]/gi, '');
  const validPhone = typeof number === 'string' && /^\+?\d{7,20}(?:;ext=\d{1,6})?$/.test(number);
  return <>{validEmail && <a className="btn btn-outline btn-small" href={`mailto:${email}`} aria-label={`Email ${email}`}><Mail size={15} /> Email</a>}{validPhone && <a className="btn btn-outline btn-small" href={`tel:${number}`} aria-label={`Call ${phone}`}><Phone size={15} /> Call</a>}{linkedin && <a className="text-button" href={linkedin} target="_blank" rel="noreferrer">LinkedIn <ExternalLink size={13} /></a>}</>;
}

export function ProspectingPanel({ api, contact, business, contacts, demo, canLookup, askSignIn, save, open }) {
  const isBusiness = !contact.person;
  const website = contact.website || business?.website;
  const connection = useConnection(api, !demo && canLookup);
  const provider = connection.provider;
  const [showConnection, setShowConnection] = useState(false);
  const [search, setSearch] = useState(null);
  const [company, setCompany] = useState(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [entries, setEntries] = useState({});
  const [savedMessage, setSavedMessage] = useState('');
  const scope = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    return () => controller.abort();
  }, [api, provider]);

  const post = (action, body, signal) => api(`prospecting/${action}`, request('POST', { ...body, profileId: contact.id }, signal));
  const setEntry = (key, updates) => setEntries((previous) => ({ ...previous, [key]: { ...previous[key], ...updates } }));

  async function find({ selected = company, page = 1, role = title, intent = search?.intent || 'people' } = {}) {
    if (busy) return;
    setError('');
    setSavedMessage('');
    setBusy('search');
    const signal = scope.current.signal;
    try {
      const results = await post('search', { company: selected?.token, page, title: role }, signal);
      if (!signal.aborted) {
        setCompany(selected);
        setSearch((previous) => ({ ...results, intent, page, title: role, rows: page > 1 ? [...(previous?.rows ?? []), ...results.rows.filter((row) => !previous?.rows.some(({ id }) => id === row.id))] : results.rows }));
      }
    } catch (failure) { if (!signal.aborted) setError(failure.message); }
    finally { if (!signal.aborted) setBusy(''); }
  }

  async function poll(key, token, initialDetails, signal) {
    try {
      for (let attempt = 0; attempt < 10 && !signal.aborted; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, attempt ? 6500 : 4000));
        if (signal.aborted) return;
        const result = await post('poll', { token }, signal);
        if (!signal.aborted && !result.pending) {
          setEntry(key, { details: { ...initialDetails, ...result.details }, state: 'done', token: null });
          return;
        }
      }
      if (!signal.aborted) setEntry(key, { state: 'waiting' });
    } catch (failure) { if (!signal.aborted) setEntry(key, { state: 'waiting', error: failure.message }); }
  }

  async function reveal(row, isCompany = false) {
    if (busy) return;
    const key = isCompany ? row ? `company:${row.id}` : 'business-phone' : row.id;
    const signal = scope.current.signal;
    setSavedMessage('');
    setEntry(key, { state: 'starting', error: '' });
    setBusy(key);
    try {
      const result = await post('reveal', { token: row?.token }, signal);
      if (signal.aborted) return;
      setEntry(key, { details: result.details, state: result.token ? 'polling' : 'done', token: result.token });
      if (result.token) void poll(key, result.token, result.details, signal);
    } catch (failure) { if (!signal.aborted) setEntry(key, { state: 'error', error: failure.message }); }
    finally { if (!signal.aborted) setBusy(''); }
  }

  function resetLookup(next) {
    connection.setProvider(next);
    setShowConnection(false);
    setSearch(null);
    setCompany(null);
    setEntries({});
    setBusy('');
    setError('');
    setSavedMessage(next ? `${providers[next]} connected.` : 'Provider disconnected.');
  }

  async function fillProfile(details, key) {
    setBusy(`save:${key}`);
    setSavedMessage('');
    try {
      await save('contacts', { fillMissingContactDetails: true, email: details.email, phone: details.phone, jobTitle: details.title, linkedin: details.linkedin }, contact.id);
      setSavedMessage('Missing details saved to this profile.');
    } catch (failure) { setEntry(key, { error: failure.message }); }
    finally { setBusy(''); }
  }

  function resultActions(key, row, isCompany = false) {
    const entry = entries[key];
    const details = entry?.details;
    const person = details?.name || row?.name;
    const existing = isBusiness && !isCompany && details && contacts.find((record) => record.person && (
      details.email && normalize(record.email) === normalize(details.email) ||
      normalize(record.person) === normalize(person) && (record.businessId === contact.id || normalize(record.company) === normalize(contact.company))
    ));
    const canFill = details && (!contact.email && details.email || !contact.phone && details.phone);
    return <div className="lookup-result-actions">
      {details && <>
        {(details.email || details.phone) && <p className="lookup-found">{[details.email, details.phone].filter(Boolean).join(' · ')}</p>}
        {details.restrictedPhone && <p className="lookup-note">Do Not Call: a flagged number is hidden and can’t be saved or called from here.</p>}
        {entry.state === 'done' && !details.email && !details.phone && <p className="lookup-note">{isCompany ? 'No main business phone was returned.' : 'The provider returned no usable details for the fields requested.'}</p>}
      </>}
      {entry?.error && <p className="form-error" role="alert">{entry.error}</p>}
      <div className="lookup-actions">
        <ReachLinks email={details?.email} phone={details?.phone} linkedin={details?.linkedin || row?.linkedin} />
        {(!entry || entry.state === 'error') && <button className="btn btn-outline btn-small" disabled={Boolean(busy)} onClick={() => reveal(row, isCompany)}>{isCompany ? 'Look up main phone' : 'Reveal work details'}</button>}
        {entry?.state === 'starting' && <span role="status">Requesting details…</span>}
        {entry?.state === 'polling' && <span role="status">Waiting for the provider…</span>}
        {entry?.state === 'waiting' && <button className="btn btn-outline btn-small" onClick={() => { setEntry(key, { state: 'polling', error: '' }); void poll(key, entry.token, details, scope.current.signal); }}>Check again</button>}
        {existing ? <a className="text-button" href={`#/contacts/${existing.id}`}>Open saved contact <ArrowRight size={14} /></a> : isBusiness && !isCompany && details && person && !person.includes('*') && <button className="btn btn-outline btn-small" onClick={() => open('contacts', { person, jobTitle: details.title || row.title, email: details.email, phone: details.phone, linkedin: details.linkedin || row.linkedin, businessId: contact.id })}><Plus size={15} /> Add to business</button>}
        {(!isBusiness || isCompany) && canFill && <button className="btn btn-primary btn-small" disabled={Boolean(busy)} onClick={() => fillProfile(details, key)}>Save missing details</button>}
      </div>
    </div>;
  }

  const showLookup = isBusiness || !contact.email || !contact.phone || search;
  if (!showLookup || !demo && !canLookup) return null;
  return <section className="panel lookup-panel" aria-label={isBusiness ? 'Decision-maker search' : 'Contact lookup'}>
    <div className="panel-head"><div><h2>{isBusiness ? 'Find decision-makers' : 'Find missing contact details'}</h2><p>{isBusiness ? 'Find facilities, operations, property, and purchasing contacts without leaving this business.' : 'Look up a missing work email or phone number and review the match before saving.'}</p></div>{provider && <span className="lookup-provider"><span />{providers[provider]}</span>}</div>
    <div className="lookup-body">
      {demo ? <><p className="lookup-note">Connect Apollo.io, ZoomInfo, or Seamless.AI in a private workspace to search.</p><button className="btn btn-primary btn-small" onClick={askSignIn}><Search size={15} /> Sign in to search</button></> : connection.loading ? <p role="status">Checking the provider connection…</p> : connection.error ? <><p className="form-error" role="alert">{connection.error}</p><button className="btn btn-outline btn-small" onClick={connection.retry}>Try again</button></> : <>
        <div className="lookup-actions">
          {provider ? <><button className="btn btn-primary" disabled={Boolean(busy)} onClick={() => { setTitle(''); void find({ selected: null, role: '', intent: 'people' }); }}><Search size={16} /> {busy === 'search' ? 'Searching…' : isBusiness ? 'Find decision-makers' : 'Find matching contact'}</button>
            {isBusiness && !contact.phone && !website && <button className="btn btn-outline" disabled={Boolean(busy)} onClick={() => find({ selected: null, role: '', intent: 'phone' })}><Phone size={16} /> Find main phone</button>}
            <button className="text-button" disabled={Boolean(busy)} aria-expanded={showConnection} onClick={() => setShowConnection(!showConnection)}>Manage connection</button></> : <button className="btn btn-primary" aria-expanded={showConnection} onClick={() => setShowConnection(!showConnection)}>Connect a provider <ArrowRight size={16} /></button>}
        </div>
        {showConnection && <ConnectionEditor key={provider || 'default'} api={api} provider={provider} onChange={resetLookup} />}
        {provider && <p className="lookup-note">{website ? `Searching within ${website}. ` : contact.company ? 'No website saved. Choose the correct business before viewing or enriching matches. ' : ''}Provider lookups may use credits. {isBusiness ? 'Company lookup returns a main phone when available; work emails come from matched people.' : 'Only missing fields are filled when you save.'}</p>}
        {provider && isBusiness && website && (!contact.phone || entries['business-phone']) && <div className="lookup-main-phone">{resultActions('business-phone', null, true)}</div>}
        {error && <p className="form-error" role="alert">{error}</p>}{savedMessage && <p className="form-success" role="status">{savedMessage}</p>}
        {search && <div className="lookup-results" aria-busy={busy === 'search'}>
          <div className="lookup-result-heading"><div><h3>{search.kind === 'company' ? 'Choose the right business' : isBusiness ? 'Potential decision-makers' : 'Matching people'}</h3>{company && <p>{[company.name, company.domain].filter(Boolean).join(' · ')}</p>}</div>
            {isBusiness && search.kind === 'person' && <form className="lookup-filter" onSubmit={(event) => { event.preventDefault(); void find(); }}><label className="field"><span>Job role</span><select value={title} disabled={Boolean(busy)} onChange={(event) => setTitle(event.target.value)}><option value="">Suggested decision-makers</option>{['Facilities', 'Operations', 'Property', 'Procurement', 'Owner', 'General Manager'].map((value) => <option key={value}>{value}</option>)}<option value="all">All job roles</option></select></label><button className="btn btn-outline btn-small" disabled={Boolean(busy)}>Apply</button></form>}
          </div>
          {!search.rows.length ? <p className="lookup-note" role="status">No matches found. {search.kind === 'company' ? 'Check the business name or add its website to the profile.' : isBusiness ? 'Try another job role or choose All job roles.' : 'Check the contact name and associated business.'}</p> : <ul className="lookup-matches">{search.rows.map((row) => <li key={row.id}>
            {search.kind === 'company' ? <>
              <div className="lookup-match-label"><Building2 size={17} /><div><strong>{row.name}</strong><p>{[row.domain, row.location].filter(Boolean).join(' · ') || 'No website or location returned'}</p></div></div>
              <div className="lookup-actions">{search.intent === 'people' && <button className="btn btn-outline btn-small" disabled={Boolean(busy)} onClick={() => find({ selected: row, page: 1 })}>{isBusiness ? 'Find people here' : 'Search this business'} <ArrowRight size={14} /></button>}{isBusiness && !contact.phone && (search.intent === 'phone' || entries[`company:${row.id}`]) && resultActions(`company:${row.id}`, row, true)}</div>
            </> : <>
              <div className="lookup-match-label"><UsersRound size={17} /><div><strong>{entries[row.id]?.details?.name || row.name}</strong><p>{[entries[row.id]?.details?.title || row.title, row.company, row.location].filter(Boolean).join(' · ')}</p></div></div>
              {resultActions(row.id, row)}
            </>}
          </li>)}</ul>}
          {search.more && <button className="btn btn-outline btn-small" disabled={Boolean(busy)} onClick={() => find({ page: search.page + 1, role: search.title })}>Load more matches</button>}
        </div>}
      </>}
    </div>
  </section>;
}
