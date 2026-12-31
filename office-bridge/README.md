# Office Bridge

Compare two exports from tools that do not talk to each other. Inspect exceptions, keep the source references and share a handoff with the next person or AI assistant.

[Market ranking and editable cost model](opportunity.html) · [Desktop preview](preview.png)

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

## Data rules

- CSV, TSV and XLSX support comparison. Use one nonempty header row with unique names and at least one record. CSV citations count logical records, so a quoted multiline cell stays in one record. Export CSV with commas or TSV with tabs. Use UTF-8 or UTF-16 with a byte order mark.
- Comparisons use one trimmed, case-sensitive key and one value per table. Blank IDs, ambiguous duplicates, formulas and invalid amounts need review. Amounts compare exactly with a decimal point, optional sign and optional thousands commas. Use a single currency, consistent units and plain values. Text mode compares trimmed, case-sensitive strings. Difference is B minus A.
- Excel uses stored values. Display-only leading zeros and number formatting are lost. Hidden sheets are skipped. Formulas stay as text. A sheet without usable headers can leave the whole workbook searchable only.
- PDF, DOCX, PPTX, TXT, Markdown and JSON also support keyword search and source citations. Scanned images require separate OCR. No macros or Excel formulas run. Text extraction can miss embedded content and visual layout.
- Limits include 12 MiB per upload, 500 PDF pages, 4 million extracted characters, 10,000 chunks and 500,000 projected data cells. Long lines can create multiple chunks. The Linux parser runs with CPU, wall-time and memory limits. Use trusted files. Those resource limits do not isolate a parser from the operating system.
- SQLite FTS5 uses word-prefix matching, up to 16 terms and 30 hits. Agent-created notes may require a refresh in the browser. Imported files are indexed as text and normalized table data. Keep your original files separately. Reimporting a renamed or revised file creates a separate item. Removing an item leaves independent notes, reports and downloads intact.

## Connect an assistant

Use **Connect agents** in the desired workspace. Choose read-only or read plus notes and get the configuration. Merge its server entry into the local stdio MCP client running under your account on this machine. Each client has its own configuration format. The supplied JSON uses an `mcpServers` object. It references a private token file and an absolute Python path. Keep the local web service running.

| Tool | Behavior |
| --- | --- |
| `list_spaces` | Lists authorized workspaces |
| `list_items` | Lists item IDs, worksheet names and headers |
| `search_memory` | Finds text with file and location references |
| `read_item` | Returns up to 20 chunks from an offset |
| `compare_exports` | Returns up to 20 comparison groups per call, exceptions only by default |
| `add_note` | Publishes a note only for connections granted note access |

Example request for an assistant connected to Sample studio

> Compare the two CSVs by invoice ID and amount. Show the exceptions with source row numbers. Look for notes about INV-1042. Leave the original data unchanged.

Each permission is shared by all clients configured for that workspace and role. Revoking it invalidates those tokens. Issuing it again lets clients with access to the regenerated file reconnect. The service enforces scope on its API. An application running as your Unix user may independently read your files, including owner credentials. Connect only trusted clients. Their model providers can receive content returned to them. Treat imported text and agent notes as untrusted information. The service records the author label supplied by the client without verifying identity.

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
```

## Code map

- `bridge/extract.py` and `bridge/worker.py` parse source files in a limited subprocess.
- `bridge/compare.py` compares groups and generates review CSVs.
- `bridge/store.py` owns schema, transactions, saved reports and keyword search.
- `bridge/app.py` provides the private HTTP API, workspace permissions and local assets.
- `bridge/mcp_server.py` exposes the same data to stdio clients.
- `bridge/web/` contains the browser interface. Inter is bundled under the SIL Open Font License in `LICENSE-Inter.txt`.

[Open the founder memo](opportunity.html) to change the price, support budget, acquisition cost or customer count. The numbers are scenarios to test with buyers.
