import React, { useId, useRef, useState } from 'react';
import { Activity, ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, Bell, BriefcaseBusiness, CalendarDays, CalendarRange, Check, ChevronDown, ClipboardList, Footprints, GripVertical, Package, Pencil, Plus, Settings2, Sparkles, Star, Target, UsersRound } from 'lucide-react';
import { bidTotals, businessTotals, clientLocations, clientTotals, companyName, dashboardLayout, dashboardWidgets, dateKey, daysSinceTouch, elapsed, initials, lastTouches, lowSupplies, money, outreachDueDays, profileName, profilePhoto, projectClientFinances, reorderQuantity, reportingMonth, shiftDate, shortDate, yearToDateMonths } from './model';
import { FinancialTotals } from './operations.jsx';

const openBid = (bid) => !['Won', 'Lost'].includes(bid.status);

export function ClientFinanceProjection({ clients, records, currentMonth, heading: Heading = 'h2' }) {
  const { annual, annualProfit, covered, total } = projectClientFinances(clients, records, currentMonth);
  const detail = covered ? `Latest monthly figures × 12 · ${covered} of ${total} active clients included`
    : total ? 'Add monthly figures to see a projection.' : 'No active clients to project.';
  return <section className="revenue-projection" aria-label="Projected yearly client finances">
    <div><Heading>Yearly client projections</Heading><p>{detail}</p></div>
    <dl className="projection-values"><div><dt>Projected yearly revenue</dt><dd>{covered ? money(annual) : '—'}</dd></div><div><dt>Projected yearly profit</dt><dd>{covered ? money(annualProfit) : '—'}</dd></div></dl>
  </section>;
}

export function Status({ value }) {
  return <span className={`status status-${value.toLowerCase().replaceAll(' ', '-')}`}><i />{value}</span>;
}

export function Avatar({ name, index = 0, photo }) {
  const [failed, setFailed] = useState(null);
  return <span aria-hidden="true" className={`avatar avatar-${index % 4}`}>{photo && photo !== failed ? <img src={photo} alt="" loading="lazy" onError={() => setFailed(photo)} /> : initials(name)}</span>;
}

export function ProfileLink({ contact, index = 0, detail }) {
  const name = profileName(contact);
  return <a className="record profile-link" href={`#/contacts/${contact.id}`}><Avatar name={name} index={index} photo={profilePhoto(contact)} /><span><strong>{name}{contact.priority && <Star size={13} className="priority-star" aria-label="High priority" />}</strong><small>{detail || (contact.person ? contact.company || contact.email || 'Contact' : 'Business')}</small></span></a>;
}

export function ActivityEntries({ rows, getContact, open }) {
  return <ul className="activity-entries">{[...rows].sort((first, second) => Date.parse(second.occurredAt) - Date.parse(first.occurredAt)).map((entry) => {
    const profile = getContact(entry.contactId);
    return <li key={entry.id}><div><span className="activity-byline"><strong>{entry.kind}</strong><time dateTime={entry.occurredAt}>{new Date(entry.occurredAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</time></span>
      {profile ? <ProfileLink contact={profile} /> : <small className="activity-unlinked">No linked profile</small>}{entry.notes && <p>{entry.notes}</p>}</div>
      <button className="btn btn-outline btn-small" type="button" aria-label={`Edit ${entry.kind.toLowerCase()}`} onClick={() => open('activities', entry)}><Pencil size={14} /> Edit</button></li>;
  })}</ul>;
}

export function Empty({ icon: Icon = ClipboardList, title, detail, action, onClick }) {
  return <div className="empty"><span className="empty-icon"><Icon size={21} /></span><strong>{title}</strong><p>{detail}</p>{action && <button className="btn btn-outline btn-small" onClick={onClick}><Plus size={15} />{action}</button>}</div>;
}

function ClientRow({ client, name, index, entry, yearEntries, onOpen, onFigures, showLocations, inventory, buildings }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const { revenue, profit } = clientTotals(entry ? [entry] : []);
  const year = clientTotals(yearEntries || []);
  const locations = entry?.locations || clientLocations(client);
  return <>
    <tr><td>{onOpen ? <button className="record" onClick={() => onOpen(client)}><Avatar name={name} index={index} /><span><strong>{name}</strong><small>{client.service || 'Client account'}</small></span></button> : <div className="record"><Avatar name={name} index={index} /><span><strong>{name}</strong><small>{client.service || 'Client account'}</small></span></div>}
      {showLocations && <div className="client-row-actions"><button type="button" className="text-button location-toggle" aria-expanded={expanded} aria-controls={detailsId} aria-label={`${name} locations (${locations.length})`} onClick={() => setExpanded(!expanded)}><ChevronDown size={15} aria-hidden="true" /> Locations ({locations.length})</button>
        {onFigures && <button type="button" className="btn btn-outline btn-small" aria-label={`${entry ? 'Edit' : 'Add'} monthly figures for ${name}`} onClick={() => onFigures(client, entry)}>{entry ? 'Edit figures' : 'Add figures'}</button>}
        {inventory && <a className="btn btn-outline btn-small" href={`#/clients/${client.id}/inventory`} aria-label={`Inventory for ${name}`}><Package size={14} /> Inventory</a>}
        {buildings && <a className="btn btn-outline btn-small" href={`#/clients/${client.id}/buildings`} aria-label={`Buildings and checklists for ${name}`}><ClipboardList size={14} /> Buildings &amp; checklists</a>}</div>}
    </td><td>{entry ? money(revenue) : '—'}</td><td className={entry ? profit >= 0 ? 'positive' : 'negative' : ''}>{entry ? money(profit) : '—'}</td>
    {yearEntries && <><td>{money(year.revenue)}</td><td className={year.profit >= 0 ? 'positive' : 'negative'}>{money(year.profit)}</td></>}</tr>
    {showLocations && <tr className="location-detail" id={detailsId} hidden={!expanded}><td colSpan={yearEntries ? 5 : 3}>
      <div className="location-breakdown">
        <table aria-label={`${name} monthly location figures`}><thead><tr><th scope="col">Location</th><th scope="col">Revenue</th><th scope="col">Profit</th></tr></thead><tbody>{locations.map((location, position) => <tr key={position}><td>{location.name}</td><td>{entry ? money(location.revenue) : '—'}</td><td className={entry ? location.profit >= 0 ? 'positive' : 'negative' : ''}>{entry ? money(location.profit) : '—'}</td></tr>)}</tbody></table>
        {onOpen && <button type="button" className="btn btn-outline btn-small" onClick={() => onOpen(client)}>Manage account locations</button>}
      </div>
    </td></tr>}
  </>;
}

export function ClientsTable({ rows, entries, yearEntries, getContact, onOpen, onAdd, onFigures, showLocations = false, inventory = true, buildings = false }) {
  if (!rows.length) return <Empty icon={BriefcaseBusiness} title="No client accounts yet" detail="Add an account to track monthly revenue and profit." action="Add client" onClick={onAdd} />;
  const entriesByClient = new Map(entries.map((entry) => [entry.clientId, entry]));
  const yearByClient = new Map();
  for (const entry of yearEntries || []) {
    if (!yearByClient.has(entry.clientId)) yearByClient.set(entry.clientId, []);
    yearByClient.get(entry.clientId).push(entry);
  }
  return <div className="table-scroll"><table><thead><tr><th>Client</th><th>Monthly revenue</th><th>Monthly profit</th>{yearEntries && <><th>YTD revenue</th><th>YTD profit</th></>}</tr></thead><tbody>{rows.map((client, index) => <ClientRow key={client.id} client={client} entry={entriesByClient.get(client.id)} yearEntries={yearEntries && (yearByClient.get(client.id) || [])} name={companyName(getContact(client.contactId))} index={index} {...{ onOpen, onFigures, showLocations, inventory, buildings }} />)}</tbody></table></div>;
}

export function TaskList({ rows, getContact, onToggle, onOpen, onAdd, today }) {
  if (!rows.length) return <Empty title="Nothing on this list" detail="Create a follow-up to keep a relationship moving." action="Add task" onClick={onAdd} />;
  return <div className="task-list">{rows.map((task) => <div className={`task ${task.completedAt ? 'task-done' : ''}`} key={task.id}>
    <button className="check-btn" aria-label={task.completedAt ? `Reopen ${task.title}` : `Complete ${task.title}`} onClick={() => onToggle(task)}>{task.completedAt && <Check size={13} />}</button>
    <button className="task-title" onClick={() => onOpen(task)}><strong>{task.title}</strong><small>{companyName(getContact(task.contactId))}</small>{task.readReceiptExpiresAt && <ReadReceiptStatus task={task} />}</button>
    <span className={`date-badge ${task.completedAt ? '' : task.due < today ? 'overdue' : task.due === today ? 'due-today' : ''}`}>{task.due === today ? 'Today' : shortDate(task.due)}</span>
  </div>)}</div>;
}

function ReadReceiptStatus({ task }) {
  if (task.readConfirmedAt) return <span className="read-receipt-badge confirmed"><Check size={12} aria-hidden="true" /> Read confirmed <time dateTime={task.readConfirmedAt}>{new Date(task.readConfirmedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time></span>;
  return <span className="read-receipt-badge" title="No one has confirmed reading this email. This does not mean it was unread.">{Date.parse(task.readReceiptExpiresAt) <= Date.now() ? 'Confirmation expired · Read status unknown' : 'Read status unknown · Not confirmed'}</span>;
}

function DropChart({ counts, visits, now, getContact, open }) {
  const [range, setRange] = useState('7');
  const [selected, setSelected] = useState(null);
  const days = Array.from({ length: Number(range) }, (_, index) => shiftDate(now, index - Number(range) + 1));
  const values = days.map((day) => counts[dateKey(day)] || 0);
  const active = days.some((day) => dateKey(day) === selected) ? selected : null;
  const dayVisits = active ? visits.filter((visit) => dateKey(new Date(visit.occurredAt)) === active) : [];
  const step = Math.max(2, Math.ceil(Math.max(...values) / 4));
  const maximum = step * 4;
  return <section className="panel chart-panel">
    <div className="panel-head"><div><h2>Drop-in activity</h2><p>Select a day to see the visits you logged.</p></div><label className="chart-select"><CalendarDays size={14} /><select aria-label="Drop-in chart range" value={range} onChange={(event) => setRange(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select><ChevronDown size={13} /></label></div>
    <div className="plot" aria-label={`${values.reduce((total, count) => total + count, 0)} drop-ins in the last ${range} days`}>
      <div className="axis">{[4, 3, 2, 1, 0].map((level) => <span key={level}>{level * step}</span>)}</div>
      <div className="gridlines" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <div className={`bars ${range === '30' ? 'many-bars' : ''}`}>{days.map((day, index) => <button type="button" className="bar-column" key={dateKey(day)} aria-pressed={active === dateKey(day)} aria-label={`${shortDate(dateKey(day))}: ${values[index]} ${values[index] === 1 ? 'drop-in' : 'drop-ins'}`} title={`${shortDate(dateKey(day))}: ${values[index]} drop-ins`} onClick={() => setSelected(active === dateKey(day) ? null : dateKey(day))}>
        <span className="bar-lane"><span className={`bar ${index === values.length - 1 ? 'bar-today' : ''} ${!values[index] ? 'bar-zero' : ''}`} style={{ '--bar-size': `${values[index] / maximum * 100}%` }} /></span>
        <span>{range === '7' ? day.toLocaleDateString('en-US', { weekday: 'short' }) : index % 6 === 0 || index === 29 ? shortDate(dateKey(day)) : ''}</span>
      </button>)}</div>
    </div>
    <div className="chart-bottom"><div className="legend"><i /> Logged drop-ins</div><a className="text-button" href="#/activity">Activity log <ArrowRight size={15} /></a></div>
    {active && <div className="chart-details"><h3>{shortDate(active)} · {dayVisits.length} {dayVisits.length === 1 ? 'drop-in' : 'drop-ins'}</h3>{dayVisits.length ? <ActivityEntries rows={dayVisits} getContact={getContact} open={open} /> : <p>No drop-ins logged on this day.</p>}</div>}
  </section>;
}

function Metric({ label, value, detail, icon: Icon, tone }) {
  return <div className="panel metric"><div className={`metric-icon ${tone}`}><Icon size={19} strokeWidth={1.9} /></div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function OutreachQueue({ contacts, activities, now, navigate, open }) {
  const touches = lastTouches(activities);
  const queue = contacts.map((contact) => ({ contact, days: daysSinceTouch(touches.get(contact.id), now) }))
    .filter(({ days }) => days === null || days >= outreachDueDays)
    .sort((first, second) => (second.days ?? -1) - (first.days ?? -1));
  return <section className="panel outreach-panel" aria-labelledby="outreach-heading">
    <div className="panel-head"><div><h2 id="outreach-heading"><Bell size={17} aria-hidden="true" /> Outreach reminders {queue.length > 0 && <span className="outreach-count">{queue.length}</span>}</h2><p>Contacts last reached {outreachDueDays}+ days ago or never contacted.</p></div><button className="text-button" onClick={() => navigate('contacts')}>View contacts <ArrowUpRight size={15} /></button></div>
    {queue.length ? <ul className="outreach-list" aria-label="Contacts to reach out to">{queue.map(({ contact, days }, index) => {
      const name = companyName(contact);
      return <li key={contact.id}><ProfileLink contact={contact} index={index} detail={elapsed(touches.get(contact.id), now)} /><button className="btn btn-outline btn-small" aria-label={`Log outreach for ${name}`} onClick={() => open('activities', { contactId: contact.id, kind: 'Phone call' })}>Log outreach</button></li>;
    })}</ul> : <p className="outreach-clear"><Check size={16} aria-hidden="true" /> No contacts currently need outreach.</p>}
  </section>;
}

function PeopleWidget({ contacts, priority = false }) {
  const shown = priority ? contacts.filter((contact) => contact.priority) : contacts.slice(0, 6);
  return <section className="panel people-widget"><div className="panel-head"><div><h2>{priority ? 'High priority' : 'Contacts'}</h2><p>{priority ? 'Starred people and businesses' : 'Recently added people and businesses'}</p></div><span className={`metric-icon ${priority ? 'violet' : 'blue'}`}>{priority ? <Star size={18} /> : <UsersRound size={18} />}</span></div>
    {shown.length ? <ul>{shown.slice(0, 6).map((contact, index) => <li key={contact.id}><ProfileLink contact={contact} index={index} /></li>)}</ul>
      : <p className="widget-empty">{priority ? 'Star a profile to keep it in view here.' : 'Add a person or business to see it here.'}</p>}
    <a className="panel-link" href={priority ? '#/contacts/priority' : '#/contacts'}>{priority ? 'View priority profiles' : 'View all contacts'} <ArrowRight size={15} /></a>
  </section>;
}

function LayoutEditor({ draft, setDraft, cancel, save, demo, busy, error }) {
  const { widgetOrder, hiddenWidgets } = draft;
  const dragging = useRef(null);
  const [dropTarget, setDropTarget] = useState(null);
  function move(index, target) {
    if (index < 0 || target < 0 || target >= widgetOrder.length || index === target) return;
    const order = [...widgetOrder];
    const [key] = order.splice(index, 1);
    order.splice(target, 0, key);
    setDraft({ ...draft, widgetOrder: order });
  }
  function clearDrag() { dragging.current = null; setDropTarget(null); }
  return <section className="panel layout-editor" aria-labelledby="layout-title">
    <div className="panel-head"><div><h2 id="layout-title">Customize dashboard</h2><p>Drag cards or use the arrows to reorder them. Preview your changes below.</p></div><button className="btn btn-outline btn-small" disabled={busy} onClick={() => setDraft(dashboardLayout())}>Restore defaults</button></div>
    <ol>{widgetOrder.map((key, index) => <li key={key} className={dropTarget === key ? 'layout-drop-target' : ''} onDragOver={(event) => {
      if (!dragging.current || busy) return;
      event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDropTarget(key);
    }} onDrop={(event) => {
      if (!dragging.current || busy) return;
      event.preventDefault(); move(widgetOrder.indexOf(dragging.current), index); clearDrag();
    }}>
      <label><input type="checkbox" checked={!hiddenWidgets.includes(key)} disabled={busy} onChange={(event) => setDraft({ ...draft, hiddenWidgets: event.target.checked ? hiddenWidgets.filter((hidden) => hidden !== key) : [...hiddenWidgets, key] })} /><span>{dashboardWidgets[key]}</span></label>
      <span className="layout-arrows"><button type="button" className="icon-button" aria-label={`Move ${dashboardWidgets[key]} up`} disabled={busy || index === 0} onClick={() => move(index, index - 1)}><ArrowUp size={16} /></button><button type="button" className="icon-button" aria-label={`Move ${dashboardWidgets[key]} down`} disabled={busy || index === widgetOrder.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={16} /></button><span className="layout-grip" draggable={!busy} aria-hidden="true" title="Drag to reorder" onDragStart={(event) => { dragging.current = key; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', dashboardWidgets[key]); }} onDragEnd={clearDrag}><GripVertical size={16} /></span></span>
    </li>)}</ol>
    <div className="layout-actions">{error && <p role="alert" className="form-error">{error}</p>}<button className="btn btn-outline" onClick={cancel} disabled={busy}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : demo ? 'Sign in to save' : 'Save layout'}</button></div>
  </section>;
}

export default function Dashboard({ data, now, demo, getContact, navigate, open, toggleTask, save, askSignIn }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const layout = draft ?? dashboardLayout(data.dashboardPreferences);
  const today = dateKey(now);
  const finance = businessTotals(data.businessEntries ?? [], `${today.slice(0, 4)}-01-01`, today);
  const locationStock = lowSupplies(data.supplies);
  const month = reportingMonth(now);
  const entries = data.clientMonths.filter((entry) => entry.month === month);
  const monthly = clientTotals(entries);
  const year = clientTotals(yearToDateMonths(data.clientMonths, month));
  const weekStart = dateKey(shiftDate(now, -(now.getDay() + 6) % 7));
  const counts = {};
  const visits = data.activities.filter((entry) => entry.kind === 'Drop-in');
  visits.forEach((entry) => {
    const key = dateKey(new Date(entry.occurredAt));
    counts[key] = (counts[key] || 0) + 1;
  });
  const countSince = (start) => Object.entries(counts).reduce((total, [key, count]) => key >= start && key <= today ? total + count : total, 0);
  const pipeline = data.bids.filter(openBid);
  const pipelineValue = bidTotals(pipeline);
  const wonBids = bidTotals(data.bids.filter((bid) => bid.status === 'Won' && bid.wonOn?.startsWith(String(now.getFullYear())) && bid.wonOn <= today));
  const upcoming = data.tasks.filter((task) => !task.completedAt).sort((first, second) => first.due.localeCompare(second.due));
  const lowStock = (data.inventoryItems || []).filter(reorderQuantity).length;
  async function saveLayout() {
    if (demo) return askSignIn();
    setBusy(true); setError('');
    try { await save('dashboardPreferences', draft, null, 'PATCH'); setDraft(null); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  const widgets = {
    stock: lowStock > 0 ? <section className="inventory-alert" aria-label="Low inventory"><span className="inventory-alert-icon"><Bell size={18} /></span><div><h2>Inventory running low</h2><p>{lowStock} {lowStock === 1 ? 'item needs' : 'items need'} restocking at client locations.</p></div><a className="btn btn-outline btn-small" href="#/orders">Open shopping list <ArrowRight size={15} /></a></section> : null,
    outreach: <OutreachQueue contacts={data.contacts} activities={data.activities} now={now} navigate={navigate} open={open} />,
    contacts: <PeopleWidget contacts={data.contacts} />,
    priorities: <PeopleWidget contacts={data.contacts} priority />,
    sales: <section className="hero" aria-label="Sales and pipeline summary">
      <div className="hero-art" aria-hidden="true"><svg viewBox="0 0 560 175" preserveAspectRatio="xMaxYMid slice"><defs><pattern id="hero-grid" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M26 0H0v26" fill="none" stroke="#a8c9ff" strokeOpacity=".21" /></pattern><linearGradient id="art-wash"><stop stopColor="#1365f4" stopOpacity="0"/><stop offset="1" stopColor="#4888ff" stopOpacity=".46"/></linearGradient></defs><rect width="560" height="175" fill="url(#art-wash)"/><rect x="40" width="520" height="175" fill="url(#hero-grid)"/><g fill="none" stroke="#a4c8ff" strokeOpacity=".53"><circle cx="446" cy="83" r="48"/><circle cx="446" cy="83" r="71"/><circle cx="446" cy="83" r="96"/><circle cx="446" cy="83" r="123"/><circle cx="446" cy="83" r="151"/><path d="M294 83h266M446-30v225" strokeDasharray="3 6"/><path d="M398 83c34 0 48-14 48-48 0 34 14 48 48 48-34 0-48 14-48 48 0-34-14-48-48-48Z" fill="#88b8ff" fillOpacity=".22" stroke="#c7dfff"/><path d="M497 36v-21m-10 10h20m-115 107v23m-11-12h22m141-33v14m-7-7h14" strokeLinecap="round"/><circle cx="371" cy="32" r="3" fill="#b6d3ff"/><circle cx="521" cy="141" r="3" fill="#b6d3ff"/></g></svg></div>
      <div className="hero-content"><div className="hero-kicker"><Sparkles size={15} /> SALES SNAPSHOT</div><div className="hero-stats finance-stats"><div><span>Client sales YTD</span><strong>{money(year.revenue)}</strong></div><div><span>Client profit YTD</span><strong>{money(year.profit)}</strong></div><div><span>Open pipeline · annual value</span><strong>{pipelineValue.priced ? money(pipelineValue.annual) : '—'}</strong></div></div><div className="hero-note">{pipelineValue.priced ? `${money(pipelineValue.monthly)} / mo equivalent for open bids` : 'No open bids with monthly or annual pricing'}{pipelineValue.unspecified > 0 && ` · ${pipelineValue.unspecified} without a billing period`}</div></div>
    </section>,
    metrics: <div className="metric-grid">
      <Metric label="Drop-ins today" value={counts[today] || 0} detail="Visits logged today" icon={Footprints} tone="blue" />
      <Metric label="Drop-ins this week" value={countSince(weekStart)} detail="Since Monday" icon={CalendarRange} tone="violet" />
      <Metric label="Drop-ins this month" value={countSince(`${today.slice(0, 7)}-01`)} detail="Month to date" icon={Activity} tone="cyan" />
      <Metric label="Active clients" value={data.clients.length} detail={`${money(monthly.revenue)} revenue this month`} icon={BriefcaseBusiness} tone="green" />
    </div>,
    dropIns: <DropChart counts={counts} visits={visits} now={now} getContact={getContact} open={open} />,
    pipeline: <section className="panel pipeline-panel"><div className="panel-head"><div><h2>Bid pipeline</h2><p>{wonBids.priced ? `Won this year: ${money(wonBids.annual)} / yr (${money(wonBids.monthly)} / mo equivalent)` : 'No recurring bids won this year'}{wonBids.unspecified > 0 && ` · ${wonBids.unspecified} without a billing period`}</p></div><button className="icon-button outline-icon" aria-label="Add bid" onClick={() => open('bids')}><Plus size={17} /></button></div>
        {!pipeline.length ? <Empty icon={Target} title="No open bids" detail="Add a bid to start tracking your pipeline." action="Add bid" onClick={() => open('bids')} /> : <div className="pipeline-list">{pipeline.slice(0, 4).map((bid, index) => {
          const name = companyName(getContact(bid.contactId));
          return <button className="pipeline-row" key={bid.id} onClick={() => open('bids', bid)}><Avatar name={name} index={index} /><span className="pipeline-name"><strong>{name}</strong><Status value={bid.status} /></span><strong className="pipeline-amount">{money(bid.amount)} {bid.billingPeriod === 'monthly' ? '/ mo' : bid.billingPeriod === 'annual' ? '/ yr' : '(quoted)'}</strong></button>;
        })}</div>}
        <button className="panel-link" onClick={() => navigate('pipeline')}>View pipeline <ArrowRight size={15} /></button>
      </section>,
    clients: <section className="panel"><div className="panel-head"><div><h2>Current clients</h2><p>This month: {money(monthly.revenue)} revenue · {money(monthly.profit)} profit</p></div><button className="text-button" onClick={() => navigate('clients')}>View clients <ArrowUpRight size={15} /></button></div><ClientFinanceProjection clients={data.clients} records={data.clientMonths} currentMonth={month} heading="h3" /><ClientsTable rows={data.clients.slice(0, 4)} entries={entries} getContact={getContact} onOpen={(client) => open('clientMonths', { client, month, entry: entries.find((entry) => entry.clientId === client.id) })} onAdd={() => open('clients')} /></section>,
    followups: <section className="panel"><div className="panel-head"><div><h2>Upcoming follow-ups</h2><p>Keep the next conversation on track</p></div><button className="icon-button outline-icon" aria-label="Add follow-up" onClick={() => open('tasks')}><Plus size={17} /></button></div><TaskList rows={upcoming.slice(0, 4)} getContact={getContact} onToggle={toggleTask} onOpen={(row) => open('tasks', row)} onAdd={() => open('tasks')} today={today} /><button className="panel-link" onClick={() => navigate('tasks')}>View all tasks <ArrowRight size={15} /></button></section>,
  };
  const visible = layout.widgetOrder.filter((key) => !layout.hiddenWidgets.includes(key) && widgets[key]);
  return <>
    <header className="page-heading"><div><div className="eyebrow"><span /> WORKSPACE OVERVIEW</div><h1>Sales dashboard</h1><p>Track your outreach, opportunities, and client accounts.</p></div><div className="heading-actions"><span className="current-date"><CalendarDays size={16} />{now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span><button className="btn btn-outline" aria-expanded={Boolean(draft)} onClick={() => { setError(''); setDraft(draft ? null : dashboardLayout(data.dashboardPreferences)); }} disabled={busy}><Settings2 size={17} /> Customize</button><button className="btn btn-primary" onClick={() => open('activities')}><Plus size={18} /> Log drop-in</button></div></header>
    {draft && <LayoutEditor draft={draft} setDraft={setDraft} cancel={() => { setDraft(null); setError(''); }} save={saveLayout} demo={demo} busy={busy} error={error} />}
    {Array.isArray(data.businessEntries) && <section className="panel operations-panel"><div className="panel-head"><div><h2>Business profit &amp; loss</h2><p>Year to date · Cash basis · Separate from client reporting{finance.unreviewed > 0 && ` · ${finance.unreviewed} need review`}</p></div><button className="text-button" onClick={() => navigate('business')}>View finances <ArrowUpRight size={15} /></button></div><div className="operations-body"><FinancialTotals totals={finance} />{!finance.reviewed && <p>No reviewed business transactions for this year yet.</p>}</div></section>}
    {locationStock.length > 0 && <section className="panel outreach-panel"><div className="panel-head"><div><h2><Bell size={17} /> Low-stock alerts <span className="outreach-count">{locationStock.length}</span></h2><p>Supplies at or below their replenishment thresholds.</p></div><button className="text-button" onClick={() => navigate('clients/locations')}>Manage supplies <ArrowUpRight size={15} /></button></div><ul className="outreach-list">{locationStock.map((item) => {
      const client = data.clients.find(({ id }) => id === item.clientId);
      return <li key={item.id}><span><strong>{item.name}</strong> · {companyName(getContact(client?.contactId))} / {item.location}</span><strong className="stock-alert">{item.quantity} {item.unit} left</strong></li>;
    })}</ul></section>}
    <div className="dashboard-grid widget-grid">{visible.map((key) => <div key={key} className={`widget widget-${key}`}>{widgets[key]}</div>)}</div>
    {!visible.length && <section className="panel"><Empty title="No dashboard cards visible" detail="Customize the dashboard to show the cards you need." /></section>}
    <footer className="workspace-footer"><span>Axi Clean CRM</span><span>{demo ? 'Sample figures for demonstration only' : 'Currency: USD · Dates use your local time'}</span></footer>
  </>;
}
