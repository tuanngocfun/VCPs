# Day-one equipment acceptance record

Copy this file to private storage. Fill the JSON record below and keep the supporting logs. Empty fields do not count as measurements. Do not commit completed reports.

Record the UTC date, Linux version, tablet, driver, pen, refill, paper, tape, printed scale and test log references. Use the actual combination intended for recording.

| Test | Acceptance criterion |
|---|---|
| D1 | Write 60 seconds. Ink and samples continuous, no dropped event |
| D2 | Circles for 60 seconds. At least 190 samples/s by elapsed time, strictly increasing timestamps, no contact gap over 20 ms |
| D3 | 12 fit and 8 held-out crosses. Median ≤0.5 mm and 95th percentile ≤1 mm on held-out crosses |
| D4 | Five crosses upright and leaning 30° in four directions. Median shift ≤0.5 mm, maximum ≤1 mm |
| D5 | At least 29 of 30 very light 10 mm ink strokes detected |
| D6 | No false contact in 30 seconds at 1–3 mm above paper |
| D7 | Record the highest reliable signal on 1, 2, 3 and 5 mm stacks. Enter 0 if none |
| D8 | At least 18 of 20 taps with an airborne sample within 12 ms before contact |
| D9 | Repeat D3 (median ≤0.5 mm, 95th percentile ≤1 mm) after one hour and retaping. Median change ≤0.3 mm |

For D3 and D9 separately log C00 through C19 in order. Hold each for one second and lift fully between touches. Stop after lifting from C19. Use the measured bar lengths in place of the illustrative 100 mm values.

```bash
python touch_points.py "$base/D3.csv" "$base/D3_crosses.csv" --day-one --bars-mm 100 100
python touch_points.py "$base/D9.csv" "$base/D9_crosses.csv" --day-one --bars-mm 100 100 --baseline "$base/D3_crosses.csv"
```

Keep both point files. Enter the printed metrics without rounding. Each run fits a separate map to account for paper replacement. D9 uses the median distance between the two residual vectors at each of the eight matched held-out crosses.

Use YYYY-MM-DD for the UTC date, a pseudonymous operator code, and private log references for evidence. Use the same tablet model, driver and pen model strings as in the session metadata. Enter numbers without units, and JSON true or false for the yes/no fields. Only set signed_pass to true after checking all nine results against the original logs.

```json
{
  "date_utc": "", "operator": "", "signed_pass": false,
  "linux": "", "tablet": "", "driver": "", "pen": "", "refill": "",
  "paper": "", "tape": "", "bar_x_mm": null, "bar_y_mm": null,
  "D1": {"seconds": null, "continuous": null, "no_drops": null, "evidence": ""},
  "D2": {"seconds": null, "hz": null, "max_gap_ms": null, "evidence": ""},
  "D3": {"median_mm": null, "p95_mm": null, "evidence": ""},
  "D4": {"median_mm": null, "max_mm": null, "evidence": ""},
  "D5": {"detected": null, "evidence": ""},
  "D6": {"seconds": null, "contacts": null, "evidence": ""},
  "D7": {"highest_mm": null, "evidence": ""},
  "D8": {"air_before": null, "evidence": ""},
  "D9": {"elapsed_min": null, "retaped": null, "median_mm": null, "p95_mm": null, "change_mm": null, "evidence": ""}
}
```

Run `python day_one.py "$base/DAY_ONE.md"` on the private copy. It checks the reported values and sign-off. Inspecting the measurements themselves remains the operator's responsibility.

Record failed attempts, corrective actions, final disposition and operator code. A nonempty report alone does not establish equipment acceptance.
