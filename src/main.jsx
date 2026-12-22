import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AUTH_EVENTS, getUser, handleAuthCallback, logout, onAuthChange } from '@netlify/identity';
import { ArrowRight, BriefcaseBusiness, Building2, Calculator, CalendarDays, Check, ChevronRight, CircleDollarSign, FileSignature, FileSpreadsheet, FileText, FlaskConical, Footprints, LayoutDashboard, ListTodo, LockKeyhole, LogIn, LogOut, Mail, Menu, Palette, Settings2, Shield, ShoppingCart, Sparkles, UsersRound, Wallet, X } from 'lucide-react';
import Dashboard, { Avatar, Empty } from './dashboard';
import { ActivityPage, ClientInventoryPage, ClientsPage, ContactProfile, ContactsPage, OrdersPage, PipelinePage, SettingsPage, TasksPage } from './records';
import { AuthDialog, CopyClientMonthsDialog, InventoryDialog, Modal, RecordDialog, SubscriptionDialog } from './dialogs';
import { BrandingForm, logoSrc } from './branding';
import { createDemo } from './demo';
import { BusinessPage, MessagesPage } from './operations.jsx';
import { companyName } from './model';
import Landing from './landing';
import { refreshRememberedSession, rememberSession } from './session';
import { BuildingsPage, CalendarPage } from './buildings';
import { SpreadsheetPage } from './spreadsheet';
import { ReportsPage } from './reports';
import { BiddingPage } from './bidding';
import { ClientProposalPage, ProposalsPage } from './proposals';
import { TeamPage, jsonRequest } from './team';
import { allowed, resourceSections } from './workspace-model';
import './styles.css';
import './workspace-features.css';

const links = [
  ['dashboard', 'Dashboard', LayoutDashboard], ['contacts', 'Contacts', UsersRound, 'contacts'], ['pipeline', 'Bid pipeline', CircleDollarSign, 'bids'], ['bidding', 'Bidding', Calculator, 'bids'], ['proposals', 'Proposals', FileSignature, 'bids'],
  ['clients', 'Current clients', BriefcaseBusiness, 'clients'], ['buildings', 'Client buildings', Building2, 'buildings'], ['calendar', 'Work calendar', CalendarDays, 'buildings'], ['reports', 'Building reports', FileText, 'buildings'],
  ['business', 'Business finances', Wallet], ['messages', 'Messages', Mail], ['orders', 'Orders', ShoppingCart, 'inventory'], ['tasks', 'Follow-ups', ListTodo, 'tasks'], ['activity', 'Activity log', Footprints, 'activities'],
];
const manage = [['import', 'Spreadsheet import', FileSpreadsheet, 'imports'], ['team', 'Team & access', Shield], ['settings', 'Settings', Settings2]];

const currentRoute = () => window.location.hash.startsWith('#/') ? window.location.hash.slice(2) || 'dashboard' : new URLSearchParams(window.location.search).has('oauth_state_id') ? 'business' : '';

async function requestApi(path, options) {
  let response = await fetch(`/api/${path}`, options);
  if (response.status === 401 && !options?.signal?.aborted && await refreshRememberedSession()) {
    response = await fetch(`/api/${path}`, options);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    const error = new Error(body?.error || 'Could not reach your workspace. Please try again.');
    error.status = response.status;
    throw error;
  }
  return body;
}

function App() {
  const [route, setRoute] = useState(currentRoute);
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState(null);
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspace, setWorkspace] = useState(null);
  const [selection, setSelection] = useState(null);
  const [choices, setChoices] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState('');
  const [bidScenarios, setBidScenarios] = useState([]);
  const [proposalSeed, setProposalSeed] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const sample = useMemo(() => createDemo(), []);
  const userId = user?.id;
  const demo = !userId;
  const selectedWorkspace = selection && selection.userId === userId ? selection.id : '';
  const workspaceKey = `${userId || ''}/${selectedWorkspace}`;
  const api = useCallback((path, options) => {
    const headers = new Headers(options?.headers);
    if (selectedWorkspace) headers.set('X-CRM-Workspace', selectedWorkspace);
    return requestApi(path, { ...options, headers });
  }, [selectedWorkspace]);
  const data = demo ? sample : workspace?.owner === workspaceKey ? workspace.data : null;
  const [section, recordId, subpage] = (route || 'dashboard').split('/');
  const hasPendingReadReceipts = !demo && (section === 'tasks' || (section === 'contacts' && recordId)) && Boolean(data?.tasks.some((task) => (section === 'tasks' || task.contactId === recordId) && !task.readConfirmedAt && Date.parse(task.readReceiptExpiresAt) > +now));
  const currentLabel = [...links, ...manage].find(([path]) => path === section)?.[1] || 'Dashboard';
  const refreshWorkspace = () => setReload((attempt) => attempt + 1);
  const visible = (path, permission) => ['settings', 'business', 'messages'].includes(path) ? demo || !!data?.access?.moderator
    : !permission || ((demo || data) && allowed(data?.access, permission, path === 'import'));
  const sectionPermission = [...links, ...manage].find(([path]) => path === section)?.[3];
  const routeAllowed = section === 'clients' && subpage === 'buildings' ? allowed(data?.access, 'buildings')
    : section === 'clients' && subpage === 'inventory' ? allowed(data?.access, 'inventory') : visible(section, sectionPermission);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    const onRoute = () => {
      setRoute(currentRoute()); setMenu(false);
      if (currentRoute() || !window.location.hash) window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onRoute);
    return () => { window.clearInterval(timer); window.removeEventListener('hashchange', onRoute); };
  }, []);

  useEffect(() => {
    let mounted = true;
    const stop = onAuthChange((event, nextUser) => {
      if (event === AUTH_EVENTS.RECOVERY) return;
      if (nextUser && (event === AUTH_EVENTS.LOGIN || event === AUTH_EVENTS.TOKEN_REFRESH)) rememberSession();
      setUser(nextUser ?? null);
    });
    async function initAuth() {
      try {
        const result = await handleAuthCallback();
        if (!mounted) return;
        if (result?.type === 'recovery') setModal({ kind: 'auth', mode: 'reset' });
        else if (result?.type === 'invite') setModal({ kind: 'auth', mode: 'invite', token: result.token });
        else {
          if (!result?.user) await refreshRememberedSession();
          const session = result?.user ?? await getUser();
          if (mounted) {
            if (session) rememberSession();
            setUser(session);
          }
        }
      } catch {
        if (mounted) setModal({ kind: 'auth', error: 'This sign-in link could not be used. Request a new link or sign in.' });
      } finally {
        if (mounted) setAuthReady(true);
      }
    }
    initAuth();
    return () => { mounted = false; stop(); };
  }, []);

  useEffect(() => {
    if (!authReady || userId || route) return;
    const anchor = window.location.hash.slice(1);
    if (['features', 'pricing', 'content'].includes(anchor)) document.getElementById(anchor)?.scrollIntoView();
  }, [authReady, userId, route]);

  useEffect(() => {
    if (!authReady) return;
    if (!userId) { setWorkspace(null); setLoadError(null); setChoices([]); return; }
    const controller = new AbortController();
    setLoadError(null);
    api('workspace', { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setWorkspace({ owner: workspaceKey, data: result });
    }).catch((error) => { if (!controller.signal.aborted) { setWorkspace(null); setLoadError(error); } });
    requestApi('workspaces', { signal: controller.signal }).then((result) => { if (!controller.signal.aborted) setChoices(result); }).catch(() => {});
    return () => controller.abort();
  }, [api, authReady, userId, workspaceKey, reload]);

  useEffect(() => {
    if (!selectedWorkspace) return undefined;
    const refresh = () => setReload((attempt) => attempt + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [selectedWorkspace]);

  useEffect(() => {
    if (!hasPendingReadReceipts) return undefined;
    const controller = new AbortController();
    let checking = false;
    async function refreshReadReceipts() {
      if (checking || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        const reads = await api('task-read-status', { signal: controller.signal });
        if (controller.signal.aborted || !reads.length) return;
        const confirmed = new Map(reads.map(({ id, readConfirmedAt }) => [id, readConfirmedAt]));
        setWorkspace((previous) => {
          if (previous?.owner !== workspaceKey || !previous.data.tasks.some((task) => !task.readConfirmedAt && confirmed.has(task.id))) return previous;
          return { ...previous, data: { ...previous.data, tasks: previous.data.tasks.map((task) => !task.readConfirmedAt && confirmed.has(task.id) ? { ...task, readConfirmedAt: confirmed.get(task.id) } : task) } };
        });
      } catch {} finally { checking = false; }
    }
    refreshReadReceipts();
    const timer = window.setInterval(refreshReadReceipts, 30000);
    document.addEventListener('visibilitychange', refreshReadReceipts);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshReadReceipts);
    };
  }, [api, hasPendingReadReceipts, workspaceKey, section, recordId]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function navigate(path) { window.location.hash = `#/${path}`; }
  function askSignIn() { setModal({ kind: 'auth', mode: 'login' }); }
  function switchWorkspace(id) {
    setModal(null); setLoadError(null); setSelection(id ? { userId, id } : null); navigate('team');
  }
  async function joinWorkspace(id) {
    const result = await requestApi(`workspaces/${id}/join`, jsonRequest('POST'));
    switchWorkspace(result.owner);
    refreshWorkspace();
    setNotice('Invitation accepted. You’re in the shared workspace.');
  }
  function canEditRecord(kind) {
    return allowed(data?.access, resourceSections[kind] || (kind === 'copyClientMonths' ? 'clients' : kind), true);
  }
  function open(kind, record, { confirmDelete = false } = {}) {
    if (demo) return askSignIn();
    if (!canEditRecord(kind)) return setNotice('You have view access only for this section.');
    if (!data.access.moderator && confirmDelete && ['contacts', 'clients'].includes(kind)) return setNotice('Only the workspace moderator can delete this record.');
    setModal({ kind, record, confirmDelete });
  }
  const getContact = (id) => data?.contacts.find((contact) => contact.id === id) ?? data?.profileNames?.find((contact) => contact.id === id);
  const displayData = selectedWorkspace && data ? { ...data, contacts: data.contacts.map((row) => ({ ...row, workspace: selectedWorkspace })) } : data;

  async function save(kind, payload, id, method = id ? 'PATCH' : 'POST') {
    const body = kind === 'contacts' ? { ...payload, stageLabels: data.stages } : payload;
    const result = await api(id ? `${kind}/${id}` : kind, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const contact = kind === 'activities' && payload.newContact ? result.contact : null;
    const saved = contact ? result.activity : result;
    setWorkspace((previous) => {
      if (!previous || previous.owner !== workspaceKey) return previous;
      const current = previous.data[kind] ?? [];
      const records = kind === 'stages' ? saved.labels : kind === 'dashboardPreferences' ? saved
        : method === 'DELETE' ? current.filter((row) => row.id !== saved.id)
        : current.some((row) => row.id === saved.id) ? current.map((row) => row.id === saved.id ? saved : row) : [saved, ...current];
      const data = { ...previous.data, [kind]: records };
      if (kind === 'locationExpenses' && method === 'DELETE') data.pendingInventoryOrders = (data.pendingInventoryOrders ?? []).filter((order) => order.id !== saved.id);
      if (kind === 'contacts' && !saved.person) data.contacts = records.map((row) => row.businessId === saved.id ? { ...row, company: saved.company } : row);
      if (contact && !data.contacts.some((row) => row.id === contact.id)) data.contacts = [contact, ...data.contacts];
      if (kind === 'stages' && saved.contactStages.length) {
        const remapped = new Map(saved.contactStages.map(({ id, stage }) => [id, stage]));
        data.contacts = data.contacts.map((row) => remapped.has(row.id) ? { ...row, stage: remapped.get(row.id) } : row);
      }
      return { ...previous, data };
    });
    if (kind === 'clients') refreshWorkspace();
    return saved;
  }

  function updateData(change) {
    setWorkspace((previous) => previous?.owner !== workspaceKey ? previous : { ...previous, data: change(previous.data) });
  }

  async function updateOrder(payload, itemId) {
    const { item, order, expense } = await api(itemId ? `inventoryOrders/${itemId}` : 'inventoryOrders', jsonRequest(itemId ? 'PATCH' : 'POST', payload));
    setWorkspace((previous) => {
      if (previous?.owner !== workspaceKey) return previous;
      const pendingInventoryOrders = (previous.data.pendingInventoryOrders ?? []).filter((current) => current.id !== payload.orderId);
      if (order) pendingInventoryOrders.push(order);
      const data = { ...previous.data, pendingInventoryOrders, inventoryItems: previous.data.inventoryItems.map((current) => current.id === item.id ? item : current) };
      if (expense) data.locationExpenses = [expense, ...(data.locationExpenses ?? []).filter((current) => current.id !== expense.id)];
      return { ...previous, data };
    });
    setNotice(itemId ? 'Order received. Inventory updated.' : 'Order recorded. The cost was added to the linked location’s expenses.');
  }

  async function remove(kind, id) {
    await api(`${kind}/${id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' } });
    setWorkspace((previous) => {
      if (previous?.owner !== workspaceKey) return previous;
      const data = { ...previous.data, [kind]: (previous.data[kind] || []).filter((row) => row.id !== id) };
      if (kind === 'contacts') {
        data.contacts = data.contacts.map((row) => row.businessId === id ? { ...row, businessId: null } : row);
        data.activities = data.activities.filter((row) => row.contactId !== id);
        data.tasks = data.tasks.filter((row) => row.contactId !== id);
        data.proposals = (data.proposals ?? []).map((row) => row.contactId === id ? { ...row, contactId: null } : row);
      }
      if (kind === 'clients') {
        data.clientMonths = data.clientMonths.filter((row) => row.clientId !== id);
        data.locationExpenses = (data.locationExpenses ?? []).filter((row) => row.clientId !== id);
        data.supplies = (data.supplies ?? []).filter((row) => row.clientId !== id);
        data.inventoryItems = (data.inventoryItems || []).filter((row) => row.clientId !== id);
      }
      if (kind === 'clients' || kind === 'inventoryItems') {
        const remaining = new Set(data.inventoryItems.map((item) => item.id));
        data.pendingInventoryOrders = (data.pendingInventoryOrders ?? []).filter((order) => remaining.has(order.inventoryItemId));
      }
      return { ...previous, data };
    });
    if (recordId === id && ((kind === 'contacts' && section === 'contacts') || (kind === 'clients' && section === 'clients'))) navigate(section);
    if (kind === 'clients') refreshWorkspace();
    setNotice('Record deleted.');
  }

  async function updatePhoto(id, file) {
    if (demo) return askSignIn();
    const saved = await api(`contact-photo/${id}`, file ? { method: 'PUT', headers: { 'Content-Type': file.type }, body: file } : { method: 'DELETE' });
    setWorkspace((previous) => previous?.owner !== workspaceKey ? previous : {
      ...previous, data: { ...previous.data, contacts: previous.data.contacts.map((row) => row.id === id ? { ...row, photo: saved.photo } : row) },
    });
    setNotice(file ? 'Profile photo saved.' : 'Profile photo removed.');
  }

  async function toggleTask(task) {
    if (demo) return askSignIn();
    try { await save('tasks', { completed: !task.completedAt }, task.id); }
    catch (error) { setNotice(error.message); }
  }

  async function sendContactEmail(contact, draft) {
    const result = await api('gmail/send', jsonRequest('POST', { ...draft, contactId: contact.id, to: contact.email }));
    if (result.task) {
      const task = result.task;
      setWorkspace((previous) => previous?.owner !== workspaceKey || previous.data.tasks.some((row) => row.id === task.id) ? previous : {
        ...previous, data: { ...previous.data, tasks: [task, ...previous.data.tasks] },
      });
      setNotice('Email sent and logged as a completed task.');
    }
    return result;
  }

  async function updateStage(contact, stage) {
    if (demo) return askSignIn();
    try { await save('contacts', { stage }, contact.id); setNotice('Relationship stage updated.'); }
    catch (error) { setNotice(error.message); }
  }

  async function signOut() {
    try { await refreshRememberedSession(); await logout(); }
    catch { setNotice('The sign-out request could not reach Netlify Identity.'); }
    finally { setUser(null); setSelection(null); setModal(null); setBidScenarios([]); setProposalSeed(null); window.location.hash = ''; }
  }

  const context = { data: displayData, now, demo, getContact, navigate, open, toggleTask, save, askSignIn, canEdit: canEditRecord };
  const profile = section === 'contacts' && recordId && displayData?.contacts.find(({ id }) => id === recordId);
  const inventoryClient = modal?.kind === 'inventoryItems' && [...(data?.clients ?? []), ...(data?.clientSummaries ?? [])].find(({ id }) => id === modal.record.clientId);
  const brandingAllowed = Boolean(data) && visible('proposals', 'bids');
  const brandLogo = !demo && data?.proposalSettings?.logoId ? logoSrc(data.proposalSettings.logoId, selectedWorkspace) : null;
  const openBranding = () => setModal({ kind: 'branding' });
  const brandingButton = brandingAllowed && <button type="button" className="header-brand-button" onClick={openBranding} title="Logo & branding for your proposals">
    {brandLogo ? <img src={brandLogo} alt="" /> : <Palette size={15} aria-hidden="true" />}<span>{brandLogo ? 'Branding' : 'Add your logo'}</span></button>;
  const authButton = demo ? <button className="header-sign" onClick={askSignIn}><LogIn size={16} /> <span>Sign in</span></button> : <button className="header-sign" onClick={signOut}><LogOut size={16} /> <span>Sign out</span></button>;
  const authDialog = modal?.kind === 'auth' && <AuthDialog key={modal.mode || 'login'} modal={modal} close={() => setModal(null)} setUser={(next) => { rememberSession(); setUser(next); refreshWorkspace(); navigate(route || 'dashboard'); }} setMode={(mode) => setModal({ kind: 'auth', mode })} />;
  const activeWorkspace = choices.find(({ owner }) => owner === selectedWorkspace)?.label;
  const sidebarLink = ([path, label, Icon]) => <a href={`#/${path}`} key={path} className={section === path ? 'nav-current' : ''} aria-current={section === path ? 'page' : undefined}><Icon size={19} strokeWidth={1.8} />{label}{section === path && <span className="nav-marker" />}</a>;
  const featureProps = { ...context, api, selectedWorkspace, refreshWorkspace, notice: setNotice };
  const toast = notice && <div className="toast" role="status">{notice}<button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={16} /></button></div>;

  if (section === 'view-proposal') return <ClientProposalPage key={recordId} token={recordId} />;
  if (!authReady) return <div className="market-loader" role="status"><img src="/axi.svg" width="36" height="36" alt="" /> Opening Axi Clean CRM…</div>;
  if (demo && !route) return <><Landing onSignIn={askSignIn} onSignUp={() => setModal({ kind: 'auth', mode: 'signup' })} />{authDialog}{toast}</>;

  const subscription = data?.subscription;
  const isLocked = !demo && (data?.locked || subscription?.isExpired);

  return <div className="shell">
    {!demo && subscription?.isTrial && !subscription?.isExpired && (
      <div className="trial-active-bar">
        <div className="trial-bar-left">
          <Sparkles size={14} />
          <span>
            <strong>7-Day Free Trial:</strong> {subscription.daysRemaining} {subscription.daysRemaining === 1 ? 'day' : 'days'} remaining • Full access active • Locks after 7 days unless subscribed
          </span>
        </div>
        <button className="trial-bar-btn" onClick={() => setModal({ kind: 'subscription' })}>
          Subscribe for $39/mo
        </button>
      </div>
    )}
    <header className="topbar"><a href="#/dashboard" className="brand" aria-label="Axi Clean dashboard"><img src="/axi.svg" alt="" width="36" height="36" /><strong>Axi<span> Clean</span></strong><span className="brand-tag">CRM</span></a><div className="top-breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{currentLabel}</strong></div><div className="top-actions">{demo && <span className="demo-badge"><FlaskConical size={14} /> Demo workspace</span>}{!demo && subscription?.isTrial && !subscription?.isExpired && <button className="sub-status-pill trial" style={{ cursor: 'pointer', border: 0 }} onClick={() => setModal({ kind: 'subscription' })}>⚡ Trial ({subscription.daysRemaining}d)</button>}{!demo && subscription?.isActive && <span className="sub-status-pill active">✓ Pro Plan</span>}{brandingButton}{authButton}<button className="menu-toggle icon-button" aria-label={menu ? 'Close navigation' : 'Open navigation'} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={22} /> : <Menu size={22} />}</button></div></header>
    <aside className={`sidebar ${menu ? 'sidebar-open' : ''}`}><nav aria-label="Workspace navigation"><div className="nav-heading">WORKSPACE</div>{links.filter(([path, , , permission]) => visible(path, permission)).map(sidebarLink)}<div className="nav-heading nav-heading-secondary">MANAGE</div>{manage.filter(([path, , , permission]) => visible(path, permission)).map(sidebarLink)}</nav>
      <div className="sidebar-bottom">{demo && <div className="demo-card"><FlaskConical size={17} /><strong>You're in demo mode</strong><p>Explore sample data or create your own private workspace.</p><button className="text-button" onClick={() => setModal({ kind: 'auth', mode: 'signup' })}>Create workspace <ArrowRight size={15} /></button></div>}<div className="sidebar-account"><Avatar name={user?.name || user?.email || 'Axi Clean'} /><div><strong>{activeWorkspace || user?.name || user?.email || 'Axi Clean'}</strong><small>{demo ? 'Sales workspace' : selectedWorkspace ? 'Shared workspace' : 'Private workspace'}</small></div></div></div>
    </aside>
    {menu && <button className="menu-scrim" aria-label="Close navigation" onClick={() => setMenu(false)} />}
    <main className="main" id="main-content">
      {isLocked ? (
        <section className="panel workspace-trial-paywall">
          <div className="paywall-card">
            <div className="paywall-icon"><LockKeyhole size={32} /></div>
            <span className="paywall-kicker">7-DAY FREE TRIAL ENDED</span>
            <h2>Your free trial has expired.</h2>
            <p>
              Your 7-day free trial has come to an end. To regain full access to your contacts, pipeline, client buildings, and business operations, subscribe for <strong>$39/month</strong>.
            </p>
            <div className="paywall-features">
              <div><Check size={16} /> All your saved records, buildings, and research are safely preserved</div>
              <div><Check size={16} /> Instant full workspace access unlocked upon subscription</div>
              <div><Check size={16} /> Cancel or pause your subscription anytime with 1 click</div>
            </div>
            <div className="paywall-actions">
              <button className="btn btn-primary btn-large" onClick={() => setModal({ kind: 'subscription' })}>
                Subscribe for $39 / month <ArrowRight size={16} />
              </button>
              <button className="btn btn-outline" onClick={() => { setSelection(null); window.location.hash = ''; }}>
                Explore Live Demo Workspace
              </button>
            </div>
          </div>
        </section>
      ) : !data ? loadError ? <section className="panel workspace-error"><Empty title="Your workspace didn’t load" detail={loadError.message} /><button className="btn btn-primary" onClick={loadError.status === 401 ? askSignIn : loadError.status === 403 && selectedWorkspace ? () => switchWorkspace('') : refreshWorkspace}>{loadError.status === 401 ? 'Sign in again' : loadError.status === 403 && selectedWorkspace ? 'Open my workspace' : 'Try again'}</button></section> : <div className="skeleton" aria-label="Loading workspace" aria-busy="true"><i /><i /><div><i /><i /><i /><i /></div><i /></div>
        : demo && (['team', 'import', 'buildings', 'calendar', 'reports'].includes(section) || subpage === 'buildings') ? <section className="panel workspace-error"><Empty title={currentLabel} detail="Sign in to use this feature in your private workspace or accept a team invitation." /><button className="btn btn-primary" onClick={askSignIn}>Sign in</button><button className="btn btn-outline" onClick={() => setModal({ kind: 'auth', mode: 'signup' })}>Create account</button></section>
        : !routeAllowed ? <section className="panel workspace-error"><Empty title="This section isn’t shared with you" detail="Your moderator controls access to this part of the workspace." /><a className="btn btn-outline" href="#/team">Team & access</a></section>
        : section === 'team' ? <TeamPage key={workspaceKey} {...featureProps} {...{ choices, switchWorkspace, joinWorkspace }} />
        : section === 'import' ? <SpreadsheetPage key={workspaceKey} {...featureProps} />
        : section === 'calendar' ? <CalendarPage key={workspaceKey} {...featureProps} initialDay={recordId} />
        : section === 'reports' ? <ReportsPage key={`${workspaceKey}/${recordId || 'all'}`} {...featureProps} initialClient={recordId} />
        : section === 'buildings' || (section === 'clients' && subpage === 'buildings') ? <BuildingsPage key={`${workspaceKey}/${recordId || 'all'}`} {...featureProps} clientId={recordId} />
        : section === 'contacts' ? !recordId || recordId === 'priority' ? <ContactsPage {...context} priorityOnly={recordId === 'priority'} /> : profile ? <ContactProfile key={`${workspaceKey}/${profile.id}`} {...context} contact={profile} updateStage={updateStage} updatePhoto={updatePhoto} api={api} sendContactEmail={sendContactEmail} /> : <section className="panel workspace-error"><Empty title="Contact not found" detail="This profile is not in the current workspace." /><button className="btn btn-outline" onClick={() => navigate('contacts')}>Back to contacts</button></section>
        : section === 'pipeline' ? <PipelinePage {...context} />
        : section === 'proposals' ? <ProposalsPage key={workspaceKey} {...featureProps} updateData={updateData} openBranding={openBranding} recordId={recordId} seed={proposalSeed} clearSeed={() => setProposalSeed(null)} />
        : section === 'bidding' ? <BiddingPage {...context} scenarios={bidScenarios} setScenarios={setBidScenarios} startProposal={(seed) => { setProposalSeed(seed); navigate('proposals/new'); }} />
        : section === 'clients' ? subpage === 'inventory' ? <ClientInventoryPage key={recordId} {...context} client={[...data.clients, ...(data.clientSummaries ?? [])].find(({ id }) => id === recordId)} /> : <ClientsPage key={workspaceKey} {...context} focusLocations={recordId === 'locations'} />
        : section === 'orders' ? <OrdersPage key={workspaceKey} {...context} updateOrder={updateOrder} />
        : section === 'business' ? <BusinessPage key={workspaceKey} {...context} save={save} api={api} askSignIn={askSignIn} reloadWorkspace={refreshWorkspace} />
        : section === 'messages' ? <MessagesPage key={workspaceKey} {...context} api={api} askSignIn={askSignIn} />
        : section === 'tasks' ? <TasksPage {...context} />
        : section === 'activity' ? <ActivityPage {...context} initialDay={recordId} key={recordId || 'all'} />
        : section === 'settings' ? <SettingsPage key={workspaceKey} {...context} save={save} askSignIn={askSignIn} api={api} openSubscription={() => setModal({ kind: 'subscription' })} reloadWorkspace={refreshWorkspace} />
        : selectedWorkspace ? <section className="panel feature-panel"><h1>Shared workspace</h1><p>Open a section your moderator has shared with you.</p><div className="feature-actions">{links.filter(([path, , , permission]) => path !== 'dashboard' && visible(path, permission)).map(([path, label, Icon]) => <a key={path} className="btn btn-outline" href={`#/${path}`}><Icon size={17} />{label}</a>)}<a className="btn btn-outline" href="#/team">Team & access</a></div></section>
        : <Dashboard key={userId || 'demo'} {...context} />}
    </main>
    {toast}
    {authDialog}
    {modal?.kind === 'subscription' && <SubscriptionDialog key="subscription" close={() => setModal(null)} api={api} currentSubscription={subscription} onSubscribed={(sub) => { setWorkspace((prev) => prev ? { ...prev, data: { ...prev.data, subscription: sub, locked: false } } : prev); refreshWorkspace(); setNotice('Subscription activated! Welcome to Axi Clean CRM Pro.'); }} />}
    {modal?.kind === 'copyClientMonths' && data && <CopyClientMonthsDialog month={modal.record.month} data={data} getContact={getContact} save={save} close={() => setModal(null)} onSaved={setNotice} />}
    {inventoryClient && <InventoryDialog item={modal.record} client={inventoryClient} clientName={companyName(getContact(inventoryClient.contactId))} confirmDelete={modal.confirmDelete} close={() => setModal(null)} remove={(id) => remove('inventoryItems', id)} save={async (...args) => { await save(...args); setNotice('Inventory item saved.'); }} />}
    {modal?.kind === 'branding' && data && <Modal title="Logo & branding" detail="Your logo, colors, and company details appear on every proposal, client link, and PDF." close={() => setModal(null)}>
      <div className="dialog-body brand-dialog-body"><BrandingForm settings={data.proposalSettings} api={api} demo={demo} askSignIn={askSignIn} canEdit={demo || canEditRecord('proposals')} selectedWorkspace={selectedWorkspace} showHeading={false}
        onSaved={(saved) => updateData((current) => ({ ...current, proposalSettings: saved }))} /></div></Modal>}
    {modal && !['auth', 'copyClientMonths', 'inventoryItems', 'branding'].includes(modal.kind) && data && <RecordDialog key={modal.kind} modal={modal} data={{ ...data, contacts: data.contacts.length ? data.contacts : (data.profileNames ?? []) }} now={now} close={() => setModal(null)} open={open} remove={remove} save={async (...args) => { await save(...args); setNotice('Record saved.'); }} />}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
