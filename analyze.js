// Reads text from a bill photo text and pulls out total, vendor, date and a category guess.
// Pure functions - parseBill() is tested in tests/analyze.test.js
(function (root) {
  var KEYWORDS = {
    Fuel: ["adnoc", "enoc", "eppco", "emarat", "petrol", "diesel", "fuel", "gasoline", "super 98", "special 95", "e-plus 91", "litre", "ltr"],
    Fertilizer: ["fertil", "npk", "urea", "compost", "agri", "seeds", "pesticide", "nursery", "manure", "soil", "garden"],
    Pharmacy: ["pharmacy", "pharma", "chemist", "medical", "medicine", "tablet", "capsule", "syrup", "clinic", "aster", "boots"],
    Food: ["restaurant", "cafe", "cafeteria", "supermarket", "grocery", "hypermarket", "lulu", "carrefour", "spinneys", "bakery", "food", "kitchen", "meal", "tea", "water"],
    Transport: ["taxi", "careem", "uber", "rta", "salik", "bus", "metro", "parking", "cargo", "transport", "freight", "trip", "fare", "toll"]
  };
  var TOTAL_WORDS = /(grand\s*total|net\s*total|total\s*amount|amount\s*due|net\s*amount|total|balance\s*due|net\s*payable|payable|المجموع|الإجمالي|الاجمالي)/i;
  var MONEY = /(\d{1,3}(?:[,\s]\d{3})+(?:\.\d{1,2})?|\d+[.,]\d{2})(?!\d)/g;
  var DATE = /(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|\d{1,2}\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*\d{2,4})/i;

  function toNum(s) {
    s = s.replace(/\s/g, "");
    if (/,\d{2}$/.test(s) && s.indexOf(".") < 0) s = s.replace(",", ".");
    return parseFloat(s.replace(/,/g, ""));
  }

  function amountsIn(line) {
    var out = [], m; MONEY.lastIndex = 0;
    while ((m = MONEY.exec(line))) { var n = toNum(m[1]); if (n > 0 && n < 10000000) out.push(n); }
    return out;
  }

  function guessCategory(text) {
    var t = text.toLowerCase(), best = "Others", bestScore = 0;
    for (var cat in KEYWORDS) {
      var score = 0;
      KEYWORDS[cat].forEach(function (k) { if (t.indexOf(k) >= 0) score += k.length > 4 ? 2 : 1; });
      if (score > bestScore) { best = cat; bestScore = score; }
    }
    return best;
  }

  function parseBill(text) {
    var lines = (text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var totalCands = [], all = [];
    lines.forEach(function (l, i) {
      var a = amountsIn(l); all = all.concat(a);
      if (TOTAL_WORDS.test(l) && !/sub\s*-?\s*total/i.test(l)) {
        // amount on the same line, else on the next line
        var c = a.length ? a : amountsIn(lines[i + 1] || "");
        totalCands = totalCands.concat(c);
      }
    });
    var amount = totalCands.length ? Math.max.apply(null, totalCands) : (all.length ? Math.max.apply(null, all) : null);
    var vendor = null;
    for (var i = 0; i < Math.min(lines.length, 5); i++) {
      if (/[a-z]{3,}/i.test(lines[i]) && !DATE.test(lines[i])) { vendor = lines[i].slice(0, 80); break; }
    }
    var dm = (text || "").match(DATE);
    return { amount: amount, vendor: vendor, date: dm ? dm[1] : null, category: guessCategory(text || "") };
  }

  var api = { parseBill: parseBill, guessCategory: guessCategory };
  if (typeof module !== "undefined") module.exports = api; else root.BillParser = api;
})(this);
