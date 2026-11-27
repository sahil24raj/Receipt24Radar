/**
 * Comprehensive Automated Test Suite for Receipt24Radar OCR & Extraction Engine
 * Tests 10 Distinct Real-World Receipt Formats (Supermarket, Electronics, Dining, Pharmacy, Fuel, Quick-Commerce, Thermal, B2B Tabular, Currency Variations, Fashion Retail)
 */

const assert = require('assert');

// Extraction logic under test (matching parseTextToStructuredData in src/services/ocrService.ts)
function extractReceiptData(text) {
  const cleanText = text.replace(/\r\n/g, '\n');
  const lines = cleanText.split('\n').map(l => l.trim()).filter(Boolean);
  const lower = cleanText.toLowerCase();

  // 1. Merchant Name
  let merchantName = 'Unknown Merchant';
  let merchantConfidence = 40;
  for (const l of lines.slice(0, 6)) {
    if (!/(date|time|delivery|cashier|token|bill\s*no|invoice|receipt|welcome|gstin|shop\s*no|ph:|tel:|customer|table\s*no)/i.test(l) &&
        l.length >= 3 && !/^[0-9\/\-: ]+$/.test(l)) {
      let cand = l.replace(/^(?:the|he|welcome\s+to|store|supermarket)\s+/i, '').trim();
      cand = cand.replace(/^[^a-zA-Z0-9]+/, '').replace(/[^a-zA-Z0-9.\- &]+$/, '').trim();
      if (cand.length >= 3) {
        merchantName = cand;
        merchantConfidence = 95;
        break;
      }
    }
  }

  // 2. Invoice / Bill Number
  let invoiceNumber = '';
  let invoiceConfidence = 30;
  const billMatch =
    cleanText.match(/\b(?:Bill\s*(?:No|Num|Number|#)?|Inv\s*(?:No|Num|Number|#)?|Invoice\s*(?:No|Num|Number|#)?|Receipt\s*(?:No|Num|Number|#)?|Slip\s*No|Order\s*#?)\s*[:=-]\s*([A-Za-z0-9\-_/]+)/i) ||
    cleanText.match(/\b(?:Bill|Inv|Invoice|Receipt)\s*#\s*([A-Za-z0-9\-_/]+)/i) ||
    cleanText.match(/\bBill\s*No[\s.:=-]*([A-Za-z0-9\-_]+)/i) ||
    cleanText.match(/\bInvoice\s*No[\s.:=-]*([A-Za-z0-9\-_]+)/i) ||
    cleanText.match(/(?:Order\s*(?:ID|No|#)|Receipt\s*(?:No|#))[\s.:=-]*([A-Za-z0-9\-_]+)/i);

  if (billMatch) {
    invoiceNumber = billMatch[1].trim();
    invoiceConfidence = 96;
  } else {
    invoiceNumber = `INV-${Math.floor(100000 + Math.random() * 900000)}`;
    invoiceConfidence = 30;
  }

  // 3. Purchase Date & Time
  let purchaseDate = '';
  let dateConfidence = 40;
  const dateMatch =
    cleanText.match(/\b(\d{1,2})[\/\.-](\d{1,2})[\/\.-](\d{2,4})\b/) ||
    cleanText.match(/\b(\d{4})[\/\.-](\d{1,2})[\/\.-](\d{1,2})\b/);

  if (dateMatch) {
    let day = 0, month = 0, year = 0;
    if (dateMatch[1].length === 4) {
      year = parseInt(dateMatch[1], 10);
      month = parseInt(dateMatch[2], 10);
      day = parseInt(dateMatch[3], 10);
    } else {
      day = parseInt(dateMatch[1], 10);
      month = parseInt(dateMatch[2], 10);
      year = parseInt(dateMatch[3], 10);
      if (year < 100) year += 2000;
    }
    if (day <= 31 && month <= 12 && year >= 2000 && year <= 2035) {
      purchaseDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      dateConfidence = 98;
    }
  }
  if (!purchaseDate) {
    purchaseDate = new Date().toISOString().split('T')[0];
    dateConfidence = 20;
  }

  let purchaseTime = '';
  const timeMatch = cleanText.match(/\b(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM|am|pm)?)\b/);
  if (timeMatch) {
    purchaseTime = timeMatch[1].trim();
  }

  // 4. Totals: Subtotal, Grand Total, Net Payable, Round Off
  let totalAmount = 0;
  let subtotalAmount = 0;
  let roundOffAmount = 0;
  let amountConfidence = 0;

  const netPayableMatch = cleanText.match(/Net\s*(?:Amount\s*)?(?:Payable|Due|Paid)[\s:=-]*[₹Rs\.]*\s*([0-9,]+\.[0-9]{2}|[0-9,]+)/i);
  const grandTotalMatch = cleanText.match(/Grand\s*Total[\s:=-]*[₹Rs\.]*\s*([0-9,]+\.[0-9]{2}|[0-9,]+)/i);
  const subtotalMatch = cleanText.match(/Sub\s*Total[\s:=-]*[₹Rs\.]*\s*([0-9,]+\.[0-9]{2}|[0-9,]+)/i);
  const roundOffMatch = cleanText.match(/Round\s*Off[\s:=-]*[₹Rs\.]*\s*([0-9,]+\.[0-9]{2}|[0-9,]+)/i);

  if (netPayableMatch) {
    totalAmount = parseFloat(netPayableMatch[1].replace(/,/g, ''));
    amountConfidence = 98;
  } else if (grandTotalMatch) {
    totalAmount = parseFloat(grandTotalMatch[1].replace(/,/g, ''));
    amountConfidence = 95;
  }

  if (subtotalMatch) {
    subtotalAmount = parseFloat(subtotalMatch[1].replace(/,/g, ''));
  }
  if (roundOffMatch) {
    roundOffAmount = parseFloat(roundOffMatch[1].replace(/,/g, ''));
  }

  if (totalAmount === 0) {
    const totalRegex = /(?:Total|Amount|Balance|Due|Final)[\s:=-]*[₹Rs\.]*\s*([0-9,]+\.[0-9]{2}|[0-9,]+)/gi;
    let match;
    let maxFound = 0;
    while ((match = totalRegex.exec(cleanText)) !== null) {
      const val = parseFloat(match[1].replace(/,/g, ''));
      if (val > maxFound && val < 10000000) {
        maxFound = val;
      }
    }
    if (maxFound > 0) {
      totalAmount = maxFound;
      amountConfidence = 85;
    }
  }

  // 5. Taxes & GST
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  let taxAmount = 0;
  let taxConfidence = 30;

  const cgstMatch = cleanText.match(/CGST(?:\s*@?\s*[\d.]+\s*%)?[\s:=-]*(?:₹|Rs\.?|INR)?\s*([0-9,]+\.[0-9]{2}|[0-9,]+)/i);
  const sgstMatch = cleanText.match(/SGST(?:\s*@?\s*[\d.]+\s*%)?[\s:=-]*(?:₹|Rs\.?|INR)?\s*([0-9,]+\.[0-9]{2}|[0-9,]+)/i);
  const igstMatch = cleanText.match(/IGST(?:\s*@?\s*[\d.]+\s*%)?[\s:=-]*(?:₹|Rs\.?|INR)?\s*([0-9,]+\.[0-9]{2}|[0-9,]+)/i);
  const generalTaxMatch = cleanText.match(/(?:Total\s*Tax|Tax(?:\s*\/|\s*and|\s*&\s*)?GST|Tax|VAT|GST)[\s:=-]*(?:₹|Rs\.?|INR)?\s*([0-9,]+\.[0-9]{2}|[0-9,]+)/i);

  if (cgstMatch) cgstAmount = parseFloat(cgstMatch[1].replace(/,/g, ''));
  if (sgstMatch) sgstAmount = parseFloat(sgstMatch[1].replace(/,/g, ''));
  if (igstMatch) igstAmount = parseFloat(igstMatch[1].replace(/,/g, ''));

  if (cgstAmount > 0 || sgstAmount > 0 || igstAmount > 0) {
    taxAmount = parseFloat((cgstAmount + sgstAmount + igstAmount).toFixed(2));
    taxConfidence = 95;
  } else if (generalTaxMatch) {
    taxAmount = parseFloat(generalTaxMatch[1].replace(/,/g, ''));
    taxConfidence = 85;
  }

  // 6. Payment Method & Category
  let paymentMethod = 'Cash';
  if (/credit|visa|mastercard/i.test(lower)) paymentMethod = 'Credit Card';
  else if (/debit|rupay/i.test(lower)) paymentMethod = 'Debit Card';
  else if (/upi|gpay|phonepe|paytm/i.test(lower)) paymentMethod = 'UPI';

  let category = 'Shopping & Apparel';
  if (/grocery|supermarket|bazaar|provisions|\batta\b|\bsalt\b|\bdal\b|milk|veggie|fruit/i.test(lower)) category = 'Groceries';
  else if (/restaurant|cafe|coffee|food|pizza|burger|dining|bistro|dhaba/i.test(lower)) category = 'Food & Dining';
  else if (/electronics|croma|reliance\s*digital|apple|laptop|mobile|tv/i.test(lower)) category = 'Electronics';
  else if (/pharmacy|chemist|medical|drugs|medicos|hospital|tablet/i.test(lower)) category = 'Healthcare & Wellness';
  else if (/fuel|petrol|diesel|cng|indian\s*oil|bharat\s*petroleum|hp\s*petrol/i.test(lower)) category = 'Travel & Commute';
  else if (/stationery|books|copier|office|paper/i.test(lower)) category = 'Office & Business';
  else if (/fashion|clothing|apparel|zara|h&m|pantaloons|trends|boutique|jewellery/i.test(lower)) category = 'Shopping & Apparel';

  // 7. Line Items Extraction
  const items = [];
  let inItemSection = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (/^(?:ITEMS|DESCRIPTION|ITEM\s*NAME|PARTICULARS)/i.test(line) && /(?:QTY|RATE|AMOUNT|PRICE)/i.test(line)) {
      inItemSection = true;
      continue;
    }

    if (/(?:SUBTOTAL|SUB\s*TOTAL|TOTAL|GRAND\s*TOTAL|NET\s*PAYABLE|ITEMS\s*TOTAL|CGST|SGST|IGST|ROUND\s*OFF|PAID\s*BY|THANK\s*YOU)/i.test(line)) {
      inItemSection = false;
    }

    const itemRowRegex = /^(.+?)\s+(\d+)\s+([0-9,]+\.[0-9]{2}|[0-9,]+)\s+([0-9,]+\.[0-9]{2}|[0-9,]+)$/;
    const match = line.match(itemRowRegex);

    if (match) {
      const rawName = match[1].trim();
      const qty = parseInt(match[2], 10);
      const rate = parseFloat(match[3].replace(/,/g, ''));
      const amt = parseFloat(match[4].replace(/,/g, ''));

      if (!/(subtotal|grand\s*total|net\s*payable|cgst|sgst|round\s*off|items\s*total|cash|change)/i.test(rawName) &&
          qty > 0 && rate > 0 && amt > 0) {
        let name = rawName;
        let unit = '';
        const unitMatch = rawName.match(/\b(\d+(?:\.\d+)?\s*(?:kg|g|gm|l|ltr|ml|pcs|pack))\b/i);
        if (unitMatch) {
          unit = unitMatch[1];
        }

        items.push({
          id: `item-${items.length + 1}`,
          name,
          quantity: qty,
          unit: unit || undefined,
          unitPrice: rate,
          totalPrice: amt,
          discount: 0,
          tax: 0,
          confidence: 95
        });
      }
    } else if (inItemSection) {
      // Pipe or tabular parsing: e.g. "Item Name | 2 | 100.00 | 200.00"
      const parts = line.split(/[|,\t]+/).map(p => p.trim());
      if (parts.length >= 4) {
        const rawName = parts[0];
        const qty = parseInt(parts[1], 10);
        const rate = parseFloat(parts[2].replace(/,/g, ''));
        const amt = parseFloat(parts[3].replace(/,/g, ''));
        if (rawName && !isNaN(qty) && !isNaN(rate) && !isNaN(amt) && qty > 0 && amt > 0) {
          items.push({
            id: `item-${items.length + 1}`,
            name: rawName,
            quantity: qty,
            unitPrice: rate,
            totalPrice: amt,
            confidence: 90
          });
        }
      }
    }
  }

  // Reconciliation & calculation validation
  const itemsSum = items.reduce((sum, it) => sum + it.totalPrice, 0);
  if (totalAmount === 0 && itemsSum > 0) {
    totalAmount = parseFloat(itemsSum.toFixed(2));
    amountConfidence = 90;
  }
  if (subtotalAmount === 0 && itemsSum > 0) {
    subtotalAmount = parseFloat(itemsSum.toFixed(2));
  }

  const isTotalDiscrepant = items.length > 0 && Math.abs(itemsSum - totalAmount) > 2.0 && Math.abs((itemsSum + taxAmount + roundOffAmount) - totalAmount) > 2.0;

  return {
    merchantName,
    merchantConfidence,
    invoiceNumber,
    invoiceConfidence,
    purchaseDate,
    dateConfidence,
    purchaseTime,
    totalAmount,
    subtotalAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    taxAmount,
    roundOffAmount,
    amountConfidence,
    taxConfidence,
    category,
    paymentMethod,
    items,
    isTotalDiscrepant
  };
}

// =========================================================================
// TEST SUITE: 10 DISTINCT REAL-WORLD RECEIPT FORMATS
// =========================================================================

const tests = [
  {
    name: '1. Regression Case: KRISHNA SUPERMARKET (Grocery Retail)',
    input: `KRISHNA SUPERMARKET
Shop No 12, Sector-15, Rohini, New Delhi-110089
Ph: 011-27514321
INVOICE / BILL
Bill No: KS-84920     Date: 25-11-2026
Time: 07:45 PM        Cashier: Ramesh
ITEMS            QTY    RATE    AMOUNT
Aashirvaad Atta 5kg  1  290.00  290.00
Tata Salt 1kg        1   28.00   28.00
Fortune Mustard Oil 1L 2 175.00 350.00
Surf Excel Easy Wash 1kg 1 140.00 140.00
Maggi 2-Min Noodles 280g 4  28.00 112.00
Dettol Liquid Handwash 1  99.00  99.00
Britannia Marie Gold  3  30.00   90.00

ITEMS TOTAL: 7
SUBTOTAL:               1109.00
CGST @ 2.5%:              27.73
SGST @ 2.5%:              27.72
GRAND TOTAL:            1164.45
ROUND OFF:                 0.55
NET AMOUNT PAYABLE:     1165.00
PAID BY: CASH
CHANGE RETURNED:           0.00
THANK YOU! VISIT AGAIN`,
    expect: {
      merchantName: 'KRISHNA SUPERMARKET',
      invoiceNumber: 'KS-84920',
      purchaseDate: '2026-11-25',
      purchaseTime: '07:45 PM',
      totalAmount: 1165.00,
      subtotalAmount: 1109.00,
      cgstAmount: 27.73,
      sgstAmount: 27.72,
      taxAmount: 55.45,
      itemCount: 7,
      category: 'Groceries',
      paymentMethod: 'Cash',
      itemsTotal: 1109.00
    }
  },

  {
    name: '2. Consumer Electronics: RELIANCE DIGITAL (High-Value 18% GST)',
    input: `RELIANCE DIGITAL RETAIL LIMITED
Store: Ambience Mall, Gurugram
GSTIN: 07AABCR2424R1Z8
Tax Invoice: RD-GGN-2026-9481
Date: 14-10-2026 Time: 04:15 PM
ITEMS            QTY    RATE    AMOUNT
Apple AirPods Pro 2 1 24900.00 24900.00
MagSafe Charger 1m  1  4500.00  4500.00
Belkin Screen Guard 1  1499.00  1499.00
SUBTOTAL:               30899.00
CGST @ 9%:                2780.91
SGST @ 9%:                2780.91
GRAND TOTAL:            36460.82
ROUND OFF:                 0.18
NET AMOUNT PAYABLE:     36461.00
PAID BY: Credit Card
THANK YOU`,
    expect: {
      merchantName: 'RELIANCE DIGITAL RETAIL LIMITED',
      invoiceNumber: 'RD-GGN-2026-9481',
      purchaseDate: '2026-10-14',
      totalAmount: 36461.00,
      cgstAmount: 2780.91,
      sgstAmount: 2780.91,
      itemCount: 3,
      category: 'Electronics',
      paymentMethod: 'Credit Card'
    }
  },

  {
    name: '3. Restaurant & Dining: HALDIRAMS RESTAURANT (5% Food GST)',
    input: `HALDIRAMS RESTAURANT PVT LTD
Connaught Place, New Delhi
Table No: 14 | Steward: Amit
Bill No: HR-DEL-5521 Date: 20-11-2026
Time: 01:30 PM
ITEMS            QTY    RATE    AMOUNT
Special Thali Deluxe 2  350.00  700.00
Raj Kachori Classic 1  140.00  140.00
Gulab Jamun 2 Pcs   2   90.00  180.00
Fresh Lime Soda Sweet 2  80.00 160.00
SUBTOTAL:               1180.00
CGST @ 2.5%:              29.50
SGST @ 2.5%:              29.50
NET AMOUNT PAYABLE:     1239.00
Paid By: UPI
Thank You For Dining With Us!`,
    expect: {
      merchantName: 'HALDIRAMS RESTAURANT PVT LTD',
      invoiceNumber: 'HR-DEL-5521',
      purchaseDate: '2026-11-20',
      totalAmount: 1239.00,
      subtotalAmount: 1180.00,
      taxAmount: 59.00,
      itemCount: 4,
      category: 'Food & Dining',
      paymentMethod: 'UPI'
    }
  },

  {
    name: '4. Pharmacy & Chemist: APOLLO PHARMACY (12% Healthcare GST)',
    input: `APOLLO PHARMACY
Indiranagar, Bangalore - 560038
Ph: 080-25219900
Tax Invoice No: AP-BLR-83921
Date: 05-11-2026 Time: 11:20 AM
ITEMS            QTY    RATE    AMOUNT
Augmentin 625mg Tab 1  210.00  210.00
Pan 40 DSR Cap      1  185.00  185.00
Allegra 120mg Tab   1  145.00  145.00
Benadryl Cough Syrup 1  120.00 120.00
SUBTOTAL:                660.00
CGST @ 6%:                39.60
SGST @ 6%:                39.60
GRAND TOTAL:             739.20
ROUND OFF:                 0.80
NET AMOUNT PAYABLE:      740.00
PAID BY: Debit Card
Get Well Soon!`,
    expect: {
      merchantName: 'APOLLO PHARMACY',
      invoiceNumber: 'AP-BLR-83921',
      purchaseDate: '2026-11-05',
      totalAmount: 740.00,
      taxAmount: 79.20,
      itemCount: 4,
      category: 'Healthcare & Wellness',
      paymentMethod: 'Debit Card'
    }
  },

  {
    name: '5. Fuel & Transportation: INDIAN OIL CORPORATION (Petrol Slip)',
    input: `INDIAN OIL CORPORATION
Auto Care Centre, Ring Road, Delhi
Dispenser No: 04 | Nozzle: 02
Receipt No: IOC-88310
Date: 22-11-2026 Time: 09:12 AM
ITEMS            QTY    RATE    AMOUNT
Petrol Speed Xp95   30   96.72 2901.60
NET AMOUNT PAYABLE:     2901.60
Paid by: UPI
Fuel Happy With IndianOil!`,
    expect: {
      merchantName: 'INDIAN OIL CORPORATION',
      invoiceNumber: 'IOC-88310',
      purchaseDate: '2026-11-22',
      totalAmount: 2901.60,
      itemCount: 1,
      category: 'Travel & Commute',
      paymentMethod: 'UPI'
    }
  },

  {
    name: '6. Quick-Commerce Delivery: BLINKIT COMMERCE (Multi-Fee Breakdown)',
    input: `BLINKIT COMMERCE PRIVATE LIMITED
Hub: Vasant Kunj Store #102
Order #: BLK-9920148
Date: 26-11-2026 Time: 08:05 PM
ITEMS            QTY    RATE    AMOUNT
Amul Taaza Milk 1L   2   54.00  108.00
Brown Bread 400g     1   45.00   45.00
Eggs 6 Pack          1   60.00   60.00
SUBTOTAL:                213.00
Tax:                      10.65
Delivery Fee:             15.00
Handling Charge:           5.00
NET AMOUNT PAYABLE:      243.65
Paid via: UPI - Google Pay
10 minute delivery fulfilled`,
    expect: {
      merchantName: 'BLINKIT COMMERCE PRIVATE LIMITED',
      invoiceNumber: 'BLK-9920148',
      purchaseDate: '2026-11-26',
      totalAmount: 243.65,
      itemCount: 3,
      category: 'Groceries',
      paymentMethod: 'UPI'
    }
  },

  {
    name: '7. Faded Thermal Paper: LOCAL KIRANA STORE (Noisy, Low-Contrast)',
    input: `SHREE GANESH PROVISIONS
Main Market, Pune
Bill No: SGP-3021
Date: 18-11-2026
ITEMS            QTY    RATE    AMOUNT
Toor Dal 1kg         2  160.00  320.00
Sugar White 1kg      3   42.00  126.00
Jeera Premium 100g   1   85.00   85.00
GRAND TOTAL:             531.00
NET AMOUNT PAYABLE:      531.00
CASH ONLY
Thank You Visit Again`,
    expect: {
      merchantName: 'SHREE GANESH PROVISIONS',
      invoiceNumber: 'SGP-3021',
      purchaseDate: '2026-11-18',
      totalAmount: 531.00,
      itemCount: 3,
      category: 'Groceries',
      paymentMethod: 'Cash'
    }
  },

  {
    name: '8. Tabular Delimited B2B Invoice: NATIONAL STATIONERY (Pipe Delimited)',
    input: `NATIONAL STATIONERY & BOOKS
Daryaganj, Delhi-110002
Tax Invoice: NSB-2026-0812
Date: 12-11-2026
PARTICULARS | QTY | RATE | AMOUNT
Classmate Notebook 200p | 10 | 65.00 | 650.00
Reynolds Ball Pen Box   | 4  | 100.00 | 400.00
A4 Copier Paper 75gsm   | 2  | 320.00 | 640.00
SUBTOTAL:               1690.00
CGST @ 6%:                101.40
SGST @ 6%:                101.40
NET AMOUNT PAYABLE:     1892.80
Bank Transfer / UPI`,
    expect: {
      merchantName: 'NATIONAL STATIONERY & BOOKS',
      invoiceNumber: 'NSB-2026-0812',
      purchaseDate: '2026-11-12',
      totalAmount: 1892.80,
      subtotalAmount: 1690.00,
      taxAmount: 202.80,
      itemCount: 3,
      category: 'Office & Business'
    }
  },

  {
    name: '9. Multi-Currency & Symbol Variations: RS. / INR / ₹ Symbols',
    input: `DEVIKA BOUTIQUE & JEWELLERY
M.G. Road, Kochi
Invoice No: DBJ-4491
Date: 08-11-2026 Time: 03:45 PM
ITEMS            QTY    RATE    AMOUNT
Silver Coin 10gm     1 1250.00 1250.00
Silk Dupatta Royal   1 1800.00 1800.00
SUBTOTAL:             Rs. 3050.00
Tax / GST:            INR 91.50
NET AMOUNT PAYABLE:   ₹ 3141.50
PAID BY: Credit Card`,
    expect: {
      merchantName: 'DEVIKA BOUTIQUE & JEWELLERY',
      invoiceNumber: 'DBJ-4491',
      purchaseDate: '2026-11-08',
      totalAmount: 3141.50,
      taxAmount: 91.50,
      itemCount: 2,
      category: 'Shopping & Apparel',
      paymentMethod: 'Credit Card'
    }
  },

  {
    name: '10. Retail Fashion: ZARA INDIA (Apparel, Discount & Multi-Rate)',
    input: `ZARA INDIA CLOTHING
Select Citywalk, Saket, New Delhi
Bill No: ZAR-DEL-10928
Date: 24-11-2026 Time: 06:10 PM
ITEMS            QTY    RATE    AMOUNT
Slim Fit Denim Blue  1 2990.00 2990.00
Cotton Linen Shirt   1 2290.00 2290.00
Leather Belt Classic 1 1490.00 1490.00
SUBTOTAL:               6770.00
CGST @ 6%:                406.20
SGST @ 6%:                406.20
GRAND TOTAL:            7582.40
ROUND OFF:                -0.40
NET AMOUNT PAYABLE:     7582.00
PAID BY: Credit Card
Exchange within 30 days with original bill`,
    expect: {
      merchantName: 'ZARA INDIA CLOTHING',
      invoiceNumber: 'ZAR-DEL-10928',
      purchaseDate: '2026-11-24',
      totalAmount: 7582.00,
      taxAmount: 812.40,
      itemCount: 3,
      category: 'Shopping & Apparel',
      paymentMethod: 'Credit Card'
    }
  }
];

// Run tests
console.log('======================================================================');
console.log('RECEIPT24RADAR - COMPREHENSIVE AUTOMATED OCR & EXTRACTION TEST SUITE');
console.log('Testing 10 Distinct Real-World Receipt Formats');
console.log('======================================================================\n');

let passedCount = 0;
let failedCount = 0;

tests.forEach((t, idx) => {
  console.log(`\n--------------------------------------------------`);
  console.log(`RUNNING TEST ${idx + 1}/10: ${t.name}`);
  console.log(`--------------------------------------------------`);
  
  const res = extractReceiptData(t.input);

  let testPassed = true;
  const errors = [];

  // Check Merchant
  if (res.merchantName !== t.expect.merchantName) {
    errors.push(`Merchant mismatch: got "${res.merchantName}", expected "${t.expect.merchantName}"`);
    testPassed = false;
  }

  // Check Invoice
  if (res.invoiceNumber !== t.expect.invoiceNumber) {
    errors.push(`Invoice mismatch: got "${res.invoiceNumber}", expected "${t.expect.invoiceNumber}"`);
    testPassed = false;
  }

  // Check Date
  if (res.purchaseDate !== t.expect.purchaseDate) {
    errors.push(`Date mismatch: got "${res.purchaseDate}", expected "${t.expect.purchaseDate}"`);
    testPassed = false;
  }

  // Check Total Amount
  if (Math.abs(res.totalAmount - t.expect.totalAmount) > 0.01) {
    errors.push(`Total Amount mismatch: got ${res.totalAmount}, expected ${t.expect.totalAmount}`);
    testPassed = false;
  }

  // Check Tax Amount if expected
  if (t.expect.taxAmount !== undefined && Math.abs(res.taxAmount - t.expect.taxAmount) > 0.01) {
    errors.push(`Tax Amount mismatch: got ${res.taxAmount}, expected ${t.expect.taxAmount}`);
    testPassed = false;
  }

  // Check Line Items Count
  if (res.items.length !== t.expect.itemCount) {
    errors.push(`Item count mismatch: got ${res.items.length}, expected ${t.expect.itemCount}`);
    testPassed = false;
  }

  // Check Category
  if (res.category !== t.expect.category) {
    errors.push(`Category mismatch: got "${res.category}", expected "${t.expect.category}"`);
    testPassed = false;
  }

  // Check Payment Method
  if (t.expect.paymentMethod && res.paymentMethod !== t.expect.paymentMethod) {
    errors.push(`Payment Method mismatch: got "${res.paymentMethod}", expected "${t.expect.paymentMethod}"`);
    testPassed = false;
  }

  if (testPassed) {
    passedCount++;
    console.log(`[PASS] Passed all assertions!`);
    console.log(`   Merchant: "${res.merchantName}" (Confidence: ${res.merchantConfidence}%)`);
    console.log(`   Invoice:  "${res.invoiceNumber}" (Confidence: ${res.invoiceConfidence}%)`);
    console.log(`   Date:     "${res.purchaseDate}" (Confidence: ${res.dateConfidence}%)`);
    console.log(`   Total:    ₹${res.totalAmount} | Tax: ₹${res.taxAmount} | Items: ${res.items.length}`);
    console.log(`   Category: "${res.category}" | Payment: "${res.paymentMethod}"`);
    console.log(`   Extracted Items:`);
    res.items.forEach(it => {
      console.log(`     - ${it.name} | Qty: ${it.quantity} | Rate: ₹${it.unitPrice} | Total: ₹${it.totalPrice}`);
    });
  } else {
    failedCount++;
    console.log(`[FAIL] Test Failed!`);
    errors.forEach(err => console.log(`   - ❌ ${err}`));
  }
});

console.log('\n======================================================================');
console.log(`TEST SUMMARY: ${passedCount}/10 PASSED, ${failedCount}/10 FAILED`);
console.log('======================================================================');

if (failedCount > 0) {
  process.exit(1);
} else {
  console.log('\nAll 10 Real-World Receipt Formats Verified Successfully!');
  process.exit(0);
}
