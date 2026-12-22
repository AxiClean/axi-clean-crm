import React, { useEffect, useId, useState } from 'react';
import { ArrowRight, Calculator, ClipboardCopy, Download, FileDown, FileSignature, Info, Mail, Plus, Save, Trash2 } from 'lucide-react';
import { PageHeading } from './records';
import { Empty } from './dashboard';
import { bidSummary, calculateBid, defaultBidInputs, frequencyLabel, marginTargets, marginTone, scenariosCsv, wholeDollars } from './bid-calculator';
import { maxMoneyCents } from './model';
import { proposalSeedFromBid, visitsLabel } from './proposal-model';
import './bidding.css';

const maxScenarios = 20;

function Tip({ text }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <>
    <button type="button" className="calc-tip" aria-label="More information" aria-expanded={open} aria-controls={id} title={text} onClick={() => setOpen(!open)}><Info size={13} /></button>
    {open && <small className="calc-tip-text" id={id}>{text}</small>}
  </>;
}

function CalcField({ id, label, tip, hint, prefix, suffix, children }) {
  return <div className="calc-field">
    <div className="calc-label-row"><label htmlFor={id}>{label}</label>{tip && <Tip text={tip} />}</div>
    <div className={`calc-input${prefix ? ' has-prefix' : ''}${suffix ? ' has-suffix' : ''}`}>{prefix && <span aria-hidden="true">{prefix}</span>}{children}{suffix && <span aria-hidden="true">{suffix}</span>}</div>
    {hint && <small className="calc-hint">{hint}</small>}
  </div>;
}

export function BiddingPage({ open, scenarios, setScenarios, startProposal, canEdit, demo }) {
  const [inputs, setInputs] = useState(defaultBidInputs);
  const [label, setLabel] = useState('');
  const [message, setMessage] = useState('');
  const result = calculateBid(inputs);
  const set = (key) => (event) => setInputs({ ...inputs, [key]: event.target.value });

  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(() => setMessage(''), 2500);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    const done = () => document.body.classList.remove('printing-bid');
    window.addEventListener('afterprint', done);
    return () => { window.removeEventListener('afterprint', done); done(); };
  }, []);

  async function copySummary() {
    try { await navigator.clipboard.writeText(bidSummary(result, label.trim())); setMessage('Summary copied to clipboard.'); }
    catch { setMessage('Your browser blocked clipboard access. Try Email Quote instead.'); }
  }

  function emailQuote() {
    const subject = encodeURIComponent(label.trim() ? `Bid Summary: ${label.trim()}` : 'Bid Summary');
    window.location.href = `mailto:?subject=${subject}&body=${encodeURIComponent(bidSummary(result, label.trim()))}`;
  }

  function downloadPdf() {
    document.body.classList.add('printing-bid');
    window.print();
  }

  function addToCompare() {
    const row = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: label.trim() || `Scenario ${new Date().toLocaleString()}`,
      frequency: frequencyLabel(result) + (result.biweekly ? '' : ` · ${result.cleaningsPerWeek}×/wk`),
      rate: result.rate, margin: result.margin, profit: result.expectedProfit, hours: result.monthlyHours,
      labor: result.totalLabor, overhead: result.overhead, recommended: result.recommended,
    };
    setScenarios([row, ...scenarios].slice(0, maxScenarios));
    setMessage('Added to Compare.');
  }

  function exportCsv() {
    if (!scenarios.length) return setMessage('No scenarios to export.');
    const url = URL.createObjectURL(new Blob([scenariosCsv(scenarios)], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'bid-compare.csv';
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
  }

  function saveToPipeline() {
    const cents = (value) => Math.min(Math.max(Math.round(value * 100), 0), maxMoneyCents);
    open('bids', { title: label.trim() || `Cleaning bid · ${frequencyLabel(result)}`, amount: cents(result.recommended), estimatedProfit: cents(result.expectedProfit), billingPeriod: 'monthly' });
  }

  return <div className="bidding-page">
    <PageHeading title="Commercial Cleaning Bid Calculator" detail="Fast, accurate, and profit-focused commercial bids." />
    <div className="bidding-grid">
      <section className="panel calc-setup" aria-labelledby="bid-setup-title">
        <div className="panel-head"><div><h2 id="bid-setup-title">Bid Setup</h2><p>Every figure updates as you type.</p></div></div>
        <div className="calc-fields">
          <CalcField id="calc-label" label="Scenario label (optional)" hint="Used in the summary, Compare table and when saving to the pipeline.">
            <input id="calc-label" value={label} maxLength={120} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. Riverside Plaza · 5 nights" />
          </CalcField>
          <CalcField id="calc-frequency" label="Service frequency" tip="Choose how often you service this account." hint="Weekly uses cleanings per week. Biweekly is 2.165 cleanings per month.">
            <select id="calc-frequency" value={inputs.frequency} onChange={set('frequency')}><option value="weekly">Weekly (1–7 times per week)</option><option value="biweekly">Biweekly (every other week)</option></select>
          </CalcField>
          {!result.biweekly && <CalcField id="calc-frequency-count" label="# of Cleanings per week" tip="How many days a week do they want you to come?" hint="1 to 7">
            <input id="calc-frequency-count" type="number" min="1" max="7" step="1" inputMode="numeric" value={inputs.cleaningsPerWeek} onChange={set('cleaningsPerWeek')} />
          </CalcField>}
          <div className="calc-columns">
            <CalcField id="calc-crew" label="Crew size (cleaners on site)" tip="How many cleaners are on site per visit. This affects total man-hours.">
              <input id="calc-crew" type="number" min="1" step="1" inputMode="numeric" value={inputs.crew} onChange={set('crew')} />
            </CalcField>
            <CalcField id="calc-hours" label="Hours per cleaner per visit" tip="Hours per cleaner per visit. Example: 2 cleaners for 2 hours each = 4 man-hours.">
              <input id="calc-hours" type="number" min="0" step="0.25" inputMode="decimal" value={inputs.hoursPerCleaner} onChange={set('hoursPerCleaner')} />
            </CalcField>
          </div>
          <CalcField id="calc-man-hours" label="Total man hours per clean" tip="Calculated as Crew size × Hours per cleaner per visit." hint="Auto-calculated from crew and hours">
            <input id="calc-man-hours" value={result.manHours.toFixed(2)} readOnly />
          </CalcField>
          <div className="calc-columns">
            <CalcField id="calc-rate" label="Max hourly rate" tip="Tip: set max hourly based on your local market. Many use start rate + $3." prefix="$">
              <input id="calc-rate" type="number" min="0" step="0.5" inputMode="decimal" value={inputs.rate} onChange={set('rate')} />
            </CalcField>
            <CalcField id="calc-tax" label="Payroll Tax (%)" tip="Default 20%. Enter as a percent, not a decimal." suffix="%">
              <input id="calc-tax" type="number" min="0" max="100" step="1" inputMode="decimal" value={inputs.payrollTax} onChange={set('payrollTax')} />
            </CalcField>
          </div>
          <CalcField id="calc-overhead" label="Overhead expenses per month" hint="Supplies, admin, software, equipment etc." prefix="$">
            <input id="calc-overhead" type="number" min="0" step="10" inputMode="decimal" value={inputs.overhead} onChange={set('overhead')} />
          </CalcField>
          <CalcField id="calc-margin" label="Target profit" tip="Choose the target profit margin you want this bid to achieve." hint="Range 20% to 60%">
            <div className="calc-range"><input id="calc-margin" type="range" min="20" max="60" step="5" value={inputs.margin} aria-valuetext={`${result.margin}%`} onChange={(event) => setInputs({ ...inputs, margin: Number(event.target.value) })} /><output htmlFor="calc-margin">{result.margin}%</output></div>
          </CalcField>
        </div>
      </section>

      <div className="calc-results">
        <section className={`panel calc-summary ${marginTone(result.margin)}`} aria-labelledby="bid-result-title">
          <div className="calc-summary-main"><span id="bid-result-title">Recommended Bid</span><strong aria-live="polite">{wholeDollars(result.recommended)}</strong><small>per month</small></div>
          <dl className="calc-summary-stats">
            <div><dt>Expected Profit</dt><dd>{wholeDollars(result.expectedProfit)}</dd></div>
            <div><dt>Margin</dt><dd>{result.margin}%</dd></div>
            <div><dt title="Includes payroll taxes based on Payroll Tax (%) input.">Total Labor</dt><dd>{wholeDollars(result.totalLabor)}<small>Incl. payroll tax · {result.monthlyHours.toFixed(2)} hrs per month</small></dd></div>
            <div><dt>Overhead</dt><dd>{wholeDollars(result.overhead)}</dd></div>
          </dl>
        </section>

        {(demo || canEdit('proposals')) && <section className="panel calc-proposal" aria-labelledby="bid-proposal-title">
          <span className="calc-proposal-icon" aria-hidden="true"><FileSignature size={20} /></span>
          <div><h2 id="bid-proposal-title">Do you want to create a proposal from this bid?</h2>
            <p>Your crew, hours, labor rate, payroll tax, overhead, margin and visit schedule ({visitsLabel(result.biweekly ? 0 : Math.round(result.cleaningsPerWeek)).toLowerCase()}) carry over. Then walk the property, add photos for each area and send it to the client.</p></div>
          <button type="button" className="btn btn-primary" onClick={() => startProposal(proposalSeedFromBid(result, inputs, label))}>Create proposal <ArrowRight size={15} /></button>
        </section>}

        <section className="panel" aria-labelledby="bid-margins-title">
          <div className="panel-head"><div><h2 id="bid-margins-title">Bid Recommendations by Margin</h2><p>Reference bid prices at common margin targets. Click a tile to set your target margin.</p></div></div>
          <div className="calc-tiles">{result.references.map(({ target, price }) => <button type="button" key={target} className={`calc-tile ${marginTone(target)}${result.margin === target ? ' active' : ''}`} aria-pressed={result.margin === target} onClick={() => setInputs({ ...inputs, margin: target })}><span>Bid at {target}% Margin</span><strong>{wholeDollars(price)}</strong></button>)}</div>
        </section>

        <section className="panel calc-actions-panel" aria-labelledby="bid-actions-title">
          <div className="panel-head"><div><h2 id="bid-actions-title">Actions</h2><p>Share this scenario, compare options, or add it to your pipeline.</p></div></div>
          <div className="calc-actions">
            <button type="button" className="btn btn-primary" onClick={saveToPipeline}><Save size={15} /> Save to bid pipeline</button>
            <button type="button" className="btn btn-outline" title="Copy a plain text summary of this scenario." onClick={copySummary}><ClipboardCopy size={15} /> Copy Summary</button>
            <button type="button" className="btn btn-outline" title="Open your email client with a summary prefilled." onClick={emailQuote}><Mail size={15} /> Email Quote</button>
            <button type="button" className="btn btn-outline" title="Print or save the current view as PDF." onClick={downloadPdf}><FileDown size={15} /> Download PDF</button>
            <button type="button" className="btn btn-outline" title="Save the current scenario into the Compare table below." onClick={addToCompare}><Plus size={15} /> Add to Compare</button>
            <button type="button" className="btn btn-outline" title="Remove all scenarios from the Compare table." disabled={!scenarios.length} onClick={() => setScenarios([])}><Trash2 size={15} /> Clear Compare</button>
            <button type="button" className="btn btn-outline" title="Export the Compare table to a CSV." onClick={exportCsv}><Download size={15} /> Export CSV</button>
          </div>
          <p className="calc-notice" role="status">{message}</p>
        </section>
      </div>
    </div>

    <section className="panel calc-compare" aria-labelledby="bid-compare-title">
      <div className="panel-head"><div><h2 id="bid-compare-title">Compare Scenarios</h2><p>Scenarios stay available while you use the workspace and clear when you sign out or reload. Export CSV to keep a copy.</p></div></div>
      {!scenarios.length ? <Empty icon={Calculator} title="No scenarios yet" detail="Use Add to Compare to capture a scenario, then tweak your rate or margin and add again." />
        : <div className="table-scroll"><table><thead><tr><th>Label</th><th>Frequency</th><th>Rate</th><th>Target Margin</th><th>Profit</th><th>Hours/Mo</th><th>Labor</th><th>Overhead</th><th>Recommended</th><th><span className="sr-only">Remove</span></th></tr></thead>
          <tbody>{scenarios.map((row) => <tr key={row.id} className={`calc-compare-row ${marginTone(row.margin)}`}>
            <td>{row.label}</td><td>{row.frequency}</td><td>{wholeDollars(row.rate)}</td><td>{row.margin}%</td><td>{wholeDollars(row.profit)}</td><td>{row.hours.toFixed(2)}</td><td>{wholeDollars(row.labor)}</td><td>{wholeDollars(row.overhead)}</td><td><strong>{wholeDollars(row.recommended)}</strong></td>
            <td><button type="button" className="icon-button" aria-label={`Remove ${row.label}`} onClick={() => setScenarios(scenarios.filter(({ id }) => id !== row.id))}><Trash2 size={14} /></button></td>
          </tr>)}</tbody></table></div>}
    </section>
  </div>;
}
