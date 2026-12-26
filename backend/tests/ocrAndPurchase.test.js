const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeText,
  normalizePhone,
  normalizeGSTIN,
  stringSimilarity,
} = require("../utils/fuzzyMatch");

const {
  parseInvoiceText,
  normalizeDate,
  isAdditionalChargeName,
} = require("../services/ocrService");

describe("1. Fuzzy Matching & Normalization Utilities", () => {
  it("normalizes phone numbers to last 10 digits", () => {
    assert.equal(normalizePhone("+91 9876543210"), "9876543210");
    assert.equal(normalizePhone("09876543210"), "9876543210");
    assert.equal(normalizePhone("98765-43210"), "9876543210");
    assert.equal(normalizePhone("919876543210"), "9876543210");
  });

  it("normalizes GSTIN to uppercase alphanumeric", () => {
    assert.equal(normalizeGSTIN("27aaaaa0000a1z5"), "27AAAAA0000A1Z5");
    assert.equal(normalizeGSTIN(" 29-BBBBB1111B2Z6 "), "29BBBBB1111B2Z6");
  });

  it("normalizes text by stripping punctuation and lowercasing", () => {
    assert.equal(
      normalizeText("Apex   Electronics Pvt. Ltd.!"),
      "apex electronics pvt ltd"
    );
  });

  it("calculates string similarity for fuzzy matching", () => {
    // Exact or near-exact
    const exact = stringSimilarity("Apex Electronics", "apex electronics");
    assert.equal(exact, 1);

    // Minor typo or variation
    const fuzzy = stringSimilarity(
      "Shree Balaji Traders",
      "Sri Balaji Traders"
    );
    assert.ok(fuzzy >= 0.7, `Expected similarity >= 0.7, got ${fuzzy}`);

    // Completely different
    const diff = stringSimilarity("Reliance Digital", "Zomato Media");
    assert.ok(diff < 0.4, `Expected similarity < 0.4, got ${diff}`);
  });
});

describe("2. OCR Text Extraction & Normalization", () => {
  const sampleInvoiceText = `
    TAX INVOICE
    APEX ELECTRONICS & HARDWARE PVT LTD
    Plot 42, MIDC Industrial Area, Andheri East, Mumbai 400093
    GSTIN: 27AABCA1234F1Z5
    Phone: +91 9820012345
    Email: sales@apexelectronics.in

    Bill To:
    INTELLIBILL TRADERS
    Shop 12, Market Road, Pune
    GSTIN: 27XYZPA9999K1Z2

    Invoice No: INV-2024-884
    Invoice Date: 14/03/2024

    --------------------------------------------------------------------------------
    Sr. No.  Item Description       HSN Code   Qty   Rate     GST%   Amount
    --------------------------------------------------------------------------------
    1        HDMI Cable 2 Meter     8544       10    150.00   18%    1500.00
    2        Wireless Mouse USB     8471       5     400.00   18%    2000.00
    --------------------------------------------------------------------------------
    Sub Total: 3500.00
    CGST @ 9%: 315.00
    SGST @ 9%: 315.00
    Grand Total: 4130.00
  `;

  it("extracts normalized supplier information", () => {
    const data = parseInvoiceText(sampleInvoiceText);

    assert.equal(data.supplier.gstin, "27AABCA1234F1Z5");
    assert.equal(data.supplier.phone, "9820012345");
    assert.ok(
      data.supplier.name.toLowerCase().includes("apex electronics"),
      `Expected supplier name to contain 'apex electronics', got: ${data.supplier.name}`
    );
    assert.ok(data.supplier.address.length > 0);
  });

  it("extracts invoice number and date", () => {
    const data = parseInvoiceText(sampleInvoiceText);

    assert.equal(data.invoiceNumber, "INV-2024-884");
    assert.equal(data.invoiceDate, "2024-03-14");
  });

  it("extracts line items with quantity, rate, GST and amounts", () => {
    const data = parseInvoiceText(sampleInvoiceText);

    assert.equal(data.items.length, 2);

    const item1 = data.items[0];
    assert.ok(item1.name.toLowerCase().includes("hdmi cable"));
    assert.equal(item1.hsnCode, "8544");
    assert.equal(item1.quantity, 10);
    assert.equal(item1.rate, 150);
    assert.equal(item1.gstRate, 18);
    assert.equal(item1.amount, 1500);

    const item2 = data.items[1];
    assert.ok(item2.name.toLowerCase().includes("wireless mouse"));
    assert.equal(item2.hsnCode, "8471");
    assert.equal(item2.quantity, 5);
    assert.equal(item2.rate, 400);
    assert.equal(item2.gstRate, 18);
    assert.equal(item2.amount, 2000);
  });

  it("extracts totals and tax breakdown", () => {
    const data = parseInvoiceText(sampleInvoiceText);

    assert.equal(data.subtotal, 3500);
    assert.equal(data.cgst, 315);
    assert.equal(data.sgst, 315);
    assert.equal(data.total, 4130);
  });

  it("tolerates missing or unclear fields gracefully", () => {
    const incompleteText = `
      Invoice No: 123
      Some Random Item 500
    `;
    const data = parseInvoiceText(incompleteText);

    assert.ok(typeof data.supplier === "object");
    assert.ok(Array.isArray(data.items));
    assert.equal(data.invoiceNumber, "123");
    // Doesn't crash on missing fields
    assert.equal(typeof data.subtotal, "number");
    assert.equal(typeof data.total, "number");
  });

  it("does not mistake the buyer GSTIN for the supplier GSTIN", () => {
    const text = `
      TAX INVOICE
      ACME INDUSTRIAL SUPPLIES
      12 Market Road, Bengaluru
      Buyer
      CUSTOMER RETAILERS
      GSTIN: 29BBBBB2222B1Z2
      Invoice No: ACME-1042
      Invoice Date: 15/08/2026
    `;
    const data = parseInvoiceText(text);
    assert.equal(data.supplier.name, "ACME INDUSTRIAL SUPPLIES");
    assert.equal(data.supplier.gstin, "");
  });

  it("does not invent an invoice item from unrelated HSN and numeric text", () => {
    const text = `
      TAX INVOICE
      ACME INDUSTRIAL SUPPLIES
      GSTIN: 29AAAAA1111A1Z1
      Invoice No: ACME-1042
      Invoice Date: 15/08/2026
      HSN reference: 83024110
      Customer reference: 12345.00
    `;
    const data = parseInvoiceText(text);
    assert.equal(data.items.length, 0);
  });

  it("normalizes diverse date formats", () => {
    assert.equal(normalizeDate("15/08/2023"), "2023-08-15");
    assert.equal(normalizeDate("05-12-2024"), "2024-12-05");
    assert.equal(normalizeDate("2024-01-20"), "2024-01-20");
    assert.equal(normalizeDate("25 Oct 2023"), "2023-10-25");
  });

  it("classifies common OCR charge spellings as additional charges", () => {
    assert.equal(isAdditionalChargeName("Frieght Charges to Transport A/c"), true);
    assert.equal(isAdditionalChargeName("Packing and handling charges"), true);
    assert.equal(isAdditionalChargeName("Helix Hinges 5x12"), false);
  });

  it("maps Tally GST invoice rows by quantity, rate and amount arithmetic", () => {
    const tallyText = `
      Tax Invoice
      ABM TRADING COMPANY (2025-26) Invoice No. Dated
      D.No.10-1-39/8, Zubaida Commercial Complex, 871/26-27 10-Jun-2026
      Azizuddin Road, 4th Cross, Near Karnataka Bank
      Bunder Mangaluru-575001
      GSTIN/UIN: 29AAFPF0154P1ZJ
      Contact : 9886414022
      Buyer
      Mueez Damudi
      Sl Description of HSN/SAC GST Quantity Rate per Disc. % Amount
      No. Goods and Services Rate
      1 Savio Spy Latch + SH391 83011000 18 % 3 Set 651.00 Set 1,953.00
      SS Handle
      2 Helix Baby Latch 4"SS 83024110 18 % 3 Nos 114.00 Nos 342.00
      3 Helix Hinges 5x12 (in 8302 18 % 9 Nos 88.00 Nos 792.00
      Welding)
      4 Frieght Charges to 9965 18 % 60.00
      Transport A/c
      3,147.00
      Output CGST 283.23
      Output SGST 283.23
      Less : Round Up (-)0.46
      Total 3,713.00
    `;

    const data = parseInvoiceText(tallyText);

    assert.equal(data.invoiceNumber, "871/26-27");
    assert.equal(data.invoiceDate, "2026-06-10");
    assert.equal(data.items.length, 3);
    assert.equal(data.additionalCharges.length, 1);

    assert.deepEqual(
      data.items.map((item) => ({
        name: item.name,
        hsnCode: item.hsnCode,
        quantity: item.quantity,
        rate: item.rate,
        amount: item.amount,
      })),
      [
        {
          name: "Savio Spy Latch + SH391 SS Handle",
          hsnCode: "83011000",
          quantity: 3,
          rate: 651,
          amount: 1953,
        },
        {
          name: 'Helix Baby Latch 4"SS',
          hsnCode: "83024110",
          quantity: 3,
          rate: 114,
          amount: 342,
        },
        {
          name: "Helix Hinges 5x12 (in Welding)",
          hsnCode: "8302",
          quantity: 9,
          rate: 88,
          amount: 792,
        },
      ]
    );

    assert.equal(data.additionalCharges[0].name, "Frieght Charges to Transport A/c");
    assert.equal(data.additionalCharges[0].hsnCode, "9965");
    assert.equal(data.additionalCharges[0].amount, 60);
    assert.equal(data.validation.itemsSubtotal, 3087);
    assert.equal(data.validation.chargesSubtotal, 60);
    assert.equal(data.subtotal, 3147);
    assert.equal(data.cgst, 283.23);
    assert.equal(data.sgst, 283.23);
    assert.equal(data.roundOff, -0.46);
    assert.equal(data.total, 3713);
    assert.equal(data.validation.matches.total, true);
  });

  it("maps amount-first PDF table extraction into the same normalized purchase state", () => {
    const pdfParseText = `
      Tax Invoice
      ABM TRADING COMPANY (2025-26)
      D.No.10-1-39/8, Zubaida Commercial Complex,
      Azizuddin Road, 4th Cross, Near Karnataka Bank
      Bunder Mangaluru-575001
      GSTIN/UIN: 29AAFPF0154P1ZJ
      Contact : 9886414022
      Buyer
      Mueez Damudi
      Invoice No.
      871/26-27
      Dated
      10-Jun-2026
      Sl Description of Amount Disc. % per Rate Quantity GST HSN/SAC
      No. Goods and Services Rate
      1 Savio Spy Latch + SH391
      SS Handle
      1,953.00 Set 651.00 3 Set 18 % 83011000
      2 Helix Baby Latch 4"SS 342.00 Nos 114.00 3 Nos 18 % 83024110
      3 Helix Hinges 5x12 (in
      Welding)
      792.00 Nos 88.00 9 Nos 18 % 8302
      4 Frieght Charges to
      Transport A/c
      60.00 18 % 9965
      3,147.00
      Output CGST 283.23
      Output SGST 283.23
      Less : Round Up (-)0.46
      Total 3,713.00
    `;

    const data = parseInvoiceText(pdfParseText);

    assert.equal(data.items.length, 3);
    assert.equal(data.additionalCharges.length, 1);
    assert.deepEqual(
      data.items.map(({ name, hsnCode, quantity, rate, amount }) => ({
        name,
        hsnCode,
        quantity,
        rate,
        amount,
      })),
      [
        {
          name: "Savio Spy Latch + SH391 SS Handle",
          hsnCode: "83011000",
          quantity: 3,
          rate: 651,
          amount: 1953,
        },
        {
          name: 'Helix Baby Latch 4"SS',
          hsnCode: "83024110",
          quantity: 3,
          rate: 114,
          amount: 342,
        },
        {
          name: "Helix Hinges 5x12 (in Welding)",
          hsnCode: "8302",
          quantity: 9,
          rate: 88,
          amount: 792,
        },
      ]
    );
    assert.equal(data.additionalCharges[0].name, "Frieght Charges to Transport A/c");
    assert.equal(data.additionalCharges[0].amount, 60);
    assert.equal(data.validation.itemsSubtotal, 3087);
    assert.equal(data.validation.chargesSubtotal, 60);
    assert.equal(data.validation.taxableTotal, 3147);
    assert.equal(data.cgst, 283.23);
    assert.equal(data.sgst, 283.23);
    assert.equal(data.roundOff, -0.46);
    assert.equal(data.total, 3713);
    assert.deepEqual(data.validation.matches, {
      taxable: true,
      tax: true,
      total: true,
    });
  });

  it("sums multiple Tally-style IGST rate rows for an inter-state invoice", () => {
    const tallyIgstText = `
      TAX INVOICE
      NORTHSTAR ELECTRICALS
      GSTIN: 27ABCDE1234F1Z5
      Invoice No: NS-2026-014
      Invoice Date: 12/11/2026
      Description HSN Qty Rate GST Amount
      1 LED Panel 9405 2 500.00 18% 1000.00
      2 Copper Wire 7408 1 200.00 5% 200.00
      Taxable Value: 1200.00
      IGST @ 18%: 180.00
      IGST @ 5%: 10.00
      Grand Total: 1390.00
    `;

    const data = parseInvoiceText(tallyIgstText);

    assert.equal(data.items.length, 2);
    assert.equal(data.subtotal, 1200);
    assert.equal(data.igst, 190);
    assert.equal(data.cgst, 0);
    assert.equal(data.sgst, 0);
    assert.equal(data.total, 1390);
    assert.equal(data.validation.matches.tax, true);
    assert.equal(data.validation.matches.total, true);
  });

  it("preserves a Tally-style line amount when it differs from quantity times rate", () => {
    const discountedText = `
      TAX INVOICE
      ACME HARDWARE
      GSTIN: 29ABCDE1234F1Z5
      Invoice No: AC-2026-22
      Invoice Date: 20/11/2026
      Description HSN Qty Rate GST Amount
      1 Door Handle 8302 3 100.00 18% 285.00
      Taxable Value: 285.00
      CGST @ 9%: 25.65
      SGST @ 9%: 25.65
      Grand Total: 336.30
    `;

    const data = parseInvoiceText(discountedText);

    assert.equal(data.items.length, 1);
    assert.equal(data.items[0].quantity, 3);
    assert.equal(data.items[0].rate, 100);
    assert.equal(data.items[0].amount, 285);
    assert.equal(data.validation.taxableTotal, 285);
    assert.equal(data.validation.matches.tax, true);
    assert.equal(data.validation.matches.total, true);
  });

});

describe("3. Supplier Matching & Shared Company Data", () => {
  const { matchSupplier, getUserFilter } = require("../services/matchingService");
  const Supplier = require("../models/Supplier");

  const user1Id = "60c72b2f9b1d8b001c8d0001";
  const user2Id = "60c72b2f9b1d8b001c8d0002";

  const allSuppliers = [
    {
      _id: "supp_1",
      name: "Super Fast Logistics",
      gstNumber: "27AAAAA1111A1Z1",
      phone: "9811111111",
      user: user1Id,
    },
    {
      _id: "supp_2",
      name: "Om Sai Enterprises",
      gstNumber: "27BBBBB2222B1Z2",
      phone: "9822222222",
      user: user1Id,
    },
    {
      _id: "supp_other_user",
      name: "Secret Supplier of User 2",
      gstNumber: "27ZZZZZ9999Z1Z9",
      phone: "9899999999",
      user: user2Id,
    },
  ];

  // All creator-attributed records belong to the same company dataset.
  const getCompanySuppliers = () => allSuppliers;

  it("matches supplier by exact GSTIN (Priority 1)", async () => {
    const res = await matchSupplier(
      { name: "Different Name", gstin: "27AAAAA1111A1Z1", phone: "1234567890" },
      user1Id,
      getCompanySuppliers()
    );
    assert.equal(res.status, "EXISTING");
    assert.equal(res.matchMethod, "GSTIN");
    assert.equal(res.matchedSupplier._id, "supp_1");
  });

  it("matches supplier by exact phone (Priority 2)", async () => {
    const res = await matchSupplier(
      { name: "Different Name", gstin: "", phone: "9822222222" },
      user1Id,
      getCompanySuppliers()
    );
    assert.equal(res.status, "EXISTING");
    assert.equal(res.matchMethod, "PHONE");
    assert.equal(res.matchedSupplier._id, "supp_2");
  });

  it("matches supplier by normalized name (Priority 3)", async () => {
    const res = await matchSupplier(
      { name: "super fast logistics", gstin: "", phone: "" },
      user1Id,
      getCompanySuppliers()
    );
    assert.equal(res.status, "EXISTING");
    assert.equal(res.matchMethod, "NAME_EXACT");
    assert.equal(res.matchedSupplier._id, "supp_1");
  });

  it("detects new supplier when no match exists", async () => {
    const res = await matchSupplier(
      { name: "Brand New Supplier Ltd", gstin: "27NEWWW3333N1Z3", phone: "9833333333" },
      user1Id,
      getCompanySuppliers()
    );
    assert.equal(res.status, "NEW");
    assert.equal(res.matchedSupplier, null);
  });

  it("matches a supplier created by another staff account in the same company", async () => {
    const res = await matchSupplier(
      { name: "Secret Supplier of User 2", gstin: "27ZZZZZ9999Z1Z9", phone: "9899999999" },
      user1Id,
      getCompanySuppliers()
    );
    assert.equal(res.status, "EXISTING");
    assert.equal(res.matchMethod, "GSTIN");
    assert.equal(res.matchedSupplier._id, "supp_other_user");
  });

  it("does not add creator-based filtering to the company supplier query", async () => {
    const originalFind = Supplier.find;
    let receivedFilter;
    Supplier.find = async (filter) => {
      receivedFilter = filter;
      return [allSuppliers[2]];
    };
    try {
      const res = await matchSupplier(
        { name: "Secret Supplier of User 2", gstin: "27ZZZZZ9999Z1Z9" },
        user1Id
      );
      assert.deepEqual(receivedFilter, {});
      assert.equal(res.status, "EXISTING");
      assert.equal(res.matchedSupplier._id, "supp_other_user");
      assert.deepEqual(getUserFilter(user1Id), {});
    } finally {
      Supplier.find = originalFind;
    }
  });
});

describe("4. Product Matching & Shared Company Data", () => {
  const { matchProducts, getUserFilter } = require("../services/matchingService");
  const Product = require("../models/Product");

  const user1Id = "60c72b2f9b1d8b001c8d0001";
  const user2Id = "60c72b2f9b1d8b001c8d0002";

  const allProducts = [
    {
      _id: "prod_1",
      name: "USB-C Fast Charging Cable 1M",
      hsnCode: "8544",
      price: 299,
      user: user1Id,
    },
    {
      _id: "prod_2",
      name: "Bluetooth Wireless Keyboard",
      hsnCode: "8471",
      price: 1200,
      user: user1Id,
    },
    {
      _id: "prod_other_user",
      name: "User 2 Exclusive Gaming Mouse",
      hsnCode: "8471",
      price: 2500,
      user: user2Id,
    },
  ];

  const getCompanyProducts = () => allProducts;

  it("matches product by HSN and name", async () => {
    const items = [
      { name: "USB-C Fast Charging Cable 1M", hsnCode: "8544", quantity: 5, rate: 150 },
    ];
    const results = await matchProducts(items, user1Id, getCompanyProducts());
    assert.equal(results[0].status, "EXISTING");
    assert.equal(results[0].matchMethod, "HSN_AND_NAME");
    assert.equal(results[0].matchedProduct._id, "prod_1");
  });

  it("matches product by exact name", async () => {
    const items = [
      { name: "Bluetooth Wireless Keyboard", hsnCode: "", quantity: 1, rate: 800 },
    ];
    const results = await matchProducts(items, user1Id, getCompanyProducts());
    assert.equal(results[0].status, "EXISTING");
    assert.equal(results[0].matchMethod, "NAME_EXACT");
    assert.equal(results[0].matchedProduct._id, "prod_2");
  });

  it("detects new product when no match exists", async () => {
    const items = [
      { name: "Portable Projector 4K", hsnCode: "8528", quantity: 2, rate: 15000 },
    ];
    const results = await matchProducts(items, user1Id, getCompanyProducts());
    assert.equal(results[0].status, "NEW");
    assert.equal(results[0].matchedProduct, null);
  });

  it("matches a product created by another staff account in the same company", async () => {
    const items = [
      { name: "User 2 Exclusive Gaming Mouse", hsnCode: "8471", quantity: 1, rate: 2000 },
    ];
    const results = await matchProducts(items, user1Id, getCompanyProducts());
    assert.equal(results[0].status, "EXISTING");
    assert.equal(results[0].matchedProduct._id, "prod_other_user");
  });

  it("does not add creator-based filtering to the company product query", async () => {
    const originalFind = Product.find;
    let receivedFilter;
    Product.find = async (filter) => {
      receivedFilter = filter;
      return [allProducts[2]];
    };
    try {
      const results = await matchProducts(
        [{ name: "User 2 Exclusive Gaming Mouse", hsnCode: "8471" }],
        user1Id
      );
      assert.deepEqual(receivedFilter, {});
      assert.equal(results[0].status, "EXISTING");
      assert.equal(results[0].matchedProduct._id, "prod_other_user");
      assert.deepEqual(getUserFilter(user1Id), {});
    } finally {
      Product.find = originalFind;
    }
  });
});

describe("5. Purchase Confirmation & Math Validation", () => {
  it("validates monetary values and item calculations accurately", () => {
    const items = [
      { quantity: 10, rate: 100, discountPercent: 10, gstRate: 18 },
      { quantity: 2, rate: 500, discountPercent: 0, gstRate: 12 },
    ];

    let taxableTotal = 0;
    let totalTax = 0;

    for (const item of items) {
      const gross = item.quantity * item.rate;
      const discount = gross * (item.discountPercent / 100);
      const taxable = gross - discount;
      const tax = taxable * (item.gstRate / 100);

      taxableTotal += taxable;
      totalTax += tax;
    }

    assert.equal(taxableTotal, 900 + 1000); // 1900
    assert.equal(totalTax, 162 + 120); // 282

    const cgst = Math.round((totalTax / 2) * 100) / 100;
    const sgst = Math.round((totalTax - cgst) * 100) / 100;
    const grandTotal = Math.round((taxableTotal + totalTax) * 100) / 100;

    assert.equal(cgst, 141);
    assert.equal(sgst, 141);
    assert.equal(grandTotal, 2182);
  });

  it("calculates balance amount and determines paymentStatus correctly", () => {
    const grandTotal = 5000;

    // Unpaid
    const unpaidPaid = 0;
    const unpaidBal = grandTotal - unpaidPaid;
    const unpaidStatus = unpaidBal === 0 ? "PAID" : unpaidPaid > 0 ? "PARTIAL" : "PENDING";
    assert.equal(unpaidBal, 5000);
    assert.equal(unpaidStatus, "PENDING");

    // Partial
    const partPaid = 2000;
    const partBal = grandTotal - partPaid;
    const partStatus = partBal === 0 ? "PAID" : partPaid > 0 ? "PARTIAL" : "PENDING";
    assert.equal(partBal, 3000);
    assert.equal(partStatus, "PARTIAL");

    // Fully paid
    const fullPaid = 5000;
    const fullBal = grandTotal - fullPaid;
    const fullStatus = fullBal === 0 ? "PAID" : fullPaid > 0 ? "PARTIAL" : "PENDING";
    assert.equal(fullBal, 0);
    assert.equal(fullStatus, "PAID");
  });
});
