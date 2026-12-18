/** The standard desk: drawn while the Architect works, and kept when its layout fails the checks. */
export const FALLBACK_PROGRAM = `root = Desk(title, [list], receipts)
title = "Fact check"
claims = Query("list_claims", {}, {rows: []}, 1)
spend = Query("list_receipts", {}, {rows: []}, 1)
list = ClaimList("Claims in video order", claims.rows)
receipts = Receipts(spend.rows)`;
