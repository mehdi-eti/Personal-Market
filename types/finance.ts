export type MarketType = 'iran' | 'global' | 'crypto';
export type QuoteCurrency = 'IRT' | 'USD';
export type AssetStatus = 'active' | 'partial_sold' | 'sold';
export type CheckDirection = 'receivable' | 'payable';
export type CheckStatus = 'pending' | 'cleared' | 'bounced';
export type InstallmentStatus = 'active' | 'completed';

export interface AssetCategory {
  id: number;
  slug: string;
  name: string;
  market: MarketType;
  unit: string;
  quote_currency: QuoteCurrency;
  symbol_code: string | null;
  is_default: number;
  created_at: string;
}

export interface LatestCategoryPrice extends AssetCategory {
  latest_price_irt: number | null;
  latest_price_usd: number | null;
  price_source: string | null;
  price_recorded_at: string | null;
}

export interface AssetSale {
  id: number;
  asset_id: number;
  sold_quantity: number;
  sell_price_per_unit: number;
  sell_currency: QuoteCurrency;
  sell_date: string;
  notes: string | null;
  created_at: string;
  asset_title?: string;
  category_name?: string;
  unit?: string;
  buy_price_per_unit?: number;
  buy_currency?: QuoteCurrency;
  realized_pnl_irt?: number;
}

export interface AssetWithValuation {
  id: number;
  category_id: number;
  category_name: string;
  category_slug: string;
  market: MarketType;
  unit: string;
  quote_currency: QuoteCurrency;
  title: string;
  quantity: number;
  sold_quantity: number;
  remaining_quantity: number;
  buy_price_per_unit: number;
  buy_currency: QuoteCurrency;
  buy_date: string;
  notes: string | null;
  status: AssetStatus;
  created_at: string;
  updated_at: string;
  current_unit_price_irt: number | null;
  current_unit_price_usd: number | null;
  price_recorded_at: string | null;
  price_source: string | null;
  cost_basis_irt: number;
  current_value_irt: number | null;
  unrealized_pnl_irt: number | null;
  unrealized_pnl_percent: number | null;
  realized_pnl_irt: number;
}

export type InstallmentScheduleMode = 'fixed_days' | 'jalali_monthly';

export interface Installment {
  id: number;
  title: string;
  amount_per_installment: number;
  total_count: number;
  paid_count: number;
  next_due_date: string;
  interval_days: number;
  schedule_mode: InstallmentScheduleMode;
  jalali_day: number | null;
  status: InstallmentStatus;
  notes: string | null;
  created_at: string;
  remaining_count: number;
  remaining_debt_irt: number;
  days_until_due: number;
}

export interface CheckItem {
  id: number;
  direction: CheckDirection;
  amount: number;
  due_date: string;
  counterparty: string;
  check_number: string | null;
  status: CheckStatus;
  notes: string | null;
  created_at: string;
  days_until_due: number;
}

export interface PriceHistoryEntry {
  id: number;
  category_id: number;
  category_name: string;
  category_slug: string;
  market: MarketType;
  unit: string;
  price_irt: number;
  price_usd: number | null;
  source: string;
  recorded_at: string;
  recorded_date: string;
}

export interface DueAlertItem {
  kind:
    | 'installment'
    | 'check_payable'
    | 'check_receivable'
    | 'debt_payable'
    | 'debt_receivable'
    | 'recurring_expense'
    | 'recurring_income';
  id: number;
  title: string;
  amount: number;
  due_date: string;
  days_until_due: number;
  subtitle: string;
}

export interface FinancialSummary {
  total_assets_value_irt: number;
  total_bank_balance_irt?: number;
  total_cost_basis_irt: number;
  total_unrealized_pnl_irt: number;
  total_unrealized_pnl_percent: number;
  total_realized_pnl_irt: number;
  total_installments_debt_irt: number;
  total_payable_checks_irt: number;
  total_receivable_checks_irt: number;
  total_personal_payable_irt?: number;
  total_personal_receivable_irt?: number;
  total_liabilities_irt: number;
  net_worth_irt: number;
  unpriced_assets_count: number;
}

export interface PnlCompareItem {
  asset_id: number;
  title: string;
  category_name: string;
  unit: string;
  remaining_quantity: number;
  cost_basis_irt: number;
  current_value_irt: number | null;
  compare_unit_price_irt: number | null;
  compare_price_recorded_at: string | null;
  compare_value_irt: number | null;
  diff_vs_compare_irt: number | null;
  diff_vs_compare_percent: number | null;
  unrealized_pnl_irt: number | null;
  unrealized_pnl_percent: number | null;
}

export interface MonthlySalaryConfig {
  title: string;
  amount_irt: number;
  pay_day: number;
  effective_from: string;
  is_active: boolean;
  default_account_id?: number | null;
  notes: string | null;
  updated_at: string | null;
}

export interface SalaryInstallmentBreakdown {
  id: number;
  title: string;
  amount_per_installment: number;
  monthly_equivalent_irt: number;
  interval_days: number;
  schedule_mode: InstallmentScheduleMode;
  remaining_count: number;
  remaining_debt_irt: number;
  next_due_date: string;
  days_until_due: number;
  share_of_salary_percent: number | null;
}

export interface MonthlySalaryRecord {
  month_key: string;
  base_salary_irt: number;
  overtime_bonus_irt: number;
  deduction_irt: number;
  notes: string | null;
  updated_at: string;
}

export interface MonthlySalaryLedgerEntry {
  month_key: string;
  jy: number;
  jm: number;
  month_label: string;
  base_salary_irt: number;
  overtime_bonus_irt: number;
  recurring_income_irt: number;
  deduction_irt: number;
  net_income_irt: number;
  notes: string | null;
  pay_date_iso: string;
  is_current_month: boolean;
  is_paid_period: boolean;
  is_customized: boolean;
  updated_at: string | null;
}

export interface MonthlySalaryOverview {
  config: MonthlySalaryConfig;
  is_configured: boolean;
  active_salary_irt: number;
  current_month_key: string;
  current_month_label: string;
  current_month_income_irt: number;
  current_month_recurring_income_irt: number;
  current_month_surplus_irt: number;
  monthly_installments_irt: number;
  active_installments_count: number;
  monthly_surplus_irt: number;
  installment_to_salary_percent: number | null;
  elapsed_months: number;
  total_accrued_salary_irt: number;
  total_overtime_irt: number;
  total_recurring_income_irt: number;
  total_deductions_irt: number;
  average_monthly_income_irt: number;
  annual_salary_irt: number;
  next_pay_date: string | null;
  days_until_payday: number | null;
  current_month_salary_credited?: boolean;
  current_month_salary_credited_amount_irt?: number;
  current_month_salary_credited_account_title?: string | null;
  installments_breakdown: SalaryInstallmentBreakdown[];
  monthly_ledger: MonthlySalaryLedgerEntry[];
  recurring_income_entries: RecurringIncomeEntry[];
}

export interface PnlSalaryImpact {
  is_configured: boolean;
  is_active: boolean;
  title: string;
  monthly_salary_irt: number;
  pay_day: number;
  effective_from: string;
  monthly_installments_irt: number;
  monthly_net_after_installments_irt: number;
  elapsed_months: number;
  accrued_salary_since_start_irt: number;
  compare_period_days: number | null;
  compare_period_salary_irt: number | null;
  portfolio_total_pnl_irt: number;
  combined_pnl_with_accrued_salary_irt: number;
  combined_pnl_with_monthly_net_irt: number;
}

export interface PnlReportResponse {
  summary: FinancialSummary;
  assets: AssetWithValuation[];
  compare_date: string | null;
  compare_items: PnlCompareItem[];
  compare_totals: {
    current_total_irt: number;
    compare_total_irt: number;
    diff_irt: number;
    diff_percent: number;
  } | null;
  salary_impact: PnlSalaryImpact;
}

export interface PriceSyncMeta {
  last_auto_fetch_date: string | null;
  last_fetch_at: string | null;
  last_fetch_status: string | null;
  last_fetch_message: string | null;
}

export interface PortfolioTrendPoint {
  date: string;
  total_value_irt: number;
}

export interface BackupStats {
  asset_categories: number;
  assets: number;
  asset_sales: number;
  installments: number;
  checks: number;
  price_history: number;
  app_settings: number;
  bank_accounts: number;
  bank_transfers: number;
  account_transactions: number;
  recurring_transactions: number;
  recurring_occurrences: number;
  recurring_income_entries: number;
  task_lists: number;
  tasks: number;
  vault_entries: number;
  personal_debts?: number;
  personal_debt_payments?: number;
}

export interface BackupAssetRow {
  id: number;
  category_id: number;
  title: string;
  quantity: number;
  buy_price_per_unit: number;
  buy_currency: QuoteCurrency;
  buy_date: string;
  notes: string | null;
  status: AssetStatus;
  created_at: string;
  updated_at: string;
}

export interface BackupAssetSaleRow {
  id: number;
  asset_id: number;
  sold_quantity: number;
  sell_price_per_unit: number;
  sell_currency: QuoteCurrency;
  sell_date: string;
  notes: string | null;
  created_at: string;
}

export interface BackupInstallmentRow {
  id: number;
  title: string;
  amount_per_installment: number;
  total_count: number;
  paid_count: number;
  next_due_date: string;
  interval_days: number;
  status: InstallmentStatus;
  notes: string | null;
  created_at: string;
}

export interface BackupCheckRow {
  id: number;
  direction: CheckDirection;
  amount: number;
  due_date: string;
  counterparty: string;
  check_number: string | null;
  status: CheckStatus;
  notes: string | null;
  created_at: string;
}

export interface BackupPriceHistoryRow {
  id: number;
  category_id: number;
  price_irt: number;
  price_usd: number | null;
  source: string;
  recorded_at: string;
  recorded_date: string;
}

export interface BackupSettingRow {
  key: string;
  value: string;
}

export interface BackupBankAccountRow {
  id: number;
  title: string;
  bank_name: string;
  account_type: BankAccountType;
  card_last4: string | null;
  balance_irt: number;
  color: string;
  is_default: number;
  is_active: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackupBankTransferRow {
  id: number;
  from_account_id: number;
  to_account_id: number;
  amount_irt: number;
  fee_irt: number;
  transfer_date: string;
  notes: string | null;
  created_at: string;
}

export interface BackupAccountTransactionRow {
  id: number;
  account_id: number;
  direction: AccountTransactionDirection;
  amount_irt: number;
  balance_after_irt: number;
  source_type: AccountTransactionSourceType;
  source_ref_id: string | null;
  title: string;
  tx_date: string;
  notes: string | null;
  created_at: string;
}

export interface BackupRecurringTransactionRow {
  id: number;
  kind: RecurringKind;
  title: string;
  category: string;
  amount_irt: number;
  mode: RecurringMode;
  jalali_day: number;
  start_date: string;
  next_due_date: string;
  last_processed_month: string | null;
  last_processed_date: string | null;
  is_active: number;
  account_id: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackupRecurringOccurrenceRow {
  id: number;
  recurring_id: number;
  cycle_month_key: string;
  due_date: string;
  action: 'recorded' | 'skipped';
  recorded_amount_irt: number;
  recorded_date: string | null;
  target_record_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface BackupRecurringIncomeEntryRow {
  id: string;
  recurring_id: number | null;
  title: string;
  category: string;
  amount_irt: number;
  income_date: string;
  month_key: string;
  account_id: number | null;
  notes: string | null;
  created_at: string;
}

export interface BackupTaskListRow {
  id: number;
  title: string;
  color: string;
  is_default: number;
  sort_order: number;
  created_at: string;
}

export interface BackupTaskRow {
  id: number;
  list_id: number;
  parent_id: number | null;
  title: string;
  notes: string | null;
  due_date: string | null;
  due_time: string | null;
  is_starred: number;
  is_completed: number;
  completed_at: string | null;
  priority: TodoPriority;
  recurrence: TodoRecurrence;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface BackupVaultEntryRow {
  id: number;
  title: string;
  category: string;
  service_name: string | null;
  url: string | null;
  username: string | null;
  secret_password: string | null;
  pin_code: string | null;
  card_number: string | null;
  iban: string | null;
  account_number: string | null;
  cvv2: string | null;
  expiry_date: string | null;
  recovery_codes: string | null;
  backup_contact: string | null;
  custom_fields: string | null;
  notes: string | null;
  is_favorite: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface BackupPersonalDebtRow {
  id: number;
  direction: PersonalDebtDirection;
  counterparty: string;
  title: string;
  original_amount_irt: number;
  paid_amount_irt: number;
  debt_date: string;
  due_date: string | null;
  status: PersonalDebtStatus;
  initial_account_id: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackupPersonalDebtPaymentRow {
  id: number;
  debt_id: number;
  amount_irt: number;
  payment_date: string;
  account_id: number | null;
  notes: string | null;
  created_at: string;
}

export interface AppBackupPayload {
  app: 'hesabyar';
  version: 1 | 2;
  exported_at: string;
  includes_vault?: boolean;
  data: {
    asset_categories: AssetCategory[];
    assets: BackupAssetRow[];
    asset_sales: BackupAssetSaleRow[];
    installments: BackupInstallmentRow[];
    checks: BackupCheckRow[];
    price_history: BackupPriceHistoryRow[];
    app_settings: BackupSettingRow[];
    bank_accounts?: BackupBankAccountRow[];
    bank_transfers?: BackupBankTransferRow[];
    account_transactions?: BackupAccountTransactionRow[];
    recurring_transactions?: BackupRecurringTransactionRow[];
    recurring_occurrences?: BackupRecurringOccurrenceRow[];
    recurring_income_entries?: BackupRecurringIncomeEntryRow[];
    task_lists?: BackupTaskListRow[];
    tasks?: BackupTaskRow[];
    vault_entries?: BackupVaultEntryRow[];
    personal_debts?: BackupPersonalDebtRow[];
    personal_debt_payments?: BackupPersonalDebtPaymentRow[];
  };
}

export interface EncryptedBackupEnvelope {
  app: 'hesabyar';
  format: 'hesabyar-encrypted-backup';
  version: 1;
  cipher: 'aes-256-gcm';
  kdf: 'scrypt';
  kdf_params: {
    N: number;
    r: number;
    p: number;
    salt: string;
    dkLen: number;
  };
  iv: string;
  tag: string;
  ciphertext: string;
  includes_vault: boolean;
  exported_at: string;
}

export type AutoBackupFrequency = 'daily' | 'every_3_days' | 'weekly' | 'monthly';
export type AutoBackupTriggerType = 'scheduled' | 'manual_snapshot' | 'pre_restore';

export interface AutoBackupConfig {
  enabled: boolean;
  frequency: AutoBackupFrequency;
  retention_count: number;
  include_vault: boolean;
  last_backup_at: string | null;
  last_backup_date: string | null;
  last_status: 'success' | 'error' | null;
  last_message: string | null;
  updated_at: string | null;
}

export interface AutoBackupSnapshot {
  id: number;
  file_name: string;
  trigger_type: AutoBackupTriggerType;
  backup_date: string;
  size_bytes: number;
  total_records: number;
  includes_vault: boolean;
  is_encrypted: boolean;
  notes: string | null;
  created_at: string;
}

export interface AutoBackupOverview {
  config: AutoBackupConfig;
  snapshots: AutoBackupSnapshot[];
  total_storage_bytes: number;
}

export type GoalScope = 'portfolio' | 'asset';

export interface GoalAssetOption {
  id: number;
  title: string;
  category_name: string;
  current_value_irt: number;
  allocated_percent: number;
  remaining_allocatable_percent: number;
}

export interface FinancialGoalConfig {
  id: string;
  title: string;
  category_label: string;
  scope: GoalScope;
  asset_id: number | null;
  allocation_percent: number;
  target_amount_irt: number;
  color: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface FinancialGoalProgress extends FinancialGoalConfig {
  asset_title: string | null;
  asset_missing: boolean;
  base_value_irt: number;
  allocated_amount_irt: number;
  has_target: boolean;
  progress_percent: number;
  raw_progress_percent: number;
  remaining_to_target_irt: number;
  is_completed: boolean;
}

export interface FinancialGoalsOverview {
  total_portfolio_value_irt: number;
  total_portfolio_allocated_percent: number;
  unallocated_portfolio_percent: number;
  total_portfolio_allocated_irt: number;
  total_allocated_across_all_goals_irt: number;
  completed_goals_count: number;
  goals: FinancialGoalProgress[];
  assets_options: GoalAssetOption[];
}

export interface PortfolioCompositionItem {
  category_id: number;
  category_name: string;
  category_slug: string;
  market: MarketType;
  value_irt: number;
  cost_basis_irt: number;
  percent: number;
  assets_count: number;
  color: string;
}

export type ExpenseCategoryKey =
  | 'food'
  | 'housing'
  | 'utilities'
  | 'transport'
  | 'health'
  | 'entertainment'
  | 'shopping'
  | 'education'
  | 'other';

export interface ExpenseRecord {
  id: string;
  title: string;
  category: ExpenseCategoryKey;
  amount_irt: number;
  expense_date: string;
  notes: string | null;
  account_id?: number | null;
  account_title?: string | null;
  recurring_id?: number | null;
  is_auto_recorded?: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExpenseBudgetConfig {
  overall_monthly_budget_irt: number;
  category_budgets: Record<ExpenseCategoryKey, number>;
  updated_at: string | null;
}

export interface ExpenseCategoryBreakdown {
  category: ExpenseCategoryKey;
  label: string;
  color: string;
  spent_irt: number;
  budget_irt: number;
  percent_of_total: number;
  budget_used_percent: number | null;
  count: number;
}

export interface ExpensesOverview {
  month_key: string;
  month_label: string;
  current_month_key: string;
  total_spent_irt: number;
  previous_month_spent_irt: number;
  diff_vs_previous_month_percent: number | null;
  total_budget_irt: number;
  remaining_budget_irt: number;
  budget_used_percent: number | null;
  average_daily_spend_irt: number;
  top_category: ExpenseCategoryBreakdown | null;
  current_month_income_irt: number;
  monthly_installments_irt: number;
  remaining_free_cash_irt: number;
  items: ExpenseRecord[];
  category_breakdown: ExpenseCategoryBreakdown[];
  budget_config: ExpenseBudgetConfig;
  available_months: Array<{
    month_key: string;
    month_label: string;
    total_spent_irt: number;
  }>;
}

export type TodoPriority = 'low' | 'medium' | 'high';
export type TodoRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface TodoList {
  id: number;
  title: string;
  color: string;
  is_default: boolean;
  sort_order: number;
  active_count: number;
  completed_count: number;
  created_at: string;
}

export interface TodoTask {
  id: number;
  list_id: number;
  list_title: string;
  list_color: string;
  parent_id: number | null;
  title: string;
  notes: string | null;
  due_date: string | null;
  due_time: string | null;
  is_starred: boolean;
  is_completed: boolean;
  completed_at: string | null;
  priority: TodoPriority;
  recurrence: TodoRecurrence;
  sort_order: number;
  created_at: string;
  updated_at: string;
  subtasks: TodoTask[];
}

export interface TodosOverview {
  lists: TodoList[];
  tasks: TodoTask[];
  stats: {
    total_active: number;
    due_today_or_overdue: number;
    starred_count: number;
    completed_total: number;
  };
}

export type RecurringKind = 'expense' | 'income';
export type RecurringMode = 'auto_record' | 'reminder';
export type IncomeCategoryKey =
  | 'salary_extra'
  | 'rent_income'
  | 'dividend'
  | 'freelance'
  | 'subsidy'
  | 'other';

export interface RecurringTransaction {
  id: number;
  kind: RecurringKind;
  title: string;
  category: string;
  amount_irt: number;
  mode: RecurringMode;
  jalali_day: number;
  start_date: string;
  next_due_date: string;
  next_due_month_key: string;
  next_due_month_label: string;
  days_until_due: number;
  is_due_or_overdue: boolean;
  is_due_soon: boolean;
  last_processed_month: string | null;
  last_processed_date: string | null;
  is_active: boolean;
  account_id?: number | null;
  account_title?: string | null;
  notes: string | null;
  occurrence_count: number;
  created_at: string;
  updated_at: string;
}

export interface RecurringIncomeEntry {
  id: string;
  recurring_id: number | null;
  title: string;
  category: string;
  amount_irt: number;
  income_date: string;
  month_key: string;
  account_id?: number | null;
  account_title?: string | null;
  notes: string | null;
  created_at: string;
}

export interface RecurringAutoRecordedItem {
  recurring_id: number;
  kind: RecurringKind;
  title: string;
  amount_irt: number;
  recorded_date: string;
  cycle_month_key: string;
  cycle_month_label: string;
}

export interface RecurringTransactionsOverview {
  items: RecurringTransaction[];
  due_reminders: RecurringTransaction[];
  auto_recorded_now: RecurringAutoRecordedItem[];
  income_entries: RecurringIncomeEntry[];
  summary: {
    active_expense_count: number;
    active_income_count: number;
    active_expense_monthly_irt: number;
    active_income_monthly_irt: number;
    auto_record_count: number;
    reminder_count: number;
    due_reminders_count: number;
  };
}

export type BankAccountType = 'checking' | 'savings' | 'cash' | 'wallet';

export interface BankAccount {
  id: number;
  title: string;
  bank_name: string;
  account_type: BankAccountType;
  card_last4: string | null;
  balance_irt: number;
  color: string;
  is_default: boolean;
  is_active: boolean;
  notes: string | null;
  transaction_count: number;
  created_at: string;
  updated_at: string;
}

export type AccountTransactionDirection = 'credit' | 'debit';

export type AccountTransactionSourceType =
  | 'opening'
  | 'manual_adjust'
  | 'expense'
  | 'income'
  | 'salary_monthly'
  | 'transfer_out'
  | 'transfer_in'
  | 'transfer_fee'
  | 'installment'
  | 'check_cleared'
  | 'personal_debt'
  | 'reversal';

export interface AccountTransaction {
  id: number;
  account_id: number;
  account_title: string;
  account_bank_name: string;
  account_color: string;
  direction: AccountTransactionDirection;
  amount_irt: number;
  balance_after_irt: number;
  source_type: AccountTransactionSourceType;
  source_ref_id: string | null;
  title: string;
  tx_date: string;
  notes: string | null;
  created_at: string;
}

export interface BankTransfer {
  id: number;
  from_account_id: number;
  from_account_title: string;
  to_account_id: number;
  to_account_title: string;
  amount_irt: number;
  fee_irt: number;
  transfer_date: string;
  notes: string | null;
  created_at: string;
}

export interface BankAccountsOverview {
  accounts: BankAccount[];
  transactions: AccountTransaction[];
  transfers: BankTransfer[];
  summary: {
    total_balance_irt: number;
    active_accounts_count: number;
    total_accounts_count: number;
    default_account_id: number | null;
    month_inflow_irt: number;
    month_outflow_irt: number;
    month_transfers_count: number;
  };
}

export type PersonalDebtDirection = 'receivable' | 'payable';
export type PersonalDebtStatus = 'open' | 'partial' | 'settled';

export interface PersonalDebtPayment {
  id: number;
  debt_id: number;
  amount_irt: number;
  payment_date: string;
  account_id: number | null;
  account_title: string | null;
  notes: string | null;
  created_at: string;
}

export interface PersonalDebtItem {
  id: number;
  direction: PersonalDebtDirection;
  counterparty: string;
  title: string;
  original_amount_irt: number;
  paid_amount_irt: number;
  remaining_amount_irt: number;
  progress_percent: number;
  debt_date: string;
  due_date: string | null;
  days_until_due: number | null;
  status: PersonalDebtStatus;
  initial_account_id: number | null;
  initial_account_title: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  payments: PersonalDebtPayment[];
}

export interface PersonalDebtsOverview {
  items: PersonalDebtItem[];
  summary: {
    total_receivable_remaining_irt: number;
    total_payable_remaining_irt: number;
    net_personal_balance_irt: number;
    open_receivable_count: number;
    open_payable_count: number;
    settled_count: number;
    overdue_count: number;
  };
}

export type CalendarDueEventKind =
  | 'installment'
  | 'check_payable'
  | 'check_receivable'
  | 'debt_payable'
  | 'debt_receivable';

export interface CalendarDueEvent {
  uid: string;
  kind: CalendarDueEventKind;
  source_id: number;
  title: string;
  subtitle: string;
  amount_irt: number;
  due_date: string;
  jalali_year: number;
  jalali_month: number;
  jalali_day: number;
  days_until_due: number;
  is_overdue: boolean;
  is_settled: boolean;
  is_projected: boolean;
  target_tab: 'installments' | 'checks' | 'debts';
}

export interface MonthlyDueCalendarResponse {
  jalali_year: number;
  jalali_month: number;
  month_name: string;
  month_length: number;
  first_weekday: number;
  today_iso: string;
  today_jalali: {
    jy: number;
    jm: number;
    jd: number;
  };
  events: CalendarDueEvent[];
  overdue_prior_events: CalendarDueEvent[];
  summary: {
    total_events_count: number;
    installments_total_irt: number;
    checks_payable_total_irt: number;
    checks_receivable_total_irt: number;
    debts_payable_total_irt: number;
    debts_receivable_total_irt: number;
    total_outflow_irt: number;
    total_inflow_irt: number;
    overdue_in_month_count: number;
    overdue_prior_count: number;
  };
}


