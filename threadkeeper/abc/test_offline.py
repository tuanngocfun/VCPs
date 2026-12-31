"""Single-file delivery checks, including the cue and timing contract."""
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
import itertools
import re
import unittest
import pack_abc
from describe import TOPICS, ARMS


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids, self.links, self.labels = [], [], []
        self.policy = ""

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if "id" in d:
            self.ids.append(d['id'])
        if tag == 'label':
            self.labels.append(d.get('for'))
        if "src" in d or "href" in d:
            self.links.append(tag)
        if d.get("http-equiv") == "Content-Security-Policy":
            self.policy = d['content']


class Offline(unittest.TestCase):
    def test_standalone(self):
        page = Page()
        document = pack_abc.OUTPUT.read_text(encoding="utf-8")
        self.assertEqual(document, pack_abc.build())
        page.feed(document)
        self.assertFalse(page.links)
        self.assertEqual(len(set(page.ids)),len(page.ids))
        self.assertTrue(set(page.labels).issubset(page.ids))
        policy = page.policy.split("; ")
        for item in ["default-src 'none'", "connect-src 'none'", "base-uri 'none'", "form-action 'none'"]:
            self.assertIn(item,policy)
        for kind, directive in [("style","style-src"),("script","script-src")]:
            matches = re.findall("<"+kind+">(.*?)</"+kind+">", document, re.DOTALL)
            self.assertEqual(len(matches),1)
            self.assertIn(directive+" "+pack_abc.digest(matches[0]),policy)
        for name in ("localStorage","sessionStorage","fetch(","getUserMedia","XMLHttpRequest",
                     "sendBeacon","indexedDB",".innerHTML","unsafe-inline","WebSocket","document.cookie",
                     str(Path.home()) + "/"):
            self.assertNotIn(name,document)

    def test_no_empty_prompt_position_cells(self):
        self.assertEqual(set(TOPICS),{''.join(x) for x in itertools.permutations("123")})
        self.assertEqual(set(ARMS),{''.join(x) for x in itertools.permutations("ABC")})
        cells = Counter((a,t,p) for a in "ABC" for topics in TOPICS for p,t in enumerate(topics))
        self.assertEqual(len(cells),27)
        self.assertEqual(set(cells.values()),{2})
        ct = Counter((a,t) for order,topics in zip(ARMS,TOPICS) for a,t in zip(order,topics))
        self.assertEqual(len(ct),9)
        self.assertEqual(set(ct.values()),{2})


if __name__ == "__main__":
    unittest.main()
