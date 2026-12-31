"""Private, owner-only review decisions and reusable workspace mappings."""

import json
import sqlite3

from .store import Missing

STATES = {"open": "Open", "follow_up": "Follow up", "checked": "Checked"}


def comparison_key(left, right, mode):
    """Immutable item IDs and ordered sheet/column selections define one queue."""
    return (
        left["id"],
        right["id"],
        json.dumps(
            [mode, *([t["sheet"], t["key"], t["value"]] for t in (left, right))]
        ),
    )


def anchor(row):
    """Use a source row reference. Blank and formula identifiers may repeat."""
    if row["left"]:
        return "A" + str(row["left"][0]["row"])
    return "B" + str(row["right"][0]["row"])


def attach_reviews(db, sid, scope, rows):
    saved = {
        r["anchor"]: (r["state"], r["comment"])
        for r in db.execute(
            "SELECT anchor,state,comment FROM decisions "
            "WHERE space_id=? AND file_a=? AND file_b=? AND selection=?",
            (sid, *scope),
        )
    }
    for row in rows:
        if row["status"] != "match":
            ref = anchor(row)
            state, comment = saved.get(ref, ("open", ""))
            row.update(anchor=ref, review_state=state, review_comment=comment)


def record_review(db, sid, scope, rows, obj):
    ref, state, comment = obj.get("anchor"), obj.get("state"), obj.get("comment", "")
    if not isinstance(ref, str) or not any(
        r["status"] != "match" and anchor(r) == ref for r in rows
    ):
        raise ValueError("Choose an exception from this comparison.")
    if not isinstance(state, str) or state not in STATES:
        raise ValueError("Select Open, Follow up or Checked.")
    if not isinstance(comment, str) or "\0" in comment or len(comment) > 500:
        raise ValueError("Use a comment of up to 500 characters.")
    comment = comment.strip()
    comment.encode("utf-8")
    db.execute(
        """INSERT INTO decisions(space_id,file_a,file_b,selection,anchor,state,comment)
        VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(space_id,file_a,file_b,selection,anchor)
        DO UPDATE SET state=excluded.state, comment=excluded.comment""",
        (sid, *scope, ref, state, comment),
    )
    return {"review_state": state, "review_comment": comment}


def mappings(db, sid):
    result = db.execute(
        "SELECT id,name,fields FROM mappings WHERE space_id=? ORDER BY id DESC", (sid,)
    )
    return [
        {"id": r["id"], "name": r["name"], **json.loads(r["fields"])} for r in result
    ]


def save_mapping(db, sid, name, left, right, mode):
    # The comparison engine has already checked the mode and column indices.
    fields = {"mode": mode}
    for key, table in (("left", left), ("right", right)):
        labels = [table["headers"][table[field]] for field in ("key", "value")]
        if any(len(label) > 160 for label in labels):
            raise ValueError("Shorten the selected column headings to 160 characters.")
        fields[key] = labels
    try:
        result = db.execute(
            "INSERT INTO mappings(space_id,name,fields) VALUES(?,?,?)",
            (sid, name, json.dumps(fields)),
        )
    except sqlite3.IntegrityError:
        raise ValueError("Use a different name for this mapping.") from None
    return {"id": result.lastrowid, "name": name, **fields}


def remove_mapping(db, sid, mid):
    if (
        type(mid) is not int
        or not db.execute(
            "DELETE FROM mappings WHERE space_id=? AND id=?", (sid, mid)
        ).rowcount
    ):
        raise Missing()
    return {"deleted": True}


def resolve_mapping(db, sid, mid, left, right):
    if type(mid) is not int:
        raise ValueError("Select a saved mapping.")
    entry = db.execute(
        "SELECT fields FROM mappings WHERE space_id=? AND id=?", (sid, mid)
    ).fetchone()
    if not entry:
        raise Missing()
    mapping = json.loads(entry["fields"])
    resolved = {"mode": mapping["mode"]}
    for side, table, label in (("left", left, "A"), ("right", right, "B")):
        headers = table["headers"]
        key, value = mapping[side]
        for heading in (key, value):
            if headers.count(heading) != 1:
                raise ValueError(
                    f"Source {label} needs one column named “{heading}”. "
                    "Check the file order and headers. No settings changed."
                )
        resolved[side] = {
            "id": table["id"],
            "sheet": table["sheet"],
            "key": headers.index(key),
            "value": headers.index(value),
        }
    return resolved
