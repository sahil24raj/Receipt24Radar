const fs = require('fs');

const sampleReceiptText = `KRISHNA SUPERMARKET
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
THANK YOU! VISIT AGAIN`;

// Test parser logic
function testCompleteParser(text) {
  const cleanText = text.replace(/\r\n/g, '\n');
  const lines = cleanText.split('\n').map(l => l.trim()).filter(Boolean);
  const lower = cleanText.toLowerCase();

  // 1. Merchant
  let merchantName = '';
  let merchantConfidence = 40;
  for (const l of lines.slice(0, 5)) {
    if (!/(date|time|delivery|cashier|token|bill\s*no|invoice|receipt|welcome|gstin|shop\s*no|ph:|tel:)/i.test(l) &&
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
    cleanText.match(/\b(?:Bill\s*(?:No|Num|Number|#)?|Inv\s*(?:No|Num|Number|#)?|Invoice\s*(?:No|Num|Number|#)?)\s*[:=-]\s*([A-Za-z0-9\-_/]+)/i) ||
    cleanText.match(/\b(?:Bill|Inv|Invoice)\s*#\s*([A-Za-z0-9\-_/]+)/i) ||
    cleanText.match(/\bBill\s*No[\s.:=-]*([A-Za-z0-9\-_]+)/i) ||
    cleanText.match(/\bInvoice\s*No[\s.:=-]*([A-Za-z0-9\-_]+)/i);

  if (billMatch) {
    invoiceNumber = billMatch[1].trim();
    invoiceConfidence = 96;
  }

  // 3. Date & Time
  let purchaseDate = '';
  let dateConfidence = 40;
  const dateMatch = cleanText.match(/\b(\d{1,2})[\/\.-](\d{1,2})[\/\.-](\d{2,4})\b/);
  if (dateMatch) {
    let day = parseInt(dateMatch[1], 10);
    let month = parseInt(dateMatch[2], 10);
    let year = parseInt(dateMatch[3], 10);
    if (year < 100) year += 2000;
    if (day <= 31 && month <= 12 && year >= 2000 && year <= 2035) {
      purchaseDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      dateConfidence = 98;
    }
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

  // 5. Taxes: CGST, SGST, IGST
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  let taxAmount = 0;

  const cgstMatch = cleanText.match(/CGST(?:\s*@?\s*[\d.]+\s*%)?[\s:=-]*[₹Rs\.]*\s*([0-9,]+\.[0-9]{2})/i);
  const sgstMatch = cleanText.match(/SGST(?:\s*@?\s*[\d.]+\s*%)?[\s:=-]*[₹Rs\.]*\s*([0-9,]+\.[0-9]{2})/i);
  const igstMatch = cleanText.match(/IGST(?:\s*@?\s*[\d.]+\s*%)?[\s:=-]*[₹Rs\.]*\s*([0-9,]+\.[0-9]{2})/i);

  if (cgstMatch) cgstAmount = parseFloat(cgstMatch[1].replace(/,/g, ''));
  if (sgstMatch) sgstAmount = parseFloat(sgstMatch[1].replace(/,/g, ''));
  if (igstMatch) igstAmount = parseFloat(igstMatch[1].replace(/,/g, ''));

  taxAmount = Math.round((cgstAmount + sgstAmount + igstAmount) * 100) / 100;
  const taxConfidence = taxAmount > 0 ? 95 : 50;

  // 6. Line Items Extraction
  const items = [];
  const skipKeywords = [
    'sub total', 'subtotal', 'grand total', 'discount', 'container charge', 'packaging',
    'sgst', 'cgst', 'igst', 'tax', 'round off', 'total qty', 'delivery',
    'cashier', 'bill no', 'token no', 'item qty', 'date:', 'paid via',
    'scan to', 'thank you', 'net amount', 'paid by', 'change returned', 'items total',
    'invoice / bill', 'items qty rate amount', 'shop no', 'ph:'
  ];

  for (const line of lines) {
    const lLower = line.toLowerCase();
    if (skipKeywords.some(k => lLower.includes(k))) continue;

    const cleanLine = line.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();

    // Pattern 1: Name [Unit] Qty Rate Amount (e.g. "Aashirvaad Atta 5kg 1 290.00 290.00")
    const matchA = cleanLine.match(/^(.*?)\s+(\d+)\s+([0-9,]+\.[0-9]{2})\s+([0-9,]+\.[0-9]{2})$/);
    if (matchA && matchA[1].trim().length > 1) {
      const rawName = matchA[1].trim();
      const qty = parseInt(matchA[2], 10);
      const rate = parseFloat(matchA[3].replace(/,/g, ''));
      const amount = parseFloat(matchA[4].replace(/,/g, ''));

      // Extract unit from rawName (e.g. "5kg", "1L", "280g")
      let unit = '';
      const unitMatch = rawName.match(/\b(\d+(?:\.\d+)?\s*(?:kg|g|gm|l|ltr|ml|pack|pcs|pc|box))\b/i);
      if (unitMatch) {
        unit = unitMatch[1];
      }

      items.push({
        id: `item_${items.length + 1}`,
        name: rawName,
        quantity: qty,
        unit,
        unitPrice: rate,
        totalPrice: amount,
        confidence: 95
      });
      continue;
    }
  }

  // Validation
  const itemsSum = Math.round(items.reduce((s, i) => s + i.totalPrice, 0) * 100) / 100;
  const calculatedTotal = Math.round((itemsSum + taxAmount + roundOffAmount) * 100) / 100;
  const isTotalDiscrepant = Math.abs(calculatedTotal - totalAmount) > 1.0;

  return {
    merchantName,
    merchantConfidence,
    invoiceNumber,
    invoiceConfidence,
    purchaseDate,
    purchaseTime,
    dateConfidence,
    totalAmount,
    subtotalAmount,
    amountConfidence,
    taxAmount,
    cgstAmount,
    sgstAmount,
    roundOffAmount,
    taxConfidence,
    items,
    itemsSum,
    calculatedTotal,
    isTotalDiscrepant
  };
}

const res = testCompleteParser(sampleReceiptText);
console.log('Parser Result:');
console.log(JSON.stringify(res, null, 2));
