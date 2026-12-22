import React, { useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Clock,
  Compass,
  Eye,
  FileCheck,
  FileSpreadsheet,
  FileText,
  Filter,
  Footprints,
  Globe,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LockKeyhole,
  Mail,
  MapPin,
  PackageCheck,
  Phone,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';
import './landing.css';

function Brand() {
  return (
    <a className="market-brand" href="#" aria-label="Axi Clean CRM home">
      <img src="/axi.svg" width="34" height="34" alt="" />
      <strong>Axi<span> Clean</span></strong>
      <small>CRM</small>
    </a>
  );
}

// 7 Core snapshots detailing what the CRM does
const snapshots = [
  {
    id: 'stale-contacts',
    badge: 'Highlighted Feature',
    tabTitle: 'Stale Contact Radar',
    icon: Clock,
    title: 'Never let a high-value relationship go cold.',
    subtitle: 'Tracks exact days since you last spoke with a property manager or facility director. When a relationship goes quiet, it automatically alerts your dashboard with a prompt to reach out.',
    stat: '42% faster follow-ups',
    highlights: [
      'Automatic inactivity timer calculates days since last verified conversation or meeting',
      'High-priority alert banner prominently pinned to the top of your morning dashboard',
      'One-click reach out via phone, direct email, or quick drop-in log right from the alert',
      'Configurable warning threshold so you stay top-of-mind before contracts renew',
    ],
    renderPreview: () => (
      <div className="crm-mockup">
        <div className="crm-mockup-header">
          <div className="mockup-dots"><i /><i /><i /></div>
          <span className="mockup-title">DASHBOARD • RELATIONSHIP RADAR</span>
          <span className="mockup-pill mockup-pill-urgent"><Bell size={11} /> 2 Alert Notifications</span>
        </div>
        <div className="crm-mockup-body">
          {/* Dashboard Alert Banner */}
          <div className="mockup-alert-banner">
            <div className="mockup-alert-icon"><Bell size={16} /></div>
            <div className="mockup-alert-text">
              <strong>Attention Needed: 2 Key Relationships Have Gone Quiet</strong>
              <small>These contacts haven't had an interaction logged in over 14 days.</small>
            </div>
            <span className="mockup-badge-danger">Needs outreach</span>
          </div>

          {/* Stale contact cards */}
          <div className="mockup-contact-list">
            <div className="mockup-contact-card urgent">
              <div className="mockup-avatar">SJ</div>
              <div className="mockup-contact-meta">
                <div className="mockup-contact-name-row">
                  <strong>Sarah Jenkins</strong>
                  <span className="mockup-timer-pill danger"><Clock size={11} /> 18 days quiet</span>
                </div>
                <small className="mockup-contact-role">VP of Facilities • Northstar Medical Plaza (4 Buildings)</small>
                <div className="mockup-last-note">
                  <em>Last touch:</em> Coffee walkthrough on Nov 28 re: 2nd floor medical suite expansion
                </div>
              </div>
              <div className="mockup-actions-cell">
                <button type="button" className="mockup-btn-primary"><Mail size={12} /> Reach out</button>
                <button type="button" className="mockup-btn-secondary"><Phone size={12} /> Call</button>
                <button type="button" className="mockup-btn-secondary"><Footprints size={12} /> Log drop-in</button>
              </div>
            </div>

            <div className="mockup-contact-card warning">
              <div className="mockup-avatar alt">MV</div>
              <div className="mockup-contact-meta">
                <div className="mockup-contact-name-row">
                  <strong>Marcus Vance</strong>
                  <span className="mockup-timer-pill warning"><Clock size={11} /> 14 days quiet</span>
                </div>
                <small className="mockup-contact-role">Senior Property Manager • 450 Lexington Commercial Tower</small>
                <div className="mockup-last-note">
                  <em>Last touch:</em> Phone call discussing Q1 night-shift custodial RFP
                </div>
              </div>
              <div className="mockup-actions-cell">
                <button type="button" className="mockup-btn-primary"><Mail size={12} /> Reach out</button>
                <button type="button" className="mockup-btn-secondary"><Phone size={12} /> Call</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 'building-intel',
    badge: 'Automated Research',
    tabTitle: 'Commercial Building Intel',
    icon: Building2,
    title: 'Enter any building address. Instant management & staff contacts.',
    subtitle: 'Save any commercial building with a U.S. address. The CRM automatically investigates public tenant handbooks, building directories, and property sources to find the management company, property managers, and chief engineers.',
    stat: '100% automated lookup',
    highlights: [
      'Enter any street address to automatically uncover property management firms',
      'Discovers Chief Building Engineers, Facilities Managers, and On-Site Property Managers',
      'Provides published phone numbers, verified work emails, and source quotes',
      'Save found contacts directly into your CRM pipeline with a single click',
    ],
    renderPreview: () => (
      <div className="crm-mockup">
        <div className="crm-mockup-header">
          <div className="mockup-dots"><i /><i /><i /></div>
          <span className="mockup-title">BUILDING DIRECTORY • AUTO-RESEARCH</span>
          <span className="mockup-pill mockup-pill-success"><Sparkles size={11} /> Property Intel Ready</span>
        </div>
        <div className="crm-mockup-body">
          <div className="mockup-search-box">
            <Search size={14} />
            <span>1300 Main Street, Houston, TX 77002</span>
            <span className="mockup-tag">Commercial Office (550,000 sq ft)</span>
          </div>

          <div className="mockup-building-results">
            <div className="mockup-building-header">
              <div>
                <strong>One City Centre Tower</strong>
                <small>Management Company: <b>Transwestern Commercial Services</b></small>
              </div>
              <span className="mockup-source-pill"><Globe size={11} /> Verified Property Directory</span>
            </div>

            <div className="mockup-staff-grid">
              <div className="mockup-staff-card">
                <div className="mockup-staff-role">Chief Building Engineer</div>
                <div className="mockup-staff-name">David Chen</div>
                <div className="mockup-staff-detail"><Mail size={11} /> dchen@transwestern.com</div>
                <div className="mockup-staff-detail"><Phone size={11} /> (713) 270-3341 (Direct)</div>
                <div className="mockup-source-quote">"Directs mechanical, custodial contracts and plant engineering."</div>
                <button type="button" className="mockup-staff-btn"><Check size={12} /> Save to CRM Contacts</button>
              </div>

              <div className="mockup-staff-card">
                <div className="mockup-staff-role">Senior Property Manager</div>
                <div className="mockup-staff-name">Elena Rostova, CPM</div>
                <div className="mockup-staff-detail"><Mail size={11} /> erostova@transwestern.com</div>
                <div className="mockup-staff-detail"><Phone size={11} /> (713) 270-3315 (Office)</div>
                <div className="mockup-source-quote">"Oversees vendor operations, daily custodial standards, and RFPs."</div>
                <button type="button" className="mockup-staff-btn"><Check size={12} /> Save to CRM Contacts</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 'decision-makers',
    badge: 'Prospecting Engine',
    tabTitle: 'Apollo Decision Makers',
    icon: UsersRound,
    title: 'One-click decision maker discovery on any company profile.',
    subtitle: 'Looking at a target commercial account? Reveal key decision makers in Facilities, Operations, Property, and Purchasing with Apollo.io intelligence built directly into the profile.',
    stat: '1-click contact reveal',
    highlights: [
      'Filters specifically for Facilities, Operations, EHS, and Property executives',
      'Reveals verified work emails and direct mobile numbers instantly',
      'Adds discovered decision makers as linked CRM contacts with no manual data entry',
      'Connects your Apollo, ZoomInfo, or Seamless.ai account seamlessly',
    ],
    renderPreview: () => (
      <div className="crm-mockup">
        <div className="crm-mockup-header">
          <div className="mockup-dots"><i /><i /><i /></div>
          <span className="mockup-title">COMPANY PROFILE • DECISION MAKERS</span>
          <span className="mockup-pill mockup-pill-info"><ShieldCheck size={11} /> Apollo.io Connected</span>
        </div>
        <div className="crm-mockup-body">
          <div className="mockup-profile-banner">
            <div className="mockup-profile-logo">AG</div>
            <div>
              <strong>Apex Global Logistics Headquarters</strong>
              <small>3 Facilities • 185,000 Total Sq Ft • Dallas, TX</small>
            </div>
            <span className="mockup-filter-pill"><Filter size={11} /> Filter: Facilities & Operations</span>
          </div>

          <div className="mockup-lead-list">
            <div className="mockup-lead-item">
              <div className="mockup-lead-avatar">RM</div>
              <div className="mockup-lead-info">
                <strong>Robert Martinez</strong>
                <small>Vice President of Real Estate & Corporate Facilities</small>
                <div className="mockup-lead-tags">
                  <span className="tag-verified"><CheckCircle2 size={10} /> r.martinez@apexgl.com</span>
                  <span className="tag-verified"><Phone size={10} /> (214) 555-0182</span>
                </div>
              </div>
              <button type="button" className="mockup-btn-primary"><Check size={12} /> Add to Contacts</button>
            </div>

            <div className="mockup-lead-item">
              <div className="mockup-lead-avatar alt2">AC</div>
              <div className="mockup-lead-info">
                <strong>Amanda Cole</strong>
                <small>Director of Facilities & Environmental Health (EHS)</small>
                <div className="mockup-lead-tags">
                  <span className="tag-verified"><CheckCircle2 size={10} /> a.cole@apexgl.com</span>
                  <span className="tag-verified"><Phone size={10} /> (214) 555-0199</span>
                </div>
              </div>
              <button type="button" className="mockup-btn-primary"><Check size={12} /> Add to Contacts</button>
            </div>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 'bid-pipeline',
    badge: 'Profit Estimator',
    tabTitle: 'Bid Pipeline & Profit',
    icon: CircleDollarSign,
    title: 'Know your annual contract value & net profit before you bid.',
    subtitle: 'Manage cleaning proposals across stages. Axi Clean automatically calculates annual recurring contract values, square footage pricing, labor margins, and projected net profit so you only pursue profitable work.',
    stat: '34.8% avg net margin',
    highlights: [
      'Visual pipeline stages from Walkthrough and Bid Calculation to Contract Won',
      'Calculates both monthly billing and Annual Contract Value (ACV) automatically',
      'Configurable square foot pricing and labor profit margin calculations',
      'Multi-location support for commercial portfolios and multi-building bids',
    ],
    renderPreview: () => (
      <div className="crm-mockup">
        <div className="crm-mockup-header">
          <div className="mockup-dots"><i /><i /><i /></div>
          <span className="mockup-title">BID PIPELINE • PROFIT ANALYSIS</span>
          <span className="mockup-pill mockup-pill-success">$184,200 Active Pipeline</span>
        </div>
        <div className="crm-mockup-body">
          <div className="mockup-pipeline-stages">
            <span className="stage-chip">Walkthrough (2)</span>
            <span className="stage-chip">Estimating (3)</span>
            <span className="stage-chip active">Proposal Sent (2)</span>
            <span className="stage-chip won">Won This Quarter ($84k)</span>
          </div>

          <div className="mockup-bid-card-featured">
            <div className="mockup-bid-top">
              <div>
                <strong>Northwest Tech Campus (Buildings A & B)</strong>
                <small>7 Nights / Week Full Janitorial + Day Porter</small>
              </div>
              <span className="mockup-status-tag">Proposal Sent</span>
            </div>

            <div className="mockup-bid-metrics-grid">
              <div className="mockup-bid-metric">
                <span>Monthly Recurring</span>
                <strong>$12,450 / mo</strong>
              </div>
              <div className="mockup-bid-metric highlight">
                <span>Annual Contract (ACV)</span>
                <strong>$149,400 / yr</strong>
              </div>
              <div className="mockup-bid-metric profit">
                <span>Projected Net Profit</span>
                <strong>$52,800 (35.3%)</strong>
              </div>
              <div className="mockup-bid-metric">
                <span>Square Footage Rate</span>
                <strong>$0.185 / sq ft</strong>
              </div>
            </div>

            <div className="mockup-bid-breakdown">
              <span>Includes 2 Buildings: Main Tower (62,000 sq ft) & Engineering Annex (25,000 sq ft)</span>
              <button type="button" className="mockup-btn-primary">Generate PDF Proposal</button>
            </div>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 'checklists',
    badge: 'On-Site Verification',
    tabTitle: 'Geotagged Checklists',
    icon: MapPin,
    title: 'GPS-geotagged cleaning checklists with photo inspection evidence.',
    subtitle: 'See every client building in one directory. Cleaners complete digital room checklists with GPS coordinates, timestamps, work notes, and inspection photos—giving property managers indisputable proof of quality service.',
    stat: '100% GPS verified',
    highlights: [
      'Directory of all client buildings visible on one unified dashboard',
      'Device GPS automatically geotags checklist photo uploads and supervisor notes',
      'Room-by-room recurring schedules: daily, weekly, or custom frequencies',
      'Downloadable private building reports for property manager quarterly reviews',
    ],
    renderPreview: () => (
      <div className="crm-mockup">
        <div className="crm-mockup-header">
          <div className="mockup-dots"><i /><i /><i /></div>
          <span className="mockup-title">CLIENT BUILDINGS • DAILY INSPECTION CHECKLIST</span>
          <span className="mockup-pill mockup-pill-success"><MapPin size={11} /> GPS On-Site Fix</span>
        </div>
        <div className="crm-mockup-body">
          <div className="mockup-building-bar">
            <strong>Meridian Financial Centre — Building 1</strong>
            <span className="mockup-badge-gps"><CheckCircle2 size={11} /> Geotagged: 30.2672° N, 97.7431° W (Accurate within 12 ft)</span>
          </div>

          <div className="mockup-checklist-items">
            <div className="mockup-check-row done">
              <div className="mockup-check-box"><Check size={12} /></div>
              <div className="mockup-check-info">
                <strong>Executive Boardrooms & Conference Suites Sanitized</strong>
                <small>Completed 6:42 AM by Maria R. • Photo attached • GPS fix confirmed</small>
              </div>
              <span className="mockup-photo-badge">📷 Photo Verified</span>
            </div>

            <div className="mockup-check-row done">
              <div className="mockup-check-box"><Check size={12} /></div>
              <div className="mockup-check-info">
                <strong>Restrooms Deep Cleaned, Re-stocked & Fixtures Polished</strong>
                <small>Completed 7:15 AM by Carlos M. • Dispensers filled, tile sanitized</small>
              </div>
              <span className="mockup-photo-badge">📷 Photo Verified</span>
            </div>

            <div className="mockup-check-row done">
              <div className="mockup-check-box"><Check size={12} /></div>
              <div className="mockup-check-info">
                <strong>1st Floor Lobby Terrazzo High-Speed Burnished</strong>
                <small>Work note: "Burnished with diamond pad. Tenant manager signed off."</small>
              </div>
              <span className="mockup-note-badge">📝 Work Note</span>
            </div>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 'supplies-pnl',
    badge: 'Inventory & Operations',
    tabTitle: 'Supply Reorders & P&L',
    icon: ShoppingCart,
    title: 'Reorder supplies and automatically attach costs to the building.',
    subtitle: 'When supplies run low, open Orders → Shopping list and click Search Amazon next to the item. For example, the Zep Floor Cleaner button opens matching Amazon listings in a new tab, where you choose a product and check out.',
    stat: 'Zero manual expense entry',
    highlights: [
      'Monitors on-hand janitorial stock and flags items below safety thresholds',
      'Record the order date, quantity, and total paid after checking out on Amazon',
      'Automatically logs supply cost directly into the linked client location P&L',
      'Marking items received updates inventory counts without duplicate expenses',
    ],
    renderPreview: () => (
      <div className="crm-mockup">
        <div className="crm-mockup-header">
          <div className="mockup-dots"><i /><i /><i /></div>
          <span className="mockup-title">ORDERS • SHOPPING LIST</span>
          <span className="mockup-pill mockup-pill-info"><PackageCheck size={11} /> Auto-Linked</span>
        </div>
        <div className="crm-mockup-body">
          <div className="mockup-inventory-banner">
            <div>
              <strong>Zep Floor Cleaner</strong>
              <small>Low stock · One City Centre Commercial Tower</small>
            </div>
            <a className="mockup-btn-primary" href={`https://www.amazon.com/s?${new URLSearchParams({ k: 'Zep Floor Cleaner' })}`} target="_blank" rel="noopener noreferrer" aria-label="Search Amazon for Zep Floor Cleaner (opens in a new tab)"><Search size={12} /> Search Amazon <ArrowUpRight size={12} /></a>
          </div>

          <div className="mockup-order-sync-card">
            <p>Choose a matching product and check out on Amazon. Then return to the shopping list and select Record order to log the cost.</p>
            <div className="mockup-sync-header">
              <div className="mockup-sync-icon"><Sparkles size={16} /></div>
              <div>
                <strong>Automatic Building Expense Recorded</strong>
                <small>Order #8492-AMZ • Nov 2026 Monthly Operating Ledger</small>
              </div>
              <span className="mockup-badge-synced">Sync Complete</span>
            </div>
            <div className="mockup-sync-details">
              <div><span>Items:</span> 4 Gal Ecolab Neutral Cleaner + 12-Pack Microfiber Pads</div>
              <div><span>Total Amount:</span> <b>$138.40</b> (Allocated to <i>One City Centre</i> Supplies Expense)</div>
              <div><span>Building Profit:</span> Recalculated automatically ($3,420 net margin)</div>
            </div>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 'financial-pnl',
    badge: 'Financial Health',
    tabTitle: 'Ledger & Read Receipts',
    icon: Wallet,
    title: 'Location-by-location ledger with tracked proposal read receipts.',
    subtitle: 'See exact revenue, expenses, and net profit for every client account. Plus, integrated Gmail communication tracks the exact minute a property manager opens your email proposal.',
    stat: 'Live P&L tracking',
    highlights: [
      'Complete monthly financial breakdown categorized by labor, supplies, and overhead',
      'Net profit margins computed per client building location',
      'Integrated Gmail messaging with automatic email read confirmation receipts',
      'Bank transaction imports to reconcile revenue and janitorial expenses',
    ],
    renderPreview: () => (
      <div className="crm-mockup">
        <div className="crm-mockup-header">
          <div className="mockup-dots"><i /><i /><i /></div>
          <span className="mockup-title">BUSINESS FINANCES • MONTHLY OVERVIEW</span>
          <span className="mockup-pill mockup-pill-success">$48,250 Monthly Net</span>
        </div>
        <div className="crm-mockup-body">
          <div className="mockup-finance-grid">
            <div className="mockup-finance-card">
              <span>Total Revenue (Nov)</span>
              <strong>$132,600</strong>
              <small className="green">+14% vs last month</small>
            </div>
            <div className="mockup-finance-card">
              <span>Operating Expenses</span>
              <strong>$84,350</strong>
              <small>Labor $68k • Supplies $16k</small>
            </div>
            <div className="mockup-finance-card highlight">
              <span>Net Business Profit</span>
              <strong>$48,250</strong>
              <small className="green">36.4% Net Margin</small>
            </div>
          </div>

          <div className="mockup-read-receipt-bar">
            <div className="mockup-receipt-icon"><Eye size={15} /></div>
            <div className="mockup-receipt-text">
              <strong>Proposal Read Confirmation Verified</strong>
              <small>Marcus Vance (450 Lexington) opened "Custodial Agreement & Scope.pdf" today at 9:14 AM.</small>
            </div>
            <span className="mockup-badge-verified"><CheckCircle2 size={11} /> Read Confirmed</span>
          </div>
        </div>
      </div>
    ),
  },
];

export default function Landing({ onSignIn, onSignUp }) {
  const [activeTab, setActiveTab] = useState('stale-contacts');
  const activeSnapshot = snapshots.find((s) => s.id === activeTab) || snapshots[0];

  const handleStartTrial = () => {
    if (onSignUp) onSignUp();
    else if (onSignIn) onSignIn();
  };

  return (
    <div className="market">
      <a className="market-skip" href="#content">Skip to content</a>

      {/* Main Top Header */}
      <header className="market-header">
        <div className="market-wrap market-nav">
          <Brand />
          <nav aria-label="Main navigation">
            <a href="#features">Features</a>
            <a href="#snapshots">CRM Snapshots</a>
            <a href="#workflow">Workflow</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="market-nav-actions">
            <button className="market-sign" onClick={onSignIn}>Sign in</button>
            <a className="market-button market-button-ghost market-button-small" href="#/dashboard">
              View demo <ArrowUpRight size={14} />
            </a>
            <button className="market-button market-button-small market-button-trial" onClick={handleStartTrial}>
              Start 7-Day Free Trial
            </button>
          </div>
        </div>
      </header>

      <main id="content" tabIndex={-1}>
        {/* Hero Section */}
        <section className="market-hero">
          <div className="market-wrap market-hero-inner">
            <div className="market-hero-copy">
              <div className="market-eyebrow">
                <i /> BUILT FOR COMMERCIAL CLEANING & FACILITY SERVICES
              </div>
              <h1>
                Build relationships.<br />
                <em>Win bigger contracts.</em>
              </h1>
              <p>
                The only CRM engineered for commercial cleaning professionals. Track bids, auto-research property managers, verify on-site checklists with GPS, and never let high-value accounts go cold.
              </p>

              {/* Pricing Callout in Hero */}
              <div className="market-hero-price-pill">
                <strong>$39 / month</strong>
                <span>• 7-Day Free Trial • No Credit Card Required</span>
              </div>

              <div className="market-actions">
                <button className="market-button market-button-hero" onClick={handleStartTrial}>
                  Start 7-Day Free Trial <ArrowRight size={17} />
                </button>
                <a className="market-button market-button-ghost" href="#/dashboard">
                  Explore Live Demo <ArrowUpRight size={17} />
                </a>
              </div>

              <div className="market-hero-guarantees">
                <span><ShieldCheck size={14} /> Full access for 7 days</span>
                <span><LockKeyhole size={14} /> No credit card required</span>
                <span><CheckCircle2 size={14} /> Locks safely after 7 days unless subscribed</span>
              </div>
            </div>

            {/* Hero Interactive Mini-Preview */}
            <div className="market-hero-product">
              <div className="market-preview-card">
                <div className="preview-top-bar">
                  <div className="dots"><i /><i /><i /></div>
                  <span>AXI CLEAN CRM • LIVE RADAR</span>
                  <span className="live-badge"><span className="pulse" /> Active Monitoring</span>
                </div>

                <div className="preview-card-body">
                  <div className="preview-alert-box">
                    <div className="preview-alert-head">
                      <Bell size={15} />
                      <strong>Follow-Up Alert: 18 Days Quiet</strong>
                      <span className="urgent-badge">Needs Contact</span>
                    </div>
                    <p>Sarah Jenkins (VP of Facilities, Northstar Medical Plaza) hasn't had outreach since Nov 28.</p>
                    <div className="preview-alert-cta">
                      <button type="button" className="preview-action-btn"><Mail size={12} /> Send Email</button>
                      <button type="button" className="preview-action-btn"><Phone size={12} /> Call Direct</button>
                      <button type="button" className="preview-action-btn ghost"><Footprints size={12} /> Log Drop-In</button>
                    </div>
                  </div>

                  <div className="preview-stats-row">
                    <div className="preview-stat">
                      <span>Annual Bids</span>
                      <strong>$248,500</strong>
                    </div>
                    <div className="preview-stat">
                      <span>Avg Net Margin</span>
                      <strong>35.4%</strong>
                    </div>
                    <div className="preview-stat">
                      <span>GPS Inspections</span>
                      <strong>100%</strong>
                    </div>
                  </div>
                </div>

                <div className="preview-floating-tag">
                  <Sparkles size={16} />
                  <div>
                    <strong>Commercial Property Intel</strong>
                    <small>Auto-research property managers & building engineers</small>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Value Metrics Banner */}
        <div className="market-metrics-bar">
          <div className="market-wrap market-metrics-inner">
            <div className="metric-item">
              <strong>$39 / mo</strong>
              <span>Simple, transparent price</span>
            </div>
            <div className="metric-divider" />
            <div className="metric-item">
              <strong>7 Days Free</strong>
              <span>No credit card required</span>
            </div>
            <div className="metric-divider" />
            <div className="metric-item">
              <strong>1-Click</strong>
              <span>Property staff auto-lookup</span>
            </div>
            <div className="metric-divider" />
            <div className="metric-item">
              <strong>100% GPS</strong>
              <span>Geotagged cleaning proof</span>
            </div>
          </div>
        </div>

        {/* Core CRM Snapshots Showcase (The key user request!) */}
        <section className="market-snapshots-section" id="snapshots">
          <div className="market-wrap">
            <div className="market-section-head center">
              <div className="market-kicker">POWERFUL WORKSPACE CAPABILITIES</div>
              <h2>Snapshots of what Axi Clean does for you.</h2>
              <p>
                From automated property manager lookups to GPS-verified cleaning inspections, see every core task built directly into your CRM.
              </p>
            </div>

            {/* Interactive Tab Switcher */}
            <div className="snapshots-tabs-container">
              <div className="snapshots-tabs-list" role="tablist" aria-label="CRM Capabilities">
                {snapshots.map(({ id, tabTitle, icon: Icon, badge }) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={activeTab === id}
                    className={`snapshot-tab ${activeTab === id ? 'active' : ''}`}
                    onClick={() => setActiveTab(id)}
                  >
                    <Icon size={16} />
                    <span>{tabTitle}</span>
                    {badge === 'Highlighted Feature' && <span className="tab-special-badge">Must see</span>}
                  </button>
                ))}
              </div>
            </div>

            {/* Active Snapshot Viewer */}
            <div className="snapshot-display-card">
              <div className="snapshot-info-panel">
                <span className="snapshot-badge">{activeSnapshot.badge}</span>
                <h3>{activeSnapshot.title}</h3>
                <p className="snapshot-subtitle">{activeSnapshot.subtitle}</p>

                <div className="snapshot-stat-box">
                  <Star size={16} className="star-icon" />
                  <strong>Key Benefit: {activeSnapshot.stat}</strong>
                </div>

                <ul className="snapshot-bullet-list">
                  {activeSnapshot.highlights.map((point) => (
                    <li key={point}>
                      <Check size={16} />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>

                <div className="snapshot-cta-row">
                  <button className="market-button" onClick={handleStartTrial}>
                    Try this in your 7-day free trial <ArrowRight size={15} />
                  </button>
                </div>
              </div>

              <div className="snapshot-visual-panel">
                {activeSnapshot.renderPreview()}
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Track */}
        <section className="market-track" id="workflow">
          <div className="market-wrap market-track-inner">
            <span>THE 4-STAGE REVENUE CYCLE</span>
            <div className="track-steps">
              <div className="track-step">
                <b>01</b> <span><b>Target</b> Commercial Buildings</span>
              </div>
              <ArrowRight size={15} className="track-arrow" />
              <div className="track-step">
                <b>02</b> <span><b>Connect</b> Facility Decision Makers</span>
              </div>
              <ArrowRight size={15} className="track-arrow" />
              <div className="track-step">
                <b>03</b> <span><b>Win</b> High-Margin Bids</span>
              </div>
              <ArrowRight size={15} className="track-arrow" />
              <div className="track-step">
                <b>04</b> <span><b>Verify</b> With Geotagged Proof</span>
              </div>
            </div>
          </div>
        </section>

        {/* High-Level Features Grid */}
        <section className="market-wrap market-features" id="features">
          <div className="market-section-head">
            <div className="market-kicker">BUILT FOR RELATIONSHIP-LED SALES</div>
            <h2>Built for commercial cleaning businesses that win on trust.</h2>
            <p>
              Generic CRMs were made for software companies. Axi Clean was engineered from the ground up for commercial janitorial contractors, facility managers, and business development reps.
            </p>
          </div>

          <div className="market-feature-grid">
            <article className="market-feature">
              <div>
                <span><Clock size={20} strokeWidth={1.8} /></span>
                <small>01 • OUTREACH RADAR</small>
              </div>
              <h3>Know when relationships go quiet</h3>
              <p>
                Automatic inactivity timers calculate days since your last talk with a facility director and send immediate dashboard alerts to reach out before contracts renew.
              </p>
            </article>

            <article className="market-feature">
              <div>
                <span><Building2 size={20} strokeWidth={1.8} /></span>
                <small>02 • PROPERTY INTEL</small>
              </div>
              <h3>Automatic building staff discovery</h3>
              <p>
                Enter any commercial street address to uncover the management company, property managers, and chief building engineers with verified phone numbers and emails.
              </p>
            </article>

            <article className="market-feature">
              <div>
                <span><UsersRound size={20} strokeWidth={1.8} /></span>
                <small>03 • PROSPECTING</small>
              </div>
              <h3>1-Click decision maker lookup</h3>
              <p>
                Integrated Apollo.io intelligence finds facilities, operations, and purchasing decision makers on any business profile with instant contact reveals.
              </p>
            </article>

            <article className="market-feature">
              <div>
                <span><CircleDollarSign size={20} strokeWidth={1.8} /></span>
                <small>04 • PROPOSALS</small>
              </div>
              <h3>Bid pipeline & net profit estimates</h3>
              <p>
                Compare projected monthly recurring revenue, annual contract values (ACV), square footage rates, and net profit margins before committing your crew.
              </p>
            </article>

            <article className="market-feature">
              <div>
                <span><MapPin size={20} strokeWidth={1.8} /></span>
                <small>05 • VERIFIED PROOF</small>
              </div>
              <h3>GPS-geotagged cleaning checklists</h3>
              <p>
                Keep all buildings on one page. Cleaners capture on-site room checklists with GPS coordinates, timestamps, inspection photos, and supervisor notes.
              </p>
            </article>

            <article className="market-feature">
              <div>
                <span><ShoppingCart size={20} strokeWidth={1.8} /></span>
                <small>06 • INVENTORY & P&L</small>
              </div>
              <h3>Reorder supplies to building expenses</h3>
              <p>
                Smart supply monitoring warns when stock is low. Recording Amazon orders automatically attaches the purchase cost directly to that building’s monthly expenses.
              </p>
            </article>
          </div>
        </section>

        {/* Pricing Section - $39/mo with 7 days free, no credit card required */}
        <section className="market-price" id="pricing">
          <div className="market-wrap market-price-inner">
            <div className="market-price-copy">
              <div className="market-kicker">SIMPLE, TRANSPARENT PRICING</div>
              <h2>$39 a month.<br />7 days free.</h2>
              <p>
                Start your 7-day free trial right now with <strong>zero credit card required</strong>. You get unrestricted access to every feature.
              </p>
              <div className="pricing-perks">
                <div className="pricing-perk">
                  <CheckCircle2 size={16} className="perk-icon" />
                  <span>No credit card needed for the 7 days</span>
                </div>
                <div className="pricing-perk">
                  <CheckCircle2 size={16} className="perk-icon" />
                  <span>Full unrestricted access to all 7 core features</span>
                </div>
                <div className="pricing-perk">
                  <CheckCircle2 size={16} className="perk-icon" />
                  <span>Cancel or subscribe anytime with 1 click</span>
                </div>
              </div>
            </div>

            <article className="market-price-card">
              <div className="price-card-badge">
                <Sparkles size={13} /> 7-DAY FREE TRIAL • NO CARD REQUIRED
              </div>
              <p className="market-kicker">AXI CLEAN CRM PRO</p>
              <div className="market-amount">
                <strong>$39</strong>
                <span>USD / month</span>
              </div>
              <p className="price-subtext">Free for 7 days, then $39/month to keep full access to your workspace.</p>

              <ul>
                {[
                  'Stale relationship radar & reach-out notifications',
                  'Automated building property manager & engineer lookup',
                  'Apollo.io decision maker contact enrichment',
                  'Bid pipeline with annual contract values & net profit margins',
                  'GPS-geotagged room cleaning checklists with inspection photos',
                  'Supply inventory reordering with automatic building expense allocation',
                  'Location P&L financial ledger & Gmail email read confirmations',
                  'Unlimited contacts, client accounts, buildings & team members',
                ].map((item) => (
                  <li key={item}>
                    <Check size={16} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <button className="market-button market-button-full" onClick={handleStartTrial}>
                Start 7-Day Free Trial <ArrowRight size={17} />
              </button>

              <div className="market-trial-terms">
                <LockKeyhole size={13} />
                <span>
                  <strong>No credit card required today.</strong> You have full access for 7 days. After 7 days, subscribe for $39/mo to continue editing and accessing your records.
                </span>
              </div>
            </article>
          </div>
        </section>

        {/* FAQ Section */}
        <section className="market-wrap market-faq" id="faq">
          <div className="market-section-head center">
            <div className="market-kicker">FREQUENTLY ASKED QUESTIONS</div>
            <h2>Everything you need to know about your trial.</h2>
          </div>

          <div className="market-faq-grid">
            <div className="faq-card">
              <h4>Do I need to enter a credit card for the 7 days free?</h4>
              <p>
                No! You do not need to enter any credit card or payment information to start your 7-day trial. Simply sign up with your name and email, and your private workspace is immediately created.
              </p>
            </div>

            <div className="faq-card">
              <h4>What happens after the 7-day free trial?</h4>
              <p>
                You have full access to everything during the 7 days. Once the 7 days end, your workspace locks from further changes until you activate the $39/month subscription. Your saved contacts, bids, and building data remain completely secure.
              </p>
            </div>

            <div className="faq-card">
              <h4>Can I invite supervisors and cleaners to my workspace?</h4>
              <p>
                Yes! Axi Clean includes full team sharing and granular role-based permissions. You can invite teammates with access restricted to checklists, inventory, or bids.
              </p>
            </div>

            <div className="faq-card">
              <h4>How does the automatic building research work?</h4>
              <p>
                When you enter any commercial building address, Axi Clean queries verified public property databases and tenant directories to identify the management company, property managers, and building engineers.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="market-footer">
        <div className="market-wrap">
          <Brand />
          <p>© Axi Clean CRM • Commercial Cleaning & Business Development CRM • $39/mo with 7 days free</p>
          <div className="footer-links">
            <a href="#snapshots">Snapshots</a>
            <a href="#pricing">Pricing</a>
            <a href="#/dashboard">Demo</a>
            <button className="market-sign" onClick={onSignIn}>Sign in</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
