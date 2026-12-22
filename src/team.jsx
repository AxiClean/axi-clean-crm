import React, { useEffect, useState } from 'react';
import { Building2, Check, Copy, Shield, UserPlus } from 'lucide-react';
import { Empty } from './dashboard';
import { PageHeading } from './records';
import { companyName } from './model';
import { permissionSections } from './workspace-model';

const options = { view: 'View', edit: 'Edit', '': 'No access' };
const presets = {
  office: { contacts: 'edit', activities: 'edit', bids: 'edit', tasks: 'edit', clients: 'edit', inventory: 'edit', buildings: 'edit', imports: 'edit' },
  crew: { buildings: 'edit' },
  viewer: { buildings: 'view' },
};

export const jsonRequest = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

function MemberForm({ member, buildings, describeBuilding, onClose, onSave }) {
  const [permissions, setPermissions] = useState(member?.permissions ?? {});
  const [selected, setSelected] = useState(member?.buildingIds ?? []);
  const [limited, setLimited] = useState(member ? member.buildingIds !== null : true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true);
    const email = new FormData(event.currentTarget).get('email');
    try { await onSave({ email, permissions, buildingIds: limited ? selected : null }); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <form className="panel feature-form" onSubmit={submit}>
    <div className="feature-title"><Shield size={21} /><div><h2>{member ? `Access for ${member.email}` : 'Invite a teammate'}</h2><p>Each person signs in with their own verified email and password.</p></div></div>
    {!member && <label>Email address<input name="email" type="email" required maxLength={254} autoComplete="off" /></label>}
    <label>Permission preset<select defaultValue="" onChange={({ target }) => { if (presets[target.value]) { setPermissions(presets[target.value]); setLimited(target.value !== 'office'); } }}><option value="">Set permissions individually</option><option value="office">Office staff</option><option value="crew">Cleaning crew</option><option value="viewer">Building viewer</option></select></label>
    <div className="permission-grid">{Object.entries(permissionSections).map(([key, label]) => <label key={key}>{label}<select value={permissions[key] ?? ''} onChange={({ target }) => setPermissions((old) => Object.fromEntries(Object.entries({ ...old, [key]: target.value }).filter(([, value]) => value)))}>{['', 'view', 'edit'].map((level) => <option key={level} value={level}>{options[level]}</option>)}</select></label>)}</div>
    {permissions.buildings && <fieldset className="building-permissions"><legend>Building access</legend><label><input type="checkbox" checked={limited} onChange={({ target }) => setLimited(target.checked)} /> Limit access to selected buildings</label>{limited && <div className="building-permission-list">{buildings.length ? buildings.map((row) => <label key={row.id}><input type="checkbox" checked={selected.includes(row.id)} onChange={({ target }) => setSelected((old) => target.checked ? [...old, row.id] : old.filter((id) => id !== row.id))} />{describeBuilding(row)}</label>) : <p>No buildings yet. With this restriction on, nothing is shared until a building is selected.</p>}</div>}</fieldset>}
    {error && <p className="feature-message feature-error" role="alert">{error}</p>}
    <div className="feature-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : member ? 'Save permissions' : 'Create invitation'}</button><button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button></div>
  </form>;
}

export function TeamPage({ data, api, choices, selectedWorkspace, switchWorkspace, joinWorkspace, getContact, notice }) {
  const [members, setMembers] = useState(null);
  const [form, setForm] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');
  const [confirm, setConfirm] = useState('');
  const moderator = data.access.moderator;
  useEffect(() => {
    if (!moderator) return undefined;
    const controller = new AbortController();
    api('team', { signal: controller.signal }).then(setMembers).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [api, moderator, refresh]);
  const describeBuilding = (building) => `${building.name} · ${companyName(getContact(data.clients.find(({ id }) => id === building.clientId)?.contactId))}`;
  async function action(id, work) {
    setWorking(id); setError('');
    try { await work(); } catch (failure) { setError(failure.message); }
    finally { setWorking(''); }
  }
  async function copyInstructions() {
    await navigator.clipboard.writeText(`${window.location.origin}/#/team`);
    notice('Workspace link copied. Share it with the invited email address.');
  }
  return <><PageHeading title="Team & access" detail="Switch between workspaces or manage who can see and edit yours." />
    {error && <p className="feature-message feature-error" role="alert">{error}</p>}
    <section className="panel feature-panel"><div className="feature-title"><Building2 size={21} /><div><h2>Your workspaces</h2><p>Only invitations for your signed-in email appear here.</p></div></div>
      <ul className="feature-list"><li><div><strong>My workspace</strong><small>You’re the moderator</small></div>{!selectedWorkspace ? <span className="feature-pill">Current</span> : <button className="btn btn-outline btn-small" onClick={() => switchWorkspace('')}>Open</button>}</li>
        {choices.map((workspace) => <li key={workspace.id}><div><strong>{workspace.label}</strong><small>{workspace.joined ? 'Shared workspace' : 'Invitation pending'}</small></div>{selectedWorkspace === workspace.owner ? <span className="feature-pill">Current</span> : <button className="btn btn-outline btn-small" disabled={working === workspace.id} onClick={() => action(workspace.id, () => workspace.joined ? switchWorkspace(workspace.owner) : joinWorkspace(workspace.id))}>{workspace.joined ? 'Open' : 'Accept invitation'}</button>}</li>)}</ul>
    </section>
    {moderator && <><section className="panel feature-panel"><div className="feature-title"><Shield size={21} /><div><h2>Workspace members</h2><p>Set view or edit permissions by section and restrict checklists to specific buildings.</p></div></div><div className="feature-actions"><button className="btn btn-primary" onClick={() => setForm({})}><UserPlus size={16} /> Invite teammate</button><button className="btn btn-outline" onClick={() => action('copy', copyInstructions)}><Copy size={16} /> Copy sign-in link</button></div>
      <p className="feature-hint">After creating an invitation, share this link. The teammate signs up or signs in with that email and accepts the invitation here. The CRM doesn’t send an invitation email.</p>
      {members === null ? <p role="status">Loading team…</p> : !members.length ? <Empty title="No teammates yet" detail="Invite someone to share this workspace without sharing your password." /> : <ul className="feature-list">{members.map((member) => <li key={member.id}><div><strong>{member.email}</strong><small>{member.joined ? 'Active' : 'Awaiting acceptance'} · {Object.keys(member.permissions).length} sections shared</small></div><div className="feature-actions"><button className="btn btn-outline btn-small" onClick={() => setForm(member)}>Permissions</button>{confirm === member.id ? <><button className="btn btn-outline btn-small" disabled={working === member.id} onClick={() => action(member.id, async () => { await api(`team/${member.id}`, jsonRequest('DELETE')); setConfirm(''); setRefresh((count) => count + 1); notice('Workspace access removed.'); })}>Confirm removal</button><button className="btn btn-outline btn-small" onClick={() => setConfirm('')}>Cancel</button></> : <button className="text-button feature-danger" onClick={() => setConfirm(member.id)}>Remove</button>}</div></li>)}</ul>}
    </section>{form && <MemberForm key={form.id ?? 'new'} member={form.id ? form : null} buildings={data.buildings} describeBuilding={describeBuilding} onClose={() => setForm(null)} onSave={async (changes) => {
      await api(form.id ? `team/${form.id}` : 'team', jsonRequest(form.id ? 'PATCH' : 'POST', changes));
      notice(form.id ? 'Permissions saved.' : 'Invitation created. Share the sign-in link with your teammate.'); setForm(null); setRefresh((count) => count + 1);
    }} />}</>}
  </>;
}
