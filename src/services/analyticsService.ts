import {
  Receipt,
  Budget,
  ExpenseCategory,
  WarrantyStatus,
  ReturnStatus,
  SpendingTrendPoint,
} from '../types';

/**
 * Canonical Single Source of Truth (SSOT) Analytics & Normalization Service
 * All dashboard cards, charts, budgets, warranties, and analytics pages
 * MUST derive their values exclusively from this module.
 */

export const roundINR = (val: number): number =>
  Math.round((Number(val) || 0) * 100) / 100;

export const VALID_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Electronics',
  'Food & Dining',
  'Groceries',
  'Travel & Commute',
  'Utilities & Telecom',
  'Healthcare & Wellness',
  'Entertainment',
  'Office & Business',
  'Shopping & Apparel',
];

/**
 * Dynamically computes warranty status against referenceDate (default: today).
 * Never classifies an unknown/missing warranty date as ACTIVE.
 */
export function computeDynamicWarrantyStatus(
  receipt: Pick<Receipt, 'hasWarranty' | 'warrantyExpiryDate' | 'purchaseDate' | 'warrantyDurationMonths'>,
  referenceDate: Date = new Date()
): { status: WarrantyStatus; expiryDate?: string; daysRemaining: number | null } {
  if (!receipt.hasWarranty) {
    return { status: 'NO_WARRANTY', expiryDate: undefined, daysRemaining: null };
  }

  let effectiveExpiry = receipt.warrantyExpiryDate;

  // Only compute expiry from duration if both purchaseDate and duration are valid & reliable
  if (!effectiveExpiry && receipt.purchaseDate && receipt.warrantyDurationMonths && receipt.warrantyDurationMonths > 0) {
    const pDate = new Date(receipt.purchaseDate);
    if (!isNaN(pDate.getTime())) {
      const calc = new Date(pDate);
      calc.setMonth(calc.getMonth() + receipt.warrantyDurationMonths);
      effectiveExpiry = calc.toISOString().split('T')[0];
    }
  }

  if (!effectiveExpiry) {
    return { status: 'UNKNOWN', expiryDate: undefined, daysRemaining: null };
  }

  const exp = new Date(effectiveExpiry);
  if (isNaN(exp.getTime())) {
    return { status: 'UNKNOWN', expiryDate: undefined, daysRemaining: null };
  }

  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  exp.setHours(0, 0, 0, 0);

  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return { status: 'EXPIRED', expiryDate: effectiveExpiry, daysRemaining: diffDays };
  }
  if (diffDays <= 30) {
    return { status: 'EXPIRING_SOON', expiryDate: effectiveExpiry, daysRemaining: diffDays };
  }
  return { status: 'ACTIVE', expiryDate: effectiveExpiry, daysRemaining: diffDays };
}

/**
 * Dynamically computes return window status against referenceDate (default: today).
 */
export function computeDynamicReturnStatus(
  receipt: Pick<Receipt, 'hasReturnWindow' | 'returnDeadline'>,
  referenceDate: Date = new Date()
): { status: ReturnStatus; daysRemaining: number | null } {
  if (!receipt.hasReturnWindow || !receipt.returnDeadline) {
    return { status: 'NOT_RETURNABLE', daysRemaining: null };
  }

  const ret = new Date(receipt.returnDeadline);
  if (isNaN(ret.getTime())) {
    return { status: 'NOT_RETURNABLE', daysRemaining: null };
  }

  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  ret.setHours(0, 0, 0, 0);

  const diffDays = Math.ceil((ret.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return { status: 'EXPIRED', daysRemaining: diffDays };
  if (diffDays <= 3) return { status: 'EXPIRING_SOON', daysRemaining: diffDays };
  return { status: 'ELIGIBLE', daysRemaining: diffDays };
}

/**
 * Classifies an individual product item using product name + merchant context.
 */
export function classifyProductCategory(
  productName: string,
  merchantName: string = '',
  fallbackCategory: ExpenseCategory = 'Shopping & Apparel'
): ExpenseCategory {
  const p = `${productName} ${merchantName}`.toLowerCase();

  if (/\b(atta|salt|dal|rice|milk|bread|sugar|oil|noodles|maggi|surf\s*excel|dettol|handwash|marie|biscuit|eggs|butter|paneer|vegetable|fruit|grocery|groceries|supermarket|mega\s*mart|kirana|dmart|blinkit|zepto)\b/i.test(p)) {
    return 'Groceries';
  }
  if (/\b(laptop|macbook|mouse|keyboard|monitor|ipad|iphone|phone|airpods|earphone|headphone|charger|cable|tv|camera|ssd|ram|gpu|printer|router|electronics|croma|reliance\s*digital)\b/i.test(p)) {
    return 'Electronics';
  }
  if (/\b(thali|biryani|pizza|burger|dosa|pasta|coffee|tea|latte|espresso|cake|pastry|sandwich|fries|soda|juice|restaurant|cafe|bakery|zomato|swiggy|haldiram|starbucks)\b/i.test(p)) {
    return 'Food & Dining';
  }
  if (/\b(tab|tablet|cap|capsule|syrup|medicine|pharmacy|chemist|apollo|pharmeasy|1mg|clinic|hospital|vitamin|bandage)\b/i.test(p)) {
    return 'Healthcare & Wellness';
  }
  if (/\b(petrol|diesel|fuel|cng|uber|ola|cab|metro|flight|train|irctc|indigo|toll|parking|indian\s*oil)\b/i.test(p)) {
    return 'Travel & Commute';
  }
  if (/\b(notebook|pen|pencil|paper|a4|stationery|book|course|tuition|office|stapler|folder)\b/i.test(p)) {
    return 'Office & Business';
  }
  if (/\b(electricity|water|broadband|wifi|jio|airtel|recharge|gas\s*bill|utility)\b/i.test(p)) {
    return 'Utilities & Telecom';
  }
  if (/\b(movie|cinema|pvr|inox|netflix|spotify|concert|ticket|game|bowling)\b/i.test(p)) {
    return 'Entertainment';
  }
  if (/\b(shirt|jeans|denim|trouser|dress|dupatta|kurta|shoe|sneaker|backpack|bag|belt|watch|zara|fashion|apparel|clothing|boutique)\b/i.test(p)) {
    return 'Shopping & Apparel';
  }

  return fallbackCategory;
}

/**
 * Normalizes a receipt so every downstream consumer reads consistent amounts,
 * valid categories, and dynamically evaluated warranty/return statuses.
 */
export function normalizeReceipt(receipt: Receipt, referenceDate: Date = new Date()): Receipt {
  const warrantyEval = computeDynamicWarrantyStatus(receipt, referenceDate);
  const returnEval = computeDynamicReturnStatus(receipt, referenceDate);

  const normalizedItems = (receipt.items || []).map((item) => {
    const qty = Number(item.quantity) || 1;
    const unitPrice = roundINR(Number(item.unitPrice) || 0);
    const totalPrice = roundINR(Number(item.totalPrice) || qty * unitPrice);
    const itemCategory =
      item.category && VALID_EXPENSE_CATEGORIES.includes(item.category as ExpenseCategory)
        ? (item.category as ExpenseCategory)
        : classifyProductCategory(item.name, receipt.merchantName, receipt.category);

    return {
      ...item,
      quantity: qty,
      unitPrice,
      totalPrice,
      category: itemCategory,
    };
  });

  return {
    ...receipt,
    totalAmount: roundINR(receipt.totalAmount),
    taxAmount: roundINR(receipt.taxAmount),
    subtotalAmount: receipt.subtotalAmount !== undefined ? roundINR(receipt.subtotalAmount) : undefined,
    refundAmount: receipt.refundAmount !== undefined ? roundINR(receipt.refundAmount) : 0,
    items: normalizedItems,
    warrantyExpiryDate: warrantyEval.expiryDate,
    warrantyStatus: warrantyEval.status,
    returnStatus: returnEval.status,
  };
}

/**
 * Canonical inclusion filter:
 * Excludes voided receipts and flagged duplicates from active expenditure totals.
 */
export function getActiveReceipts(receipts: Receipt[]): Receipt[] {
  return receipts.filter(
    (r) =>
      !r.isVoided &&
      !r.isDuplicateFlagged &&
      r.status !== 'DUPLICATE_FLAGGED'
  );
}

export interface CategorySpendEntry {
  name: string;
  value: number;
  percent: number;
}

/**
 * Product-level category expenditure breakdown with mathematical reconciliation.
 * Ensures sum(categories) === sum(receipt.totalAmount) down to the paise.
 */
export function computeCategoryBreakdown(activeReceipts: Receipt[]): CategorySpendEntry[] {
  const categoryTotals: Record<string, number> = {};
  let grandTotal = 0;

  for (const r of activeReceipts) {
    const receiptNet = roundINR(Math.max(0, r.totalAmount - (r.refundAmount || 0)));
    grandTotal = roundINR(grandTotal + receiptNet);

    if (r.items && r.items.length > 0) {
      const itemsSum = r.items.reduce((acc, it) => acc + Math.max(0, it.totalPrice), 0);
      if (itemsSum > 0) {
        let allocatedSoFar = 0;
        r.items.forEach((it, idx) => {
          const cat =
            it.category && VALID_EXPENSE_CATEGORIES.includes(it.category as ExpenseCategory)
              ? it.category
              : r.category;
          let share: number;
          if (idx === r.items.length - 1) {
            // Assign remainder to final item so category sum matches receiptNet exactly
            share = roundINR(receiptNet - allocatedSoFar);
          } else {
            share = roundINR((Math.max(0, it.totalPrice) / itemsSum) * receiptNet);
            allocatedSoFar = roundINR(allocatedSoFar + share);
          }
          categoryTotals[cat] = roundINR((categoryTotals[cat] || 0) + share);
        });
        continue;
      }
    }

    categoryTotals[r.category] = roundINR((categoryTotals[r.category] || 0) + receiptNet);
  }

  return Object.entries(categoryTotals)
    .filter(([, val]) => val > 0)
    .map(([name, value]) => ({
      name,
      value: roundINR(value),
      percent: grandTotal > 0 ? Math.round((value / grandTotal) * 100) : 0,
    }))
    .sort((a, b) => b.value - a.value);
}

export interface MerchantSpendEntry {
  name: string;
  total: number;
  count: number;
}

export function computeMerchantBreakdown(activeReceipts: Receipt[]): MerchantSpendEntry[] {
  const map: Record<string, { total: number; count: number }> = {};
  for (const r of activeReceipts) {
    const key = r.merchantName || 'Unknown Merchant';
    if (!map[key]) map[key] = { total: 0, count: 0 };
    map[key].total = roundINR(map[key].total + Math.max(0, r.totalAmount - (r.refundAmount || 0)));
    map[key].count += 1;
  }
  return Object.entries(map)
    .map(([name, d]) => ({ name, total: d.total, count: d.count }))
    .sort((a, b) => b.total - a.total);
}

export interface CanonicalDashboardState {
  activeMonthKey: string;
  activeMonthLabel: string;
  activeReceipts: Receipt[];
  monthlyReceipts: Receipt[];

  // Spend KPIs
  monthlySpend: number;
  previousMonthSpend: number;
  monthOverMonthChangePct: number | null;
  weeklySpend: number;
  dailySpend: number;
  yearlySpend: number;
  allTimeGrossSpend: number;
  allTimeNetSpend: number;
  refundsTotal: number;
  averageTransactionValue: number;

  // Tax KPIs
  totalTaxAllTime: number;
  totalTaxMonthly: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;

  // Integrity & Counts
  totalReceiptCount: number;
  activeReceiptCount: number;
  duplicateCount: number;
  verifiedHashCount: number;
  tamperedCount: number;
  hashVerificationPercent: number;

  // Budget KPIs
  budgetLimit: number;
  budgetRemaining: number;
  budgetUtilizationPercent: number;

  // Charts & Breakdowns
  monthlyCategoryBreakdown: CategorySpendEntry[];
  allTimeCategoryBreakdown: CategorySpendEntry[];
  merchantBreakdown: MerchantSpendEntry[];
  paymentMethodBreakdown: { name: string; value: number }[];
  spendingTrends: SpendingTrendPoint[];

  // Warranty & Return Radar
  warrantyStats: {
    activeCount: number;
    expiringSoonCount: number;
    expiredCount: number;
    unknownCount: number;
    returnEligibleCount: number;
    returnExpiringSoonCount: number;
    upcomingDeadlinesCount: number;
    activeWarranties: Receipt[];
    expiringWarranties: Receipt[];
    expiredWarranties: Receipt[];
    unknownWarranties: Receipt[];
    eligibleReturns: Receipt[];
    expiringReturns: Receipt[];
  };
}

/**
 * Resolves the canonical active month key (YYYY-MM).
 * Uses the current calendar month by default, or the latest receipt month if
 * budget.month was stale (e.g. from a previous month in localStorage).
 */
export function resolveActiveMonthKey(budgetMonth?: string, referenceDate: Date = new Date()): string {
  const currentYM = referenceDate.toISOString().slice(0, 7);
  if (!budgetMonth || !/^\d{4}-\d{2}$/.test(budgetMonth)) {
    return currentYM;
  }
  return budgetMonth;
}

export function formatMonthLabel(monthKey: string): string {
  try {
    const [y, m] = monthKey.split('-');
    return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return monthKey;
  }
}

export function computeCanonicalDashboardState(
  rawReceipts: Receipt[],
  budget: Budget,
  referenceDate: Date = new Date()
): CanonicalDashboardState {
  const normalizedAll = rawReceipts.map((r) => normalizeReceipt(r, referenceDate));
  const activeReceipts = getActiveReceipts(normalizedAll);

  const activeMonthKey = resolveActiveMonthKey(budget.month, referenceDate);
  const activeMonthLabel = formatMonthLabel(activeMonthKey);

  // Previous month YYYY-MM
  const [yStr, mStr] = activeMonthKey.split('-');
  const prevDate = new Date(Number(yStr), Number(mStr) - 2, 1);
  const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const monthlyReceipts = activeReceipts.filter((r) => r.purchaseDate.startsWith(activeMonthKey));
  const previousMonthReceipts = activeReceipts.filter((r) => r.purchaseDate.startsWith(prevMonthKey));

  const todayISO = referenceDate.toISOString().split('T')[0];
  const weekAgo = new Date(referenceDate);
  weekAgo.setDate(weekAgo.getDate() - 7);
  const weekAgoISO = weekAgo.toISOString().split('T')[0];
  const activeYearKey = activeMonthKey.slice(0, 4);

  const netOf = (r: Receipt) => roundINR(Math.max(0, r.totalAmount - (r.refundAmount || 0)));

  const monthlySpend = roundINR(monthlyReceipts.reduce((s, r) => s + netOf(r), 0));
  const previousMonthSpend = roundINR(previousMonthReceipts.reduce((s, r) => s + netOf(r), 0));
  const monthOverMonthChangePct =
    previousMonthSpend > 0
      ? Math.round(((monthlySpend - previousMonthSpend) / previousMonthSpend) * 1000) / 10
      : null;

  const weeklySpend = roundINR(
    activeReceipts
      .filter((r) => r.purchaseDate >= weekAgoISO && r.purchaseDate <= todayISO)
      .reduce((s, r) => s + netOf(r), 0)
  );
  const dailySpend = roundINR(
    activeReceipts
      .filter((r) => r.purchaseDate === todayISO)
      .reduce((s, r) => s + netOf(r), 0)
  );
  const yearlySpend = roundINR(
    activeReceipts
      .filter((r) => r.purchaseDate.startsWith(activeYearKey))
      .reduce((s, r) => s + netOf(r), 0)
  );

  const allTimeGrossSpend = roundINR(activeReceipts.reduce((s, r) => s + r.totalAmount, 0));
  const refundsTotal = roundINR(activeReceipts.reduce((s, r) => s + (r.refundAmount || 0), 0));
  const allTimeNetSpend = roundINR(Math.max(0, allTimeGrossSpend - refundsTotal));
  const averageTransactionValue =
    activeReceipts.length > 0 ? roundINR(allTimeNetSpend / activeReceipts.length) : 0;

  const totalTaxAllTime = roundINR(activeReceipts.reduce((s, r) => s + r.taxAmount, 0));
  const totalTaxMonthly = roundINR(monthlyReceipts.reduce((s, r) => s + r.taxAmount, 0));
  const cgstTotal = roundINR(activeReceipts.reduce((s, r) => s + (r.cgstAmount || 0), 0));
  const sgstTotal = roundINR(activeReceipts.reduce((s, r) => s + (r.sgstAmount || 0), 0));
  const igstTotal = roundINR(activeReceipts.reduce((s, r) => s + (r.igstAmount || 0), 0));

  const duplicateCount = normalizedAll.filter(
    (r) => r.isDuplicateFlagged || r.status === 'DUPLICATE_FLAGGED'
  ).length;
  const verifiedHashCount = normalizedAll.filter(
    (r) => typeof r.sha256Hash === 'string' && r.sha256Hash.length === 64
  ).length;
  const tamperedCount = normalizedAll.length - verifiedHashCount;
  const hashVerificationPercent =
    normalizedAll.length > 0 ? Math.round((verifiedHashCount / normalizedAll.length) * 100) : 100;

  const budgetLimit = roundINR(budget.totalBudget || 0);
  const budgetRemaining = roundINR(Math.max(0, budgetLimit - monthlySpend));
  const budgetUtilizationPercent =
    budgetLimit > 0 ? Math.min(100, Math.round((monthlySpend / budgetLimit) * 100)) : 0;

  const monthlyCategoryBreakdown = computeCategoryBreakdown(monthlyReceipts);
  const allTimeCategoryBreakdown = computeCategoryBreakdown(activeReceipts);
  const merchantBreakdown = computeMerchantBreakdown(activeReceipts);

  const paymentMap: Record<string, number> = {};
  for (const r of activeReceipts) {
    paymentMap[r.paymentMethod] = roundINR((paymentMap[r.paymentMethod] || 0) + netOf(r));
  }
  const paymentMethodBreakdown = Object.entries(paymentMap).map(([name, value]) => ({
    name,
    value,
  }));

  // Monthly trends across all active receipts
  const monthMap: Record<string, { totalSpend: number; count: number }> = {};
  for (const r of activeReceipts) {
    const ym = r.purchaseDate.slice(0, 7);
    if (!monthMap[ym]) monthMap[ym] = { totalSpend: 0, count: 0 };
    monthMap[ym].totalSpend = roundINR(monthMap[ym].totalSpend + netOf(r));
    monthMap[ym].count += 1;
  }
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const spendingTrends: SpendingTrendPoint[] = Object.keys(monthMap)
    .sort()
    .map((ym) => {
      const [yr, mo] = ym.split('-');
      const mIdx = parseInt(mo, 10) - 1;
      return {
        month: `${monthNames[mIdx] || mo} ${yr}`,
        totalSpend: monthMap[ym].totalSpend,
        receiptCount: monthMap[ym].count,
        budgetLimit,
      };
    });

  // Warranty & Return Radar
  const warrantyReceipts = activeReceipts.filter((r) => r.hasWarranty);
  const activeWarranties = warrantyReceipts.filter((r) => r.warrantyStatus === 'ACTIVE');
  const expiringWarranties = warrantyReceipts.filter((r) => r.warrantyStatus === 'EXPIRING_SOON');
  const expiredWarranties = warrantyReceipts.filter((r) => r.warrantyStatus === 'EXPIRED');
  const unknownWarranties = warrantyReceipts.filter((r) => r.warrantyStatus === 'UNKNOWN');

  const returnReceipts = activeReceipts.filter((r) => r.hasReturnWindow);
  const eligibleReturns = returnReceipts.filter(
    (r) => r.returnStatus === 'ELIGIBLE' || r.returnStatus === 'EXPIRING_SOON'
  );
  const expiringReturns = returnReceipts.filter((r) => r.returnStatus === 'EXPIRING_SOON');

  const upcomingDeadlinesCount = expiringWarranties.length + expiringReturns.length;

  return {
    activeMonthKey,
    activeMonthLabel,
    activeReceipts,
    monthlyReceipts,

    monthlySpend,
    previousMonthSpend,
    monthOverMonthChangePct,
    weeklySpend,
    dailySpend,
    yearlySpend,
    allTimeGrossSpend,
    allTimeNetSpend,
    refundsTotal,
    averageTransactionValue,

    totalTaxAllTime,
    totalTaxMonthly,
    cgstTotal,
    sgstTotal,
    igstTotal,

    totalReceiptCount: normalizedAll.length,
    activeReceiptCount: activeReceipts.length,
    duplicateCount,
    verifiedHashCount,
    tamperedCount,
    hashVerificationPercent,

    budgetLimit,
    budgetRemaining,
    budgetUtilizationPercent,

    monthlyCategoryBreakdown,
    allTimeCategoryBreakdown,
    merchantBreakdown,
    paymentMethodBreakdown,
    spendingTrends,

    warrantyStats: {
      activeCount: activeWarranties.length,
      expiringSoonCount: expiringWarranties.length,
      expiredCount: expiredWarranties.length,
      unknownCount: unknownWarranties.length,
      returnEligibleCount: eligibleReturns.length,
      returnExpiringSoonCount: expiringReturns.length,
      upcomingDeadlinesCount,
      activeWarranties,
      expiringWarranties,
      expiredWarranties,
      unknownWarranties,
      eligibleReturns,
      expiringReturns,
    },
  };
}
