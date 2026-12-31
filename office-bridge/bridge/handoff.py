"""Render a complete handoff in one scoped download, preserving literal source text."""

import re
from io import StringIO

from . import store


def _heading(label):
    # Only generated markup should become headings, hyperlinks or inline HTML.
    line = " ".join(label.splitlines())
    return re.sub(r"([\\\x60*{}\[\]()<>#+.!_|~&-])", r"\\\1", line)


def _literal(text):
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    return "    " + text.replace("\n", "\n    ")


def markdown(db, sid, iid):
    # Keep title and passages on the same snapshot across concurrent edits.
    db.execute("BEGIN")
    item = store.item(db, sid, iid)
    output = StringIO()
    output.write(f"# {_heading(item['title'])}\n\n")
    output.write(_literal(f"{item['author']} · {item['created']}") + "\n\n")
    passages = db.execute(
        "SELECT locator,text FROM memory WHERE item_id=? ORDER BY position",
        (iid,),
    )
    for locator, text in passages:
        output.write(f"## {_heading(locator)}\n\n")
        output.write(_literal(text) + "\n\n")
    return output.getvalue()
