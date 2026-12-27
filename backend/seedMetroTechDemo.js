require("dotenv").config();
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const CompanySettings = require("./models/CompanySettings");
const Customer = require("./models/Customer");
const CustomerAdvance = require("./models/CustomerAdvance");
const Expense = require("./models/Expense");
const Invoice = require("./models/Invoice");
const Ledger = require("./models/Ledger");
const OpeningBalance = require("./models/OpeningBalance");
const Product = require("./models/Product");
const Purchase = require("./models/Purchase");
const SalesReturn = require("./models/SalesReturn");
const PurchaseReturn = require("./models/PurchaseReturn");
const Supplier = require("./models/Supplier");
const User = require("./models/User");

const marker = "[METROTECH-DEMO]";
const round = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const dt = (s) => new Date(s);
const plusDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// Intentionally invalid Indian mobile placeholders: the leading zero ensures
// WhatsApp number normalization rejects them, preventing messages to real people.
const usedDemoNumbers = new Set();
function createDemoPhoneNumber() {
  let value;
  do {
    value = `DEMO-${String(crypto.randomInt(0, 1_000_000_000)).padStart(10, "0")}`;
  } while (usedDemoNumbers.has(value));
  usedDemoNumbers.add(value);
  return value;
}

const supplierRows = [
  ["Apex Computer Distributors","SP Road, Bengaluru","29JJJJJ0001J1Z0",30],
  ["PrintCare Technologies","Peenya, Bengaluru","29KKKKK0002K1Z0",30],
  ["ByteBridge Systems","Rajajinagar, Bengaluru","29LLLLL0003L1Z0",15],
  ["NetAxis Networks","Malleshwaram, Bengaluru","29MMMMM0004M1Z0",30],
  ["DataVault Storage","BTM Layout, Bengaluru","29NNNNN0005N1Z0",15],
  ["OfficeKart Supplies","Chickpet, Bengaluru","29PPPPP0006P1Z0",15]
];
const customerRows = [
  ["GreenLeaf Office Solutions","Jayanagar","29AAAAA0001A1Z0"],
  ["CityPoint Computers","Marathahalli","29BBBBB0002B1Z0"],
  ["Nandi Business Centre","Malleshwaram","29CCCCC0003C1Z0"],
  ["BluePeak Technologies","Electronic City","29DDDDD0004D1Z0"],
  ["Orbit Learning Academy","BTM Layout","29EEEEE0005E1Z0"],
  ["PrimeDesk Workspace","Whitefield","29FFFFF0006F1Z0"],
  ["Karnataka Digital Services","Rajajinagar","29GGGGG0007G1Z0"],
  ["Sunrise Stationery Mart","Vijayanagar","29HHHHH0008H1Z0"],
  ["PixelCraft Studio","Indiranagar",""],
  ["Ananya Home Office","Banashankari",""],
  ["NorthStar Consulting","Hebbal","29IIIII0011I1Z0"],
  ["Metro Walk-in Customer","Bengaluru",""]
];
// Product rows: name, category, GST-exclusive catalogue price, GST %, HSN, opening qty, reorder level, supplier index.
// GSTINs above are synthetic format-shaped placeholders with unverified/invalid check digits; never use for filing.
const productRows = [
["Entry-level laptop 8GB/512GB","Laptops and computers",42000,18,"8471",0,3,0],
["Business laptop 16GB/512GB","Laptops and computers",58000,18,"8471",0,2,0],
["Performance laptop 16GB/1TB","Laptops and computers",74000,18,"8471",1,2,0],
["Desktop computer i5-class 16GB/512GB","Laptops and computers",46000,18,"8471",8,2,0],
["Monochrome laser printer","Printers and scanners",9500,18,"8443",16,4,1],
["Ink-tank colour printer","Printers and scanners",14500,18,"8443",12,3,1],
["Multifunction laser printer","Printers and scanners",22000,18,"8443",8,2,1],
["Flatbed document scanner","Printers and scanners",7500,18,"8443",10,3,1],
["Wired USB keyboard","Computer accessories",650,18,"8471",70,15,2],
["Wired optical mouse","Computer accessories",400,18,"8471",90,20,2],
["Wireless keyboard and mouse combo","Computer accessories",1250,18,"8471",45,10,2],
["24-inch LED monitor","Computer accessories",9500,18,"8528",20,5,2],
["USB webcam 1080p","Computer accessories",1800,18,"8525",30,8,2],
["USB office headset","Computer accessories",1400,18,"8518",35,8,2],
["600VA UPS","Computer accessories",3200,18,"8504",28,7,2],
["Single-band Wi-Fi router","Networking equipment",1800,18,"8517",35,8,3],
["Dual-band Wi-Fi router","Networking equipment",2800,18,"8517",28,7,3],
["8-port gigabit network switch","Networking equipment",2400,18,"8517",24,6,3],
["24-port gigabit network switch","Networking equipment",6500,18,"8517",12,3,3],
["CAT6 Ethernet cable box","Networking equipment",4200,18,"8544",16,4,3],
["64GB USB flash drive","Storage devices",550,18,"8523",90,20,4],
["128GB USB flash drive","Storage devices",850,18,"8523",75,18,4],
["1TB portable external SSD","Storage devices",6500,18,"8523",18,5,4],
["1TB external hard drive","Storage devices",4300,18,"8471",22,5,4],
["512GB internal SATA SSD","Storage devices",3200,18,"8471",30,7,4],
["A4 copier paper 500-sheet ream","Office stationery and consumables",280,5,"4802",150,30,5],
["Ballpoint pens box of 10","Office stationery and consumables",180,18,"9608",120,25,5],
["Office notebooks pack of 5","Office stationery and consumables",240,0,"4820",100,20,5],
["Paper file folders pack of 10","Office stationery and consumables",160,5,"4820",100,20,5],
["Compatible laser toner cartridge","Office stationery and consumables",2400,18,"8443",25,6,5]
];

async function main() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI not found in backend/.env");
  const demoUserId = process.env.DEMO_USER_ID?.trim();
  const demoUserEmail = process.env.DEMO_USER_EMAIL?.trim().toLowerCase();
  if ((!demoUserId && !demoUserEmail) || (demoUserId && demoUserEmail)) {
    throw new Error("Select exactly one active demo account using DEMO_USER_ID or DEMO_USER_EMAIL. The seed will not guess an account.");
  }
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to", mongoose.connection.name);
  const userQuery = demoUserId
    ? (mongoose.isValidObjectId(demoUserId) ? { _id: demoUserId, isActive: true } : null)
    : { email: demoUserEmail, isActive: true };
  if (!userQuery) throw new Error("DEMO_USER_ID must be a valid MongoDB ObjectId.");
  const user = await User.findOne(userQuery).select("_id name email");
  if (!user) throw new Error("The selected demo account was not found or is inactive. Check DEMO_USER_ID / DEMO_USER_EMAIL.");
  const userId = user._id;
  console.log("Assigning demo transactions to:", user.email || user.name || String(userId), `(${userId})`);

  // Additive and rerunnable: no collections are cleared by this script.
  await CompanySettings.findOneAndUpdate({}, { $set: {
    companyName: "MetroTech Office & IT Supplies",
    address: "Demo Business Park, 12th Main Road", city: "Bengaluru",
    state: "Karnataka", pinCode: "560038", phone: "0000000000",
    email: "accounts@metrotech-demo.example.com",
    gstin: "29ZZZZZ9999Z1Z0", gstNumber: "29ZZZZZ9999Z1Z0",
    filingFrequency: "monthly", stateName: "Karnataka", stateCode: "29",
    invoicePrefix: "MTS", currentInvoiceNumber: 19, financialYear: "2026-27",
    bankName: "", accountHolderName: "MetroTech Office & IT Supplies (DEMO)",
    accountNumber: "", branch: "", ifscCode: "", upiId: "",
    declaration: "FICTIONAL DEMO DATA — NOT A TAX INVOICE.",
    jurisdiction: "Bengaluru, Karnataka (demo)",
    authorizedSignatoryName: "Demo Accounts Manager",
    termsAndConditions: "Fictional demonstration data only. Not valid for tax, payment or accounting use."
  } }, { upsert: true, new: true, runValidators: true });

  if (!(await OpeningBalance.countDocuments())) {
    await OpeningBalance.create({ cash: 25000, upi: 65000, bank: 240000, openingDate: dt("2026-04-01") });
  }

  const suppliers = [];
  for (let i=0;i<supplierRows.length;i++) {
    const r=supplierRows[i], name=r[0];
    suppliers.push(await Supplier.findOneAndUpdate({name},{ $set:{
      name, phone:"0000000000", whatsappNumber:"", email:"supplier"+(i+1)+"@metrotech-demo.example.com",
      address:r[1]+" (fictional demo address)", gstNumber:r[2], creditDays:r[3],
      isActive:true, notes:marker, ...(userId?{user:userId}:{})
    }},{upsert:true,new:true,runValidators:true}));
  }

  const customers=[];
  for(let i=0;i<customerRows.length;i++){
    const r=customerRows[i];
    const demoPhone = createDemoPhoneNumber();
    customers.push(await Customer.findOneAndUpdate({name:r[0]},{ $set:{
      name:r[0],phone:demoPhone,whatsappNumber:demoPhone,email:"customer"+(i+1)+"@metrotech-demo.example.com",
      address:r[1]+", Bengaluru (fictional demo address)",gstNumber:r[2]
    }},{upsert:true,new:true,runValidators:true}));
  }

  const products=[];
  for(const r of productRows){
    const supplier=suppliers[r[7]];
    products.push(await Product.findOneAndUpdate({name:r[0]},{ $set:{
      name:r[0],category:r[1],price:round(r[2]*(1+r[3]/100)),stock:r[5],
      reorderLevel:r[6],supplier:supplier.name,gstRate:r[3],hsnCode:r[4]
    }},{upsert:true,new:true,runValidators:true}));
  }

  // Purchases store GST-exclusive line rates/amounts.
  const purchaseSpecs=[
    [0,"2026-04-05",[0,1,2,3],[3,2,1,2]],
    [1,"2026-05-12",[4,5,6,7,29],[5,4,2,3,5]],
    [2,"2026-06-18",[8,9,10,11,12,13,14],[20,25,12,6,8,10,8]],
    [3,"2026-07-22",[15,16,17,18,19],[10,8,6,3,5]],
    [4,"2026-09-08",[20,21,22,23,24],[25,20,5,6,8]],
    [5,"2026-10-16",[25,26,27,28],[50,40,30,30]],
    [0,"2026-11-20",[0,1,4,11],[2,2,3,4]],
    [5,"2026-12-05",[25,26,27,28,29],[40,30,30,30,4]]
  ];
  const purchased=Array(30).fill(0), purchases=[];
  for(let i=0;i<purchaseSpecs.length;i++){
    const s=purchaseSpecs[i], when=dt(s[1]+"T10:00:00Z");
    const items=s[2].map((idx,j)=>{
      const p=productRows[idx],qty=s[3][j]; purchased[idx]+=qty;
      const rate=round(p[2]*0.72);
      return {product:products[idx]._id,productName:p[0],quantity:qty,rate,discountPercent:0,discountAmount:0,gstRate:p[3],amount:round(rate*qty),hsnCode:p[4]};
    });
    const taxable=round(items.reduce((a,x)=>a+x.amount,0));
    const tax=round(items.reduce((a,x)=>a+x.amount*x.gstRate/100,0));
    const total=round(taxable+tax),ratio=[1,.6,1,.5,1,1,.75,1][i],paid=round(total*ratio);
    const bill="MTS-PUR-"+String(i+1).padStart(3,"0");
    purchases.push(await Purchase.findOneAndUpdate({billNumber:bill},{ $set:{
      supplier:suppliers[s[0]]._id,billNumber:bill,purchaseDate:when,createdAt:when,updatedAt:when,items,
      taxableAmount:taxable,cgst:round(tax/2),sgst:round(tax-round(tax/2)),igst:0,totalTax:tax,
      roundOff:0,grandTotal:total,
      payments:paid?[{method:["bank","upi","bank","cash","upi","bank","card","upi"][i],amount:paid,reference:"DEMO-PUR-PAY-"+i,paidAt:when}]:[],
      paidAmount:paid,creditUsed:0,balanceAmount:round(total-paid),
      paymentStatus:paid>=total?"PAID":paid>0?"PARTIAL":"PENDING",dueDate:plusDays(when,30),
      notes:marker+" Purchase "+(i+1),...(userId?{user:userId}:{})
    }},{upsert:true,new:true,runValidators:true}));
  }

  // Supplier payments are debits in the cash/bank ledger.
  const supplierLedger = [];
  for (const p of purchases) {
    for (const payment of (p.payments || [])) supplierLedger.push({
      type: "DEBIT", amount: payment.amount, paymentMethod: payment.method,
      source: "Purchase Payment", sourceId: p._id,
      description: marker + " Supplier payment for " + p.billNumber,
      createdAt: payment.paidAt, updatedAt: payment.paidAt
    });
  }
  // Invoice item rate and amount are GST-inclusive in this application.
  const invoiceSpecs=[
    [0,"2026-04-14",[8,9,25],[3,4,10],"PAID","upi"],
    [1,"2026-04-28",[0,4],[1,1],"PAID","bank"],
    [2,"2026-05-19",[15,16,20],[2,2,5],"PARTIAL","upi"],
    [3,"2026-06-03",[1,11,14],[1,2,2],"PAID","card"],
    [4,"2026-06-27",[5,7,26],[1,1,8],"PENDING",null],
    [5,"2026-07-11",[3,12,17],[1,2,2],"PAID","bank"],
    [6,"2026-07-29",[18,19,22],[1,2,1],"PARTIAL","cash"],
    [7,"2026-08-16",[25,27,28],[20,10,10],"PAID","upi"],
    [8,"2026-08-30",[2,6,23],[1,1,1],"PENDING",null],
    [9,"2026-09-17",[9,10,13,21],[8,4,3,5],"PAID","card"],
    [10,"2026-10-02",[4,5,29],[2,1,2],"PARTIAL","bank"],
    [11,"2026-10-25",[0,1,3],[1,1,1],"PAID","upi"],
    [0,"2026-11-08",[8,11,14,16],[5,2,2,1],"PAID","cash"],
    [2,"2026-11-23",[15,17,18,19],[2,2,1,2],"PENDING",null],
    [4,"2026-12-01",[20,21,22,24],[10,8,1,2],"PAID","bank"],
    [5,"2026-12-09",[25,26,27,28],[25,20,10,10],"PARTIAL","upi"],
    [6,"2026-12-16",[1,4,12,29],[1,1,2,1],"PAID","card"],
    [10,"2026-12-22",[9,13,14,23],[10,2,1,1],"PENDING",null]
  ];
  const sold=Array(30).fill(0), invoices=[], ledger=supplierLedger.slice();
  for(let i=0;i<invoiceSpecs.length;i++){
    const s=invoiceSpecs[i],when=dt(s[1]+"T11:00:00Z"),customer=customers[s[0]];
    const items=s[2].map((idx,j)=>{
      const p=productRows[idx],qty=s[3][j];sold[idx]+=qty;
      const rate=round(p[2]*(1+p[3]/100));
      return {product:products[idx]._id,productName:p[0],quantity:qty,rate,gstRate:p[3],amount:round(rate*qty),hsnCode:p[4]};
    });
    const grand=round(items.reduce((a,x)=>a+x.amount,0));
    const taxable=round(items.reduce((a,x)=>a+x.amount/(1+x.gstRate/100),0));
    const tax=round(grand-taxable),paid=round(grand*(s[4]==="PAID"?1:s[4]==="PARTIAL"?.5:0));
    const number=String(i+1).padStart(4,"0")+"/2026-27";
    const payments=paid?[{method:s[5],amount:paid,reference:"DEMO-INV-"+(i+1),paidAt:when}]:[];
    const inv=await Invoice.findOneAndUpdate({invoiceNumber:number},{ $set:{
      invoiceNumber:number,invoiceDate:when,createdAt:when,updatedAt:when,customer:customer._id,isWalkIn:false,
      customerName:customer.name,customerPhone:customer.phone,items,taxableAmount:taxable,
      cgst:round(tax/2),sgst:round(tax-round(tax/2)),igst:0,totalTax:tax,grandTotal:grand,
      paidAmount:paid,advanceUsed:0,payments,balanceAmount:round(grand-paid),
      paymentStatus:s[4],dueDate:plusDays(when,15),notes:marker+" Sales invoice "+(i+1),
      status:"ISSUED",...(userId?{user:userId}:{})
    }},{upsert:true,new:true,runValidators:true});
    invoices.push(inv);
    if(paid)ledger.push({type:"CREDIT",amount:paid,paymentMethod:s[5],source:"Invoice Payment",sourceId:inv._id,description:marker+" Receipt for "+number,createdAt:when,updatedAt:when});
  }

  // Linked return documents; inventory below reflects their quantities.
  const salesReturnSpecs=[
    [2,20,1,"2026-05-22","Customer returned one unopened USB drive"],
    [9,9,2,"2026-09-20","Two mice returned due to packaging damage"]
  ];
  const returnedSales=Array(30).fill(0);
  for(let i=0;i<salesReturnSpecs.length;i++){
    const s=salesReturnSpecs[i],p=productRows[s[1]],qty=s[2],rate=round(p[2]*(1+p[3]/100));
    returnedSales[s[1]]+=qty;
    await SalesReturn.findOneAndUpdate({returnNumber:"MTS-SR-"+String(i+1).padStart(3,"0")},{ $set:{
      returnNumber:"MTS-SR-"+String(i+1).padStart(3,"0"),invoice:invoices[s[0]]._id,
      customer:invoices[s[0]].customer,
      items:[{product:products[s[1]]._id,productName:p[0],quantity:qty,rate,gstRate:p[3],amount:round(rate*qty)}],
      totalAmount:round(rate*qty),reason:marker+" "+s[4],createdAt:dt(s[3]+"T12:00:00Z")
    }},{upsert:true,new:true,runValidators:true});
    ledger.push({type:"DEBIT",amount:round(rate*qty),paymentMethod:"cash",source:"Sales Return",description:marker+" Refund for "+invoices[s[0]].invoiceNumber,createdAt:dt(s[3]+"T12:00:00Z")});
  }

  const purchaseReturnIndex=4, purchaseReturnQty=1, returnedPurchase=round(productRows[purchaseReturnIndex][2]*.72);
  await PurchaseReturn.findOneAndUpdate({returnNumber:"MTS-PR-001"},{ $set:{
    returnNumber:"MTS-PR-001",purchase:purchases[1]._id,supplier:purchases[1].supplier,
    items:[{product:products[purchaseReturnIndex]._id,productName:productRows[purchaseReturnIndex][0],quantity:purchaseReturnQty,rate:returnedPurchase,gstRate:18,amount:returnedPurchase}],
    totalAmount:returnedPurchase,reason:marker+" One printer returned to supplier",createdAt:dt("2026-05-15T12:00:00Z")
  }},{upsert:true,new:true,runValidators:true});
  ledger.push({type:"CREDIT",amount:returnedPurchase,paymentMethod:"credit",source:"Purchase Return",sourceId:purchases[1]._id,description:marker+" Supplier credit for purchase return",createdAt:dt("2026-05-15T12:00:00Z")});

  for(let i=0;i<30;i++){
    const stock=productRows[i][5]+purchased[i]-sold[i]+returnedSales[i]-(i===purchaseReturnIndex?purchaseReturnQty:0);
    if(stock<0)throw new Error("Negative stock for "+productRows[i][0]);
    await Product.updateOne({_id:products[i]._id},{$set:{stock}});
  }

  await CustomerAdvance.findOneAndUpdate({reference:"MTS-ADV-001"},{ $set:{
    customer:customers[0]._id,amount:8000,remainingAmount:3500,paymentMethod:"upi",
    reference:"MTS-ADV-001",notes:marker+" Customer advance",createdAt:dt("2026-07-05T10:00:00Z")
  }},{upsert:true,new:true,runValidators:true});
  ledger.push({type:"CREDIT",amount:8000,paymentMethod:"upi",source:"Customer Advance",description:marker+" Customer advance received",createdAt:dt("2026-07-05T10:00:00Z")});

  const expenseRows=[
    ["Shop rent - April","Rent",18000,"bank","2026-04-05"],
    ["Electricity and utilities","Electricity",2850,"upi","2026-05-06"],
    ["Local delivery charges","Delivery",1450,"cash","2026-06-14"],
    ["Internet and broadband","Internet",1299,"upi","2026-07-04"],
    ["Staff salary","Salary",42000,"bank","2026-08-01"],
    ["Printer maintenance","Maintenance",3200,"upi","2026-09-12"],
    ["Fuel and local travel","Fuel",2100,"cash","2026-10-18"],
    ["Shop rent - December","Rent",18000,"bank","2026-12-05"]
  ];
  const expenses=[];
  for(let i=0;i<expenseRows.length;i++){
    const r=expenseRows[i];
    expenses.push(await Expense.findOneAndUpdate({title:r[0],notes:marker+" Expense "+(i+1)},{ $set:{
      title:r[0],category:r[1],amount:r[2],paymentMethod:r[3],notes:marker+" Expense "+(i+1),
      createdAt:dt(r[4]+"T09:00:00Z")
    }},{upsert:true,new:true,runValidators:true}));
  }

  // Replace only this script's own ledger rows; never clear unrelated ledger data.
  await Ledger.deleteMany({description:{ $regex:"^\\[METROTECH-DEMO\\]" }});
  for(const e of expenses)ledger.push({type:"DEBIT",amount:e.amount,paymentMethod:e.paymentMethod,source:"EXPENSE",sourceId:e._id,description:marker+" Expense payment: "+e.title,createdAt:e.createdAt,updatedAt:e.updatedAt});
  if(ledger.length)await Ledger.insertMany(ledger);

  const outstandingInvoices = invoices.filter((invoice) => Number(invoice.balanceAmount) > 0 && invoice.paymentStatus !== "PAID");
  console.log("MetroTech seed complete. Suppliers:",suppliers.length,"Customers:",customers.length,"Products:",products.length);
  console.log("Purchases:",purchases.length,"Sales invoices:",invoices.length,"Outstanding invoices:",outstandingInvoices.length,"Sales returns: 2, Purchase returns: 1, Expenses:",expenses.length);
  console.log("All demo customers received unique synthetic phone/WhatsApp placeholders. These are deliberately invalid and cannot receive WhatsApp messages.");
  console.log("No collections were cleared. No WhatsApp contacts/consent were seeded.");
  console.log("Fictional GST details and indicative rates are not valid for tax filing.");
}

main().catch((err)=>{console.error("MetroTech seed failed:",err);process.exitCode=1;}).finally(async()=>{await mongoose.disconnect();});
