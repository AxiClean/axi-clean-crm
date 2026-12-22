import React, { useEffect, useState } from 'react';
import { businessTotals, companyName, dateKey, lowSupplies, money, monthLabel, operationsLocations } from './model.js';
import { campaignPhone } from './campaign-model.js';
import { Campaigns } from './campaigns.jsx';

const post = (data = {}) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
const cents = (value) => Math.round(Number(value) * 100);

function Heading({ title, detail }) {
  return <header className="page-heading"><div><div className="eyebrow"><span /> AXI CLEAN WORKSPACE</div><h1>{title}</h1><p>{detail}</p></div></header>;
}

function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function Amount({ value }) {
  return <Field label="Amount (USD)"><input name="amount" type="number" min="0.01" max="21474836.47" step="0.01" required defaultValue={value == null ? '' : (value / 100).toFixed(2)} /></Field>;
}

function Editor({ title, children, save, remove, close }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); close(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <form className="operations-editor" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); run(() => save(form)); }}><h3>{title}</h3><fieldset className="operations-fields" disabled={busy}>{children}</fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="operations-actions"><button className="btn btn-primary" disabled={busy}>Save</button><button className="btn btn-outline" type="button" disabled={busy} onClick={close}>Cancel</button>{remove && <button className="btn btn-outline" type="button" disabled={busy} onClick={() => confirm ? run(remove) : setConfirm(true)}>{confirm ? 'Confirm removal' : 'Remove'}</button>}</div>
  </form>;
}

export function LocationOperations({ data, getContact, month, save, demo, askSignIn }) {
  const expenses = data.locationExpenses ?? [];
  const inventory = data.supplies ?? [];
  const [clientId, selectClient] = useState('');
  const [locationName, selectLocation] = useState('');
  const [editor, setEditor] = useState(null);
  const client = data.clients.find(({ id }) => id === clientId) ?? data.clients[0];
  const locations = client ? operationsLocations(client, data.clientMonths, expenses, inventory) : [];
  const location = locations.includes(locationName) ? locationName : locations[0];
  const scope = `${client?.id}:${location}:${month}`;
  const active = editor?.scope === scope ? editor : null;
  const matches = (item) => item.clientId === client?.id && item.location === location;
  const rows = expenses.filter((item) => matches(item) && item.month === month);
  const supplies = inventory.filter(matches);
  const low = new Set(lowSupplies(supplies).map(({ id }) => id));
  const categories = new Map();
  for (const { category, amount } of rows) {
    const key = category.toLowerCase();
    const existing = categories.get(key);
    categories.set(key, { category: existing?.category ?? category, amount: (existing?.amount ?? 0) + amount });
  }
  const edit = (resource, row) => demo ? askSignIn() : setEditor({ resource, row, scope });
  const close = () => setEditor(null);
  const row = active?.row;
  const expense = active?.resource === 'locationExpenses';
  return <section className="panel operations-panel" id="location-operations"><div className="panel-head"><div><h2>Location expenses and supplies</h2><p>Track costs by category and set in-app replenishment alerts.</p></div></div><div className="operations-body">
    {!client ? <p>Add a client account and location to get started.</p> : <div className="operations-fields"><Field label="Client account"><select value={client.id} onChange={(event) => { selectClient(event.target.value); selectLocation(''); close(); }}>{data.clients.map((account) => <option value={account.id} key={account.id}>{companyName(getContact(account.contactId))}</option>)}</select></Field><Field label="Location"><select value={location ?? ''} onChange={(event) => { selectLocation(event.target.value); close(); }}>{!locations.length && <option value="">No saved locations</option>}{locations.map((name) => <option key={name}>{name}</option>)}</select></Field></div>}
    {location && <div className="operations-grid"><div className="operations-block"><div className="operations-title"><div><h3>{monthLabel(month)} expenses</h3><strong>{money(rows.reduce((total, item) => total + item.amount, 0), true)}</strong></div><button className="btn btn-outline" onClick={() => edit('locationExpenses')}>Add expense</button></div><p>Separate from client profit and the business ledger.</p>
      {!!rows.length && <ul className="operations-summary" aria-label="Expense totals by category">{[...categories.values()].map((item) => <li key={item.category}>{item.category}: <strong>{money(item.amount, true)}</strong></li>)}</ul>}
      {rows.length ? <ul className="operations-list">{rows.map((item) => <li key={item.id}><span>{item.category} · {money(item.amount, true)}{item.orderItemName && <small>Order: {item.orderItemName} × {item.orderedQuantity} · <time dateTime={item.orderedOn}>{item.orderedOn}</time></small>}</span><button className="text-button" onClick={() => edit('locationExpenses', item)} aria-label={`Edit ${item.orderItemName ?? item.category} expense`}>Edit</button></li>)}</ul> : <p>No expenses recorded this month.</p>}</div>
      <div className="operations-block"><div className="operations-title"><h3>Supplies and inventory</h3><button className="btn btn-outline" onClick={() => edit('supplies')}>Add supply</button></div><p>Alerts appear here and on the dashboard at or below the threshold.</p>{supplies.length ? <ul className="operations-list">{supplies.map((item) => <li key={item.id}><span><strong>{item.name}</strong> · {item.quantity} {item.unit}{item.threshold != null && <small>Alert at {item.threshold} {item.unit}{low.has(item.id) && <strong className="stock-alert"> · Low stock</strong>}</small>}</span><button className="text-button" onClick={() => edit('supplies', item)} aria-label={`Edit ${item.name}`}>Edit</button></li>)}</ul> : <p>No supplies tracked at this location.</p>}</div></div>}
    {active && <Editor key={`${active.resource}:${row?.id}`} title={`${row ? 'Edit' : 'Add'} ${expense ? 'location expense' : 'supply'}`} close={close} remove={row && (() => save(active.resource, {}, row.id, 'DELETE'))} save={(form) => save(active.resource, { clientId: client.id, location, ...(expense ? { month, category: form.get('category'), amount: cents(form.get('amount')) } : { name: form.get('name'), unit: form.get('unit'), quantity: Number(form.get('quantity')), threshold: form.get('threshold') === '' ? null : Number(form.get('threshold')) }) }, row?.id)}>
      {expense ? <><Field label="Expense category"><input name="category" required maxLength={100} defaultValue={row?.category} /></Field><Amount value={row?.amount} />{row?.inventoryItemId && !row.receivedAt && <p>Removing this expense also removes the order awaiting delivery.</p>}</> : <><Field label="Supply name"><input name="name" required maxLength={100} defaultValue={row?.name} /></Field><Field label="Unit"><input name="unit" required maxLength={40} defaultValue={row?.unit} placeholder="e.g. boxes" /></Field><Field label="Quantity on hand"><input name="quantity" type="number" min="0" max="2147483647" step="1" required defaultValue={row?.quantity ?? 0} /></Field><Field label="Low-stock threshold (blank turns alerts off)"><input name="threshold" type="number" min="0" max="2147483647" step="1" defaultValue={row?.threshold ?? ''} /></Field></>}
    </Editor>}
  </div></section>;
}

export function FinancialTotals({ totals }) {
  return <div className="account-totals operations-finances">{[['Money in', totals.income], ['Money out', totals.expense], ['Net profit / loss', totals.profit]].map(([label, value]) => <div className="panel" key={label}><span>{label}</span><strong className={value < 0 ? 'negative' : ''}>{totals.reviewed ? money(value, true) : '—'}</strong></div>)}</div>;
}

function useProvider(api, provider, demo) {
  const [connection, setConnection] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    api(`${provider}/status`, { signal: controller.signal }).then((data) => { if (!controller.signal.aborted) setConnection(data); }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [api, provider, demo, attempt]);
  async function run(action) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return { connection, setConnection, error, setError, busy, run, retry: () => { setError(''); setAttempt((value) => value + 1); } };
}

function loadPlaid() {
  if (window.Plaid) return Promise.resolve(window.Plaid);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
    script.async = true;
    script.onload = () => window.Plaid ? resolve(window.Plaid) : reject(new Error('Bank Link did not load.'));
    script.onerror = () => { script.remove(); reject(new Error('Bank Link did not load.')); };
    document.head.append(script);
  });
}

function BankConnection({ api, demo, askSignIn, reloadWorkspace }) {
  const { connection, setConnection, error, busy, run, retry } = useProvider(api, 'bank', demo);
  const [confirm, setConfirm] = useState('');
  const [notice, setNotice] = useState('');
  const returning = new URLSearchParams(window.location.search).has('oauth_state_id');
  const clearReturn = () => { if (returning) window.history.replaceState(null, '', '/#/business'); };
  async function sync(id) {
    const result = await api('bank/sync', post({ id }));
    setConnection(result);
    setNotice(result.banks.find((bank) => bank.id === id)?.syncedAt ? 'Bank activity refreshed.' : 'The first bank update isn’t ready yet. Check back shortly.');
    reloadWorkspace();
  }
  function connect() {
    run(async () => {
      let token;
      try {
        const [{ linkToken }, plaid] = await Promise.all([api(`bank/${returning ? 'resume' : 'link'}`, post()), loadPlaid()]);
        token = await new Promise((resolve, reject) => {
          const link = plaid.create({ token: linkToken, ...(returning ? { receivedRedirectUri: window.location.href.split('#')[0] } : {}),
            onSuccess: (publicToken, metadata) => { resolve({ publicToken, institution: metadata?.institution?.name }); link.destroy(); },
            onExit: (failure) => { link.destroy(); if (failure) reject(new Error('The bank connection did not finish.')); else resolve(null); },
          });
          link.open();
        });
      } finally { clearReturn(); }
      if (token) { const result = await api('bank/connect', post(token)); setConnection(result); await sync(result.connectedId); }
    });
  }
  return <section className="panel operations-panel"><div className="panel-head"><div><h2>Bank accounts</h2><p>Plaid imports posted transactions for review. The CRM can’t move money.</p></div></div><div className="operations-body"><div className="operations-actions">
    {demo ? <button className="btn btn-primary" onClick={askSignIn}>Sign in to connect</button> : connection?.available ? <button className="btn btn-primary" disabled={busy} onClick={connect}>{returning ? 'Finish connecting your bank' : 'Connect a bank'}</button> : error && !connection ? <button className="btn btn-outline" onClick={retry}>Retry</button> : <p>{connection ? 'Bank connections are not configured for this workspace.' : 'Checking bank connections…'}</p>}
    </div>{connection?.banks?.length > 0 && <><p>Connect each account only once to avoid duplicate entries.</p><ul className="operations-list">{connection.banks.map((bank) => <li key={bank.id}><span><strong>{bank.label}</strong><small>{bank.automatic ? 'Automatic imports enabled' : 'Sync once to enable automatic imports'}{bank.syncedAt ? ` · Last synced ${new Date(bank.syncedAt).toLocaleString()}` : ' · Not yet synced'}</small></span><div className="operations-actions"><button className="btn btn-outline" disabled={busy} onClick={() => run(() => sync(bank.id))}>Sync now</button><button className="text-button" disabled={busy} onClick={() => confirm === bank.id ? run(async () => { setConnection(await api('bank/disconnect', post({ id: bank.id, confirm: true }))); setConfirm(''); setNotice('Bank disconnected. Other banks and manual entries were kept.'); reloadWorkspace(); }) : setConfirm(bank.id)}>{confirm === bank.id ? 'Confirm disconnect' : 'Disconnect'}</button>{confirm === bank.id && <button className="text-button" disabled={busy} onClick={() => setConfirm('')}>Cancel</button>}</div></li>)}</ul></>}{confirm && <p>Disconnecting removes this bank’s imported transactions, including reviewed entries.</p>}{connection?.sandbox && <p>Sandbox · Test transactions only.</p>}{busy && <p role="status">Updating bank connections…</p>}{error && <p className="form-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}</div></section>;
}

const kinds = { income: 'Money in', expense: 'Money out', excluded: 'Exclude (e.g. a transfer)', unreviewed: 'Needs review' };

export function BusinessPage({ data, now, demo, save, api, askSignIn, reloadWorkspace }) {
  const today = dateKey(now);
  const [period, setPeriod] = useState('year');
  const [filter, setFilter] = useState('all');
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const start = period === 'month' ? `${today.slice(0, 7)}-01` : period === 'year' ? `${today.slice(0, 4)}-01-01` : '';
  const entries = (data.businessEntries ?? []).filter((entry) => entry.date >= start && entry.date <= today).sort((first, second) => second.date.localeCompare(first.date) || first.id.localeCompare(second.id));
  const totals = businessTotals(entries, start, today);
  const visible = entries.filter(({ kind }) => filter === 'all' || kind === filter);
  const last = Math.max(0, Math.ceil(visible.length / 30) - 1);
  const shown = Math.min(last, page);
  const edit = (row) => demo ? askSignIn() : setEditor({ row });
  const row = editor?.row;
  async function classify(entry, kind) {
    setBusy(true); setError('');
    try { await save('businessEntries', { kind }, entry.id); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <><Heading title="Business finances" detail="See business-wide cash-basis income, expenses, and profit or loss." /><div className="operations-toolbar"><Field label="Period"><select value={period} onChange={(event) => { setPeriod(event.target.value); setPage(0); }}><option value="year">Year to date</option><option value="month">Month to date</option><option value="all">All time</option></select></Field><button className="btn btn-primary" onClick={() => edit()}>Add manual entry</button></div><FinancialTotals totals={totals} />
    <BankConnection {...{ api, demo, askSignIn, reloadWorkspace }} /><section className="panel operations-panel"><div className="panel-head"><div><h2>Business ledger</h2><p>Classify posted transactions before they count. Exclude transfers and avoid duplicate manual entries.</p></div></div><div className="operations-body">
    {editor && <Editor key={row?.id ?? 'new'} title={row ? 'Edit manual entry' : 'Add manual entry'} close={() => setEditor(null)} remove={row && (() => save('businessEntries', {}, row.id, 'DELETE'))} save={(form) => save('businessEntries', { description: form.get('description'), date: form.get('date'), kind: form.get('kind'), amount: cents(form.get('amount')) }, row?.id)}><Field label="Description"><input name="description" required maxLength={180} defaultValue={row?.description} /></Field><Field label="Date"><input name="date" type="date" max={today} required defaultValue={row?.date ?? today} /></Field><Field label="Type"><select name="kind" defaultValue={row?.kind ?? 'expense'}><option value="expense">Expense</option><option value="income">Income</option></select></Field><Amount value={row?.amount} /></Editor>}
    <div className="operations-toolbar"><Field label="Show entries"><select value={filter} onChange={(event) => { setFilter(event.target.value); setPage(0); }}><option value="all">All entries</option>{Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</select></Field><span>{totals.unreviewed} need review</span></div>
    {error && <p className="form-error" role="alert">{error}</p>}{visible.length ? <ul className="operations-list">{visible.slice(shown * 30, (shown + 1) * 30).map((entry) => <li key={entry.id}><span><strong>{entry.description}</strong><small>{entry.date} · {money(Math.abs(entry.amount), true)} · {entry.sourceId ? (entry.amount < 0 ? 'Bank inflow' : 'Bank outflow') : kinds[entry.kind]}</small></span>{entry.sourceId ? <select aria-label={`Classification for ${entry.description}`} value={entry.kind} disabled={busy} onChange={(event) => classify(entry, event.target.value)}>{[entry.amount < 0 ? 'income' : 'expense', 'excluded', 'unreviewed'].map((kind) => <option key={kind} value={kind}>{kinds[kind]}</option>)}</select> : <button className="text-button" onClick={() => edit(entry)}>Edit</button>}</li>)}</ul> : <p>No entries match this period and filter.</p>}
    {last > 0 && <div className="operations-actions"><button className="btn btn-outline" disabled={!shown} onClick={() => setPage(shown - 1)}>Previous</button><span>Page {shown + 1} of {last + 1}</span><button className="btn btn-outline" disabled={shown === last} onClick={() => setPage(shown + 1)}>Next</button></div>}
    </div></section></>;
}

function useMail(api, path, dependency = 0) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal }).then((data) => { if (!controller.signal.aborted) setResult({ path, dependency, data }); }).catch((failure) => { if (!controller.signal.aborted) setResult({ path, dependency, error: failure.message }); });
    return () => controller.abort();
  }, [api, path, dependency]);
  return result?.path === path && result.dependency === dependency ? result : null;
}

function Mailbox({ api }) {
  const [folder, setFolder] = useState('inbox');
  const [pages, setPages] = useState(['']);
  const [selection, setSelection] = useState('');
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const mail = useMail(api, `gmail/inbox?${new URLSearchParams({ folder, page: pages.at(-1) })}`, revision);
  const detail = useMail(api, selection ? `gmail/message?id=${encodeURIComponent(selection)}` : null);
  async function send(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form));
    setBusy(true); setStatus(null);
    try { await api('gmail/send', post(payload)); form.reset(); setStatus({ text: 'Message sent through Gmail.' }); if (folder === 'sent') refresh(revision + 1); }
    catch (failure) { setStatus({ text: failure.message, error: true }); }
    finally { setBusy(false); }
  }
  return <div className="operations-grid"><div className="operations-block"><div className="operations-title"><h3>Mailbox</h3><button className="text-button" onClick={() => refresh(revision + 1)}>Refresh</button></div><div className="operations-actions">{['inbox', 'sent'].map((value) => <button className="btn btn-outline" aria-pressed={folder === value} key={value} onClick={() => { setFolder(value); setPages(['']); setSelection(''); }}>{value === 'inbox' ? 'Inbox' : 'Sent'}</button>)}</div>
    {mail?.error ? <p className="form-error" role="alert">{mail.error}</p> : !mail ? <p role="status">Loading messages…</p> : mail.data.messages.length ? <ul className="operations-list">{mail.data.messages.map((message) => <li key={message.id}><button className="mail-row" aria-pressed={selection === message.id} onClick={() => setSelection(message.id)}><strong>{message.subject || '(No subject)'}</strong><small>{folder === 'inbox' ? message.from : message.to}</small></button></li>)}</ul> : <p>No messages in this folder.</p>}
    {mail?.data && (pages.length > 1 || mail.data.next) && <div className="operations-actions"><button className="btn btn-outline" disabled={pages.length === 1} onClick={() => { setSelection(''); setPages(pages.slice(0, -1)); }}>Previous</button><button className="btn btn-outline" disabled={!mail.data.next} onClick={() => { setSelection(''); setPages([...pages, mail.data.next]); }}>Next</button></div>}
    {selection && <div className="operations-editor">{detail?.error ? <p className="form-error" role="alert">{detail.error}</p> : detail?.data ? <><h3>{detail.data.subject || '(No subject)'}</h3><p>From: {detail.data.from}</p><p>To: {detail.data.to}</p><div className="mail-content">{detail.data.text || detail.data.snippet || 'No plain-text body is available.'}</div><p>HTML formatting and attachments stay in Gmail.</p></> : <p role="status">Opening message…</p>}</div>}</div>
    <div className="operations-block"><form onSubmit={send}><h3>Compose</h3><fieldset className="operations-fields" disabled={busy}><Field label="To"><input name="to" type="email" required maxLength={254} /></Field><Field label="Subject"><input name="subject" required maxLength={120} /></Field><Field label="Message"><textarea name="message" rows={7} required maxLength={10000} /></Field></fieldset><div className="operations-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send email'}</button>{status && <p className={status.error ? 'form-error' : 'form-success'} role={status.error ? 'alert' : 'status'}>{status.text}</p>}</div></form></div></div>;
}

function GmailPanel({ demo, askSignIn, api }) {
  const { connection, setConnection, busy, error, retry, run } = useProvider(api, 'gmail', demo);
  const [confirm, setConfirm] = useState(false);
  const [callbackFailed] = useState(() => new URLSearchParams(window.location.search).get('gmail') === 'failed');
  useEffect(() => {
    if (!callbackFailed) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('gmail');
    window.history.replaceState(window.history.state, '', url);
  }, [callbackFailed]);

  return <section className="panel operations-panel" aria-labelledby="gmail-title">
    <div className="panel-head"><div><h2 id="gmail-title">Gmail</h2><p>{connection?.label ? `Connected as ${connection.label}` : 'Read and send everyday email from the CRM.'}</p></div></div>
    <div className="operations-body">
      {callbackFailed && <p className="form-error" role="alert">Google didn’t finish connecting Gmail. Start again from this page, choose the mailbox you want, and allow both permissions. If Google says the app is blocked or the redirect address is wrong, ask your workspace administrator to check the Google setup.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {demo ? <div className="operations-actions"><button className="btn btn-primary" onClick={askSignIn}>Sign in to connect Gmail</button></div>
        : connection?.available && connection.label ? <><Mailbox key={connection.label} api={api} /><div className="operations-actions"><button className="btn btn-outline" disabled={busy} onClick={() => confirm ? run(async () => { setConnection(await api('gmail/disconnect', post())); setConfirm(false); }) : setConfirm(true)}>{confirm ? 'Confirm disconnect' : 'Disconnect Gmail'}</button>{confirm && <button className="text-button" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>}</div></>
        : error ? <div className="operations-actions"><button className="btn btn-outline" onClick={retry}>Check Gmail again</button></div>
        : connection?.available ? <div className="operations-block"><h3>Connect your mailbox</h3><p>Choose a Gmail or Google Workspace account on the Google screen and allow the CRM to read and send email. Google brings you back here to your Inbox and Compose. You can connect one mailbox to your workspace.</p><div className="operations-actions"><a className="btn btn-primary" href="/api/gmail/start">Connect Gmail</a></div></div>
        : connection ? <div className="operations-block"><h3>Gmail setup isn’t active on this version of the CRM</h3><p>If your administrator just saved the Google settings, open the newly deployed site and check again. You don’t need to enter your Gmail password in the CRM.</p><div className="operations-actions"><button className="btn btn-outline" onClick={retry}>Check setup again</button></div></div>
        : <p role="status">Checking Gmail connection…</p>}
    </div>
  </section>;
}

export function MessagesPage({ data, getContact, demo, askSignIn, api }) {
  const [contactId, setContactId] = useState('');
  const contacts = data.contacts.filter((contact) => campaignPhone(contact.phone));
  const recipient = campaignPhone(getContact(contactId)?.phone);
  return <><Heading title="Messages" detail="Use your Gmail inbox, schedule campaigns, or open a text on your device." /><GmailPanel {...{ demo, askSignIn, api }} /><Campaigns {...{ contacts, demo, askSignIn, api }} /><section className="panel operations-panel"><div className="panel-head"><div><h2>One-off texts</h2><p>Send from your phone using its own messaging app.</p></div></div><div className="operations-body">
    {demo ? <div><button className="btn btn-outline" onClick={askSignIn}>Sign in to text a contact</button></div> : contacts.length ? <div className="operations-toolbar"><Field label="Recipient"><select value={contactId} onChange={(event) => setContactId(event.target.value)}><option value="">Choose a contact</option>{contacts.map((contact) => <option value={contact.id} key={contact.id}>{companyName(contact)} · {contact.phone}</option>)}</select></Field>{recipient && <a className="btn btn-primary" href={`sms:${recipient}`}>Open text on this device</a>}</div> : <p>Add a contact with a phone number to open a text.</p>}
    <p>Opening a text does not send it or track replies in the CRM.</p></div></section></>;
}
