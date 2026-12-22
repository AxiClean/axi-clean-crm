import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, CalendarRange, ChevronLeft, ChevronRight, ClipboardCheck, Download, FileText, Image as ImageIcon, UsersRound } from 'lucide-react';
import { Empty } from './dashboard';
import { ChecklistLocation } from './checklist-location';
import { ChecklistNote } from './checklist-note';
import { companyName, dateKey, shiftDate } from './model';
import { PageHeading } from './records';
import { evidenceTime, evidenceUrl, occurrenceKey, reportDay, statusLabels, summarizeReport } from './report-model';
import { allowed } from './workspace-model';
import './reports.css';

const pageSize = 10;
const number = (value) => value.toLocaleString('en-US');
const dateRange = (days) => ({ from: dateKey(shiftDate(new Date(), 1 - days)), to: dateKey() });

function ReportFilters({ options, buildings, filters, setFilters, run, busy }) {
  const matching = buildings.filter((building) => !filters.client || building.clientId === filters.client);
  const active = filters.buildings ?? matching.map(({ id }) => id);
  return <form className="panel report-filters" onSubmit={(event) => { event.preventDefault(); run(); }}>
    <div className="feature-title"><CalendarRange size={21} /><div><h2>Report scope</h2><p>Filter by scheduled service date, not by the day a photo was uploaded.</p></div></div>
    <div className="feature-actions report-presets" aria-label="Date range presets">{[[1, 'Today'], [30, 'Last 30 days'], [365, 'Last 365 days']].map(([days, label]) => <button key={days} className="btn btn-outline btn-small" type="button" onClick={() => setFilters({ ...filters, ...dateRange(days) })}>{label}</button>)}</div>
    <div className="report-filter-grid"><label>Start date<input type="date" required value={filters.from} onChange={({ target }) => setFilters({ ...filters, from: target.value })} /></label>
      <label>End date<input type="date" required min={filters.from || undefined} value={filters.to} onChange={({ target }) => setFilters({ ...filters, to: target.value })} /></label>
      <label>Client<select value={filters.client} onChange={({ target }) => setFilters({ ...filters, client: target.value, buildings: null })}><option value="">All accessible clients</option>{options.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</select></label></div>
    <div className="report-filter-end"><details className="building-filter"><summary><Building2 size={16} /> {filters.buildings ? `${active.length} of ${matching.length} buildings selected` : `All ${matching.length} matching buildings`}</summary>
      <div className="feature-actions"><button type="button" className="text-button" onClick={() => setFilters({ ...filters, buildings: null })}>Select all</button><button type="button" className="text-button" onClick={() => setFilters({ ...filters, buildings: [] })}>Clear selection</button></div>
      <div className="report-building-options">{matching.map((building) => <label key={building.id}><input type="checkbox" checked={active.includes(building.id)} onChange={({ target }) => {
        const next = target.checked ? [...active, building.id] : active.filter((id) => id !== building.id);
        setFilters({ ...filters, buildings: next.length === matching.length ? null : next });
      }} /> <span>{building.name}{!filters.client && <small>{options.find(({ id }) => id === building.clientId)?.label}</small>}</span></label>)}</div>
    </details><button type="submit" className="btn btn-primary" disabled={busy || active.length === 0}>{busy ? 'Loading…' : 'Run report'}</button></div>
  </form>;
}

function ReportMetrics({ model }) {
  const { summary } = model;
  return <section className="panel report-metrics" aria-label="Report totals">
    <div className="report-metrics-main"><ClipboardCheck size={23} aria-hidden="true" /><div><span>Checklist occurrences</span><strong>{number(summary.occurrences)}</strong><small>{number(summary.items)} scheduled items across {number(model.buildings.length)} buildings</small></div></div>
    <dl><div><dt>Items with photos</dt><dd>{number(summary.documented)}</dd></div><div><dt>Note only</dt><dd>{number(summary.noted)}</dd></div><div><dt>No evidence logged</dt><dd>{number(summary.missing)}</dd></div>{summary.upcoming > 0 && <div><dt>Upcoming items</dt><dd>{number(summary.upcoming)}</dd></div>}</dl>
  </section>;
}

function ReportHandoff({ client, exportPdf, buildingCount, progress, downloading, reference, error, logo, onLogo, dirty }) {
  return <aside className="panel report-handoff"><div className="report-handoff-brand"><img src="/axi.svg" alt="" width="36" height="36" /><span>CLIENT HANDOFF</span></div><h2>Share a service report</h2>
    <p>{dirty ? 'Run the report to apply your new filters before downloading.' : client ? `Download a branded PDF for ${client} with ${buildingCount === 1 ? 'the building name' : `${buildingCount} building names`}, work notes, and timestamped photos.` : 'Choose one client and run the report to enable a PDF. This keeps other clients’ building details out of the file.'}</p>
    {!!client && <details className="report-logo"><summary>Use a different logo</summary><label>Logo for this PDF<input type="file" accept="image/png,image/jpeg,image/webp" disabled={downloading} onChange={({ target }) => onLogo(target.files?.[0] ?? null)} /></label><small>{logo ? logo.name : 'Uses the Axi Clean logo by default.'}</small></details>}
    {reference && <small className="report-source-range">{reference}</small>}
    <button className="btn btn-primary" type="button" disabled={!client || !buildingCount || downloading || dirty} onClick={exportPdf}><Download size={17} /> {downloading ? 'Preparing PDF…' : 'Download PDF'}</button>
    {progress && <small role="status">{progress}</small>}{error && <p className="feature-message feature-error" role="alert">{error}</p>}
  </aside>;
}

function StaffActivity({ staff, onFilter, filter }) {
  return <section className="panel feature-panel report-staff"><div className="feature-title"><UsersRound size={21} /><div><h2>Staff activity</h2><p>Photo uploads and latest work notes from staff in the selected range. This is a record of activity, not hours worked.</p></div></div>
    {!staff.length ? <p className="feature-hint">No staff photos or notes were recorded for this report.</p> : <div className="table-scroll"><table><thead><tr><th scope="col">Teammate</th><th scope="col">Buildings</th><th scope="col">Items</th><th scope="col">Photos</th><th scope="col">Notes</th><th scope="col">Last recorded</th><th scope="col">Activity</th></tr></thead>
      <tbody>{staff.map((entry) => <tr key={entry.person}><th scope="row">{entry.person}</th><td>{entry.buildings.size}</td><td>{entry.items.size}</td><td>{entry.photos}</td><td>{entry.notes}</td><td>{evidenceTime(entry.last)}</td><td><button type="button" aria-pressed={filter === entry.person} className="btn btn-outline btn-small" onClick={() => onFilter(filter === entry.person ? '' : entry.person)}>{filter === entry.person ? 'Clear filter' : 'Show activity'}</button></td></tr>)}</tbody></table></div>}
  </section>;
}

function ServiceHistory({ model, workspace, api, editable, onSaved, staff, page, setPage, clearStaff }) {
  const filter = (item) => !staff || item.note?.updatedBy === staff || item.photos.some(({ uploadedBy }) => uploadedBy === staff);
  const history = staff ? model.history.filter(({ items }) => items.some(filter)) : model.history;
  const pages = Math.ceil(history.length / pageSize);
  const currentPage = Math.max(0, Math.min(page, pages - 1));
  return <section className="panel feature-panel service-history" id="service-history"><div className="feature-title"><FileText size={21} /><div><h2>Checklist history</h2><p>{staff ? `Showing items with a photo or note from ${staff}. This view filter does not change the client PDF.` : 'Review work by service date and building. Notes are included in the client PDF.'}</p></div></div>
    {staff && <button type="button" className="btn btn-outline btn-small" onClick={clearStaff}>Show all staff</button>}
    {!history.length ? <Empty title="No work to show in this range" detail="Try a different date range or building selection." /> : history.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(({ due, schedule, building, items }) => <article key={`${schedule.id}/${due}`} className="day-checklist report-occurrence">
      <div className="day-checklist-head"><div><span>{reportDay(due)} · {building.name}</span><h3>{schedule.title}</h3></div><span className="feature-pill">{items.filter(({ photos }) => photos.length).length} / {items.length} with photos</span></div>
      <ol>{items.filter(filter).map((item) => <li key={item.key} className="checklist-item report-item"><div className="checklist-item-head"><span className="checklist-icon">{item.index + 1}</span><strong>{item.label}</strong><span className={`report-status ${item.status}`}>{statusLabels[item.status]}</span></div>
        <ChecklistNote {...{ api, editable }} note={item.note} checklist={schedule.id} date={due} index={item.index} item={item.label} onSaved={(note) => onSaved(item.key, note)} />
        {!!item.photos.length && <div className="evidence-list">{item.photos.map((photo, index) => <figure key={photo.id}><a href={evidenceUrl(photo.id, workspace)} target="_blank" rel="noreferrer"><img src={evidenceUrl(photo.id, workspace)} alt={`View evidence ${index + 1} for ${item.label}`} loading="lazy" /></a><figcaption><time dateTime={photo.uploadedAt}>{evidenceTime(photo.uploadedAt)}</time><small>{photo.uploadedBy}</small><ChecklistLocation location={photo.location} /></figcaption></figure>)}</div>}
      </li>)}</ol>
    </article>)}
    {pages > 1 && <div className="feature-actions report-paging"><button className="btn btn-outline btn-small" type="button" aria-label="Previous page" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={17} /></button><span>Page {currentPage + 1} of {pages} · {number(history.length)} checklists</span><button className="btn btn-outline btn-small" type="button" aria-label="Next page" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={17} /></button></div>}
  </section>;
}

export function ReportsPage({ data, api, getContact, selectedWorkspace, initialClient }) {
  const clients = [...data.clients, ...data.clientSummaries];
  const options = [...new Set(data.buildings.map(({ clientId }) => clientId))].map((id) => ({ id, label: companyName(getContact(clients.find((client) => client.id === id)?.contactId)) }))
    .sort((first, second) => first.label.localeCompare(second.label));
  const [filters, setFilters] = useState(() => ({ ...dateRange(30), client: options.some(({ id }) => initialClient === id) ? initialClient : '', buildings: null }));
  const [applied, setApplied] = useState(() => filters);
  const [period, setPeriod] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [logo, setLogo] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState('');
  const [page, setPage] = useState(0);
  const [staff, setStaff] = useState('');
  const exportController = useRef(null);
  const today = dateKey();
  const model = useMemo(() => period ? summarizeReport(period, today) : null, [period, today]);
  const dirty = JSON.stringify(filters) !== JSON.stringify(applied);
  const client = options.find(({ id }) => period?.client === id)?.label;
  const reference = period && (period.from === period.to ? reportDay(period.from) : `${reportDay(period.from)} – ${reportDay(period.to)}`);
  useEffect(() => () => exportController.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ from: applied.from, to: applied.to });
    if (applied.client) params.set('client', applied.client);
    for (const id of applied.buildings ?? []) params.append('building', id);
    setLoading(true); setError(''); setPeriod(null);
    api(`building-report?${params}`, { signal: controller.signal }).then((rows) => {
      if (!controller.signal.aborted) setPeriod({ ...rows, client: applied.client });
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, applied]);

  function run() {
    if (!filters.from || !filters.to || filters.from > filters.to || filters.buildings?.length === 0) return;
    setStaff(''); setPage(0); setExportError(''); setProgress(''); setApplied({ ...filters });
  }

  function onLogo(file) {
    setExportError('');
    if (file && (file.size > 5 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))) {
      setLogo(null); setExportError('Choose a PNG, JPEG, or WebP logo under 5 MB.'); return;
    }
    setLogo(file);
  }

  async function exportPdf() {
    if (!client || !model || downloading || dirty) return;
    const controller = new AbortController();
    exportController.current = controller;
    setDownloading(true); setExportError(''); setProgress('Preparing report…');
    try {
      const { downloadReport } = await import('./report-pdf');
      await downloadReport({ model, client, from: period.from, to: period.to, logoFile: logo, workspace: selectedWorkspace, signal: controller.signal,
        onProgress: (done, total) => setProgress(done < total ? `Loading ${number(done)} of ${number(total)} photos…` : 'Formatting PDF…'),
      });
      if (!controller.signal.aborted) setProgress('PDF downloaded.');
    } catch (failure) {
      if (!controller.signal.aborted) { setExportError(failure.message || 'The PDF couldn’t be created. Try again.'); setProgress(''); }
      controller.abort();
    } finally {
      exportController.current = null; setDownloading(false);
    }
  }

  function updateNote(key, note) {
    setPeriod((previous) => {
      if (!previous) return previous;
      const notes = previous.notes.filter((entry) => occurrenceKey(entry) !== key);
      if (note) notes.push(note);
      return { ...previous, notes };
    });
  }
  const onFilter = (value) => { setStaff(value); setPage(0); };
  return <div className="operations-report"><PageHeading title="Building operations reports" detail="Review nightly work, see who recorded it, and share the evidence with your clients." />
    <div className="report-top-grid"><ReportFilters {...{ options, filters, setFilters, run }} buildings={data.buildings} busy={loading || downloading} />
      <ReportHandoff {...{ client, exportPdf, progress, downloading, reference, logo, onLogo, dirty }} buildingCount={model?.buildings.length ?? 0} error={exportError} />
    </div>
    {error && <p className="feature-message feature-error" role="alert">{error} <button type="button" className="text-button" onClick={run}>Try again</button></p>}
    {loading && <section className="panel report-loading" role="status" aria-busy="true"><ImageIcon size={21} aria-hidden="true" /> Loading building work and evidence…</section>}
    {!loading && model && <><ReportMetrics model={model} />
      <section className="panel feature-panel report-building-summary"><div className="feature-title"><Building2 size={21} /><div><h2>Building breakdown</h2><p>{reference} · A missing photo or note is a documentation gap, not proof that work wasn’t done.</p></div></div>
        {!model.buildings.length ? <p className="feature-hint">No accessible buildings match these filters.</p> : <div className="table-scroll"><table><thead><tr><th scope="col">Building</th><th scope="col">Checklists</th><th scope="col">Items with photos</th><th scope="col">Note only</th><th scope="col">No evidence</th><th scope="col">Upcoming</th></tr></thead>
          <tbody>{model.buildings.map((building) => <tr key={building.id}><th scope="row">{building.name}<small>{options.find(({ id }) => id === building.clientId)?.label}</small></th><td>{number(building.occurrences)}</td><td>{number(building.documented)}</td><td>{number(building.noted)}</td><td>{number(building.missing)}</td><td>{number(building.upcoming)}</td></tr>)}</tbody></table></div>}
      </section>
      <StaffActivity staff={model.staff} filter={staff} onFilter={onFilter} />
      <ServiceHistory {...{ model, api, staff, page, setPage }} workspace={selectedWorkspace} editable={allowed(data.access, 'buildings', true)} onSaved={updateNote} clearStaff={() => onFilter('')} />
    </>}
  </div>;
}
