import React, { useEffect, useState } from 'react';
import { Building2, ExternalLink, Search, UserRoundSearch } from 'lucide-react';
import { buildingAddressParts } from './property-address';
import { ReachLinks } from './prospecting';
import { jsonRequest } from './team';

const roleLabels = { management: 'Management office', manager: 'Property manager', engineering: 'Building engineering / facilities' };
const normalize = (value) => (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

function PropertyContact({ item, business, contacts, canSave, demo, askSignIn, open }) {
  const role = roleLabels[item.role];
  const officeName = item.company || `${business.company.slice(0, 114)} — Management Office`;
  const match = item.name
    ? contacts.find((contact) => contact.person && normalize(contact.person) === normalize(item.name)
      && (contact.businessId === business.id || Boolean(item.email && normalize(contact.email) === normalize(item.email))))
    : contacts.find((contact) => !contact.person && contact.id !== business.id && normalize(contact.company) === normalize(officeName));
  const title = item.name || item.company || role;
  const { email, phone } = item;
  const jobTitle = [role, item.company].filter(Boolean).join(' · ').slice(0, 140);
  function saveContact() {
    if (demo) return askSignIn();
    open('contacts', item.name
      ? { person: item.name, businessId: business.id, email, phone, jobTitle, address: business.address }
      : { profileType: 'business', company: officeName, email, phone, address: business.address });
  }
  return <li className="property-contact">
    <div className="property-contact-role">{role}</div>
    <strong>{title}</strong>
    {item.name && item.company && <span className="feature-hint">{item.company}</span>}
    {(email || phone) && <span className="property-contact-details">{[email, phone].filter(Boolean).join(' · ')}</span>}
    <div className="feature-actions">
      <ReachLinks {...{ email, phone }} />
      {match ? <a className="btn btn-outline btn-small" href={`#/contacts/${match.id}`}>Open contact</a>
        : canSave && <button type="button" className="btn btn-outline btn-small" aria-label={item.name ? `Save ${title} as a contact for ${business.company}` : `Save ${title} as a business profile`} onClick={saveContact}>
          {item.name ? 'Save to this business' : 'Save office'}</button>}
    </div>
    <details className="property-contact-source"><summary>Source evidence</summary>
      <p>{item.addressQuote}</p><p>{item.roleQuote}</p>{item.contactQuote && item.contactQuote !== item.roleQuote && <p>{item.contactQuote}</p>}
      <div className="feature-actions"><a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-button"><ExternalLink size={13} aria-hidden="true" /> Contact source</a>
        {item.addressSourceUrl && <a href={item.addressSourceUrl} target="_blank" rel="noopener noreferrer" className="text-button"><ExternalLink size={13} aria-hidden="true" /> Address source</a>}</div>
    </details>
  </li>;
}

function DecisionMakerRow({ item, business, contacts, canSave, demo, askSignIn, open }) {
  const match = contacts.find((contact) => contact.person && (
    (item.linkedin && contact.linkedin === item.linkedin)
    || (item.email && normalize(contact.email) === normalize(item.email))
    || (normalize(contact.person) === normalize(item.name) && contact.businessId === business.id)));
  function saveContact() {
    if (demo) return askSignIn();
    open('contacts', { person: item.name, businessId: business.id, jobTitle: item.title, email: item.email, phone: item.phone, linkedin: item.linkedin });
  }
  const missing = [!item.linkedin && 'LinkedIn', !item.email && 'email', !item.phone && 'phone'].filter(Boolean);
  return <li className="property-contact">
    <div className="property-contact-role">{item.title}</div>
    <strong>{item.name}</strong>
    {(item.email || item.phone) && <span className="property-contact-details">{[item.email, item.phone].filter(Boolean).join(' · ')}</span>}
    {missing.length > 0 && <span className="property-contact-details">No published {missing.join(', ').replace(/, ([^,]*)$/, ' or $1')} found</span>}
    <div className="feature-actions">
      <ReachLinks email={item.email} phone={item.phone} linkedin={item.linkedin} />
      {match ? <a className="btn btn-outline btn-small" href={`#/contacts/${match.id}`}>Open contact</a>
        : canSave && <button type="button" className="btn btn-outline btn-small" aria-label={`Save ${item.name} as a contact for ${business.company}`} onClick={saveContact}>Save to this business</button>}
    </div>
    <details className="property-contact-source"><summary>Source evidence</summary>
      <p>{item.roleQuote}</p>{item.contactQuote && <p>{item.contactQuote}</p>}
      <div className="feature-actions"><a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-button"><ExternalLink size={13} aria-hidden="true" /> Role source</a>
        {item.contactSourceUrl && item.contactSourceUrl !== item.sourceUrl && <a href={item.contactSourceUrl} target="_blank" rel="noopener noreferrer" className="text-button"><ExternalLink size={13} aria-hidden="true" /> Contact source</a>}</div>
    </details>
  </li>;
}

export function PropertyContacts({ business, api, editable, providerLookup, contacts, demo, askSignIn, open }) {
  const [research, setResearch] = useState(business.research ?? null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [pollAttempt, setPollAttempt] = useState(0);
  const [addressChanged, setAddressChanged] = useState(false);
  const path = `contact-research/${business.id}`;
  const searching = research?.status === 'searching';
  const fullAddress = Boolean(buildingAddressParts(business.address));
  const eligible = Boolean(business.company && (fullAddress || business.website));
  const rows = research?.contacts ?? [];
  const people = research?.decisionMakers ?? [];
  const subject = { company: business.company, address: business.address, website: business.website };
  const sameSubject = (result) => result.company === business.company && result.address === business.address && result.website === business.website;
  const researchId = research?.id;
  const limitedToday = research?.status === 'limited' && research.startedAt.slice(0, 10) === new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (!searching || demo) return;
    const controller = new AbortController();
    let timer;
    async function check() {
      try {
        const result = await api(path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!sameSubject(result)) { setResearch(null); setAddressChanged(true); return; }
        const updated = result.research;
        setResearch(updated);
        if (updated?.status === 'searching') timer = setTimeout(check, 5000);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message || 'Could not check the lookup status.');
      }
    }
    timer = setTimeout(check, 3000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [api, path, business.company, business.address, business.website, searching, researchId, pollAttempt, demo]);

  async function start() {
    if (demo) return askSignIn();
    setStarting(true); setError('');
    try {
      const result = await api(path, jsonRequest('POST', subject));
      if (sameSubject(result)) setResearch(result.research);
      else { setResearch(null); setAddressChanged(true); }
    }
    catch (failure) { setError(failure.message || 'Could not start the lookup.'); }
    finally { setStarting(false); }
  }

  const found = research?.status === 'found';
  const listProps = { business, contacts, canSave: editable, demo, askSignIn, open };
  return <section className="panel property-contacts" aria-labelledby={`property-contacts-${business.id}`}>
    <div className="panel-head"><div><h2 id={`property-contacts-${business.id}`}>Decision-makers & property contacts</h2><p>Key people at this business with their LinkedIn, email and phone, plus who manages the property at its address</p></div><Building2 size={19} aria-hidden="true" /></div>
    {addressChanged ? <p className="feature-hint" role="status">This business’s details changed. Reopen the profile to see its current lookup.</p> : <>
      {searching ? <p className="feature-hint" role="status">Looking up decision-makers{fullAddress && ' and property staff'} for this business…</p>
        : !eligible ? <p className="feature-hint">Add a website or a full U.S. street address, city, and state to this business to look up its decision-makers and property contacts automatically.</p>
          : research?.status === 'not_found' ? <p className="feature-hint" role="status">No published decision-makers{fullAddress && ' or property staff'} could be confirmed for this business.</p>
            : research?.status === 'failed' ? <p className="feature-hint" role="status">The lookup couldn’t finish.{editable && ' Try the search again.'}</p>
              : research?.status === 'limited' ? <p className="feature-hint" role="status">The daily lookup limit was reached. Try again after midnight UTC.</p>
                : !found && <p className="feature-hint">Find the owners, executives and facilities, operations or purchasing leaders at {business.company}{fullAddress && ', and who manages and maintains its property'}.</p>}
      {found && <p className="feature-hint">Found in public sources. Check the source before reaching out.</p>}
      {found && <div className="property-research-group"><h3><UserRoundSearch size={15} aria-hidden="true" /> Key decision-makers</h3>
        {people.length ? <ul className="property-contact-list">{people.map((item) => <DecisionMakerRow key={item.linkedin || item.name} item={item} {...listProps} />)}</ul>
          : <p className="feature-hint">No decision-makers could be confirmed in public sources.</p>}</div>}
      {found && fullAddress && <div className="property-research-group"><h3><Building2 size={15} aria-hidden="true" /> Property contacts</h3>
        {rows.length ? <ul className="property-contact-list">{rows.map((item) => <PropertyContact key={`${item.role}/${item.name || item.company || item.phone || item.email}`} item={item} {...listProps} />)}</ul>
          : <p className="feature-hint">No published management or staff details could be tied to this address.</p>}</div>}
      {found && providerLookup && [...people, ...rows.filter((item) => item.name)].some((item) => !item.email || !item.phone) && <p className="feature-hint">Missing an email or phone? Save the person, then use Find missing contact details on their profile. Provider matches are potential contacts, not verified.</p>}
      {eligible && editable && !searching && <div className="feature-actions"><button type="button" className="btn btn-outline btn-small" disabled={starting || limitedToday} onClick={start}>
        <Search size={14} aria-hidden="true" /> {starting ? 'Starting…' : research ? 'Search again' : 'Find decision-makers & property contacts'}
      </button></div>}
      {error && <p className="feature-message feature-error" role="alert">{error} {searching && <button type="button" className="text-button" onClick={() => { setError(''); setPollAttempt((attempt) => attempt + 1); }}>Check again</button>}</p>}
    </>}
  </section>;
}
