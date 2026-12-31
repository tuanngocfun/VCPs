# Office Bridge

Check a supplier bill against what you ordered and what arrived. Compare revisions, trace each result to its source rows and share a handoff with a colleague or a connected assistant. The original two-export review is also available.

**[Watch the 60-second purchasing demo](https://github.com/tuanngocfun/VCPs/raw/refs/heads/feature/office-bridge/office-bridge/media/three-way.mp4)** · [Transcript](media/three-way.vtt) · [Excel and JSON sample](examples/evidence.zip) · [One changed line](examples/changed.csv)

[![Compare two purchasing runs](report/purchasing.png)](media/three-way.mp4)

[Download the captioned walkthrough (MP4)](https://github.com/tuanngocfun/VCPs/raw/refs/heads/feature/office-bridge/office-bridge/media/walkthrough.mp4) · [Read the 25-page report](report/Office-Bridge.pdf) · [LuaLaTeX source](report/Office-Bridge.tex)

[![Reconcile the sample invoice and ledger exports](preview.png)](media/walkthrough.mp4)

## Try a three-way match

1. In **Sample studio**, select **Three-way match → Load demo**. The latest snapshot has 31 lines, including six exceptions and three pending lines. Each outcome has a separate filter.
2. Set **Compare with** to **First pass**. Choose **Changed** and open PAPER-A4. The two receipts total 100 units. The order price is $12 and the invoice price is $12.50. The $50 difference needs review. The comparison also contains one new line, one removed line and 29 unchanged lines.
3. **Export** offers the complete run as Excel or a ZIP. **Comparison CSV** uses the current change, search and status filters across every page. Import identifiers as text in spreadsheet software.
4. **Run again** with an absolute tolerance of 0.02 per unit. Check both changed explanations. CLIP-A now matches. PAPER-A4 still needs review. This creates a separate snapshot.
5. **Share handoff** copies every exception and pending line into shared memory. Agents can preview current imports, but only the owner has API access to saved runs and their exports. Removing an import, a run and a published report are independent actions.

For your own data, choose a private workspace and import three worksheets or CSVs. Download the [sample inputs](examples/purchasing-samples.zip) for the required fields. See the [purchasing guide](docs/purchasing.md) for column rules, evidence verification, agent examples and performance. The [review log](review/purchasing.md) records this round's votes and fixes.

## Explore without a server

The [walkthrough](media/walkthrough.mp4) uses synthetic data and has burned-in captions. A [WebVTT transcript](media/walkthrough.vtt) is included. Download the recording if GitHub displays a file instead of playing it.

| Time | What to look for |
| --- | --- |
| 0:00 | Matching 24 invoice IDs across two files |
| 0:11 | A 360-unit difference, a follow-up decision and a duplicate |
| 0:34 | Saving a reusable column mapping and confirming the units |
| 0:47 | Exporting a review CSV and saving a searchable handoff |
| 1:01 | Finding the source row and review snapshot by reference |
| 1:10 | Giving two assistants separate grants and revoking only one |
| 1:26 | A separate 100-group example with a missed issue and an estimated buyer benefit |

Open [opportunity.html](opportunity.html) from a local checkout for an offline market comparison, provider cost model and client scorecard. Start with the [client pilot guide](docs/client-pilot.md). The cost and trial examples are illustrative. The [review record](review/README.md) explains the three AI reviewers’ votes and the acceptance criteria for all six proposals.

## Run locally

Use Linux, Bash, Python 3.12 with SQLite FTS5 and [uv](https://docs.astral.sh/uv/). The app runs on CPU and requires no AI account. From the repository root, run

```bash
cd office-bridge
./office setup
./office
```

Open the private link printed in your terminal. Keep the terminal open while using the app. Press Ctrl+C to stop the foreground process. If Office Bridge is running already, print the link in another private terminal with `./office login`. Treat the whole link like a password. The page removes the token from the address bar and keeps it in the current browser tab. The lock icon clears that tab's login.

With VS Code Remote SSH, forward **port 8765** in the Ports view. Keep the port private. Alternatively, run this on your computer and substitute your usual SSH host or alias.

```bash
ssh -N -L 8765:127.0.0.1:8765 YOUR_USER@YOUR_SERVER
```

Open the sign-in link in your local browser after the tunnel is ready. If the local port is occupied, forward another local port such as 8766 to server port 8765, open `http://127.0.0.1:8766/` and paste the private link into the sign-in form. To change the server port, set `BRIDGE_PORT` for both the server and login command, and refresh your MCP configuration.

## Try a three-minute review

1. **Sample studio** contains synthetic data. Compare Vendor invoices.csv and Ledger export.csv. There are 24 distinct IDs, 19 matches and 5 IDs to check. Open INV-1042 to see 1840.00 versus 1480.00. The difference is −360.00. INV-1044 has two ledger rows. Review each occurrence before pairing.
2. **Export CSV** downloads all groups or just exceptions. Duplicates get separate lines, so five exceptions produce seven CSV data rows in the demo. Values that could be interpreted as spreadsheet formulas receive an apostrophe. Import identifier columns as text in your spreadsheet program to preserve leading zeros.
3. **Save handoff** records a summary, field names and exceptions with source row numbers. It remains searchable under Shared memory. Open the handoff and choose Markdown to take it to another app. Add review notes to record decisions. Search with Ctrl+K or Cmd+K.
4. Use the workspace selector to switch to **My workspace** or create one per client. Import two exports together or two sheets from one workbook. Verify both ID and value fields. File and column suggestions are guesses. Selecting a field runs the comparison again.
5. Try a second use case by switching to **Text** and matching order numbers to shipping statuses. The app never posts changes back to a ledger, approves payments or controls another application's screen.

## Repeat a review

- **Flagged** includes every discrepancy, even after a reviewer checks it. Use the separate Open, Follow up and Checked counts to track unfinished work. A decision is a review note, never payment approval.
- Save a decision and optional comment on an exception. It belongs to the exact workspace, file pair, sheet order, columns, mode and source row. Returning to the same selections restores the queue. Deleting an input clears the linked decisions. A separate saved handoff retains its own snapshot.
- Decisions are private to the owner until shared in a handoff or downloaded in an export. Shared notes are visible to workspace readers as soon as they are saved.
- Use **Mappings** to name your column selections. The next close can reuse the exact header names even if positions changed. Confirm source order, units and currency. If the two files have identical headings, a reversed pair can still pass the header check.

## Data rules

- CSV, TSV and XLSX support comparison. Use one nonempty header row with unique names and at least one record. CSV citations count logical records, so a quoted multiline cell stays in one record. Export CSV with commas or TSV with tabs. Use UTF-8 or UTF-16 with a byte order mark.
- The original two-file comparisons use one trimmed, case-sensitive key and one value per table. Blank IDs, ambiguous duplicates, formulas and invalid amounts need review. Amounts compare exactly with a decimal point, optional sign and optional thousands commas. Use a single currency, consistent units and plain values. Text mode compares trimmed, case-sensitive strings. Difference is B minus A.
- Excel uses stored values. Display-only leading zeros and number formatting are lost. Hidden sheets are skipped. Formulas stay as text. A sheet without usable headers can leave the whole workbook searchable only.
- PDF, DOCX, PPTX, TXT, Markdown and JSON also support keyword search and source citations. Scanned images require separate OCR. No macros or Excel formulas run. Text extraction can miss embedded content and visual layout.
- Limits include 12 MiB per upload, 500 PDF pages, 4 million extracted characters, 10,000 chunks and 500,000 projected data cells. Long lines can create multiple chunks. The Linux parser runs with CPU, wall-time and memory limits. Use trusted files. Those resource limits do not isolate a parser from the operating system.
- SQLite FTS5 uses word-prefix matching, up to 16 terms and 30 hits. Agent-created notes may require a refresh in the browser. Imported files are indexed as text and normalized table data. Keep your original files separately. Reimporting a renamed or revised file creates a separate item. Removing an item leaves independent notes, saved purchasing runs, reports and downloads intact.

## Connect an assistant

Use **Connect agents** in the desired workspace. Give each assistant a unique connection name, select read-only or read plus notes and choose **Create connection**. Open **Show config** privately. Merge its server entry into the local stdio MCP client running under your account on this machine. Each client has its own configuration format. The supplied JSON uses an `mcpServers` object. It references a private token file and an absolute Python path. Keep the local web service running.

| Tool | Behavior |
| --- | --- |
| `list_spaces` | Lists authorized workspaces |
| `list_items` | Lists item IDs, worksheet names and headers |
| `search_memory` | Finds text with file and location references |
| `read_item` | Returns up to 20 chunks from an offset |
| `compare_exports` | Returns up to 20 comparison groups per call, exceptions only by default |
| `match_purchase_orders` | Checks three current sheets. Returns up to 20 groups and up to 20 source rows per role per group. |
| `add_note` | Publishes a note only for connections granted note access |

Example request for an assistant connected to Sample studio

> Compare the two CSVs by invoice ID and amount. Show the exceptions with source row numbers. Look for notes about INV-1042. Leave the original data unchanged.

Each named connection has its own grant. Revoke one name to stop those API calls without affecting other names. Clients given the same configuration share that grant. Previously downloaded copies remain with their recipients. Older shared grants continue working after an upgrade. Replace them with separate named connections, then revoke the shared ones. The service enforces scope on its API. An application running as your Unix user may independently read your files, including owner credentials. Connect only trusted clients. Their model providers can receive content returned to them. Treat imported text and agent notes as untrusted information. The service records the author label supplied by the client without verifying identity.

## Operations

This is a local, single-owner pilot. It binds only to IPv4 loopback and uses private file permissions plus bearer tokens. SQLite content is stored in plaintext in `var/bridge.sqlite3`. Keep the project and `var/` private. To back up, stop the service and copy the database to private storage. Never publish `var/`, `.tmp/` or access links. A hosted multi-customer product would require tenant isolation, identity management, audit logs, data retention controls and operational monitoring.

Set `BRIDGE_HOME` to an absolute private directory with mode 700 to relocate the database and tokens. Set `BRIDGE_DEMO=0` before the first launch for an empty personal workspace.

## Tests

After setup, run `./office test` from the project folder. The unit and integration suite uses temporary storage and includes two live stdio MCP clients.

For the optional browser check, install the Chromium system dependencies for your Linux distribution and then run

```bash
uv venv --python python3.12 .qa
uv pip install --python .qa/bin/python playwright
.qa/bin/python -m playwright install chromium
.qa/bin/python tests/browser_smoke.py
.qa/bin/python tests/browser_workflow.py
.qa/bin/python tests/browser_pilot.py
.qa/bin/python tests/browser_purchasing.py
```

## Reproduce the release

- Run `python3 review/rank.py` to validate ballots and refresh the [review summary](review/README.md). Inputs are the recorded review round in `review/ballots.json`. The newer round uses `review/purchasing.json` and first-choice votes. The script works offline.
- Run `.venv/bin/python report/measure.py` for a fresh set of synthetic local timings in `.tmp/measurements.json`. See the [original measurements](report/measurements.json) and page 12 of the report for the method.
- To re-record, install `imageio-ffmpeg` in the Playwright environment, install the DejaVu Sans system font, and run `.qa/bin/python media/record.py`. This replaces the demo files, preview and three screenshots using a temporary workspace. Use `--check` to exercise the same interactions and refresh screenshots without encoding video. Run `.qa/bin/python media/record_purchasing.py` for the purchasing demo. If timings change, update the chapter table.
- To compile the report, use LuaLaTeX with TeX Gyre fonts, Fontspec, TikZ, fancyhdr, tabularx, booktabs, enumitem, geometry and hyperref. Run `lualatex Office-Bridge.tex` twice inside `report/` after finalizing the screenshots. The tables describe the checked-in measurements.

## Code map

- The purchasing workflow uses `bridge/procurement.py`, `bridge/runs.py`, `bridge/run_api.py`, `bridge/evidence.py` for matching, storage, HTTP endpoints and Excel packaging.

- `bridge/workflow.py` handles comparison-specific decisions and workspace presets.
- `bridge/connections.py` manages per-assistant grants and `bridge/handoff.py` renders complete Markdown exports in one request.

- `bridge/extract.py` and `bridge/worker.py` parse source files in a limited subprocess.
- `bridge/compare.py` compares groups and generates review CSVs.
- `bridge/store.py` owns schema, transactions, saved reports and keyword search.
- `bridge/app.py` provides the private HTTP API, workspace permissions and local assets.
- `bridge/mcp_server.py` exposes the same data to stdio clients.
- `bridge/web/` contains the browser interface. Inter is bundled under the SIL Open Font License in `LICENSE-Inter.txt`.

[Open the founder memo](opportunity.html) to change the price, support budget, acquisition cost or customer count. The numbers are scenarios to test with buyers.
