const fs = require("fs");
const path = require("path");
const Tesseract = require("tesseract.js");

/**
 * Clean and normalize text lines
 */
function cleanLines(text) {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function toMoney(value) {
  if (value === undefined || value === null || value === "") return 0;
  const cleaned = String(value).replace(/[^\d.-]/g, "");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

function normalizeChargeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isAdditionalChargeName(name) {
  const normalized = normalizeChargeText(name);
  if (!normalized) return false;

  const chargePatterns = [
    /\bfr(?:ei|ie|e)?ght\b/,
    /\btransport(?:ation)?\b/,
    /\bcarriage\b/,
    /\bloading\b/,
    /\bunloading\b/,
    /\bpacking\b/,
    /\bdelivery\b/,
    /\bshipping\b/,
    /\bhandling\b/,
    /\bcourier\b/,
    /\blogistics?\b/,
    /\bhamali\b/,
  ];

  return chargePatterns.some((pattern) => pattern.test(normalized));
}

function makeValidationStatus(normalized) {
  const itemsSubtotal = toMoney(
    normalized.items.reduce((sum, item) => sum + toMoney(item.amount), 0)
  );
  const chargesSubtotal = toMoney(
    normalized.additionalCharges.reduce(
      (sum, charge) => sum + toMoney(charge.amount),
      0
    )
  );
  const taxableTotal = toMoney(itemsSubtotal + chargesSubtotal);
  const calculatedTax = toMoney(
    [...normalized.items, ...normalized.additionalCharges].reduce(
      (sum, line) => sum + (toMoney(line.amount) * toMoney(line.gstRate)) / 100,
      0
    )
  );
  const extractedTax = toMoney(
    normalized.cgst + normalized.sgst + normalized.igst
  );
  const extractedTaxable = toMoney(normalized.subtotal);
  const calculatedTotal = toMoney(
    taxableTotal + extractedTax + toMoney(normalized.roundOff)
  );
  const totalDifference = toMoney(calculatedTotal - toMoney(normalized.total));

  return {
    itemsSubtotal,
    chargesSubtotal,
    taxableTotal,
    calculatedTax,
    extractedTax,
    calculatedTotal,
    totalDifference,
    matches: {
      taxable:
        extractedTaxable === 0 ||
        Math.abs(taxableTotal - extractedTaxable) <= 0.05,
      tax:
        extractedTax === 0 || Math.abs(calculatedTax - extractedTax) <= 0.05,
      total:
        normalized.total === 0 ||
        Math.abs(totalDifference) <= 0.05,
    },
  };
}

/**
 * Normalize Date into YYYY-MM-DD if possible
 */
function normalizeDate(rawDate) {
  if (!rawDate) return "";

  const trimmed = rawDate.trim();

  // Pattern DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (dmyMatch) {
    let day = dmyMatch[1].padStart(2, "0");
    let month = dmyMatch[2].padStart(2, "0");
    let year = dmyMatch[3];
    if (year.length === 2) year = `20${year}`;
    if (Number(month) <= 12 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }

  // Pattern YYYY-MM-DD
  const ymdMatch = trimmed.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, "0");
    const day = ymdMatch[3].padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  // Month name pattern (e.g., 5-Sep-2023 or 15 Jan 2024)
  const monthNameMatch = trimmed.match(
    /^(\d{1,2})[\s\-\/]([A-Za-z]{3,9})[\s\-\/](\d{2,4})$/
  );
  if (monthNameMatch) {
    const day = monthNameMatch[1].padStart(2, "0");
    let year = monthNameMatch[3];
    if (year.length === 2) year = `20${year}`;
    const monthStr = monthNameMatch[2].toLowerCase();
    const months = {
      jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
      jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
    };
    for (const [key, val] of Object.entries(months)) {
      if (monthStr.startsWith(key)) {
        return `${year}-${val}-${day}`;
      }
    }
  }

  return trimmed;
}

/**
 * Extract text from file (image or PDF)
 */
async function recognizeImageBuffer(buffer, worker) {
  const result = await worker.recognize(buffer);
  const text = result?.data?.text || "";
  const confidence = Number(result?.data?.confidence);
  return { text, confidence: Number.isFinite(confidence) ? confidence : null };
}

async function extractDocumentText(fileInput, mimeType) {
  let buffer;
  if (Buffer.isBuffer(fileInput)) buffer = fileInput;
  else if (typeof fileInput === "string" && fs.existsSync(fileInput)) buffer = fs.readFileSync(fileInput);
  else throw new Error("Invalid file input: must be buffer or existing file path");

  const isPdf =
    mimeType === "application/pdf" ||
    (typeof fileInput === "string" && fileInput.toLowerCase().endsWith(".pdf")) ||
    (buffer.length >= 4 && buffer.slice(0, 4).toString() === "%PDF");

  let worker;
  const createOcrWorker = async () => {
    if (worker) return worker;
    worker = await Tesseract.createWorker("eng", 1, { logger: () => {} });
    await worker.setParameters({
      tessedit_pageseg_mode: "6",
      preserve_interword_spaces: "1",
      // Sauvola adaptive thresholding helps with uneven lighting and faint scans.
      thresholding_method: "2",
    });
    return worker;
  };

  try {
    if (isPdf) {
      const pdfLib = require("pdf-parse");
      const PDFParseClass = pdfLib.PDFParse || pdfLib;
      if (typeof PDFParseClass !== "function") throw new Error("PDF parser is unavailable");
      const parser = new PDFParseClass({ data: buffer });
      try {
        const textResult = await parser.getText();
        const embeddedText = String(textResult?.text || "").trim();
        if (embeddedText.length >= 40) {
          return {
            text: embeddedText,
            metadata: {
              source: "pdf_text",
              pageCount: Number(textResult?.total) || null,
              ocrConfidence: null,
            },
          };
        }

        const screenshotResult = await parser.getScreenshot({
          first: 8,
          scale: 1.5,
          imageBuffer: true,
          imageDataUrl: false,
        });
        const pages = Array.isArray(screenshotResult?.pages) ? screenshotResult.pages : [];
        if (!pages.length) throw new Error("No readable text or renderable pages found in PDF");

        await createOcrWorker();
        const pageResults = [];
        const confidences = [];
        for (let index = 0; index < pages.length; index += 1) {
          const pageBuffer = pages[index]?.data || pages[index]?.buffer;
          if (!pageBuffer) continue;
          const result = await recognizeImageBuffer(pageBuffer, worker);
          pageResults.push(`--- Page ${index + 1} ---\n${result.text}`);
          if (result.confidence !== null) confidences.push(result.confidence);
        }

        const scannedText = pageResults.join("\n\n").trim();
        if (scannedText.length < 10) throw new Error("Could not recognize readable text in scanned PDF");
        return {
          text: scannedText,
          metadata: {
            source: "pdf_ocr",
            pageCount: pages.length,
            ocrConfidence: confidences.length
              ? Math.round(confidences.reduce((sum, value) => sum + value, 0) / confidences.length)
              : null,
          },
        };
      } finally {
        if (typeof parser.destroy === "function") await parser.destroy();
      }
    }

    await createOcrWorker();
    const result = await recognizeImageBuffer(buffer, worker);
    if (!result.text.trim()) throw new Error("No readable text found in image");
    return {
      text: result.text,
      metadata: { source: "image_ocr", pageCount: 1, ocrConfidence: result.confidence },
    };
  } catch (error) {
    console.error("Invoice document extraction error:", error.message);
    throw new Error("Could not read this invoice. Try a clear, upright image or a legible PDF.");
  } finally {
    if (worker) await worker.terminate();
  }
}

async function extractRawText(fileInput, mimeType) {
  const result = await extractDocumentText(fileInput, mimeType);
  return result.text;
}

/**
 * Parse raw invoice text into normalized structured data
 */
function parseInvoiceText(rawText) {
  const lines = cleanLines(rawText);

  const normalized = {
    supplier: {
      name: "",
      gstin: "",
      phone: "",
      address: "",
    },
    invoiceNumber: "",
    invoiceDate: "",
    items: [],
    additionalCharges: [],
    subtotal: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    roundOff: 0,
    total: 0,
    validation: null,
  };

  const gstRegex = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}[Zz][0-9A-Z]{1}\b/;
  const phoneRegex = /(?:(?:\+|0{0,2})91[\s-]?)?[6-9]\d{9}\b/;
  const landlineRegex = /\b0\d{2,4}[\s-]?\d{6,8}\b/;
  const dateRegex = /\b(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}[\s\-\/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s\-\/]\d{2,4})\b/i;

  const headerIgnoreWords = [
    "tax invoice",
    "retail invoice",
    "tax-invoice",
    "bill of supply",
    "cash memo",
    "original for recipient",
    "duplicate for supplier",
    "triplicate for transporter",
    "proforma invoice",
    "commercial invoice",
    "invoice",
    "gst invoice",
  ];

  // Divide into supplier lines vs buyer lines
  let supplierLines = [];
  let inSupplierZone = true;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();

    if (
      lower.startsWith("buyer") ||
      lower.startsWith("bill to") ||
      lower.startsWith("billed to") ||
      lower.startsWith("details of receiver") ||
      lower.startsWith("consignee")
    ) {
      inSupplierZone = false;
      break;
    }
    if (inSupplierZone) {
      supplierLines.push(line);
    }
  }

  if (supplierLines.length === 0) {
    supplierLines = lines.slice(0, 10);
  }

  // 1. Supplier GSTIN
  for (const line of supplierLines) {
    const match = line.match(gstRegex);
    if (match) {
      normalized.supplier.gstin = match[0].toUpperCase();
      break;
    }
  }
  // 2. Supplier Phone
  for (const line of supplierLines) {
    const match = line.match(phoneRegex) || line.match(landlineRegex);
    if (match) {
      const digits = match[0].replace(/\D/g, "");
      normalized.supplier.phone = digits.slice(-10);
      break;
    }
  }
  // 3. Supplier Name
  for (const line of supplierLines) {
    const lower = line.toLowerCase().trim();
    if (headerIgnoreWords.some((w) => lower === w || lower.startsWith(w + " -"))) continue;
    if (line.match(gstRegex) || line.match(phoneRegex) || line.match(landlineRegex)) continue;
    if (["state", "e-mail", "email", "contact", "phone", "mobile", "gstin", "pan", "cin", "website", "www."].some((prefix) => lower.startsWith(prefix))) continue;
    if (["invoice no", "invoice number", "invoice date", "inv no", "bill no", "bill date", "invoice #", "bill #"].some((prefix) => lower.startsWith(prefix))) continue;
    if (["buyer", "bill to", "billed to", "consignee", "ship to", "deliver to"].some((prefix) => lower.startsWith(prefix))) continue;

    const prefixMatch = line.match(/(?:sold\s*by|supplier|m\/s|messrs)[\s.:]+(.+)/i);
    if (prefixMatch && prefixMatch[1].trim().length > 2) {
      normalized.supplier.name = prefixMatch[1].trim().replace(/[^\w\s&.,()-]/g, "");
      break;
    }

    if (!normalized.supplier.name && line.length >= 3 && line.length <= 80) {
      normalized.supplier.name = line
        .replace(/\binvoice\s*no\.?\s*dated\b.*$/i, "")
        .replace(/[^\w\s&.,()-]/g, "")
        .trim();
      break;
    }
  }

  // 4. Supplier Address
  const addrList = [];
  for (const line of supplierLines) {
    const lower = line.toLowerCase();
    if (
      line !== normalized.supplier.name &&
      !line.match(gstRegex) &&
      !headerIgnoreWords.includes(lower) &&
      !lower.startsWith("contact") &&
      !lower.startsWith("e-mail") &&
      (lower.includes("road") ||
        lower.includes("street") ||
        lower.includes("nagar") ||
        lower.includes("bunder") ||
        lower.includes("estate") ||
        lower.includes("industrial") ||
        lower.includes("plot") ||
        lower.includes("floor") ||
        lower.includes("d.no") ||
        /\b\d{6}\b/.test(line))
    ) {
      addrList.push(line);
    }
  }
  if (addrList.length > 0) {
    normalized.supplier.address = addrList.slice(0, 3).join(", ");
  }

  // 5. Invoice Number
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();

    if (
      lower.includes("invoice no") ||
      lower.startsWith("inv no") ||
      lower.startsWith("bill no") ||
      lower === "invoice no." ||
      lower.startsWith("invoice #") ||
      lower.startsWith("bill #")
    ) {
      const inlineMatch = line.match(/(?:invoice\s*no\.?|inv\s*no\.?|bill\s*no\.?)[\s.:#№-]*([A-Za-z0-9\-_/]+)/i);
      if (inlineMatch && inlineMatch[1] && inlineMatch[1].length > 1 && !["date", "dated"].includes(inlineMatch[1].toLowerCase())) {
        normalized.invoiceNumber = inlineMatch[1];
        break;
      }
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        const nextInvoiceMatch = nextLine.match(/\b([A-Za-z0-9]+\/[A-Za-z0-9]+-[A-Za-z0-9]+)\b/);
        if (nextInvoiceMatch) {
          normalized.invoiceNumber = nextInvoiceMatch[1];
          const nextDateMatch =
            nextLine.match(/\b(\d{1,2}[\s\-\/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s\-\/]\d{2,4})\b/i) ||
            nextLine.match(dateRegex);
          if (nextDateMatch && !normalized.invoiceDate) {
            normalized.invoiceDate = normalizeDate(nextDateMatch[1]);
          }
          break;
        }
        if (
          nextLine &&
          !nextLine.toLowerCase().startsWith("dated") &&
          !nextLine.toLowerCase().startsWith("mode") &&
          !nextLine.toLowerCase().startsWith("delivery")
        ) {
          normalized.invoiceNumber = nextLine;
          break;
        }
      }
    }
  }

  if (!normalized.invoiceNumber) {
    for (const line of lines) {
      const match = line.match(/(?:invoice|inv|bill)\s*(?:no\.?|#|number)?[\s.:#№-]+([A-Za-z0-9][A-Za-z0-9\-_/]{2,20})/i);
      if (match && match[1] && !["date", "dated", "original", "tax"].includes(match[1].toLowerCase())) {
        normalized.invoiceNumber = match[1];
        break;
      }
    }
  }

  // 6. Invoice Date
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();

    if (
      lower.startsWith("dated") ||
      lower.startsWith("date") ||
      lower.startsWith("invoice date") ||
      lower.startsWith("bill date")
    ) {
      const inlineMatch = line.match(dateRegex);
      if (inlineMatch) {
        normalized.invoiceDate = normalizeDate(inlineMatch[1]);
        break;
      }
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        const nextMatch = nextLine.match(dateRegex);
        if (nextMatch) {
          normalized.invoiceDate = normalizeDate(nextMatch[1]);
          break;
        }
      }
    }
  }

  if (!normalized.invoiceDate) {
    for (const line of lines) {
      if (line.toLowerCase().includes("d.no") || line.toLowerCase().includes("road") || line.toLowerCase().includes("plot")) {
        continue;
      }
      const match = line.match(dateRegex);
      if (match) {
        normalized.invoiceDate = normalizeDate(match[1]);
        break;
      }
    }
  }

  // 7. Taxes & Totals
  for (const line of lines) {
    const lower = line.toLowerCase();

    if ((lower.includes("cgst") || lower.includes("central tax")) && !lower.includes("rate")) {
      const amounts = line.match(/\b\d+(?:,\d+)*(?:\.\d{1,2})\b/g);
      if (amounts) {
        const lastNum = parseFloat(amounts[amounts.length - 1].replace(/[^\d.]/g, ""));
        if (!isNaN(lastNum) && lastNum > 0) normalized.cgst = toMoney(normalized.cgst + lastNum);
      }
    }

    if ((lower.includes("sgst") || lower.includes("state tax") || lower.includes("utgst")) && !lower.includes("rate")) {
      const amounts = line.match(/\b\d+(?:,\d+)*(?:\.\d{1,2})\b/g);
      if (amounts) {
        const lastNum = parseFloat(amounts[amounts.length - 1].replace(/[^\d.]/g, ""));
        if (!isNaN(lastNum) && lastNum > 0) normalized.sgst = toMoney(normalized.sgst + lastNum);
      }
    }

    if ((lower.includes("igst") || lower.includes("integrated tax")) && !lower.includes("rate")) {
      const amounts = line.match(/\b\d+(?:,\d+)*(?:\.\d{1,2})\b/g);
      if (amounts) {
        const lastNum = parseFloat(amounts[amounts.length - 1].replace(/[^\d.]/g, ""));
        if (!isNaN(lastNum) && lastNum > 0) normalized.igst = toMoney(normalized.igst + lastNum);
      }
    }
  }

  const taxSum = (normalized.cgst || 0) + (normalized.sgst || 0) + (normalized.igst || 0);

  for (const line of lines) {
    const lower = line.toLowerCase();

    if (
      lower.startsWith("total ") ||
      lower.includes("grand total") ||
      lower.includes("net total") ||
      lower.includes("invoice value")
    ) {
      if (!lower.includes("tax amount") && !lower.includes("hsn")) {
        const amounts = line.match(/\b\d+(?:,\d+)*(?:\.\d{1,2})\b/g);
        if (amounts) {
          const candidate = parseFloat(amounts[0].replace(/[^\d.]/g, ""));
          if (!isNaN(candidate) && candidate > taxSum && candidate > normalized.total) {
            normalized.total = candidate;
          }
        }
      }
    }

    if (
      lower.includes("sub total") ||
      lower.includes("subtotal") ||
      lower.includes("taxable value") ||
      lower.includes("taxable amount")
    ) {
      const amounts = line.match(/\b\d+(?:,\d+)*(?:\.\d{1,2})\b/g);
      if (amounts) {
        const lastNum = parseFloat(amounts[amounts.length - 1].replace(/[^\d.]/g, ""));
        if (!isNaN(lastNum) && lastNum > 0) normalized.subtotal = lastNum;
      }
    }

    if (lower.includes("round")) {
      const roundMatch = line.match(/\(?-?\)?\s*\d+(?:,\d+)*(?:\.\d{1,2})/g);
      if (roundMatch) {
        const lastRaw = roundMatch[roundMatch.length - 1];
        const isNegative =
          /-\s*\)?\d|\(-\)|\(-/.test(line) ||
          /less\s*:/i.test(line);
        const amount = toMoney(lastRaw);
        normalized.roundOff = isNegative ? -Math.abs(amount) : amount;
      }
    }
  }

  // 8. Line Items Extraction
  let inItemSection = false;
  let itemSectionLines = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();

    if (
      !inItemSection &&
      (lower.includes("description") ||
        lower.includes("particulars") ||
        lower.includes("item name") ||
        lower.includes("name of item") ||
        lower.includes("product description") ||
        lower.includes("goods and services") ||
        lower.includes("sl description") ||
        (lower.includes("hsn") && (lower.includes("qty") || lower.includes("quantity"))))
    ) {
      inItemSection = true;
      continue;
    }

    if (
      inItemSection &&
      (lower.includes("sub total") ||
        lower.includes("subtotal") ||
        lower.includes("grand total") ||
        lower.startsWith("total ") ||
        lower.startsWith("total:") ||
        lower.startsWith("total\t") ||
        lower.includes("taxable value") ||
        lower.includes("output cgst") ||
        lower.includes("output sgst") ||
        lower.includes("output igst") ||
        lower.includes("cgst @") ||
        lower.includes("sgst @") ||
        lower.includes("igst @") ||
        lower.includes("less :") ||
        lower.includes("amount in words") ||
        lower.includes("declaration") ||
        lower.includes("bank details"))
    ) {
      inItemSection = false;
      break;
    }

    if (inItemSection) {
      if (/^[-=_*]{3,}$/.test(line.trim())) continue;
      itemSectionLines.push(line);
    }
  }

  // Attempt standard column-based row parsing first
  let pendingDescLines = [];
  const appendContinuation = (text) => {
    const startsNewRow = /^\d+[\.\s\-]+/.test(text.trim());
    const cleanText = text.replace(/^\d+[\.\s\-]+/, "").trim();
    if (!cleanText || cleanText.toLowerCase().includes("hsn/sac")) return;

    if (pendingDescLines.length > 0 || startsNewRow) {
      pendingDescLines.push(cleanText);
      return;
    }

    const lastCharge =
      normalized.additionalCharges[normalized.additionalCharges.length - 1];
    const lastItem = normalized.items[normalized.items.length - 1];
    const lastLine =
      lastCharge && (!lastItem || lastCharge.sourceIndex > lastItem.sourceIndex)
        ? lastCharge
        : lastItem;

    if (lastLine && !/^\d+\s/.test(cleanText)) {
      lastLine.name = `${lastLine.name} ${cleanText}`.replace(/\s+/g, " ").trim();
      return;
    }

    if (cleanText.length > 2) {
      pendingDescLines.push(cleanText);
    }
  };

  const pushParsedLine = (lineData, sourceIndex) => {
    const existingName = pendingDescLines.join(" ").replace(/\s+/g, " ").trim();
    const name = `${existingName} ${lineData.name || ""}`
      .replace(/\s+/g, " ")
      .trim() || "Invoice Item";
    const amount = toMoney(lineData.amount);
    const gstRate = toMoney(lineData.gstRate);

    if (isAdditionalChargeName(name)) {
      normalized.additionalCharges.push({
        name,
        hsnCode: lineData.hsnCode || "",
        gstRate,
        amount,
        sourceIndex,
      });
    } else {
      const quantity = toMoney(lineData.quantity) || 1;
      const rate = toMoney(lineData.rate) || (amount > 0 ? amount / quantity : 0);

      normalized.items.push({
        name,
        hsnCode: lineData.hsnCode || "",
        quantity,
        rate: toMoney(rate),
        gstRate,
        amount: amount || toMoney(quantity * rate),
        sourceIndex,
      });
    }

    pendingDescLines = [];
  };

  for (let i = 0; i < itemSectionLines.length; i++) {
    const line = itemSectionLines[i];
    const lower = line.toLowerCase();
    if (
      lower.startsWith("no.") ||
      lower.startsWith("rate") ||
      lower.startsWith("sl ") ||
      lower.startsWith("sr. no") ||
      lower.startsWith("item desc")
    ) {
      continue;
    }

    if (/^\d+(?:,\d+)*(?:\.\d{1,2})?$/.test(line.trim())) {
      continue;
    }

    const hsnMatch = line.match(/\b(\d{4,8})\b/);
    const decimalNums = (
      line.match(/\b\d+(?:,\d+)*(?:\.\d{1,2})\b/g) || []
    ).map(toMoney);

    if (decimalNums.length === 0 && !hsnMatch) {
      appendContinuation(line);
      continue;
    }

    // Some embedded PDF tables are extracted right-to-left:
    // "1 Item name 1,953.00 Set 651.00 3 Set 18 % 83011000"
    // "1,953.00 Set 651.00 3 Set 18 % 83011000"
    const amountFirstProductMatch = line.match(
      /^(?:(\d+)\s+)?(.*?)\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)\s+[A-Za-z]+\s+(\d+(?:,\d+)*(?:\.\d{1,2})?)\s+(\d+(?:\.\d+)?)\s+[A-Za-z]+\s+(\d+(?:\.\d+)?)\s*%?\s+(\d{4,8})$/
    );

    if (amountFirstProductMatch) {
      pushParsedLine(
        {
          name: amountFirstProductMatch[2].trim(),
          amount: amountFirstProductMatch[3],
          rate: amountFirstProductMatch[4],
          quantity: amountFirstProductMatch[5],
          gstRate: amountFirstProductMatch[6],
          hsnCode: amountFirstProductMatch[7],
        },
        i
      );
      continue;
    }

    // Amount-first charge row:
    // "60.00 18 % 9965"
    const amountFirstChargeMatch = line.match(
      /^(?:(\d+)\s+)?(.*?)\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)\s+(\d+(?:\.\d+)?)\s*%?\s+(\d{4,8})$/
    );

    if (
      amountFirstChargeMatch &&
      isAdditionalChargeName(
        `${pendingDescLines.join(" ")} ${amountFirstChargeMatch[2]}`
      )
    ) {
      pushParsedLine(
        {
          name: amountFirstChargeMatch[2].trim(),
          amount: amountFirstChargeMatch[3],
          gstRate: amountFirstChargeMatch[4],
          hsnCode: amountFirstChargeMatch[5],
        },
        i
      );
      continue;
    }

    // Standard tabular row:
    // "1 HDMI Cable 2 Meter 8544 10 150.00 18% 1500.00"
    const standardMatch = line.match(
      /^(?:(\d+)\s+)?(.+?)\s+(\d{4,8})\s+(\d+(?:\.\d+)?)\s+(\d+(?:,\d+)*(?:\.\d{1,2})?)\s+(\d+(?:\.\d+)?)%?\s+(\d+(?:,\d+)*(?:\.\d{1,2})?)$/
    );

    if (standardMatch) {
      pushParsedLine(
        {
          name: standardMatch[2].trim(),
          hsnCode: standardMatch[3],
          quantity: standardMatch[4],
          rate: standardMatch[5],
          gstRate: standardMatch[6],
          amount: standardMatch[7],
        },
        i
      );
      continue;
    }

    // Common GST invoice row:
    // "1 Product Name 83011000 18 % 3 Set 651.00 Set 1,953.00"
    // "4 Freight Charges 9965 18 % 60.00"
    const structuredMatch = line.match(
      /^(?:(\d+)\s+)?(.+?)\s+(\d{4,8})\s+(\d+(?:\.\d+)?)\s*%?\s*(?:(\d+(?:\.\d+)?)\s+[A-Za-z]+(?:\s+(\d+(?:,\d+)*(?:\.\d{1,2})?)(?:\s+[A-Za-z]+)?)?\s+)?(\d+(?:,\d+)*(?:\.\d{1,2})?)$/
    );

    if (structuredMatch) {
      pushParsedLine(
        {
          name: structuredMatch[2].trim(),
          hsnCode: structuredMatch[3],
          gstRate: structuredMatch[4],
          quantity: structuredMatch[5] || 0,
          rate: structuredMatch[6] || 0,
          amount: structuredMatch[7],
        },
        i
      );
      continue;
    }

    const amount = decimalNums[decimalNums.length - 1] || 0;
    const hsn = hsnMatch ? hsnMatch[1] : "";
    const textOnly = line
      .replace(/\b\d+(?:,\d+)*(?:\.\d{1,2})?\b/g, "")
      .replace(/\b\d{4,8}\b/g, "")
      .replace(/[%,\t]/g, " ")
      .replace(/\b(packet|pcs|nos|units|kg|box|bag|mtr|set|per)\b/gi, "")
      .trim();

    const candidates = decimalNums.filter((num) => num !== amount);
    let quantity = 1;
    let rate = candidates[candidates.length - 1] || amount;

    for (let qIndex = 0; qIndex < candidates.length; qIndex++) {
      for (let rIndex = 0; rIndex < candidates.length; rIndex++) {
        if (qIndex === rIndex) continue;
        const q = candidates[qIndex];
        const r = candidates[rIndex];
        if (q > 0 && r > 0 && Math.abs(q * r - amount) <= 0.05) {
          quantity = q;
          rate = r;
          break;
        }
      }
    }

    pushParsedLine(
      {
        name: textOnly,
        hsnCode: hsn,
        quantity,
        rate,
        gstRate: decimalNums.includes(28)
          ? 28
          : decimalNums.includes(18)
          ? 18
          : decimalNums.includes(12)
          ? 12
          : decimalNums.includes(5)
          ? 5
          : 0,
        amount,
      },
      i
    );
  }

  for (const item of normalized.items) {
    delete item.sourceIndex;
  }
  for (const charge of normalized.additionalCharges) {
    delete charge.sourceIndex;
    charge.type = "charge";
  }

  // Do not fabricate a generic line item from unrelated numbers elsewhere
  // in the invoice. An empty item list is safer and must be reviewed manually.

  // Reconcile totals if missing
  if (
    normalized.subtotal === 0 &&
    (normalized.items.length > 0 || normalized.additionalCharges.length > 0)
  ) {
    normalized.subtotal = Math.round(
      (normalized.items.reduce((sum, it) => sum + (it.amount || 0), 0) +
        normalized.additionalCharges.reduce(
          (sum, charge) => sum + (charge.amount || 0),
          0
        )) *
        100
    ) / 100;
  }

  if (normalized.total === 0) {
    normalized.total = Math.round(
      (normalized.subtotal +
        normalized.cgst +
        normalized.sgst +
        normalized.igst) *
        100
    ) / 100;
  }

  normalized.validation = makeValidationStatus(normalized);

  return normalized;
}

/**
 * Main OCR entry point
 */
async function processInvoice(fileInput, mimeType) {
  const extraction = await extractDocumentText(fileInput, mimeType);
  const rawText = extraction.text;
  const normalized = parseInvoiceText(rawText);

  // Assess confidence & fields that need review
  const needsReviewFields = [];
  if (!normalized.supplier.name) needsReviewFields.push("supplier.name");
  if (!normalized.supplier.gstin) needsReviewFields.push("supplier.gstin");
  if (!normalized.invoiceNumber) needsReviewFields.push("invoiceNumber");
  if (!normalized.invoiceDate) needsReviewFields.push("invoiceDate");
  if (normalized.items.length === 0) needsReviewFields.push("items");
  if (normalized.total <= 0) needsReviewFields.push("total");
  if (
    extraction.metadata.ocrConfidence !== null &&
    extraction.metadata.ocrConfidence < 65
  ) {
    needsReviewFields.push("ocr.readability");
  }

  return {
    rawText,
    normalized,
    confidence: {
      isComplete: needsReviewFields.length === 0,
      needsReviewFields,
      ocr: extraction.metadata,
    },
  };
}

module.exports = {
  extractRawText,
  parseInvoiceText,
  processInvoice,
  normalizeDate,
  isAdditionalChargeName,
};
