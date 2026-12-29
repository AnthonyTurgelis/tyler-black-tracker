// A photograph can supply a printed card number or serial. The regular
// checklist matcher still decides the release, parallel and signature.
(function (root) {
  "use strict";
  const code = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const normalize = text => text.normalize("NFKC").toUpperCase()
    .replace(/[‐‑‒–—]/g, "-").replace(/[⁄∕]/g, "/");
  const prohibited = /\b(?:lots?|bundle|pair|multi[ -]?card|pick your|you pick|choose your|set builder|break spots?|reprint|replica|custom|digital|facsimile|proofs?|pre[ -]?production|prototype|printing plates?|(?:super|foil)[ -]?fractors?|(?:1|ONE)\s*(?:\/|[ -]?OF[ -]?)\s*(?:1|ONE))\b/i;
  const refusal = /^(?:Check (?:listing|serial|signature)|Multiple |Conflicting |Debut conflicts|Year conflicts|No matching |Finish conflicts|Verify |1\/1|Proof |Autograph set)/i;

  function resolve(p, cards, observations, matchTitle, frontNumber) {
    if (!p || !Array.isArray(cards) || !Array.isArray(observations) || typeof matchTitle !== "function") return null;
    const title = String(p.rawSet || ""), year = String(p.year || "");
    const options = Array.isArray(p.matchOptions) ? p.matchOptions : [];
    if (!/\bTyler\s+Black\b/i.test(title) || !/^20[12]\d$/.test(year) || (!options.length && !p.product) ||
        (p.source && p.source !== "eBay") || (p.recordType && p.recordType !== "listing") ||
        p.conflictingYears || p.conflictingRuns || p.conflictingItemIds || p.needsSourceReview ||
        refusal.test(p.matchReview) || prohibited.test(title) || /\b(?:\d+\s*cards|\d+\s*x|x\d+)\b/i.test(title) ||
        (p.printRun && !(Number(p.printRun) > 1)) || (p.serial && !(+p.serial > 0 && +p.serial <= +p.printRun))) return null;

    const known = new Set(cards.map(c => code(c.cardNumber)));
    const numbers = new Set(), runs = new Set(), serials = new Map();
    if (frontNumber) numbers.add(code(frontNumber));
    const printed = code(p.cardNo || p.cardNoClean);
    const crops = observations.filter(o => o && typeof o.text === "string" &&
      Number.isFinite(o.confidence) && o.confidence >= 65 && o.confidence <= 100);
    const named = o => /\bTYLER\s+BLACK\b/i.test(o.text);
    const identified = new Set(crops.filter(o => o.url && named(o)).map(o => o.url));
    for (const observation of crops) {
      let text = normalize(observation.text);
      if (prohibited.test(text) || /\bTYLER\s+(?!BLACK\b)[A-Z]+\b/.test(text)) return null;
      // Lower-confidence lettering on a named back may still yield a literal
      // checklist code. Never use those crops to infer a serial or fix a typo.
      if (observation.confidence < 80) {
        if (!named(observation) && !identified.has(observation.url)) continue;
        if (/\/|\d\s+OF\s+\d/.test(text)) return null;
        const exact = text.match(/\b(?:[A-Z0-9]{1,6}-[A-Z0-9]{1,6}|[A-Z]{1,6}\d+[A-Z]?)\b/g) || [];
        for (const token of exact) if (/[A-Z]/.test(token)) numbers.add(code(token));
        continue;
      }
      // Never read a copyright date, batting statistic, card number or bare
      // integer as a serial. Conflicting crops cannot vote each other out.
      if (/\d\s*\/\s*\d+\s*\//.test(text)) return null;
      text = text.replace(/(\b[A-Z][A-Z0-9-]+)(?=\/\d)/g, "$1 ");
      text = text.replace(/(?:^|[\s#])(?:(\d+)\s*(?:\/|\bOF\b)|\/)\s*(\d+)\b/g, (_, serial, run) => {
        runs.add(Number(run));
        if (serial) serials.set(Number(serial), serial);
        return " ";
      });
      // Limit OCR corrections to one digit in a known number family. Never
      // repair one actual digit to a different digit (USC124 vs USC174).
      text = text.replace(/(?:#\s*)?\b(USCS?|US|BDC?|BTP|PDC?|89US)[ -]?([0-9IOL|]{2,4})\b/g, (token, prefix, digits) => {
        if (!/\d/.test(digits)) return token;
        const fixes = digits.match(/[IOL|]/g) || [];
        if (fixes.length && (!options.length || observation.confidence < 90 || fixes.length > 1)) numbers.add("?");
        numbers.add(prefix + digits.replace(/[IL|]/g, "1").replace(/O/g, "0"));
        return " ";
      });
      text = text.replace(/(?:#\s*|\b)(?:[A-Z0-9]{1,6}-[A-Z0-9]{1,6}|[A-Z]{1,6}\d+[A-Z]?|[A-Z]{2,8}|\d+)\b/g, token => {
        const n = code(token);
        if (token.startsWith("#") || (known.has(n) && /[A-Z]/.test(n) && n !== "UNKNOWN" && n !== "NNO")) {
          numbers.add(n);
          return " ";
        }
        return token;
      });
      // Small number-only crops are useful. A crop naming somebody else
      // must not be treated as an anonymous number-only crop.
      if (!/\bTYLER\s+BLACK\b/.test(text)) {
        const words = text.replace(/\b(?:TOPPS|BOWMAN|CHROME|UPDATE|SERIES|BASEBALL|CARD|NO|NUMBER|MILWAUKEE|BREWERS|ROOKIE|DEBUT|SERIAL|PRINTED|AUTOGRAPH|REFRACTOR)\b/g, " ");
        if (/\b[A-Z]{3,}\s+[A-Z]{3,}\b/.test(words)) return null;
      }
    }
    if (numbers.size > 1 || runs.size > 1 || serials.size > 1) return null;
    const [number] = numbers, [run] = runs, [serial] = serials.values();
    if ((number && (printed && printed !== number || !known.has(number))) ||
        (runs.size && (!(run > 1) || !Number.isSafeInteger(run) || p.printRun && +p.printRun !== run)) ||
        (serial && (+serial < 1 || +serial > run || p.serial && +serial !== +p.serial))) return null;
    const addNumber = number && !printed, addRun = run && !p.printRun;
    if (!addNumber && !addRun) return null;
    if (!options.length && !/[A-Z]/.test(number || printed)) return null;

    const pool = cards.filter(c => (!options.length || options.includes(c.id)) &&
      String(c.product || "").slice(0, 4) === year && (!number && !printed || code(c.cardNumber) === (number || printed)) &&
      (!(run || p.printRun) || +c.copies === +(run || p.printRun)));
    if (!pool.length || options.length && pool.length !== 1) return null;
    if (!options.length) {
      const original = matchTitle(title);
      if (original && (original.override || original.score >= 90 && !original.variantMismatch)) return null;
    }
    // Preserve the printed spelling (e.g. TA-BMS), not the OCR spelling.
    const amended = title + (addNumber ? " #" + pool[0].cardNumber : "") +
      (addRun ? " " + (serial || "") + "/" + run : "");
    const result = matchTitle(amended);
    if (!result || !result.card || result.score !== 100 || result.override || result.variantMismatch) return null;
    const card = pool.find(c => c.id === result.card.id);
    if (!card || card.archived || card.isTestCard || card.checklistAliasOf || card.unresolvedPlate ||
        card.isCustom || card.verification === "unverified" || card.issueType && card.issueType !== "standard" ||
        +card.copies === 1 || prohibited.test(card.cardSet || "")) return null;
    const reason = [addNumber && (frontNumber ? "Front photo #" : "Printed #") + card.cardNumber, addRun && "Serial " + (serial || "") + "/" + run].filter(Boolean).join(" · ");
    const resolved = {card, number:card.cardNumber, run:String(card.copies || ""), reason};
    if (serial || p.serial) resolved.serial = serial || p.serial;
    return resolved;
  }

  const api = {resolve};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.TBPhotoEvidence = api;
})(typeof window !== "undefined" ? window : null);
