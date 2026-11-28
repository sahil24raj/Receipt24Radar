/**
 * Phase 9: Single Source of Truth (SSOT) Financial, Category & Warranty Consistency Tests
 * Validates canonical aggregation, decimal reconciliation, duplicate/voided exclusion,
 * product-level category allocation, and dynamic warranty status calculation.
 */

const assert = require('assert');

const roundINR = (val) => Math.round((Number(val) || 0) * 100) / 100;

function computeDynamicWarrantyStatus(receipt, referenceDate) {
  if (!receipt.hasWarranty) return { status: 'NO_WARRANTY', expiryDate: undefined };
  let effectiveExpiry = receipt.warrantyExpiryDate;
  if (!effectiveExpiry && receipt.purchaseDate && receipt.warrantyDurationMonths > 0) {
    const p = new Date(receipt.purchaseDate);
    if (!isNaN(p.getTime())) {
      const c = new Date(p);
      c.setMonth(c.getMonth() + receipt.warrantyDurationMonths);
      effectiveExpiry = c.toISOString().split('T')[0];
    }
  }
  if (!effectiveExpiry) return { status: 'UNKNOWN', expiryDate: undefined };
  const exp = new Date(effectiveExpiry);
  if (isNaN(exp.getTime())) return { status: 'UNKNOWN', expiryDate: undefined };

  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  exp.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { status: 'EXPIRED', expiryDate: effectiveExpiry };
  if (diffDays <= 30) return { status: 'EXPIRING_SOON', expiryDate: effectiveExpiry };
  return { status: 'ACTIVE', expiryDate: effectiveExpiry };
}

function getActiveReceipts(receipts) {
  return receipts.filter(
    (r) => !r.isVoided && !r.isDuplicateFlagged && r.status !== 'DUPLICATE_FLAGGED'
  );
}

function computeCategoryBreakdown(activeReceipts) {
  const categoryTotals = {};
  let grandTotal = 0;
  for (const r of activeReceipts) {
    const receiptNet = roundINR(Math.max(0, r.totalAmount - (r.refundAmount || 0)));
    grandTotal = roundINR(grandTotal + receiptNet);
    if (r.items && r.items.length > 0) {
      const itemsSum = r.items.reduce((acc, it) => acc + Math.max(0, it.totalPrice), 0);
      if (itemsSum > 0) {
        let allocatedSoFar = 0;
        r.items.forEach((it, idx) => {
          const cat = it.category || r.category;
          let share;
          if (idx === r.items.length - 1) {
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
  return { categoryTotals, grandTotal };
}

// =========================================================================
// RUN SSOT TESTS
// =========================================================================

const refDate = new Date('2026-11-28T00:00:00Z');

// 1. Financial Consistency Test: ₹1,000 + ₹2,000 + ₹500 = ₹3,500 (excluding duplicate & voided)
const sampleReceipts = [
  {
    id: 'r1',
    merchantName: 'Store A',
    purchaseDate: '2026-11-10',
    totalAmount: 1000,
    taxAmount: 50,
    category: 'Groceries',
    status: 'VERIFIED',
    hasWarranty: false,
    items: [{ id: 'i1', name: 'Atta', quantity: 1, unitPrice: 1000, totalPrice: 1000, category: 'Groceries' }],
  },
  {
    id: 'r2',
    merchantName: 'Electronics Store',
    purchaseDate: '2026-11-15',
    totalAmount: 2000,
    taxAmount: 300,
    category: 'Electronics',
    status: 'VERIFIED',
    hasWarranty: true,
    warrantyExpiryDate: '2027-11-15', // ACTIVE
    items: [
      { id: 'i2', name: 'Mouse', quantity: 1, unitPrice: 1200, totalPrice: 1200, category: 'Electronics' },
      { id: 'i3', name: 'Backpack', quantity: 1, unitPrice: 800, totalPrice: 800, category: 'Shopping & Apparel' },
    ],
  },
  {
    id: 'r3',
    merchantName: 'Cafe C',
    purchaseDate: '2026-11-20',
    totalAmount: 500,
    taxAmount: 25,
    category: 'Food & Dining',
    status: 'VERIFIED',
    hasWarranty: false,
    items: [],
  },
  {
    id: 'r_dup',
    merchantName: 'Store A Duplicate',
    purchaseDate: '2026-11-10',
    totalAmount: 1000,
    taxAmount: 50,
    category: 'Groceries',
    status: 'DUPLICATE_FLAGGED',
    isDuplicateFlagged: true,
    hasWarranty: false,
    items: [],
  },
  {
    id: 'r_void',
    merchantName: 'Voided Order',
    purchaseDate: '2026-11-12',
    totalAmount: 9999,
    taxAmount: 0,
    category: 'Shopping & Apparel',
    status: 'VERIFIED',
    isVoided: true,
    hasWarranty: false,
    items: [],
  },
];

const active = getActiveReceipts(sampleReceipts);
assert.strictEqual(active.length, 3, 'Duplicate and voided receipts must be excluded');

const totalSpend = roundINR(active.reduce((s, r) => s + r.totalAmount, 0));
assert.strictEqual(totalSpend, 3500, 'Total expenditure must equal ₹3,500');

// 2. Product-level category reconciliation
const { categoryTotals, grandTotal } = computeCategoryBreakdown(active);
assert.strictEqual(grandTotal, 3500);
assert.strictEqual(categoryTotals['Groceries'], 1000);
assert.strictEqual(categoryTotals['Electronics'], 1200);
assert.strictEqual(categoryTotals['Shopping & Apparel'], 800);
assert.strictEqual(categoryTotals['Food & Dining'], 500);
const sumOfCategories = roundINR(Object.values(categoryTotals).reduce((a, b) => a + b, 0));
assert.strictEqual(sumOfCategories, totalSpend, 'Category totals must reconcile 100% with total expenditure');

// 3. Warranty Status Logic (ACTIVE, EXPIRING_SOON, EXPIRED, UNKNOWN, NO_WARRANTY)
assert.strictEqual(
  computeDynamicWarrantyStatus({ hasWarranty: true, warrantyExpiryDate: '2027-11-15' }, refDate).status,
  'ACTIVE'
);
assert.strictEqual(
  computeDynamicWarrantyStatus({ hasWarranty: true, warrantyExpiryDate: '2026-12-10' }, refDate).status,
  'EXPIRING_SOON'
);
assert.strictEqual(
  computeDynamicWarrantyStatus({ hasWarranty: true, warrantyExpiryDate: '2026-11-01' }, refDate).status,
  'EXPIRED'
);
assert.strictEqual(
  computeDynamicWarrantyStatus({ hasWarranty: true, warrantyExpiryDate: undefined, purchaseDate: '2026-11-10' }, refDate).status,
  'UNKNOWN',
  'Missing warranty expiry/duration must NEVER be classified as ACTIVE'
);
assert.strictEqual(
  computeDynamicWarrantyStatus({ hasWarranty: true, purchaseDate: '2026-01-01', warrantyDurationMonths: 12 }, refDate).status,
  'ACTIVE'
);
assert.strictEqual(
  computeDynamicWarrantyStatus({ hasWarranty: false }, refDate).status,
  'NO_WARRANTY'
);

// 4. Mutation / Edit Synchronization Check
const edited = active.map((r) => (r.id === 'r3' ? { ...r, totalAmount: 750 } : r));
const editedTotal = roundINR(edited.reduce((s, r) => s + r.totalAmount, 0));
assert.strictEqual(editedTotal, 3750);

// 5. Deletion Check
const afterDelete = active.filter((r) => r.id !== 'r1');
assert.strictEqual(roundINR(afterDelete.reduce((s, r) => s + r.totalAmount, 0)), 2500);

console.log('======================================================================');
console.log('SSOT FINANCIAL, CATEGORY & WARRANTY CONSISTENCY SUITE: ALL PASSED!');
console.log('======================================================================');
