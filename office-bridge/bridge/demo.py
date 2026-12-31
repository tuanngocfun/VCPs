"""Small synthetic fixtures. The UI runs the real comparison on these files."""

from . import store
from .extract import extract, tables


def seed(db, sid):
    bills = ["Invoice ID,Supplier,Amount"]
    ledger = ["Reference,Posted amount"]
    vendors = [
        "Linden Print",
        "Atlas Courier",
        "Olive Press",
        "Kite Supply",
        "Harbor Paper",
    ]
    amounts = [
        "1840.00",
        "320.50",
        "675.00",
        "120.00",
        "540.00",
        "956.40",
        "118.00",
        "221.20",
        "682.15",
        "485.00",
        "298.00",
        "220.00",
        "150.70",
        "710.00",
        "450.00",
        "395.25",
        "175.90",
        "852.15",
        "52.00",
        "941.70",
        "512.13",
        "941.00",
        "618.92",
    ]
    for i, amount in enumerate(amounts):
        key = f"INV-{1042 + i}"
        bills.append(f"{key},{vendors[i % len(vendors)]},{amount}")
        if i != 1:
            posted = {0: "1480.00", 3: "125.00"}.get(i, amount)
            ledger.append(f"{key},{posted}")
            if i == 2:
                ledger.append(f"{key},{amount}")
    ledger.append("INV-1065,250.00")
    for title, rows in (("Ledger export.csv", ledger), ("Vendor invoices.csv", bills)):
        data = ("\n".join(rows) + "\n").encode()
        store.add(
            db,
            sid,
            title,
            "csv",
            "Sample",
            extract(title, data),
            tables=tables(title, data),
            digest=store.fingerprint(data),
        )
    store.add(
        db,
        sid,
        "Month-end review",
        "note",
        "Sample",
        [
            (
                "Note",
                (
                    "Compare each invoice with its ledger entry. Check INV-1042 with Linden Print "
                    "before approval. Record the follow-up in a shared note."
                ),
            )
        ],
    )
