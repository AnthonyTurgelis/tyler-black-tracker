/* Scan-backed catalogue corrections. Numeric IDs and existing price-series keys stay stable. */
(function (root) {
  "use strict";
  var corrections = {
    811: {cardSet:"Steel Lava Foil Silver",copies:"290",sourceUrl:"https://www.ebay.com/itm/147722563823",evidenceNotes:"Steel S-96 Silver Lava. The reverse reads 195/290. A separate example reads 75/290. The serials identify the reference copies only."},
    94: {copies:"25", sourceUrl:"https://www.ebay.com/itm/366692503928", evidenceNotes:"Front/back reference scan confirms FF-TB1 Flash Forward Green autograph, numbered 6/25. The photographed numerator belongs only to that reference copy; it is not the owner's serial."},
    95: {copies:"99", sourceUrl:"https://www.comc.com/item/116159628", evidenceNotes:"Actual COMC Flash Forward Navy autograph front/back scan identifies FF-TB1 and 32/99. Numerator is copy-specific."},
    98: {copies:"50", sourceUrl:"https://www.comc.com/item/273554571", evidenceNotes:"COMC Flash Forward Platinum Blue front/back scan shows FF-TB1 and 37/50. Numerator is copy-specific."},
    109: {copies:"", maxPrintRun:5, sourceUrl:"https://cdn.prod.website-files.com/6185749e80385c9daf8ddaf3/61e7277d49bcd4621f616016_2021_Leaf_Flash_Baseball_CL_F.xlsx", evidenceNotes:"Leaf lists Tyler Black BA-TB1 and gives the Red parallel a print run of five or fewer. The exact denominator for Tyler remains unconfirmed."},
    110: {cardSet:"Autographs Printing Plate Yellow", copies:"1", isAuto:"Yes", sourceUrl:"https://www.comc.com/item/118315068", evidenceNotes:"Front/back scan explicitly identifies the yellow printing plate, BA-TB1, 1/1. This clarifies the previous generic Yellow label without creating another card ID."},
    147: {copies:"10", sourceUrl:"https://www.ebay.ca/itm/900009584427", evidenceNotes:"Actual pink Wave autograph front and FS-TB1 reverse show 6/10. Corrects the previous /1 catalogue run; preserves all collection records."},
    154: {copies:"25", sourceUrl:"https://www.comc.com/item/224506454", evidenceNotes:"COMC Future Stars Purple Rainbow autograph front/back scan identifies FS-TB1 and 8/25. Numerator is copy-specific."},
    211: {copies:"20", sourceUrl:"https://www.comc.com/item/336212221", evidenceNotes:"Actual State Pride Blue Wave autograph front/back scan identifies SP-TB1 and 18/20. The numerator belongs only to this photographed copy."},
    1438: {"copies":"25","evidenceNotes":"The photographed Break Out Autographs Red Foil card is numbered out of 25."},
    1440: {"copies":"25","evidenceNotes":"Two separately photographed Top Shelf Signatures Blue Foil cards are numbered out of 25."},
    1472: {"product":"2024 Leaf Trinity","cardNumber":"187","cardSet":"Printing Plates Magenta (linked record)","evidenceNotes":"The Magenta 1/1 is the same plate as the checklist entry for #187."},
    1473: {product:"2024 Topps Chrome Update",cardNumber:"USC124",cardSet:"Printing Plates Cyan (linked record)",evidenceNotes:"Same Cyan 1/1 as USC124 checklist card 1152. The source record is retained for history."},
    1475: {product:"2021 Pro Set",cardNumber:"PS-TB1",cardSet:"Autographed printing plate (colour unresolved)",unresolvedPlate:true,issueType:"unverified",verification:"unverified",signature:"signed",evidenceNotes:"The PSA/DNA label authenticates the signature but does not identify the plate colour. Compare the reverse with the four existing plate colours before linking this record."},
    1474: {"product":"2023 Donruss","cardNumber":"136","cardSet":"Printing Plates Cyan (linked record)","evidenceNotes":"The cyan plate scan matches the checklist entry for #136."},
    1476: {"product":"2023 Leaf Metal","cardNumber":"Unknown","cardSet":"Top 100 unsigned (finish unresolved)","copies":"","isAuto":"No","signature":"unsigned","issueType":"unverified","verification":"unverified","evidenceNotes":"Unresolved pre-production proof record. Four different Top 100 unsigned 1/1 fronts are already catalogued. Keep this in review until the finish is identified."},
    1477: {"product":"2021 Leaf Flash","cardNumber":"Unknown","cardSet":"Unsigned proof (gold-coloured foil)","copies":"","isAuto":"No","issueType":"manufacturer_proof","signature":"unsigned","verification":"unverified","evidenceNotes":"The unsigned front shows the Leaf Flash design and gold-coloured foil. The official finish, printed number and 1/1 designation are unverified."},
    1439: {copies:"49", sourceUrl:"https://www.ebay.com/itm/147191131045", evidenceNotes:"Actual Top Shelf Signatures front shows 08/49; reverse identifies TSS-TB. TCDB's 2025 Topps Tier One Top Shelf Signatures base checklist independently lists Tyler Black as SN49. The numerator belongs only to the reference copy, and Gold Foil is not added as a separate parallel."},
    1443: {copies:"10", sourceUrl:"https://www.ebay.ca/itm/920045637928", evidenceNotes:"The reference sale listing shows a Tyler Black Top Shelf Signatures Holo Silver Foil autograph numbered 05/10. The numerator belongs to the photographed copy."},
    1478: {issueType:"pre_production_proof", verification:"observed", signature:"signed", proofColor:"Green", proofFinish:"Crystal", serialMark:"1/1 (manufacturer label)", evidenceNotes:"The manufacturer label in the purchase scan explicitly identifies an autographed Crystal Green pre-production proof, 1/1. This remains separate from the regular State Pride autograph parallel."},
    2008: {sourceUrl:"https://www.ebay.com/itm/880027323406", evidenceNotes:"Checklist-listed 2026 Topps Update US138 Diamante Foil is also supported by an observed front/back listing scan. No serial run is visible; no ownership or price is inferred from this reference."}
  };
  // Link duplicate plate records to their original checklist entries.
  // Keep both source IDs and their histories accessible in the All scope.
  var checklistAliases = {1472: 776, 1473: 1152, 1474: 536};
  Object.keys(checklistAliases).forEach(function(alias) {
    var primary = checklistAliases[alias];
    corrections[alias] = Object.assign({}, corrections[alias], {checklistAliasOf: primary});
    var entry = corrections[primary] || (corrections[primary] = {});
    entry.checklistAliasIds = (entry.checklistAliasIds || []).concat(Number(alias));
  });
  function apply(cards) {
    return (cards || []).map(function(card) {
      var patch = corrections[card.id];
      if (!patch) return card;
      var next = Object.assign({}, card, patch);
      if (patch.cardSet || patch.product || patch.cardNumber) next.priceKey = card.priceKey || card.product.slice(0,4) + "|" + card.product + "|" + card.cardNumber + "|" + (card.cardSet || "Base");
      return next;
    });
  }
  // Public eBay photo references, separate from the checklist and owner pins.
  // Text-only copies need a unique title plus the same public asking price and postage.
  // Amounts are in US cents, before any eBay currency conversion.
  root.TB_LISTING_PHOTOS = [
    {item:"227680519460", cents:200, postage:50, type:"best_offer", card:1337, number:"US150", run:"499", photo:"1bgAAeSwKBBpkPng", imageSize:500,
      key:"2024 topps update rc green crackle foilboard /499 - milwaukee"},
    {item:"336967084947", cents:473, postage:499, type:"bin", card:1102, number:"USC174", run:"150", photo:"3W0AAeSwOftrMspE", imageSize:500,
      key:"2024 topps chrome update blue raywave refractor /150 rookie rc 16n7"},
    {item:"267884745765", cents:5000, postage:399, type:"best_offer", card:701, number:"TA-BMS", run:"50", photo:"uLcAAeSwwZRrMsuZ",
      key:"2024 bowman's best kyle manzardo nolan schanuel #ta-bms"},
    {item:"147747958776", cents:200, postage:151, type:"best_offer", card:2, number:"BD-200", run:"", photo:"T7sAAeSwTLxrMyh6", signedBase:true,
      key:"autograph 2021 bowman card auto milwaukee brewers wright state"}
  ];
  root.TB_CARD_CORRECTIONS = corrections;
  root.applyTylerCatalogueCorrections = apply;
  if (typeof module !== "undefined" && module.exports) module.exports = {corrections:corrections,apply:apply};
})(typeof window !== "undefined" ? window : {});
