const assert = require("assert");
const { parseBill } = require("../analyze.js");
const cases = [
  [`ADNOC Distribution\nStation 512 Mussafah\n12/12/2026 08:41\nSpecial 95  32.10 Ltr\nUnit price 2.58\nTotal AED 82.82\nVAT 5% 3.94`, 82.82, "Fuel"],
  [`LIFE PHARMACY\nTRN 100234\nPanadol tablet 12.50\nVitamin C 30.00\nSubtotal 42.50\nVAT 2.13\nGrand Total 44.63\n05-Dec-2026`, 44.63, "Pharmacy"],
  [`Al Ain Agri Supplies\nUrea 50kg x2 1,250.00\nNPK 20-20-20 400.00\nNet Total\n1,732.50`, 1732.5, "Fertilizer"],
  [`Careem\nTrip fare 37.00\nSalik 4.00\nTotal 41.00`, 41, "Transport"],
  [`LULU HYPERMARKET\nwater 6.00\nbread 4.50\nTOTAL 10.50`, 10.5, "Food"],
  [`Random shop\nitem 15.00\nitem 20.00`, 20, "Others"],
];
cases.forEach(([t, amt, cat], i) => {
  const r = parseBill(t);
  assert.strictEqual(r.amount, amt, `case ${i} amount ${r.amount}`);
  assert.strictEqual(r.category, cat, `case ${i} category ${r.category}`);
});
console.log("all", cases.length, "parser tests pass");
