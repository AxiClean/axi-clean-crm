import React, { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { PageHeading } from './records';
import { headerAliases, importTypes, normalizeHeader, parseCsv } from './import-model';
import { allowed } from './workspace-model';
import { jsonRequest } from './team';

const plain = (name) => name.replace(/\*$/, '');
const displayCell = (value, field) => value instanceof Date
  ? field === 'occurredAt' ? value.toISOString() : value.toISOString().slice(0, 10)
  : value ?? '';
const hints = {
  contacts: 'Import business profiles first if you want to link contacts to them. Use a business name in the Business column.',
  businesses: 'Include one business per row.',
  clients: 'Import contacts or businesses first. Separate building names with semicolons.',
  buildings: 'Use the name of an existing client account. Enter one building per row.',
  activities: 'Use YYYY-MM-DD or an ISO date and time with a timezone. A contact is required except for drop-ins.',
  tasks: 'Use YYYY-MM-DD for the due date. Use Yes or No to mark a task completed.',
  bids: 'Enter dollar amounts, not cents. Use Monthly or Annual for billing and YYYY-MM-DD for won dates.',
  inventory: 'Use an existing client and building. Stock quantities must be whole numbers.',
  monthly: 'Use YYYY-MM, one row per building per month, and dollar amounts. Existing months aren’t overwritten.',
};

function usable(access, kind) {
  if (!allowed(access, importTypes[kind].section, true)) return false;
  if (kind === 'buildings' && access.buildingIds !== null) return false;
  if (['buildings', 'inventory', 'monthly'].includes(kind)) return allowed(access, 'clients');
  if (['activities', 'tasks', 'clients', 'bids'].includes(kind)) return allowed(access, 'contacts');
  return true;
}

export function SpreadsheetPage({ data, api, refreshWorkspace }) {
  const targets = Object.keys(importTypes).filter((kind) => usable(data.access, kind));
  const [target, setTarget] = useState(targets[0] || '');
  const [sheets, setSheets] = useState([]);
  const [sheet, setSheet] = useState(0);
  const [mapping, setMapping] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const fileInput = useRef();
  const definition = importTypes[target];
  const [headers = [], ...records] = sheets[sheet]?.data ?? [];
  const present = records.map((cells, index) => ({ cells, sourceRow: index + 2 })).filter(({ cells }) => cells.some((value) => String(value ?? '').trim()));

  useEffect(() => {
    const columns = sheets[sheet]?.data?.[0] ?? [];
    const next = {};
    const used = new Set();
    for (const field of definition?.fields ?? []) {
      const name = plain(field);
      const candidates = [name, ...(headerAliases[name] || [])].map(normalizeHeader);
      const found = columns.findIndex((header, index) => !used.has(index) && candidates.includes(normalizeHeader(header)));
      if (found !== -1) { next[name] = String(found); used.add(found); }
    }
    setMapping(next);
  }, [definition, sheets, sheet]);

  async function loadFile(file) {
    setResult(null); setError(''); setSheets([]); setSheet(0);
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Choose a file under 5 MB, or split it into smaller files.');
      if (/\.xlsx$/i.test(file.name)) {
        const { default: readWorkbook } = await import('read-excel-file/browser');
        setSheets(await readWorkbook(file));
      } else if (/\.csv$/i.test(file.name)) setSheets([{ sheet: file.name, data: parseCsv(await file.text()) }]);
      else throw new Error('Choose an Excel .xlsx workbook or a .csv export from Google Sheets.');
    } catch (failure) { setError(failure.message || 'This spreadsheet couldn’t be opened.'); if (fileInput.current) fileInput.current.value = ''; }
    finally { setBusy(false); }
  }

  function template() {
    const url = URL.createObjectURL(new Blob([`${definition.fields.map(plain).join(',')}\r\n`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `axi-${target}-template.csv`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function submit(event) {
    event.preventDefault(); setError(''); setResult(null); setBusy(true);
    try {
      if (!present.length || present.length > 250) throw new Error('Import between 1 and 250 rows per sheet.');
      const selected = Object.entries(mapping).filter(([, column]) => column !== '');
      if (new Set(selected.map(([, column]) => column)).size !== selected.length) throw new Error('Map each source column to only one CRM field.');
      if (definition.fields.some((field) => field.endsWith('*') && !selected.some(([name]) => name === plain(field)))) throw new Error('Map every required CRM field before importing.');
      const rows = present.map(({ cells, sourceRow }) => ({ ...Object.fromEntries(selected.map(([field, column]) => [field, displayCell(cells[Number(column)], field)])), sourceRow }));
      setResult(await api('import', jsonRequest('POST', { target, rows })));
      refreshWorkspace();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <><PageHeading title="Spreadsheet import" detail="Bring existing CRM records in from Excel workbooks or Google Sheets exports." />
    {!targets.length ? <section className="panel feature-panel">You need edit permission for a record type before you can import it.</section> : <form className="panel feature-form" onSubmit={submit}>
      <div className="feature-title"><FileSpreadsheet size={22} /><div><h2>Choose a destination and upload</h2><p>Import one record type and one worksheet at a time. Google Sheets: use File → Download → Microsoft Excel or CSV.</p></div></div>
      <div className="feature-fields"><label>Import into<select value={target} onChange={({ target }) => { setTarget(target.value); setResult(null); setError(''); }}>{targets.map((kind) => <option key={kind} value={kind}>{importTypes[kind].label}</option>)}</select></label><label>Spreadsheet<input ref={fileInput} type="file" accept=".xlsx,.csv" disabled={busy} onChange={({ target }) => loadFile(target.files[0])} /></label></div>
      <p className="feature-hint">{hints[target]} Import linked records after the profiles and clients they reference.</p>
      <button type="button" className="btn btn-outline btn-small" onClick={template}><Download size={15} /> Download CSV template</button>
      {sheets.length > 1 && <label>Worksheet<select value={sheet} onChange={({ target }) => { setSheet(Number(target.value)); setResult(null); setError(''); }}>{sheets.map(({ sheet: name }, index) => <option key={name} value={index}>{name}</option>)}</select></label>}
      {!!sheets.length && !headers.length && <p className="feature-hint">This worksheet is empty.</p>}
      {!!headers.length && <><div className="feature-title mapping-heading"><div><h2>Match your columns</h2><p>{present.length} data rows. The first row is treated as headers. Required CRM fields are marked with *.</p></div></div>
        <div className="permission-grid">{definition.fields.map((field) => <label key={field}>{field.replace(/([a-z])([A-Z])/g, '$1 $2')}<select value={mapping[plain(field)] ?? ''} onChange={({ target }) => { setMapping((old) => ({ ...old, [plain(field)]: target.value })); setResult(null); }}><option value="">Not mapped</option>{headers.map((header, index) => <option value={index} key={index}>{String(header ?? '').trim() || `Column ${index + 1}`}</option>)}</select></label>)}</div>
        {!!present.length && <div className="import-preview"><table><caption>Preview of the first {Math.min(4, present.length)} rows</caption><thead><tr>{headers.slice(0, 10).map((header, index) => <th key={index} scope="col">{String(header ?? '') || `Column ${index + 1}`}</th>)}</tr></thead><tbody>{present.slice(0, 4).map(({ cells, sourceRow }) => <tr key={sourceRow}>{headers.slice(0, 10).map((_, index) => <td key={index}>{String(displayCell(cells[index])).slice(0, 120)}</td>)}</tr>)}</tbody></table></div>}
        <div className="feature-actions"><button className="btn btn-primary" disabled={busy || !!result || !present.length || present.length > 250}><Upload size={16} /> {busy ? 'Working…' : 'Import records'}</button><span className="feature-hint">250 rows maximum per import.</span></div>
      </>}
      {error && <p className="feature-message feature-error" role="alert">{error}</p>}
      {result && <p className="feature-message" role="status">Imported {result.imported} {result.imported === 1 ? 'row' : 'rows'}. Skipped {result.skipped} already present.</p>}
    </form>}
  </>;
}
