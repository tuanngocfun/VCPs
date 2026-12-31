# Purchasing review

[Watch the flow](../media/three-way.mp4) · [Download CSV inputs](../examples/purchasing-samples.zip) · [Open the comparison](../examples/changed.csv) · [Download the evidence archive](../examples/evidence.zip)

## Prepare one review

Choose one client workspace. Ask for three exports covering the same period. A CSV, TSV or visible worksheet can provide one table. Three different sheets in one XLSX also work. The pilot uses a single currency and consistent units per item. The three-letter currency is a label. There is no conversion, automatic identification of units, ledger posting or payment action.

| Source | Fields to map | Example |
| --- | --- | --- |
| Purchase orders | Order ID, line ID, ordered quantity, order unit price | PO-2401, PAPER-A4, 100, 12.00 |
| Receipts | Order ID, line ID, received quantity, receipt ID | PO-2401, PAPER-A4, 60, GR-8101 |
| Supplier bills | Order ID, line ID, billed quantity, invoice unit price, invoice ID | PO-2401, PAPER-A4, 100, 12.50, INV-9100 |

Use **Three-way match → Import files**. After import, choose **New run** and check every source and column. Keep the quantities positive. Prices and tolerance can be zero. Numbers support up to 18 integer digits and six fractional digits with a decimal point and optional thousands commas. Formula text, credits, returns and mixed units need separate handling. IDs should be literal text to retain leading zeroes.

## Interpret the exceptions

The engine groups trimmed case-sensitive order and line IDs. One order row is required for a valid group. Repeated document IDs across different lines are ordinary. Multiple receipts and invoices for a single line must have distinct references within their respective tables. Missing keys stay isolated. Invalid quantities or repeated references can leave totals unknown.

1. **Exception** takes precedence. Check excess quantities, absent orders, duplicate references and invalid values. Any unit price difference greater than the absolute tolerance is a discrepancy, even if a second invoice cancels it in the total.
2. **Pending** identifies a partial or missing delivery or invoice without a higher priority problem.
3. **Matched** means the selected quantities agree and prices fall within the chosen tolerance. The reviewer still checks parties, authorization, terms, dates, tax and other conditions outside this workflow.

Variance equals invoice total minus received quantity times ordered unit price. In the demo, the first receiving export documents only 40 units against a 100-unit bill. Its variance is $720. The second shows both 40 and 60 units and a revised price. The remaining $50 variance comes from the price. Follow the two receipt references and compare the invoice with the original purchase order before acting.

## Compare runs and take the right file

**Run again** reuses available sources and fields. If a source was removed, map its replacement explicitly. Verify the suggestions when multiple headers look alike. Saving creates an independent snapshot. The owner can compare any two same-currency runs. Confirm the periods, line keys, units and rules make sense together.

| Control | Scope |
| --- | --- |
| Status cards | Counts for the selected run only. With a comparison active, the result list also includes matching removed lines under their previous status. |
| Change buttons | Counts across the complete comparison before filtering. Changes depend on mapped values, evidence, status and reasons. Moving identical source rows alone has no effect. Invalid keys never join across runs. |
| Search | Submit an order, line, document reference, mapped amount or reason. Removed rows use the comparison record. Other rows use the selected record. |
| Comparison CSV | All results after submitted filters, independent of paging. The comparison is the old side and the selected run the new side, regardless of timestamps. Missing sides are empty. |
| Workbook | Summary, Exceptions, All lines, Source rows and Inputs for the selected run. Pending rows appear in All lines. IDs and decimal values are literal text. |
| Evidence ZIP | Complete workbook and JSON plus an unsigned SHA-256 manifest. JSON includes all headers. Keep original files separately. |
| Share handoff | All pending and exception lines in the selected run, regardless of filters, with quantities, reasons, filenames and references. A repeated share reuses the same report. |

## Data retention

The owner can delete imports, saved runs and published reports independently. Deleting one leaves the others and any downloads intact. Private snapshots retain mapped values, header names and source fingerprints. A workspace grant permits access to existing imports and any shared handoffs. The saved history and downloads remain owner-only at the HTTP boundary. Applications running as the same operating-system account can read its local files. See the [operations notes](../README.md#operations).

Run these commands from the project folder after setup.

```sh
.venv/bin/python -m bridge.evidence examples/evidence.zip
.venv/bin/python scripts/sample_purchase.py
.venv/bin/python scripts/bench_purchase.py 100 1000 5000 9999
```

The first command checks both entries against the included manifest without extracting them. Failure gives a nonzero exit code. The manifest detects damage but provides no sender authentication. The second regenerates the three examples using synthetic rows, a fixed illustrative timestamp and temporary storage. ZIP metadata can vary. The last command measures one in-process workload. See [recorded JSON lines](../report/purchasing.jsonl).

## Use a connected assistant

Start with `list_items`. Supply workspace-scoped item IDs, zero-based sheet and column positions to `match_purchase_orders`. For the sample layout a call could use the following arguments. Replace the example item and workspace IDs using the listings.

```json
{
  "space_id": 1,
  "currency": "USD",
  "tolerance": "0.02",
  "orders":   {"id": 11, "sheet": 0, "po": 0, "line": 1, "qty": 2, "price": 3},
  "receipts": {"id": 12, "sheet": 0, "po": 0, "line": 1, "qty": 2, "ref": 3},
  "invoices": {"id": 13, "sheet": 0, "po": 0, "line": 1, "qty": 2, "price": 3, "ref": 4},
  "status": "exception",
  "limit": 10,
  "offset": 0,
  "evidence_offset": 0
}
```

The tool computes from the current sheets on each call. Page groups with `offset` and `limit` (1–20). Within each group, inspect `evidence_counts` and request `evidence_offset` in steps of 20 for additional source records. Totals include the entire group. The tool never saves a run. Use `search_memory` and `read_item` for owner-published handoffs.

## Operating limits

Use Python 3.12 and SQLite with FTS5 and JSON support. Each input can occupy up to 12 MiB. The engine allows up to 10,000 data rows per table, but the file parser also limits searchable sections. A short CSV normally allows 9,999 data rows plus its header. Long fields may reach a limit earlier. Mapped cell text is limited to 256 characters. Each saved snapshot has a 60 MiB serialization budget. The ZIP caps each payload at 64 MiB. Smaller batches help with unusually large exports.

The saved benchmark uses one row per role per line. At 9,999 lines, saving after import took 1.21 seconds, a filtered comparison took 52 ms and an evidence ZIP took 20.47 seconds. Times vary with the machine and workload. The ordinary browser list returns 25 groups per page including their underlying records. Very large splits can therefore be slower to open. No concurrent tenant or production throughput claim follows from these timings.
