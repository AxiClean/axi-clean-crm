import { sql } from 'drizzle-orm';
import { pgTable, text, uuid, integer, timestamp, date, index, jsonb, unique, uniqueIndex, boolean, type AnyPgColumn } from 'drizzle-orm/pg-core';

type ClientLocation = { name: string; revenue: number; profit: number };
type BidLocation = { name: string; amount: number };
type ChecklistLocation = { latitude: number; longitude: number; accuracy: number; capturedAt: string };
export type BuildingResearchContact = {
  role: 'management' | 'manager' | 'engineering';
  name: string;
  company: string;
  email: string;
  phone: string;
  sourceUrl: string;
  addressSourceUrl: string;
  addressQuote: string;
  roleQuote: string;
  contactQuote: string;
};
export type BuildingResearch = {
  id: string;
  status: 'searching' | 'found' | 'not_found' | 'failed' | 'limited';
  startedAt: string;
  contacts?: BuildingResearchContact[];
};
export type PropertyResearchContact = BuildingResearchContact;
export type DecisionMaker = {
  name: string;
  title: string;
  linkedin: string;
  email: string;
  phone: string;
  sourceUrl: string;
  roleQuote: string;
  contactSourceUrl: string;
  contactQuote: string;
};
export type PropertyResearch = BuildingResearch & { decisionMakers?: DecisionMaker[] };

export const stages = pgTable('stages', {
  owner: text().primaryKey(),
  labels: text().array().notNull(),
});

export const dashboardPreferences = pgTable('dashboard_preferences', {
  owner: text().primaryKey(),
  widgetOrder: text('widget_order').array().notNull(),
  hiddenWidgets: text('hidden_widgets').array().notNull(),
});

export const contacts = pgTable('contacts', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  company: text().notNull().default(''),
  person: text().notNull().default(''),
  email: text().notNull().default(''),
  phone: text().notNull().default(''),
  website: text().notNull().default(''),
  jobTitle: text('job_title').notNull().default(''),
  linkedin: text().notNull().default(''),
  address: text().notNull().default(''),
  businessId: uuid('business_id').references((): AnyPgColumn => contacts.id, { onDelete: 'set null' }),
  priority: boolean().notNull().default(false),
  photo: uuid(),
  stage: integer().notNull().default(0),
  research: jsonb().$type<PropertyResearch>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index('contacts_owner_idx').on(table.owner), index('contacts_business_idx').on(table.businessId)]);

export const activities = pgTable('activities', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'cascade' }),
  kind: text().notNull(),
  notes: text().notNull().default(''),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
}, (table) => [index('activities_owner_idx').on(table.owner)]);

export const tasks = pgTable('tasks', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  due: date().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  readReceiptHash: text('read_receipt_hash').unique(),
  readReceiptExpiresAt: timestamp('read_receipt_expires_at', { withTimezone: true }),
  readConfirmedAt: timestamp('read_confirmed_at', { withTimezone: true }),
}, (table) => [index('tasks_owner_idx').on(table.owner)]);

export const taskFields = { id: tasks.id, owner: tasks.owner, contactId: tasks.contactId, title: tasks.title, due: tasks.due, completedAt: tasks.completedAt, readReceiptExpiresAt: tasks.readReceiptExpiresAt, readConfirmedAt: tasks.readConfirmedAt };

export const bids = pgTable('bids', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'restrict' }),
  title: text().notNull(),
  amount: integer().notNull(),
  estimatedProfit: integer('estimated_profit'),
  billingPeriod: text('billing_period').$type<'monthly' | 'annual'>(),
  locations: jsonb().$type<BidLocation[]>(),
  status: text().notNull(),
  wonOn: date('won_on'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index('bids_owner_idx').on(table.owner)]);

export const clients = pgTable('clients', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'restrict' }),
  service: text().notNull().default(''),
  revenue: integer().notNull(),
  cost: integer().notNull(),
  locations: jsonb().$type<ClientLocation[]>(),
}, (table) => [index('clients_owner_idx').on(table.owner)]);

export const clientMonths = pgTable('client_months', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  clientId: uuid('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
  month: date().notNull(),
  locations: jsonb().$type<ClientLocation[]>().notNull(),
}, (table) => [index('client_months_owner_idx').on(table.owner), unique('client_months_client_month_key').on(table.clientId, table.month)]);

export const locationExpenses = pgTable('location_expenses', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  clientId: uuid('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
  location: text().notNull(),
  month: date().notNull(),
  category: text().notNull(),
  amount: integer().notNull(),
  inventoryItemId: uuid('inventory_item_id').references((): AnyPgColumn => inventoryItems.id, { onDelete: 'set null' }),
  orderItemName: text('order_item_name'),
  orderedOn: date('ordered_on'),
  orderedQuantity: integer('ordered_quantity'),
  receivedAt: timestamp('received_at', { withTimezone: true }),
}, (table) => [index('location_expenses_owner_idx').on(table.owner),
  uniqueIndex('location_expenses_pending_order_idx').on(table.inventoryItemId).where(sql`${table.inventoryItemId} is not null and ${table.receivedAt} is null`),
]);

export const supplies = pgTable('supplies', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  clientId: uuid('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
  location: text().notNull(),
  name: text().notNull(),
  unit: text().notNull(),
  quantity: integer().notNull(),
  threshold: integer(),
}, (table) => [index('supplies_owner_idx').on(table.owner)]);

export const businessEntries = pgTable('business_entries', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  sourceId: text('source_id'),
  bankProvider: text('bank_provider'),
  date: date().notNull(),
  description: text().notNull(),
  amount: integer().notNull(),
  kind: text().$type<'income' | 'expense' | 'excluded' | 'unreviewed'>().notNull(),
}, (table) => [index('business_entries_owner_date_idx').on(table.owner, table.date), unique('business_entries_owner_source_key').on(table.owner, table.sourceId)]);

export const connections = pgTable('connections', {
  owner: text().notNull(),
  provider: text().notNull(),
  label: text().notNull(),
  credential: text().notNull(),
  cursor: text(),
  syncedAt: timestamp('synced_at', { withTimezone: true }),
  syncEmail: text('sync_email'),
  syncAttemptedAt: timestamp('sync_attempted_at', { withTimezone: true }),
}, (table) => [unique('connections_owner_provider_key').on(table.owner, table.provider)]);

export const smsConsents = pgTable('sms_consents', {
  owner: text().notNull(),
  contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
  phone: text().notNull(),
  evidence: text().notNull(),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [unique('sms_consents_owner_contact_key').on(table.owner, table.contactId)]);

export const smsOptOuts = pgTable('sms_opt_outs', {
  phone: text().primaryKey(),
  blocked: boolean().notNull(),
});

export const smsCampaigns = pgTable('sms_campaigns', {
  id: uuid().primaryKey(),
  owner: text().notNull(),
  operatorEmail: text('operator_email').notNull(),
  name: text().notNull(),
  body: text().notNull(),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  canceled: boolean().default(false).notNull(),
}, (table) => [index('sms_campaigns_owner_idx').on(table.owner), index('sms_campaigns_due_idx').on(table.dueAt)]);

export const smsDeliveries = pgTable('sms_deliveries', {
  id: uuid().defaultRandom().primaryKey(),
  campaignId: uuid('campaign_id').notNull().references(() => smsCampaigns.id, { onDelete: 'cascade' }),
  contactId: uuid('contact_id'),
  phone: text().notNull(),
  state: text().$type<'queued' | 'sending' | 'submitted' | 'failed' | 'skipped' | 'unknown'>().default('queued').notNull(),
  claimedAt: timestamp('claimed_at', { withTimezone: true }),
}, (table) => [unique('sms_deliveries_campaign_phone_key').on(table.campaignId, table.phone), index('sms_deliveries_state_idx').on(table.state)]);

export const emailCampaigns = pgTable('email_campaigns', {
  owner: text().notNull(),
  provider: text().notNull(),
  remoteId: text('remote_id').notNull(),
  subject: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  dueAt: timestamp('due_at', { withTimezone: true }),
}, (table) => [unique('email_campaigns_owner_provider_remote_key').on(table.owner, table.provider, table.remoteId)]);
export const inventoryItems = pgTable('inventory_items', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  clientId: uuid('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  location: text().notNull(),
  quantity: integer().notNull(),
  reorderAt: integer('reorder_at'),
  targetStock: integer('target_stock'),
}, (table) => [index('inventory_items_owner_idx').on(table.owner), index('inventory_items_client_idx').on(table.clientId)]);

export const workspaceMembers = pgTable('workspace_members', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  workspaceLabel: text('workspace_label').notNull(),
  email: text().notNull(),
  userId: text('user_id'),
  permissions: jsonb().$type<Record<string, 'view' | 'edit'>>().notNull(),
  buildingIds: uuid('building_ids').array(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [unique('workspace_members_owner_email_key').on(table.owner, table.email), index('workspace_members_user_idx').on(table.userId), index('workspace_members_email_idx').on(table.email)]);

export const clientBuildings = pgTable('client_buildings', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  clientId: uuid('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
  sourceLocation: text('source_location'),
  name: text().notNull(),
  address: text().notNull().default(''),
  research: jsonb().$type<BuildingResearch>(),
}, (table) => [index('client_buildings_owner_idx').on(table.owner), unique('client_buildings_source_key').on(table.clientId, table.sourceLocation)]);

export const buildingResearchUsage = pgTable('building_research_usage', {
  scope: text().primaryKey(),
  day: date().notNull(),
  searches: integer().notNull(),
});

export const checklists = pgTable('building_checklists', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  buildingId: uuid('building_id').notNull().references(() => clientBuildings.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  items: text().array().notNull(),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on'),
  repeats: text().$type<'once' | 'daily' | 'weekdays' | 'weekly' | 'monthly'>().notNull(),
}, (table) => [index('building_checklists_owner_idx').on(table.owner), index('building_checklists_building_idx').on(table.buildingId)]);

export const checklistPhotos = pgTable('checklist_photos', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  checklistId: uuid('checklist_id').notNull().references(() => checklists.id, { onDelete: 'restrict' }),
  due: date().notNull(),
  item: integer().notNull(),
  uploadedAt: timestamp('uploaded_at', { withTimezone: true }).defaultNow().notNull(),
  uploadedBy: text('uploaded_by').notNull(),
  location: jsonb().$type<ChecklistLocation>(),
}, (table) => [index('checklist_photos_schedule_day_idx').on(table.checklistId, table.due), index('checklist_photos_owner_idx').on(table.owner)]);

export const checklistNotes = pgTable('checklist_notes', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  checklistId: uuid('checklist_id').notNull().references(() => checklists.id, { onDelete: 'restrict' }),
  due: date().notNull(),
  item: integer().notNull(),
  body: text().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  updatedBy: text('updated_by').notNull(),
  location: jsonb().$type<ChecklistLocation>(),
}, (table) => [unique('checklist_notes_occurrence_item_key').on(table.checklistId, table.due, table.item), index('checklist_notes_owner_due_idx').on(table.owner, table.due)]);

export const subscriptions = pgTable('subscriptions', {
  owner: text().primaryKey(),
  status: text().$type<'trial' | 'active' | 'expired' | 'canceled'>().notNull().default('trial'),
  trialStartedAt: timestamp('trial_started_at', { withTimezone: true }).defaultNow().notNull(),
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }).notNull(),
  subscribedAt: timestamp('subscribed_at', { withTimezone: true }),
  plan: text().notNull().default('monthly'),
  price: integer().notNull().default(3900),
  cardLast4: text('card_last4'),
  cardBrand: text('card_brand'),
}, (table) => [index('subscriptions_owner_idx').on(table.owner)]);


export type ProposalTask = { label: string; included: boolean };
export type ProposalArea = { id: string; name: string; floor: string; notes: string; tasks: ProposalTask[]; photos: string[] };
export type ProposalPricing = { crew: number; hoursPerCleaner: number; rate: number; payrollTax: number; overhead: number; margin: number };
export type ProposalOption = { id: string; name: string; visits: number; extraHours: number; extras: string; recommended: boolean };
export type AcceptedProposalOption = { id: string; name: string; visits: number; extras: string; amount: number; estimatedProfit: number };
export type ProposalSender = { company: string; email: string; phone: string; tagline?: string; website?: string; address?: string; brandColor?: string; accentColor?: string; logo?: string | null };

export const proposals = pgTable('proposals', {
  id: uuid().defaultRandom().primaryKey(),
  owner: text().notNull(),
  contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
  bidId: uuid('bid_id').references(() => bids.id, { onDelete: 'set null' }),
  propertyType: text('property_type').notNull(),
  propertyName: text('property_name').notNull(),
  address: text().notNull().default(''),
  squareFeet: integer('square_feet'),
  floorType: text('floor_type').notNull().default(''),
  clientName: text('client_name').notNull().default(''),
  clientEmail: text('client_email').notNull().default(''),
  areas: jsonb().$type<ProposalArea[]>().notNull(),
  pricing: jsonb().$type<ProposalPricing>().notNull(),
  options: jsonb().$type<ProposalOption[]>().notNull(),
  sender: jsonb().$type<ProposalSender>().notNull(),
  coverLetter: text('cover_letter').notNull().default(''),
  terms: text().notNull().default(''),
  validUntil: date('valid_until'),
  status: text().$type<'Draft' | 'Sent' | 'Viewed' | 'Accepted' | 'Declined'>().notNull().default('Draft'),
  shareToken: text('share_token').unique(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  viewedAt: timestamp('viewed_at', { withTimezone: true }),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  acceptedOption: jsonb('accepted_option').$type<AcceptedProposalOption>(),
  signerName: text('signer_name'),
  signerTitle: text('signer_title'),
  clientNote: text('client_note'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index('proposals_owner_idx').on(table.owner, table.updatedAt)]);

export const proposalSettings = pgTable('proposal_settings', {
  owner: text().primaryKey(),
  company: text().notNull().default(''),
  email: text().notNull().default(''),
  phone: text().notNull().default(''),
  tagline: text().notNull().default(''),
  website: text().notNull().default(''),
  address: text().notNull().default(''),
  brandColor: text('brand_color').notNull().default(''),
  accentColor: text('accent_color').notNull().default(''),
  logoId: text('logo_id'),
  terms: text().notNull().default(''),
  rate: integer().notNull(),
  payrollTax: integer('payroll_tax').notNull(),
  overhead: integer().notNull(),
  margin: integer().notNull(),
});
