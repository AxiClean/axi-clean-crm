import React, { useEffect, useRef, useState } from 'react';
import { acceptInvite, login, requestPasswordRecovery, signup, updateUser } from '@netlify/identity';
import { ArrowRight, Building2, Check, CreditCard, FileSignature, LockKeyhole, Mail, Plus, ShieldCheck, Sparkles, X } from 'lucide-react';
import { activityKinds, bidStatuses, bidTotals, clientLocationNames, clientLocations, companyName, dateInput, dateKey, maxBidLocations, maxClientLocations, maxMoneyCents, maxStock, monthLabel, money, previousReportingMonth } from './model';
import { allowed } from './workspace-model';

export function Modal({ title, detail, children, close, busy }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); if (!busy) close(); }} onClick={(event) => {
    if (busy || event.target !== ref.current) return;
    const bounds = ref.current.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
  }}><header><div><h2 id="dialog-title">{title}</h2><p>{detail}</p></div><button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={close}><X size={21} /></button></header>{children}</dialog>;
}

const formNames = { contacts: 'contact', activities: 'activity', bids: 'bid', clients: 'client account', tasks: 'follow-up' };

function Field({ label, children, ...props }) { return <label className="field"><span>{label}</span>{children || <input {...props} />}</label>; }

export function InventoryOrderDialog({ item, quantity, clientName, now, save, close }) {
  const [orderId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = dateKey(now);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try {
      await save({ orderId, inventoryItemId: item.id, orderedOn: fields.get('orderedOn'),
        orderedQuantity: Number(fields.get('orderedQuantity')), amount: Math.round(Number(fields.get('amount')) * 100) });
      close();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <Modal title="Record order" detail={`${item.name} · ${clientName} · ${item.location}`} close={close} busy={busy}>
    <form onSubmit={submit}><div className="dialog-body">
      <p className="bid-pricing-note">Enter the checkout total for this item, including its share of any tax and shipping. The cost goes to this location’s expenses for the month of the order. Inventory updates when you mark the order received.</p>
      <fieldset className="stock-fields" disabled={busy}>
        <div className="form-columns"><Field label="Order date" name="orderedOn" type="date" defaultValue={today} max={today} required /><Field label="Quantity ordered" name="orderedQuantity" type="number" min="1" max={maxStock} step="1" defaultValue={quantity} required /></div>
        <Field label="Total paid for this item (USD)" name="amount" type="number" min="0.01" max={(maxMoneyCents / 100).toFixed(2)} step="0.01" required />
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div><footer><button type="button" className="btn btn-outline" onClick={close} disabled={busy}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Record order'}</button></footer></form>
  </Modal>;
}

export function ContactEmailDialog({ contact, api, send, close, edit }) {
  const [connection, setConnection] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentWithoutTask, setSentWithoutTask] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    if (!contact.email) return undefined;
    const controller = new AbortController();
    setConnection(null);
    api('gmail/status', { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setConnection(result);
    }).catch((failure) => {
      if (!controller.signal.aborted) setConnection({ error: failure.message });
    });
    return () => controller.abort();
  }, [api, attempt, contact.email]);

  async function submit(event) {
    event.preventDefault();
    if (sending.current || sentWithoutTask || !connection?.available || !connection.label) return;
    const draft = new FormData(event.currentTarget);
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const { task } = await send(contact, { subject: draft.get('subject'), message: draft.get('message'), requestReadReceipt: draft.has('requestReadReceipt') });
      if (task) close();
      else setSentWithoutTask(true);
    } catch (failure) {
      setError(failure.status ? failure.message : 'The send could not be confirmed. Check Sent in Gmail before trying again.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const ready = connection?.available && connection.label;
  return <Modal title="Send email" detail="Sent emails are logged as completed follow-up tasks." close={close} busy={busy}>
    {!contact.email ? <div className="dialog-body"><p>Add an email address to this profile before sending.</p><button className="btn btn-outline" onClick={edit}>Edit profile</button></div>
      : sentWithoutTask ? <><div className="dialog-body"><p className="form-error" role="alert">Gmail sent your email, but the task could not be logged. You can add a task manually without sending the email again.</p></div><footer><button className="btn btn-primary" onClick={close}>Done</button></footer></>
      : !connection ? <div className="dialog-body"><p role="status">Checking Gmail connection…</p></div>
      : connection.error ? <div className="dialog-body"><p className="form-error" role="alert">{connection.error}</p><button className="btn btn-outline" onClick={() => setAttempt((current) => current + 1)}>Retry</button></div>
      : !ready ? <div className="dialog-body"><p>{connection.available ? 'Connect your Gmail or Google Workspace mailbox in Messages before sending.' : 'Email sending is unavailable until Gmail is configured. No email is sent and no task is created.'}</p>{connection.available && <a className="btn btn-outline" href="#/messages" onClick={close}>Connect Gmail in Messages</a>}</div>
      : <form onSubmit={submit}>
        <div className="dialog-body">
          <Field label="To"><input value={contact.email} readOnly /></Field>
          <p>Sending from {connection.label}</p>
          <Field label="Subject" name="subject" required maxLength={120} disabled={busy} autoFocus />
          <Field label="Message"><textarea name="message" required maxLength={10000} disabled={busy} rows={7} /></Field>
          <div className="read-receipt-option"><label className="stock-check"><input type="checkbox" name="requestReadReceipt" defaultChecked disabled={busy} aria-describedby="read-receipt-hint" /> Request read confirmation</label><small id="read-receipt-hint">Adds a visible link to your email. Until someone confirms, you won’t know whether it was read.</small></div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <footer><button className="btn btn-outline" type="button" disabled={busy} onClick={close}>Cancel</button><button className="btn btn-primary" disabled={busy}><Mail size={17} /> {busy ? 'Sending…' : 'Send email'}</button></footer>
      </form>}
  </Modal>;
}

const toCents = (amount) => Math.round(Number(amount) * 100);

export function InventoryDialog({ item, client, clientName, confirmDelete = false, close, save, remove }) {
  const [trackStock, setTrackStock] = useState(item.reorderAt != null);
  const [confirming, setConfirming] = useState(confirmDelete);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locations = clientLocationNames(client);
  const formerLocation = item.id && !locations.includes(item.location) ? item.location : '';

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      if (confirming) await remove(item.id);
      else {
        const fields = new FormData(event.currentTarget);
        const reorderAt = trackStock ? Number(fields.get('reorderAt')) : null;
        const targetStock = trackStock ? Number(fields.get('targetStock')) : null;
        if (trackStock && targetStock <= reorderAt) throw new Error('Target stock must be higher than the reorder threshold.');
        await save('inventoryItems', { clientId: item.clientId, name: fields.get('name'), location: fields.get('location'), quantity: Number(fields.get('quantity')), reorderAt, targetStock }, item.id);
      }
      close();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <Modal title={confirming ? 'Delete inventory item?' : item.id ? 'Edit inventory item' : 'Add inventory item'} detail={clientName} close={close} busy={busy}>
    <form onSubmit={submit}><div className="dialog-body">
      {confirming && <p role="status">Delete {item.name} from {item.location}? This also removes it from the shopping list.</p>}
      <fieldset className="stock-fields" hidden={confirming} disabled={confirming || busy}>
        <Field label="Item name" name="name" maxLength={140} defaultValue={item.name} placeholder="e.g. Mop, floor solution, surface cleaner" required />
        <Field label="Location"><select name="location" defaultValue={item.location ?? (locations.length === 1 ? locations[0] : '')} required>
          <option value="" disabled>Choose a location</option>
          {locations.map((name) => <option key={name} value={name}>{name}</option>)}
          {formerLocation && <option value={formerLocation}>{formerLocation} (no longer listed)</option>}
        </select></Field>
        <Field label="Quantity on hand" name="quantity" type="number" min="0" max={maxStock} step="1" defaultValue={item.quantity ?? 0} required />
        <label className="stock-check"><input type="checkbox" checked={trackStock} onChange={(event) => setTrackStock(event.target.checked)} /> Add to Orders when stock runs low</label>
        {trackStock && <><div className="form-columns"><Field label="Reorder at or below" name="reorderAt" type="number" min="0" max={maxStock - 1} step="1" defaultValue={item.reorderAt ?? 1} required /><Field label="Target stock" name="targetStock" type="number" min="1" max={maxStock} step="1" defaultValue={item.targetStock ?? 3} required /></div><p className="bid-pricing-note">The shopping list suggests how many to buy to reach target stock.</p></>}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div><footer>
      {item.id && !confirming && <button type="button" className="text-button stock-delete" disabled={busy} onClick={() => { setError(''); setConfirming(true); }}>Delete item</button>}
      <button type="button" className="btn btn-outline" disabled={busy} onClick={confirming && !confirmDelete ? () => { setError(''); setConfirming(false); } : close}>Cancel</button>
      <button className={`btn ${confirming ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>{confirming ? busy ? 'Deleting…' : 'Delete item' : busy ? 'Saving…' : 'Save item'}</button>
    </footer></form>
  </Modal>;
}

export function CopyClientMonthsDialog({ month, data, getContact, save, close, onSaved }) {
  const sourceMonth = previousReportingMonth(month);
  const sourceEntries = new Map(data.clientMonths.filter((entry) => entry.month === sourceMonth).map((entry) => [entry.clientId, entry]));
  const existing = new Set(data.clientMonths.filter((entry) => entry.month === month).map((entry) => entry.clientId));
  const [selected, setSelected] = useState(new Set());
  const [problems, setProblems] = useState(new Map());
  const [savedCount, setSavedCount] = useState(0);
  const [busy, setBusy] = useState(false);

  const eligible = data.clients.filter(({ id }) => sourceEntries.has(id) && !existing.has(id) && problems.get(id)?.status !== 409);
  const chosen = eligible.filter(({ id }) => selected.has(id));
  const allSelected = eligible.length > 0 && chosen.length === eligible.length;
  const targetLabel = monthLabel(month);
  const fieldName = (id, index, field) => `${id}-${index}-${field}`;

  function toggle(id) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !chosen.length) return;
    const fields = new FormData(event.currentTarget);
    const nextProblems = new Map(problems);
    let count = savedCount;
    let incomplete = false;
    setBusy(true);
    for (const { id } of chosen) {
      const locations = sourceEntries.get(id).locations.map((location, index) => ({
        name: String(fields.get(fieldName(id, index, 'name'))).trim(),
        revenue: toCents(fields.get(fieldName(id, index, 'revenue'))),
        profit: toCents(fields.get(fieldName(id, index, 'profit'))),
      }));
      try {
        await save('clientMonths', { clientId: id, month, locations, createOnly: true });
        count += 1;
        nextProblems.delete(id);
      } catch (error) {
        incomplete = true;
        nextProblems.set(id, error);
      }
    }
    setProblems(nextProblems);
    setSavedCount(count);
    setBusy(false);
    if (!incomplete) {
      onSaved(`Copied figures for ${count} ${count === 1 ? 'client' : 'clients'} into ${targetLabel}.`);
      close();
    }
  }

  return <Modal title="Copy last month’s figures" detail={sourceMonth ? `From ${monthLabel(sourceMonth)} to ${targetLabel}` : `No previous reporting month for ${targetLabel}`} close={close} busy={busy}>
    <form onSubmit={submit} onInvalid={(event) => {
      const details = event.target.closest('details');
      if (details) details.open = true;
    }}><div className="dialog-body">
      <p>Choose clients to copy their locations, revenue, and profit. Review or change the figures before saving. Existing entries won’t be replaced.</p>
      {eligible.length ? <button type="button" className="btn btn-outline btn-small" disabled={busy} onClick={() => setSelected(new Set(allSelected ? [] : eligible.map(({ id }) => id)))}>{allSelected ? 'Deselect all' : 'Select all eligible clients'}</button> : <p>No clients have figures available to copy into this month.</p>}
      <div className="copy-accounts">{data.clients.map(({ id, contactId }) => {
        const source = sourceEntries.get(id);
        const problem = problems.get(id);
        const unavailable = existing.has(id) ? 'Figures already saved' : problem?.status === 409 ? 'Skipped: figures already exist. Refresh to see them.' : !source ? 'No figures last month' : '';
        const checked = !unavailable && selected.has(id);
        return <div key={id} className="copy-account">
          <label className="copy-account-choice"><input type="checkbox" checked={checked} disabled={busy || Boolean(unavailable)} onChange={() => toggle(id)} /><span><strong>{companyName(getContact(contactId))}</strong><small>{unavailable || `${source.locations.length} ${source.locations.length === 1 ? 'location' : 'locations'}`}</small></span></label>
          {!unavailable && <details hidden={!checked}><summary>Review or edit figures</summary>
            {source.locations.map((location, index) => <fieldset className="location-fields" key={index} disabled={busy || !checked}>
              <legend>Location {index + 1}</legend>
              <Field label="Location name" name={fieldName(id, index, 'name')} defaultValue={location.name} maxLength={140} pattern=".*\S.*" required />
              <div className="form-columns">
                <Field label="Revenue (USD)" name={fieldName(id, index, 'revenue')} type="number" min="0" max={maxMoneyCents / 100} step="0.01" defaultValue={location.revenue / 100} required />
                <Field label="Profit (USD)" name={fieldName(id, index, 'profit')} type="number" min={-maxMoneyCents / 100} max={maxMoneyCents / 100} step="0.01" defaultValue={location.profit / 100} required />
              </div>
            </fieldset>)}
          </details>}
          {problem && problem.status !== 409 && <p className="form-error" role="alert">Not saved: {problem.message}</p>}
        </div>;
      })}</div>
      {savedCount > 0 && <p className="form-success" role="status">Figures saved for {savedCount} {savedCount === 1 ? 'client' : 'clients'}.</p>}
    </div><footer>
      <button type="button" className="btn btn-outline" disabled={busy} onClick={close}>{savedCount || !eligible.length ? 'Close' : 'Cancel'}</button>
      <button type="submit" className="btn btn-primary" disabled={busy || !chosen.length}>{busy ? 'Saving…' : chosen.length ? `Save figures for ${chosen.length} ${chosen.length === 1 ? 'client' : 'clients'}` : 'Save figures'}</button>
    </footer></form>
  </Modal>;
}

function BidPricingFields({ record, busy }) {
  const [billingPeriod, setBillingPeriod] = useState(record.billingPeriod || (record.id ? '' : 'monthly'));
  const [amount, setAmount] = useState(record.amount === undefined ? '' : String(record.amount / 100));
  const [profit, setProfit] = useState(record.estimatedProfit == null ? '' : String(record.estimatedProfit / 100));
  const [locations, setLocations] = useState(() => (record.locations || []).map((location, key) => ({ key, name: location.name, price: String(location.amount / 100) })));
  const nextLocation = useRef(locations.length);
  const total = locations.length ? locations.reduce((sum, location) => sum + toCents(location.price), 0) : toCents(amount);
  const equivalents = bidTotals([{ amount: total, billingPeriod, estimatedProfit: profit === '' ? null : toCents(profit) }]);
  const priceLabel = billingPeriod === 'annual' ? 'Annual price (USD)' : billingPeriod === 'monthly' ? 'Monthly price (USD)' : 'Price (USD)';
  const priceProps = { type: 'number', min: '0', max: maxMoneyCents / 100, step: '0.01', required: true };

  function addLocation() {
    setLocations([...locations, { key: nextLocation.current++, name: '', price: locations.length ? '' : amount }]);
  }

  function removeLocation(removed) {
    if (locations.length === 1) setAmount(removed.price);
    setLocations(locations.filter((location) => location.key !== removed.key));
  }

  return <>
    <Field label="Billing period"><select name="billingPeriod" value={billingPeriod} onChange={(event) => setBillingPeriod(event.target.value)} required><option value="" disabled>Choose a billing period</option><option value="monthly">Monthly</option><option value="annual">Annual</option></select></Field>
    {!billingPeriod && <p className="bid-pricing-note">This bid has a saved price without a billing period. Choose how often it applies before saving.</p>}
    {!locations.length && <Field label={priceLabel} name="amount" {...priceProps} value={amount} onChange={(event) => setAmount(event.target.value)} />}
    {locations.length > 0 && <div className="location-editor-heading"><h3>Location pricing</h3><p>Location prices add up to the bid total and use the same billing period.</p></div>}
    {locations.map((location, index) => <fieldset className="location-fields" key={location.key} disabled={busy}>
      <legend>Location {index + 1}</legend><div className="form-columns">
        <Field label="Location name" name="bid-location-name" defaultValue={location.name} maxLength={140} placeholder="e.g. Downtown office" required />
        <Field label={priceLabel} name="bid-location-price" {...priceProps} value={location.price} onChange={(event) => {
          const price = event.target.value;
          setLocations(locations.map((row) => row.key === location.key ? { ...row, price } : row));
        }} />
      </div>
      <button type="button" className="text-button" aria-label={locations.length === 1 ? undefined : `Remove location ${index + 1}`} onClick={() => removeLocation(location)}>{locations.length === 1 ? 'Use one account price' : 'Remove location'}</button>
    </fieldset>)}
    <button type="button" className="btn btn-outline btn-small" disabled={busy || locations.length >= maxBidLocations} onClick={addLocation}><Plus size={15} /> Add location</button>
    <Field label={`Estimated ${billingPeriod === 'annual' ? 'annual ' : billingPeriod === 'monthly' ? 'monthly ' : ''}profit (USD, optional)`} name="estimatedProfit" type="number" min={-maxMoneyCents / 100} max={maxMoneyCents / 100} step="0.01" value={profit} onChange={(event) => setProfit(event.target.value)} />
    <p className="bid-pricing-note">Enter profit after costs across all locations, using the bid’s billing period.</p>
    {billingPeriod && <div className="bid-price-preview" aria-label="Bid projections"><span><small>Monthly equivalent</small><strong>{money(equivalents.monthly)}</strong></span><span><small>Potential yearly revenue</small><strong>{money(equivalents.annual)}</strong></span><span><small>Potential yearly profit</small><strong>{equivalents.profitPriced ? money(equivalents.annualProfit) : '—'}</strong></span></div>}
  </>;
}

function ActivityRecordPicker({ contacts, value, onChange, businessesOnly = false, required = false }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const businesses = contacts.filter(({ company, person }) => company && !person);
  const present = new Set(businesses.map(({ company }) => company.toLowerCase()));
  if (!businessesOnly) for (const contact of contacts) {
    const name = contact.company?.toLowerCase();
    if (!name || present.has(name)) continue;
    present.add(name); businesses.push(contact);
  }
  const options = [
    ...(!businessesOnly ? contacts.filter(({ person }) => person).map((contact) => ({
      value: `contact:${contact.id}`, type: 'contact', label: [contact.person, contact.company].filter(Boolean).join(' · '),
      search: [contact.person, contact.company, contact.email, contact.phone].join(' '),
    })) : []),
    ...businesses.map((contact) => ({
      value: `business:${contact.id}`, type: 'business', label: [contact.company, contact.address?.split('\n')[0]].filter(Boolean).join(' · '), search: [contact.company, contact.address].join(' '),
    })),
  ].sort((first, second) => first.label.localeCompare(second.label));
  const matches = options.filter((option) => (filter === 'all' || option.type === filter) && option.search.toLowerCase().includes(query.trim().toLowerCase()));
  const selected = options.find((option) => option.value === value);
  const label = (option) => businessesOnly ? option.label : `${option.label} (${option.type === 'contact' ? 'Contact' : 'Business'})`;

  return <div className="activity-picker">
    <div className={businessesOnly ? undefined : 'form-columns'}>
      <Field label={businessesOnly ? 'Search businesses' : 'Search contacts and businesses'} type="search" value={query} placeholder={businessesOnly ? 'Business name' : 'Name, business, email, or phone'} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
      {!businessesOnly && <Field label="Show"><select value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="all">Contacts and businesses</option><option value="contact">Contacts only</option><option value="business">Businesses only</option>
      </select></Field>}
    </div>
    <Field label={businessesOnly ? 'Business (optional)' : `Contact or business${required ? '' : ' (optional)'}`}><select value={value} onChange={(event) => onChange(event.target.value)} required={required}>
      <option value="">{required ? 'Choose a contact or business' : businessesOnly ? 'No business' : 'No contact or business'}</option>
      {selected && !matches.includes(selected) && <option value={selected.value}>{label(selected)}</option>}
      {matches.map((option) => <option key={option.value} value={option.value}>{label(option)}</option>)}
    </select></Field>
    <p className="activity-picker-status" role="status">{!options.length ? `No saved ${businessesOnly ? 'businesses' : 'contacts or businesses'} yet.` : !matches.length ? 'No matches. Try another search or filter.' : query.trim() || filter !== 'all' ? `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}` : ''}</p>
  </div>;
}

function NewActivityContactFields({ contacts, optional }) {
  const [businessMode, setBusinessMode] = useState('existing');
  const [business, setBusiness] = useState('');

  return <>
    <Field label={optional ? 'Contact name (optional)' : 'Contact name'} name="newContactName" maxLength={140} placeholder="First and last name" required={!optional} />
    <div className="form-columns">
      <Field label="Email (optional)" name="newContactEmail" type="email" maxLength={254} />
      <Field label="Phone (optional)" name="newContactPhone" type="tel" maxLength={50} />
    </div>
    <Field label="Business link (optional)"><select value={businessMode} onChange={(event) => setBusinessMode(event.target.value)}>
      <option value="existing">Choose a saved business or leave blank</option>
      <option value="new">Enter a new business name</option>
    </select></Field>
    {businessMode === 'new' ? <Field label="Business name (optional)" name="newBusinessName" maxLength={140} /> : <>
      <ActivityRecordPicker contacts={contacts} value={business} onChange={setBusiness} businessesOnly />
      <input type="hidden" name="businessContactId" value={business.split(':')[1] || ''} />
    </>}
    {optional && <p>Leave the contact name blank to log without creating a person.</p>}
  </>;
}

export function RecordDialog({ modal, data, now, close, open, save, remove }) {
  const { kind, record = {} } = modal;
  const isMonthly = kind === 'clientMonths';
  const existingId = isMonthly ? record.entry?.id : record.id;
  const businessProfile = kind === 'contacts' && (record.profileType === 'business' || (record.id && !record.person));
  const [businessId, setBusinessId] = useState(record.businessId || '');
  const [confirming, setConfirming] = useState(false);
  const hasLocations = kind === 'clients' || isMonthly;
  const [subtype, setSubtype] = useState(record.kind || 'Drop-in');
  const [activityContact, setActivityContact] = useState(() => {
    const contact = data.contacts.find(({ id }) => id === record.contactId);
    return contact ? `${contact.person ? 'contact' : 'business'}:${contact.id}` : '';
  });
  const [activityLink, setActivityLink] = useState(!existingId && !data.contacts.length && subtype !== 'Drop-in' ? 'new-contact' : 'existing');
  const isDropIn = kind === 'activities' && subtype === 'Drop-in';
  const [status, setStatus] = useState(record.status || 'Draft');
  const [locations, setLocations] = useState(() => {
    const existing = isMonthly ? record.entry?.locations || clientLocations(record.client).map(({ name }) => ({ name })) : kind === 'clients' ? clientLocations(record) : [];
    return (existing.length ? existing : [{ name: '' }]).map((location, key) => ({ ...location, key }));
  });
  const nextLocation = useRef(locations.length);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const noContact = !isMonthly && kind !== 'contacts' && kind !== 'activities' && !data.contacts.length;
  const title = isMonthly ? `Figures for ${monthLabel(record.month)}` : kind === 'activities' && !existingId ? subtype === 'Drop-in' ? 'Log a drop-in' : subtype === 'Note' ? 'Add a note' : 'Log an interaction' : `${existingId ? 'Edit' : 'Add'} ${businessProfile ? 'business' : formNames[kind]}`;
  const deleteLabel = isMonthly ? 'monthly figures' : businessProfile ? 'business' : formNames[kind];
  const detail = isMonthly ? companyName(data.contacts.find((contact) => contact.id === record.client.contactId)) : noContact ? 'Records are linked to a person or company.' : 'Save the details to your Axi Clean workspace.';

  async function submit(event) {
    event.preventDefault();
    setError(''); setBusy(true);
    try {
      const fields = new FormData(event.currentTarget);
      const values = Object.fromEntries(fields);
      if (kind === 'contacts') {
        values.stage = Number(values.stage);
        values.businessId = businessId || null;
        if (businessProfile) values.person = '';
      }
      if (kind === 'activities') {
        const { kind: activityKind, occurredAt, notes, businessContactId, newBusinessName, newContactName } = values;
        const person = newContactName?.trim();
        const company = newBusinessName?.trim();
        const contactId = activityLink === 'existing' ? activityContact.split(':')[1] : businessContactId;
        const link = activityLink === 'new-contact' && (person || !isDropIn) ? { newContact: {
          person, email: values.newContactEmail, phone: values.newContactPhone, company,
          ...(businessContactId ? { businessContactId } : {}),
        } } : company ? { newContact: { company } } : contactId ? { contactId } : {};
        const originalTime = record.occurredAt && dateInput(new Date(record.occurredAt));
        await save(kind, { kind: activityKind, ...(occurredAt ? { occurredAt: occurredAt === originalTime ? record.occurredAt : new Date(occurredAt).toISOString() } : {}), notes, ...link }, existingId);
        close();
        return;
      }
      if (kind === 'bids') {
        const names = fields.getAll('bid-location-name');
        const prices = fields.getAll('bid-location-price');
        values.locations = names.length ? names.map((name, index) => ({ name, amount: toCents(prices[index]) })) : null;
        if (!names.length) values.amount = toCents(values.amount);
        values.estimatedProfit = values.estimatedProfit === '' ? null : toCents(values.estimatedProfit);
        delete values['bid-location-name'];
        delete values['bid-location-price'];
      }
      const locationValues = hasLocations ? locations.map(({ key, revenue, profit }) => ({
          name: fields.get(`location-name-${key}`),
          revenue: isMonthly ? Math.round(Number(fields.get(`location-revenue-${key}`)) * 100) : revenue ?? 0,
          profit: isMonthly ? Math.round(Number(fields.get(`location-profit-${key}`)) * 100) : profit ?? 0,
        })) : null;
      const payload = isMonthly ? { clientId: record.client.id, month: record.month, locations: locationValues }
        : kind === 'clients' ? { contactId: values.contactId, service: values.service, locations: locationValues } : values;
      await save(kind, payload, existingId);
      close();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  async function deleteRecord() {
    setBusy(true); setError('');
    try { await remove(kind, existingId); close(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  if (confirming) return <Modal title={`Delete ${deleteLabel}?`} detail="This can’t be undone." close={close} busy={busy}>
    <div className="dialog-body"><p>{kind === 'contacts' ? 'This removes the profile, its photo, activity history, and tasks. Linked people are kept and disconnected. Reassign or delete linked bids and client accounts first.'
      : kind === 'clients' ? 'This removes the account, monthly figures, inventory, and building schedules without evidence. A client with checklist photos or work notes can’t be deleted. The linked contact or business is kept.' : 'This record is permanently removed from your workspace.'}</p>{error && <p className="form-error" role="alert">{error}</p>}</div>
    <footer><button type="button" className="btn btn-outline" onClick={() => { setConfirming(false); setError(''); }} disabled={busy}>Back to edit</button><button type="button" className="btn btn-danger" disabled={busy} onClick={deleteRecord}>{busy ? 'Deleting…' : 'Confirm deletion'}</button></footer>
  </Modal>;

  return <Modal title={title} detail={detail} close={close} busy={busy}>
    {noContact ? <div className="dialog-body"><p>Add your first contact before creating this record.</p><button className="btn btn-primary" onClick={() => open('contacts')}><Plus size={17} /> Add a contact</button></div> : <form onSubmit={submit}><div className="dialog-body">
      {kind === 'bids' && existingId && (() => {
        const proposal = data.proposals?.find(({ bidId }) => bidId === existingId);
        return proposal && <div className="bid-proposal-link"><a className="btn btn-outline" href={`#/proposals/${proposal.id}`} onClick={close}><FileSignature size={16} /> Open proposal</a><small className="feature-hint">Created from a proposal. Saving the proposal again updates this bid’s name, contact, price and profit.</small></div>;
      })()}
      {kind === 'clients' && existingId && allowed(data.access, 'buildings') && <div><a className="btn btn-outline" href={`#/clients/${existingId}/buildings`} onClick={close}><Building2 size={16} /> Buildings &amp; checklists</a></div>}
      {!isMonthly && kind !== 'contacts' && kind !== 'activities' && <Field label="Contact"><select required name="contactId" defaultValue={record.contactId || ''}>
        <option value="" disabled>Choose a contact</option>
        {data.contacts.map((contact) => <option key={contact.id} value={contact.id}>{companyName(contact)}{contact.company && contact.person ? ` · ${contact.person}` : ''}</option>)}
      </select></Field>}
      {kind === 'activities' && <>
        <Field label={isDropIn ? 'Link this drop-in (optional)' : 'Link this activity'}><select value={activityLink} onChange={(event) => setActivityLink(event.target.value)}>
          <option value="existing">{isDropIn ? 'Find an existing contact or business, or skip' : 'Use an existing contact or business'}</option>
          {!existingId && <option value="new-contact">Add a new contact</option>}
          {!existingId && isDropIn && <option value="new-business">Add a new business</option>}
        </select></Field>
        {activityLink === 'existing' && <ActivityRecordPicker contacts={data.contacts} value={activityContact} onChange={setActivityContact} required={!isDropIn} />}
        {activityLink === 'new-contact' && <NewActivityContactFields contacts={data.contacts} optional={isDropIn} />}
        {activityLink === 'new-business' && <Field label="Business name (optional)" name="newBusinessName" maxLength={140} />}
      </>}
      {kind === 'contacts' && <>
        {!businessProfile && <Field label="Contact name" name="person" maxLength={140} defaultValue={record.person} placeholder="First and last name" required />}
        {!businessProfile && <Field label="Linked business (optional)"><select value={businessId} onChange={(event) => setBusinessId(event.target.value)}><option value="">No linked business</option>{data.contacts.filter(({ person, company, id }) => !person && company && id !== record.id).map((business) => <option key={business.id} value={business.id}>{[business.company, business.address?.split('\n')[0]].filter(Boolean).join(' · ')}</option>)}</select></Field>}
        {!businessId && <Field label={businessProfile ? 'Business name' : 'Company name (optional)'} name="company" maxLength={140} defaultValue={record.company} required={businessProfile} />}
        <div className="form-columns"><Field label="Email" name="email" type="email" maxLength={254} defaultValue={record.email} /><Field label="Phone" name="phone" type="tel" maxLength={50} defaultValue={record.phone} /></div>
        <Field label="Business website (optional)" name="website" maxLength={254} defaultValue={record.website} placeholder="example.com" />
        {!businessProfile && <Field label="Job title (optional)" name="jobTitle" maxLength={140} defaultValue={record.jobTitle} />}
        {!businessProfile && <Field label="LinkedIn profile (optional)" name="linkedin" type="url" maxLength={500} defaultValue={record.linkedin} placeholder="https://www.linkedin.com/in/name" />}
        <Field label={businessProfile ? 'Business address (optional)' : 'Contact address (optional)'}><textarea name="address" rows={3} maxLength={500} defaultValue={record.address} placeholder="Street, city, state, ZIP" />{businessProfile && <small className="feature-hint">A website or full U.S. address starts an automatic decision-maker and property contact lookup when you save.</small>}</Field>
        <Field label="Relationship stage"><select name="stage" defaultValue={record.stage ?? 0}>{data.stages.map((label, index) => <option key={index} value={index}>{index + 1}. {label}</option>)}</select></Field>
      </>}
      {kind === 'activities' && <><div className="form-columns"><Field label="Activity type"><select name="kind" value={subtype} onChange={(event) => {
        setSubtype(event.target.value);
        if (activityLink === 'new-business' && event.target.value !== 'Drop-in') setActivityLink('existing');
      }}>{activityKinds.map((option) => <option key={option}>{option}</option>)}</select></Field><Field label={isDropIn ? 'Date and time (defaults to now)' : 'Date and time'} name="occurredAt" type="datetime-local" defaultValue={dateInput(record.occurredAt ? new Date(record.occurredAt) : now)} max={dateInput()} required={!isDropIn} /></div><Field label={subtype === 'Note' ? 'Note' : 'Conversation notes (optional)'}><textarea name="notes" rows={4} maxLength={6000} defaultValue={record.notes} required={subtype === 'Note'} placeholder="What happened? What should you remember next time?" /></Field></>}
      {kind === 'bids' && <><Field label="Bid name" name="title" maxLength={180} defaultValue={record.title} required /><div className="form-columns"><Field label="Status"><select name="status" value={status} onChange={(event) => setStatus(event.target.value)}>{bidStatuses.map((option) => <option key={option}>{option}</option>)}</select></Field>{status === 'Won' && <Field label="Date won" name="wonOn" type="date" max={dateKey(now)} required defaultValue={record.wonOn || dateKey(now)} />}</div><BidPricingFields record={record} busy={busy} /></>}
      {kind === 'clients' && <Field label="Service or account description" name="service" maxLength={180} defaultValue={record.service} />}
      {hasLocations && <>
        <div className="location-editor-heading"><h3>Locations</h3><p>{isMonthly ? 'Enter actual revenue and profit for this month. Use a negative profit for a loss.' : 'Manage this account’s locations. Enter dated revenue and profit from the client list.'}</p></div>
        {isMonthly && !record.entry && clientLocations(record.client).some((location) => location.revenue || location.profit) && <button type="button" className="btn btn-outline btn-small" disabled={busy} onClick={() => setLocations(clientLocations(record.client).map((location) => ({ ...location, key: nextLocation.current++ })))}>Use previously saved undated figures</button>}
        {locations.map((location, index) => <fieldset className="location-fields" key={location.key} disabled={busy}>
          <legend>Location {index + 1}</legend>
          <Field label="Location name" name={`location-name-${location.key}`} maxLength={140} required defaultValue={location.name} placeholder="e.g. Downtown office" />
          {isMonthly ? <div className="form-columns">
            <Field label="Monthly revenue (USD)" name={`location-revenue-${location.key}`} type="number" min="0" max={maxMoneyCents / 100} step="0.01" required defaultValue={location.revenue === undefined ? '' : location.revenue / 100} />
            <Field label="Monthly profit (USD)" name={`location-profit-${location.key}`} type="number" min={-maxMoneyCents / 100} max={maxMoneyCents / 100} step="0.01" required defaultValue={location.profit === undefined ? '' : location.profit / 100} />
          </div> : (location.revenue !== 0 || location.profit !== 0) && location.revenue !== undefined && <small>Undated: {money(location.revenue)} revenue · {money(location.profit)} profit</small>}
          {locations.length > 1 && <button type="button" className="text-button" aria-label={`Remove location ${index + 1}`} onClick={() => setLocations(locations.filter(({ key }) => key !== location.key))}>Remove location</button>}
        </fieldset>)}
        <button type="button" className="btn btn-outline btn-small" disabled={busy || locations.length >= maxClientLocations} onClick={() => setLocations([...locations, { name: '', key: nextLocation.current++ }])}><Plus size={15} /> Add location</button>
      </>}
      {kind === 'tasks' && <><Field label="Follow-up task" name="title" maxLength={180} defaultValue={record.title} placeholder="e.g. Send revised proposal" required /><Field label="Due date" name="due" type="date" defaultValue={record.due || dateKey(now)} required /></>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div><footer>{existingId && (!data.access || data.access.moderator || !['contacts', 'clients'].includes(kind)) && <button type="button" className="btn btn-outline delete-record" disabled={busy} onClick={() => { setConfirming(true); setError(''); }}>Delete {deleteLabel}</button>}<button type="button" className="btn btn-outline" disabled={busy} onClick={close}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : kind === 'activities' ? 'Save activity' : 'Save record'}</button></footer></form>}
  </Modal>;
}

export function AuthDialog({ modal, close, setUser, setMode }) {
  const mode = modal.mode || 'login';
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const titles = { login: 'Sign in to Axi Clean', signup: 'Start your 7-day free trial', forgot: 'Reset your password', reset: 'Choose a new password', invite: 'Accept your invitation' };

  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setMessage(''); setError('');
    try {
      if (mode === 'forgot') {
        await requestPasswordRecovery(values.email);
        setMessage('If that email has an account, a password reset link is on its way.');
        return;
      }
      const user = mode === 'login' ? await login(values.email, values.password)
        : mode === 'signup' ? await signup(values.email, values.password, { full_name: values.name })
        : mode === 'invite' ? await acceptInvite(modal.token, values.password)
        : await updateUser({ password: values.password });
      if (mode === 'signup' && !user.confirmedAt) setMessage('Check your inbox to confirm your email and open your workspace.');
      else { setUser(user); close(); }
    } catch { setError(mode === 'login' ? 'Could not sign in. Check your email and password, and confirm your email if you just signed up.' : 'Could not complete that request. Check your details and try again.'); }
    finally { setBusy(false); }
  }

  return <Modal title={titles[mode]} detail="Your contacts and sales figures are private to your account." close={close} busy={busy}><form onSubmit={submit}>
    <div className="dialog-body"><div className="auth-note"><LockKeyhole size={17} /> {mode === 'signup' ? 'Start fresh. Sample data is not copied to your workspace.' : 'Sign in to work with your own records.'}</div>
      {mode === 'signup' && <div className="auth-trial-badge"><Sparkles size={16} /><div><strong>7-Day Free Trial • No Credit Card Required</strong><small>Full access to all CRM features. After 7 days, subscribe for $39/month to keep full access to your workspace.</small></div></div>}
      {mode === 'signup' && <Field label="Your name" name="name" autoComplete="name" required />}
      {['login', 'signup', 'forgot'].includes(mode) && <Field label="Email address" name="email" type="email" autoComplete="email" required />}
      {mode !== 'forgot' && <Field label={mode === 'reset' || mode === 'invite' ? 'New password' : 'Password'} name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? undefined : 8} required />}
      {mode === 'login' && <p className="auth-session-note">This browser stays signed in. On a shared device, sign out when you’re done.</p>}
      {(error || modal.error) && <p className="form-error" role="alert">{error || modal.error}</p>}{message && <p className="form-success" role="status">{message}</p>}
      {mode === 'login' && <button className="text-button" type="button" disabled={busy} onClick={() => setMode('forgot')}>Forgot password?</button>}
    </div><footer>{!['reset', 'invite'].includes(mode) && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>{mode === 'login' ? 'Start 7-day free trial' : 'Back to sign in'}</button>}<button className="btn btn-primary" disabled={busy}>{busy ? 'Please wait…' : { login: 'Sign in', signup: 'Start 7-day free trial', forgot: 'Send reset link', reset: 'Save password', invite: 'Accept invitation' }[mode]} <ArrowRight size={16} /></button></footer>
  </form></Modal>;
}

export function SubscriptionDialog({ close, onSubscribed, api, currentSubscription }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [card, setCard] = useState('');
  const [exp, setExp] = useState('');
  const [cvc, setCvc] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api('subscription/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardholderName: name || 'Workspace Owner',
          cardNumber: card.replace(/\s+/g, '') || '4242424242424242',
          expDate: exp || '12/28',
          cvc: cvc || '123',
        }),
      });
      if (onSubscribed) onSubscribed(res.subscription);
      close();
    } catch (err) {
      setError(err.message || 'Payment processing failed. Please check your card details.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Subscribe to Axi Clean CRM" detail="Full access to all commercial cleaning CRM features." close={close} busy={busy}>
      <form onSubmit={submit}>
        <div className="dialog-body">
          <div className="subscription-pricing-summary">
            <div className="sub-plan-info">
              <strong>Axi Clean Pro Workspace</strong>
              <small>Full access • Billed monthly • Cancel anytime</small>
            </div>
            <div className="sub-plan-price">
              <strong>$39</strong>
              <span>/ month</span>
            </div>
          </div>

          <div className="sub-feature-checklist">
            <div><Check size={14} /> Full access to contacts, pipeline, and client buildings</div>
            <div><Check size={14} /> Automatic property manager & chief engineer lookup</div>
            <div><Check size={14} /> Stale relationship radar with dashboard alerts</div>
            <div><Check size={14} /> GPS-geotagged room checklists with photo verification</div>
          </div>

          <Field label="Cardholder Name" name="name" placeholder="Alex Morgan" value={name} onChange={(e) => setName(e.target.value)} required />
          <Field label="Card Number" name="card" placeholder="4242 •••• •••• 4242" value={card} onChange={(e) => setCard(e.target.value)} required />
          <div className="form-row-2">
            <Field label="Expiration Date" name="exp" placeholder="MM/YY" value={exp} onChange={(e) => setExp(e.target.value)} required />
            <Field label="CVC" name="cvc" placeholder="123" maxLength={4} value={cvc} onChange={(e) => setCvc(e.target.value)} required />
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <footer>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Processing payment…' : 'Pay $39 & Activate Subscription'} <ArrowRight size={16} />
          </button>
        </footer>
      </form>
    </Modal>
  );
}
