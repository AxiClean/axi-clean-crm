import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarClock, Check, ChevronRight, CircleDollarSign, Clock3, Copy, CreditCard, Footprints, Mail, MapPin, MessageSquare, Package, Plus, Search, ShoppingCart, SlidersHorizontal, Sparkles, Star, Trash2, UsersRound } from 'lucide-react';
import { ActivityEntries, Avatar, ClientFinanceProjection, ClientsTable, Empty, ProfileLink, Status, TaskList } from './dashboard';
import { ContactEmailDialog, InventoryOrderDialog } from './dialogs';
import { activityKinds, bidTotals, clientLocationNames, clientTotals, companyName, dateKey, daysSinceTouch, elapsed, lastTouches, money, monthLabel, outreachDueDays, profileName, profilePhoto, reorderQuantity, reportingMonth, shortDate, touchBand, yearToDateMonths } from './model';
import { allowed } from './workspace-model';
import { LocationOperations } from './operations.jsx';
import { ProspectingPanel, ProspectingSettings, ReachLinks } from './prospecting.jsx';
import { PropertyContacts } from './property-contacts.jsx';

export function PageHeading({ title, detail, label, onClick, icon: Icon = Plus }) {
  return <header className="page-heading"><div><div className="eyebrow"><span /> AXI CLEAN WORKSPACE</div><h1>{title}</h1><p>{detail}</p></div>{label && <button className="btn btn-primary" onClick={onClick}><Icon size={17} />{label}</button>}</header>;
}

export function ContactsPage({ data, now, open, navigate, priorityOnly = false }) {
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('');
  const [recency, setRecency] = useState('');
  const touches = lastTouches(data.activities);
  const matches = data.contacts.map((contact) => {
    const latest = touches.get(contact.id);
    const days = daysSinceTouch(latest, now);
    return { contact, latest, days, band: touchBand(days) };
  }).filter(({ contact, days, band }) => (!priorityOnly || contact.priority) && (!recency || band === recency || (recency === 'due' && (days === null || days >= outreachDueDays))) && (stage === '' || contact.stage === Number(stage)) && [contact.company, contact.person, contact.email, contact.phone, contact.address].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <><header className="page-heading"><div><div className="eyebrow"><span /> AXI CLEAN WORKSPACE</div><h1>{priorityOnly ? 'High-priority profiles' : 'Contacts'}</h1><p>Manage people, businesses, and the relationships behind them.</p></div><div className="heading-actions"><button className="btn btn-outline" onClick={() => open('contacts', { profileType: 'business' })}><Plus size={17} /> Add business</button><button className="btn btn-primary" onClick={() => open('contacts')}><Plus size={17} /> Add contact</button></div></header>
    <div className="directory-tabs"><a className="btn btn-outline btn-small" href="#/contacts" aria-current={!priorityOnly ? 'page' : undefined}>All profiles</a><a className="btn btn-outline btn-small" href="#/contacts/priority" aria-current={priorityOnly ? 'page' : undefined}><Star size={14} /> High priority</a></div>
    <section className="panel records-panel"><div className="list-tools contact-tools"><label className="search"><Search size={17} /><input aria-label="Search contacts" placeholder="Search contacts…" value={query} onChange={(event) => setQuery(event.target.value)} /></label><select aria-label="Filter by relationship stage" value={stage} onChange={(event) => setStage(event.target.value)}><option value="">All stages</option>{data.stages.map((label, index) => <option value={index} key={index}>{label}</option>)}</select>
      <select aria-label="Filter by time since last contact" value={recency} onChange={(event) => setRecency(event.target.value)}><option value="">Any contact recency</option><option value="recent">0–30 days ago</option><option value="aging">31–59 days ago</option><option value="stale">60+ days ago</option><option value="never">Never contacted</option><option value="due">Needs outreach (45+ days or never)</option></select></div>
      {matches.length ? <div className="table-scroll"><table><thead><tr><th>Profile</th><th>Relationship stage</th><th>Last interaction</th><th><span className="sr-only">Open profile</span></th></tr></thead><tbody>{matches.map(({ contact, latest, band }, index) => <tr key={contact.id} className={`contact-row touch-${band}`}><td><ProfileLink contact={contact} index={index} /></td><td><span className="stage-pill">{contact.stage + 1} · {data.stages[contact.stage]}</span></td><td><span className="touch-label"><Clock3 size={14} aria-hidden="true" />{elapsed(latest, now)}</span></td><td><button className="icon-button" aria-label={`Open ${profileName(contact)}`} onClick={() => navigate(`contacts/${contact.id}`)}><ChevronRight size={17} /></button></td></tr>)}</tbody></table></div> : <Empty icon={UsersRound} title={priorityOnly ? 'No matching priority profiles' : data.contacts.length ? 'No matching contacts' : 'No contacts yet'} detail={priorityOnly ? 'Star a person or business from its profile, or adjust your filters.' : data.contacts.length ? 'Try another search or filter.' : 'Add a person or company to start recording your conversations.'} action={!data.contacts.length && !priorityOnly ? 'Add contact' : undefined} onClick={() => open('contacts')} />}
    </section></>;
}

export function ActivityPage({ data, getContact, open, initialDay }) {
  const [day, setDay] = useState(initialDay || '');
  const [kind, setKind] = useState('');
  const rows = data.activities.filter((entry) => (!day || dateKey(new Date(entry.occurredAt)) === day) && (!kind || entry.kind === kind));
  return <><PageHeading title="Activity log" detail="Review and manage visits, conversations, and notes, including unlinked drop-ins." label="Log activity" onClick={() => open('activities')} />
    <section className="panel records-panel"><div className="list-tools activity-filters"><label>Day <input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label><label>Type <select value={kind} onChange={(event) => setKind(event.target.value)}><option value="">All activity</option>{activityKinds.map((item) => <option key={item}>{item}</option>)}</select></label></div>
      {rows.length ? <ActivityEntries rows={rows} getContact={getContact} open={open} /> : <Empty icon={Footprints} title="No activity found" detail="Try another filter or log a new activity." />}
    </section></>;
}

export function ContactProfile({ contact, data, now, demo, askSignIn, save, open, navigate, toggleTask, getContact, updateStage, updatePhoto, api, sendContactEmail }) {
  const latest = lastTouches(data.activities).get(contact.id);
  const history = data.activities.filter((entry) => entry.contactId === contact.id);
  const followups = data.tasks.filter((task) => task.contactId === contact.id).sort((first, second) => first.due.localeCompare(second.due));
  const name = profileName(contact);
  const isBusiness = !contact.person;
  const business = getContact(contact.businessId);
  const linked = data.contacts.filter((person) => person.businessId === contact.id);
  const available = data.contacts.filter((person) => person.person && !person.businessId);
  const [personId, setPersonId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [composing, setComposing] = useState(false);
  const canSendEmail = demo || data.access?.moderator;
  const photoInput = useRef(null);

  async function change(operation) {
    if (demo) return askSignIn();
    setBusy(true); setError('');
    try { await operation(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <><button className="text-button back" onClick={() => navigate('contacts')}><ArrowLeft size={16} /> All contacts</button>
    <div className="profile-heading panel"><Avatar name={name} photo={profilePhoto(contact)} /><div className="profile-name"><h1>{name}</h1><p>{[contact.jobTitle, contact.person && contact.company, contact.email, contact.phone].filter(Boolean).join(' · ') || (isBusiness ? 'Business profile' : 'Contact profile')}</p></div><button className={`btn btn-outline ${contact.priority ? 'priority-active' : ''}`} aria-pressed={Boolean(contact.priority)} disabled={busy} onClick={() => change(() => save('contacts', { priority: !contact.priority }, contact.id))}><Star size={17} /> High priority</button><button className="btn btn-outline" onClick={() => open('contacts', contact)}>Edit {isBusiness ? 'business' : 'contact'}</button>{canSendEmail && <button className="btn btn-outline" onClick={() => demo ? askSignIn() : setComposing(true)}><Mail size={17} /> Send email</button>}<button className="btn btn-primary" onClick={() => open('activities', { contactId: contact.id, kind: 'Phone call' })}><Plus size={17} /> Log interaction</button></div>
    {canSendEmail && composing && <ContactEmailDialog contact={contact} api={api} send={sendContactEmail} close={() => setComposing(false)} edit={() => { setComposing(false); open('contacts', contact); }} />}
    <ProspectingPanel api={api} contact={contact} business={business} contacts={data.contacts} demo={demo} canLookup={Boolean(data.access?.moderator)} askSignIn={askSignIn} save={save} open={open} />
    <section className="panel profile-details"><div className="panel-head"><div><h2>Profile details</h2><p>Address, photo, and business relationships</p></div></div>
      <div className="profile-details-body"><div><h3><MapPin size={16} /> Address</h3><p className="profile-address">{contact.address || 'No address added.'}</p>
        {contact.website && <p>Business website: {contact.website}</p>}
        {(contact.email || contact.phone || contact.linkedin) && <div className="lookup-actions"><ReachLinks email={contact.email} phone={contact.phone} linkedin={contact.linkedin} /></div>}
        <div className="profile-photo-actions"><input type="file" className="sr-only" tabIndex={-1} ref={photoInput} aria-label="Choose a profile photo" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          if (file.size > 2 * 1024 * 1024) { setError('Choose a JPEG, PNG, or WebP image under 2 MB.'); return; }
          change(() => updatePhoto(contact.id, file));
        }} /><button className="btn btn-outline btn-small" type="button" disabled={busy} onClick={() => demo ? askSignIn() : photoInput.current?.click()}>{contact.photo ? 'Replace photo' : 'Add photo'}</button>{contact.photo && <button className="btn btn-outline btn-small" type="button" disabled={busy} onClick={() => change(() => updatePhoto(contact.id))}>Remove photo</button>}</div><small>JPEG, PNG, or WebP · up to 2 MB</small>
      </div><div><h3><UsersRound size={16} /> {isBusiness ? 'Linked contacts' : 'Linked business'}</h3>
        {isBusiness ? <>{linked.length ? <ul className="linked-profiles">{linked.map((person) => <li key={person.id}><ProfileLink contact={person} detail={person.email || person.phone || 'Contact'} /><button className="btn btn-outline btn-small" aria-label={`Unlink ${profileName(person)}`} disabled={busy} onClick={() => change(() => save('contacts', { businessId: null, company: '' }, person.id))}>Unlink</button></li>)}</ul> : <p>No contacts linked yet.</p>}
          {available.length > 0 && <form className="profile-link-form" onSubmit={(event) => { event.preventDefault(); change(async () => { await save('contacts', { businessId: contact.id }, personId); setPersonId(''); }); }}><label className="field"><span>Link an existing contact</span><select value={personId} onChange={(event) => setPersonId(event.target.value)} required disabled={busy}><option value="">Choose a contact</option>{available.map((person) => <option key={person.id} value={person.id}>{profileName(person)}{person.company ? ` · ${person.company}` : ''}</option>)}</select></label><button className="btn btn-outline btn-small" disabled={!personId || busy}>Link contact</button></form>}
          <button className="text-button" onClick={() => open('contacts', { businessId: contact.id })}><Plus size={15} /> Add a contact for this business</button></> : <>{business ? <ProfileLink contact={business} detail={business.address || 'Business profile'} /> : <p>No business profile linked.</p>}<button className="text-button" onClick={() => open('contacts', contact)}>{business ? 'Change or unlink business' : 'Link a business'}</button></>}
      </div></div>{error && <p className="form-error profile-error" role="alert">{error}</p>}
    </section>
    {isBusiness && <PropertyContacts key={`${contact.company}/${contact.address}/${contact.website}/${contact.research?.id ?? ''}`} business={contact} api={api} editable={allowed(data.access, 'contacts', true)} providerLookup={Boolean(data.access?.moderator)} contacts={data.contacts} demo={demo} askSignIn={askSignIn} open={open} />}
    <div className="profile-grid"><section className="panel profile-summary"><div className="panel-head"><div><h2>Relationship stage</h2><p>Move this contact through your outreach process.</p></div><SlidersHorizontal size={19} /></div><ol className="stage-steps">{data.stages.map((label, index) => <li key={index}><button className={index === contact.stage ? 'selected' : ''} aria-pressed={index === contact.stage} onClick={() => { if (index !== contact.stage) updateStage(contact, index); }}><span>{index + 1}</span>{label}{index === contact.stage && <ChevronRight size={15} />}</button></li>)}</ol></section>
    <section className="panel profile-summary touch-panel"><div className="panel-head"><div><h2>Last interaction</h2><p>Time since your last visit or conversation</p></div><span className="metric-icon blue"><Clock3 size={20} /></span></div><div className="touch-value">{elapsed(latest, now)}</div><p>{latest ? new Date(latest).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : 'Log an interaction to start the timer.'}</p></section></div>
    <div className="profile-grid profile-lists"><section className="panel"><div className="panel-head"><div><h2>Activity history</h2><p>Visits, conversations, and notes</p></div><button className="btn btn-outline btn-small" onClick={() => open('activities', { contactId: contact.id, kind: 'Note' })}><Plus size={15} /> Add note</button></div>
      {history.length ? <ActivityEntries rows={history} getContact={getContact} open={open} /> : <Empty icon={MessageSquare} title="No interactions yet" detail="Log a visit, call, email, meeting, or note." action="Log interaction" onClick={() => open('activities', { contactId: contact.id, kind: 'Phone call' })} />}
    </section><section className="panel"><div className="panel-head"><div><h2>Follow-up tasks</h2><p>Next steps and completed tasks for this contact</p></div><button className="icon-button outline-icon" aria-label="Add task" onClick={() => open('tasks', { contactId: contact.id })}><Plus size={18} /></button></div><TaskList rows={followups} today={dateKey(now)} getContact={getContact} onToggle={toggleTask} onOpen={(task) => open('tasks', task)} onAdd={() => open('tasks', { contactId: contact.id })} /></section></div>
    {data.bids.some((bid) => bid.contactId === contact.id) && <section className="panel profile-bids"><div className="panel-head"><div><h2>Related bids</h2><p>Opportunities linked to this contact</p></div></div><BidTable rows={data.bids.filter((bid) => bid.contactId === contact.id)} getContact={getContact} open={open} /></section>}</>;
}

function BidTable({ rows, getContact, open }) {
  if (!rows.length) return <Empty icon={CircleDollarSign} title="No bids in this view" detail="Create a bid or try another filter." action="Add bid" onClick={() => open('bids')} />;
  return <div className="table-scroll"><table><thead><tr><th>Opportunity</th><th>Status</th><th>Quoted price</th><th>Monthly equivalent</th><th>Yearly revenue</th><th>Yearly profit</th><th>Won date</th></tr></thead><tbody>{rows.map((bid, index) => {
    const name = companyName(getContact(bid.contactId));
    const value = bidTotals([bid]);
    const period = bid.billingPeriod === 'monthly' ? '/ mo' : '/ yr';
    return <tr key={bid.id}><td><button className="record" onClick={() => open('bids', bid)}><Avatar name={name} index={index} /><span><strong>{bid.title}</strong><small>{name}</small></span></button>
      {bid.locations?.length > 0 && <details className="bid-locations"><summary>{bid.locations.length} {bid.locations.length === 1 ? 'location' : 'locations'}</summary><ul>{bid.locations.map((location, position) => <li key={position}><span>{location.name}</span><strong>{money(location.amount)} {period}</strong></li>)}</ul></details>}
    </td><td><Status value={bid.status} /></td><td>{money(bid.amount)} {value.priced ? period : <small className="bid-pricing-note">Period not set</small>}</td><td>{value.priced ? money(value.monthly) : '—'}</td><td>{value.priced ? money(value.annual) : '—'}</td><td>{value.profitPriced ? money(value.annualProfit) : '—'}</td><td>{bid.wonOn ? shortDate(bid.wonOn) + `, ${bid.wonOn.slice(0, 4)}` : '—'}</td></tr>;
  })}</tbody></table></div>;
}

export function PipelinePage({ data, getContact, open }) {
  const [filter, setFilter] = useState('Open');
  const rows = data.bids.filter((bid) => filter === 'All bids' || (filter === 'Open' ? !['Won', 'Lost'].includes(bid.status) : bid.status === filter));
  const totals = bidTotals(rows);
  return <><PageHeading title="Bid pipeline" detail="Quote monthly or annual prices and compare opportunities on the same basis." label="Add bid" onClick={() => open('bids')} />
    <section className="panel"><div className="list-tools bid-tools"><div className="tabs" aria-label="Filter bids">{['Open', 'Won', 'Lost', 'All bids'].map((label) => <button key={label} aria-pressed={filter === label} className={filter === label ? 'selected' : ''} onClick={() => setFilter(label)}>{label}</button>)}</div>
      <div className="bid-price-preview" aria-label="Totals for this view"><span><small>Monthly equivalent</small><strong>{totals.priced ? money(totals.monthly) : '—'}</strong></span><span><small>Potential yearly revenue</small><strong>{totals.priced ? money(totals.annual) : '—'}</strong></span><span><small>Potential yearly profit</small><strong>{totals.profitPriced ? money(totals.annualProfit) : '—'}</strong></span></div></div>
      {rows.length > 0 && totals.profitPriced < rows.length && <p className="bid-legacy-note">Profit projection includes {totals.profitPriced} of {rows.length} {rows.length === 1 ? 'bid' : 'bids'} in this view. Add an estimated profit and billing period to include a bid.</p>}
      {totals.unspecified > 0 && <p className="bid-legacy-note">{totals.unspecified} {totals.unspecified === 1 ? 'bid has' : 'bids have'} no billing period ({money(totals.unspecifiedAmount)} quoted). Set a billing period to include {totals.unspecified === 1 ? 'it' : 'them'} in recurring totals.</p>}
      <BidTable rows={rows} getContact={getContact} open={open} />
    </section></>;
}

export function ClientsPage({ data, getContact, now, open, canEdit, save, demo, askSignIn, focusLocations }) {
  const [selected, setSelected] = useState('');
  useEffect(() => { if (focusLocations) document.getElementById('location-operations')?.scrollIntoView(); }, [focusLocations]);
  const currentMonth = reportingMonth(now);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(selected) && !selected.startsWith('0000') && selected <= currentMonth.slice(0, 7) ? `${selected}-01` : currentMonth;
  const entries = data.clientMonths.filter((entry) => entry.month === month);
  const yearEntries = yearToDateMonths(data.clientMonths, currentMonth);
  const monthly = clientTotals(entries);
  const yearly = clientTotals(yearEntries);
  const yearLabel = `${currentMonth.slice(0, 4)} YTD`;
  const editable = canEdit('clients');
  return <><PageHeading title="Current clients" detail="Track monthly revenue and profit by location and client account." label={editable ? 'Add client' : undefined} onClick={() => open('clients')} />
    <ClientFinanceProjection clients={data.clients} records={data.clientMonths} currentMonth={currentMonth} />
    <div className="account-totals finance-totals">
      <div className="panel"><span>{monthLabel(month)} revenue</span><strong>{money(monthly.revenue)}</strong></div>
      <div className="panel"><span>{monthLabel(month)} profit</span><strong className={monthly.profit >= 0 ? 'positive' : 'negative'}>{money(monthly.profit)}</strong></div>
      <div className="panel"><span>{yearLabel} revenue</span><strong>{money(yearly.revenue)}</strong></div>
      <div className="panel"><span>{yearLabel} profit</span><strong className={yearly.profit >= 0 ? 'positive' : 'negative'}>{money(yearly.profit)}</strong></div>
    </div>
    <section className="panel"><div className="panel-head client-month-heading"><div><h2>Client accounts</h2><p>{data.clients.length} active {data.clients.length === 1 ? 'account' : 'accounts'} · Add or edit figures for the selected month.</p></div>
      <div className="client-month-actions"><label className="month-picker"><span>Reporting month</span><input type="month" value={selected || currentMonth.slice(0, 7)} max={currentMonth.slice(0, 7)} placeholder="YYYY-MM" onChange={(event) => setSelected(event.target.value)} onBlur={() => { if (selected !== month.slice(0, 7)) setSelected(''); }} /></label><button type="button" className="btn btn-outline" disabled={!editable || !data.clients.length} onClick={() => open('copyClientMonths', { month })}><Copy size={16} /> Copy last month’s figures</button></div></div>
      <ClientsTable rows={data.clients} entries={entries} yearEntries={yearEntries} getContact={getContact} onOpen={editable ? (client) => open('clients', client) : undefined} onFigures={editable ? (client, entry) => open('clientMonths', { client, month, entry }) : undefined} onAdd={editable ? () => open('clients') : undefined} inventory={allowed(data.access, 'inventory')} buildings={allowed(data.access, 'buildings')} showLocations />
    </section>{(demo || data.access?.moderator) && <LocationOperations data={data} getContact={getContact} month={month} save={save} demo={demo} askSignIn={askSignIn} />}</>;
}

export function ClientInventoryPage({ client, data, getContact, open }) {
  const [locationFilter, setLocationFilter] = useState('');
  if (!client) return <section className="panel workspace-error"><Empty title="Client not found" detail="This client account is not in the current workspace." /><a className="btn btn-outline" href="#/clients">Back to clients</a></section>;
  const name = companyName(getContact(client.contactId));
  const locations = clientLocationNames(client);
  const items = (data.inventoryItems || []).filter((item) => item.clientId === client.id)
    .sort((first, second) => first.location.localeCompare(second.location) || first.name.localeCompare(second.name));
  const formerLocations = [...new Set(items.map((item) => item.location))].filter((location) => !locations.includes(location));
  const selectedLocation = locations.includes(locationFilter) || formerLocations.includes(locationFilter) ? locationFilter : '';
  const visibleItems = selectedLocation ? items.filter((item) => item.location === selectedLocation) : items;
  const add = () => locations.length ? open('inventoryItems', { clientId: client.id, location: locations.includes(selectedLocation) ? selectedLocation : undefined }) : open('clients', client);
  const addLabel = locations.length ? 'Add item' : 'Set up locations';
  return <>
    <a className="text-button inventory-back" href="#/clients"><ArrowLeft size={15} /> Current clients</a>
    <PageHeading title={name} detail="Track equipment and supplies stored at this client’s locations." label={addLabel} onClick={add} />
    <section className="panel"><div className="panel-head client-month-heading"><div><h2>Equipment &amp; inventory</h2><p>Items at or below their reorder threshold appear in Orders.</p></div><a className="text-button" href="#/orders"><ShoppingCart size={16} /> View shopping list</a></div>
      <div className="inventory-location-tools"><label className="field"><span>Location</span><select value={selectedLocation} onChange={(event) => setLocationFilter(event.target.value)}>
        <option value="">All locations</option>{locations.map((location) => <option key={location} value={location}>{location}</option>)}
        {formerLocations.length > 0 && <optgroup label="No longer listed on this client">{formerLocations.map((location) => <option key={location} value={location}>{location}</option>)}</optgroup>}
      </select></label></div>
      {!visibleItems.length ? <Empty icon={Package} title={selectedLocation ? 'No inventory at this location' : 'No inventory logged'} detail={locations.length ? 'Add the equipment and supplies you keep at this client, one item per location.' : 'Add a location to the client account before logging inventory.'} action={addLabel} onClick={add} />
        : <div className="table-scroll"><table aria-label={`${name} inventory`}><thead><tr><th>Item</th><th>Location</th><th>On hand</th><th>Reorder at</th><th>Target stock</th><th>Actions</th></tr></thead><tbody>{visibleItems.map((item) => <tr key={item.id}>
          <td><strong>{item.name}</strong></td><td>{item.location}</td><td>{item.quantity}{reorderQuantity(item) > 0 && <span className="stock-flag">Low stock</span>}</td><td>{item.reorderAt ?? 'Off'}</td><td>{item.targetStock ?? '—'}</td><td><div className="stock-actions"><button type="button" className="btn btn-outline btn-small" aria-label={`Edit ${item.name} at ${item.location}`} onClick={() => open('inventoryItems', item)}>Edit</button><button type="button" className="text-button stock-delete" aria-label={`Delete ${item.name} at ${item.location}`} onClick={() => open('inventoryItems', item, { confirmDelete: true })}>Delete</button></div></td>
        </tr>)}</tbody></table></div>}
    </section>
  </>;
}

export function OrdersPage({ data, now, demo, getContact, open, updateOrder, askSignIn }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [recording, setRecording] = useState(null);
  const editable = allowed(data.access, 'inventory', true);
  const clients = new Map([...data.clients, ...(data.clientSummaries ?? [])].map((client) => [client.id, client]));
  const orders = new Map((data.pendingInventoryOrders ?? []).map((order) => [order.inventoryItemId, order]));
  const rows = (data.inventoryItems || []).flatMap((item) => {
    const order = orders.get(item.id);
    const quantity = order?.orderedQuantity ?? reorderQuantity(item);
    const client = clients.get(item.clientId);
    return quantity && client ? [{ item, order, quantity, clientName: companyName(getContact(client.contactId)) }] : [];
  }).sort((first, second) => first.clientName.localeCompare(second.clientName) || first.item.location.localeCompare(second.item.location) || first.item.name.localeCompare(second.item.name));
  const awaitingDelivery = rows.filter(({ order }) => order).length;

  async function receive(item, order) {
    setBusy(item.id); setError('');
    try { await updateOrder({ orderId: order.id }, item.id); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(null); }
  }

  return <><PageHeading title="Orders" detail="A shopping list for supplies running low at client locations." />
    <section className="panel"><div className="panel-head"><div><h2>Shopping list</h2><p>Check out on Amazon, then record the order here to add its cost to the linked location’s expenses. Mark it received when it arrives.</p></div><span className="stock-flag">{rows.length - awaitingDelivery} to buy{awaitingDelivery > 0 && ` · ${awaitingDelivery} awaiting delivery`}</span></div>
      {error && <p className="form-error inventory-error" role="alert">{error}</p>}
      {!rows.length ? <Empty icon={ShoppingCart} title="No supplies to order" detail="Set a reorder threshold on an inventory item to add it here automatically when stock runs low." />
        : <div className="table-scroll"><table aria-label="Restock shopping list"><thead><tr><th>Item</th><th>Client / location</th><th>On hand</th><th>Order qty</th><th>Actions</th></tr></thead><tbody>{rows.map(({ item, order, quantity, clientName }) => <tr key={item.id}>
          <td><strong>{item.name}</strong></td><td><a className="text-button" href={`#/clients/${item.clientId}/inventory`}>{clientName}</a><small className="stock-location">{item.location}</small></td><td>{item.quantity}</td><td><strong>{quantity}</strong><small className="stock-location">{order ? 'Awaiting delivery' : 'To buy'}</small></td><td><div className="stock-actions">
            {order ? editable && <button type="button" className="btn btn-outline btn-small" aria-label={`Mark received: ${item.name} for ${clientName} at ${item.location}`} disabled={busy !== null} onClick={() => receive(item, order)}><Check size={15} />{busy === item.id ? 'Saving…' : 'Mark received'}</button> : <>
              <a className="btn btn-outline btn-small" href={`https://www.amazon.com/s?${new URLSearchParams({ k: item.name })}`} target="_blank" rel="noopener noreferrer" aria-label={`Search Amazon for ${item.name} (opens in a new tab)`}>Search Amazon <ArrowUpRight size={15} /></a>
              {editable && <><button type="button" className="btn btn-primary btn-small" aria-label={`Record order: ${item.name} for ${clientName} at ${item.location}`} onClick={() => demo ? askSignIn() : setRecording({ item, quantity, clientName })}>Record order</button><button type="button" className="btn btn-outline btn-small" aria-label={`Edit ${item.name} for ${clientName} at ${item.location}`} onClick={() => open('inventoryItems', item)}>Edit</button></>}
            </>}
          </div></td>
        </tr>)}</tbody></table></div>}
    </section>
    {recording && <InventoryOrderDialog {...recording} now={now} save={updateOrder} close={() => setRecording(null)} />}
  </>;
}

export function TasksPage({ data, getContact, open, toggleTask, now }) {
  const [filter, setFilter] = useState('Open');
  const rows = data.tasks.filter((task) => Boolean(task.completedAt) === (filter === 'Completed')).sort((first, second) => first.due.localeCompare(second.due));
  return <><PageHeading title="Follow-ups" detail="Keep track of next steps, due dates, and completed tasks." label="Add task" onClick={() => open('tasks')} /><section className="panel"><div className="list-tools"><div className="tabs" aria-label="Filter tasks">{['Open', 'Completed'].map((label) => <button className={label === filter ? 'selected' : ''} key={label} aria-pressed={label === filter} onClick={() => setFilter(label)}>{label}</button>)}</div><span className="record-count"><CalendarClock size={16} /> {rows.length} {rows.length === 1 ? 'task' : 'tasks'}</span></div><TaskList rows={rows} today={dateKey(now)} getContact={getContact} onToggle={toggleTask} onOpen={(task) => open('tasks', task)} onAdd={() => open('tasks')} /></section></>;
}

export function SubscriptionSettings({ subscription, api, openSubscription, reloadWorkspace }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  if (!subscription) return null;

  async function handleSimulate(state) {
    setBusy(true);
    setMsg('');
    try {
      await api('subscription/simulate-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state }),
      });
      setMsg(`State updated to: ${state}`);
      if (reloadWorkspace) reloadWorkspace();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  const isExpired = subscription.isExpired;
  const isTrial = subscription.isTrial;
  const isActive = subscription.isActive;

  return (
    <section className="panel settings-panel subscription-settings-card">
      <div className="panel-head">
        <div>
          <h2>Subscription & plan</h2>
          <p>Axi Clean Pro Workspace • $39 / month with 7 days free.</p>
        </div>
        <CreditCard size={20} />
      </div>

      <div className="feature-card" style={{ padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <strong style={{ fontSize: '17px', display: 'block' }}>Axi Clean Pro Workspace</strong>
            <small style={{ color: 'var(--muted)', fontSize: '13px' }}>$39.00 USD / month • Billed monthly</small>
          </div>
          <span className={`sub-status-pill ${isActive ? 'active' : isExpired ? 'expired' : 'trial'}`}>
            {isActive ? '✓ Active Subscription' : isExpired ? '⚠️ Trial Expired' : `⚡ 7-Day Free Trial (${subscription.daysRemaining} days left)`}
          </span>
        </div>

        <p style={{ fontSize: '14px', color: 'var(--muted)', lineHeight: '1.5', margin: '0 0 16px' }}>
          {isActive
            ? `Your subscription is active. Card on file: ${subscription.cardBrand || 'Card'} ending in ${subscription.cardLast4 || '4242'}.`
            : isTrial
            ? `You are currently on a 7-day free trial (no credit card required). You have full access to all features. Subscribe anytime for $39/month to ensure uninterrupted access.`
            : `Your 7-day free trial has expired. Activate your subscription to restore full access to all CRM records and features.`}
        </p>

        {(!isActive || isExpired) && (
          <button type="button" className="btn btn-primary" onClick={openSubscription}>
            <Sparkles size={16} /> Subscribe for $39 / month
          </button>
        )}

        <div className="sub-dev-test-bar">
          <span>Trial & Subscription Controls:</span>
          <button type="button" className="btn-xs" disabled={busy} onClick={() => handleSimulate('reset')}>Reset 7-Day Trial</button>
          <button type="button" className="btn-xs" disabled={busy} onClick={() => handleSimulate('expired')}>Simulate Expired</button>
          <button type="button" className="btn-xs" disabled={busy} onClick={() => handleSimulate('active')}>Simulate Subscribed</button>
          {msg && <span style={{ color: 'var(--blue)', marginLeft: '8px' }}>{msg}</span>}
        </div>
      </div>
    </section>
  );
}

export function SettingsPage({ data, save, demo, askSignIn, api, openSubscription, reloadWorkspace }) {
  const [previousLabels, setPreviousLabels] = useState(data.stages);
  const nextKey = useRef(data.stages.length);
  const [draft, setDraft] = useState(() => data.stages.map((label, position) => ({ label, position, key: position })));
  const [destination, setDestination] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const kept = new Set(draft.map(({ position }) => position));
  const deleted = previousLabels.filter((_, position) => !kept.has(position));
  const affected = data.contacts.filter(({ stage }) => !kept.has(stage)).length;
  const destinationIndex = draft.findIndex(({ key }) => String(key) === destination);

  function removeStage(key) {
    setDraft(draft.filter((stage) => stage.key !== key));
    if (String(key) === destination) setDestination('');
    setMessage('');
  }

  async function submit(event) {
    event.preventDefault();
    if (demo) return askSignIn();
    setBusy(true); setError(''); setMessage('');
    try {
      const { labels } = await save('stages', {
        labels: draft.map(({ label }) => label), previousLabels, positions: draft.map(({ position }) => position),
        destination: destinationIndex === -1 ? null : destinationIndex,
      }, null, 'PATCH');
      setPreviousLabels(labels);
      setDraft(draft.map((stage, position) => ({ ...stage, label: labels[position], position })));
      setDestination('');
      setMessage('Relationship stages saved.');
    }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <><PageHeading title="Workspace settings" detail="Make the relationship process reflect how Axi Clean works." />
    {!demo && data.access?.moderator && <SubscriptionSettings subscription={data.subscription} api={api} openSubscription={openSubscription} reloadWorkspace={reloadWorkspace} />}
    {!demo && data.access?.moderator && <ProspectingSettings api={api} />}
    <section className="panel settings-panel">
      <div className="panel-head"><div><h2>Relationship stages</h2><p>Add, rename, or delete stages. Keep at least one stage.</p></div><SlidersHorizontal size={20} /></div>
      <form className="stage-form" onSubmit={submit}>
        {draft.map(({ label, key }, index) => <div className="stage-edit-row" key={key}>
          <label><span>{index + 1}</span><input aria-label={`Stage ${index + 1}`} maxLength={65} required value={label} disabled={busy} placeholder="Enter a stage name" onChange={(event) => setDraft(draft.map((stage) => stage.key === key ? { ...stage, label: event.target.value } : stage))} /></label>
          <button type="button" className="icon-button outline-icon stage-delete" aria-label={`Delete stage ${index + 1}${label ? `: ${label}` : ''}`} disabled={busy || draft.length === 1} onClick={() => removeStage(key)}><Trash2 size={16} /></button>
        </div>)}
        {deleted.length > 0 && <div className="stage-reassignment">
          <p>Saving deletes {deleted.length} {deleted.length === 1 ? 'stage' : 'stages'}. {affected ? `${affected} ${affected === 1 ? 'contact needs' : 'contacts need'} a new stage.` : 'No contacts are currently assigned to these stages.'}</p>
          <label className="field"><span>Move affected contacts to</span><select value={destination} disabled={busy} required={affected > 0} onChange={(event) => setDestination(event.target.value)}>
            <option value="">Choose a stage</option>
            {draft.map(({ label, key }, index) => <option key={key} value={key}>{index + 1}. {label || 'New stage'}</option>)}
          </select></label>
        </div>}
        <div className="stage-actions"><button type="button" className="btn btn-outline" disabled={busy || draft.length >= 30} onClick={() => setDraft([...draft, { label: '', key: nextKey.current++, position: null }])}><Plus size={16} /> Add stage</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save stages'} <ArrowRight size={16} /></button></div>
        {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}
      </form>
    </section></>;
}
