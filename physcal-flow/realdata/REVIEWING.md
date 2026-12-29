# Private review before finalizing labels

Keep the original and the edited copy on the private recording machine. Use only the study's authorized reviewers. Do not send a movie or path to a service for these checks. Complete V42 even for self sessions. A second marking by the same operator after a week applies to V45 only.

## V42 · Hidden takes

1. Finish checking the item order, time boundaries and transcriptions in the edited take. Confirm the saved movie is the unchanged acquisition. Work in a private room with a local video player and no screen sharing or cloud sync.
2. Each reviewer independently plays the entire original take, including all writing intervals and their margins. Use frame stepping when uncertain. Follow the item IDs in the verified order in `items.csv`, accounting for the middle taps. If the order is ambiguous, stop and resolve the labels before recording an ID. Tablet nanoseconds are not movie times. The full movie workflow avoids cutting or releasing any clip before review.
3. Each reviewer records the distinct items watched completely and any item showing the tip or fresh ink. Keep independent notes. Any visible tip or ink fails the take, even outside the minimum five items. If the number of reviewed items is below five for either person, leave the review open.
4. Create the blank form once in the edited take after the item file is final. From the recording kit, run the following commands with the guide's private `work` directory.

```bash
take="$work/edited/T01"
umask 077
( set -C && python review_evidence.py "$take" > "$take/leak_review.json" )
```

The form contains SHA-256 digests of the exact movie and complete item file. Leave both untouched. Replace the empty `reviews` array with one object per reviewer using the structure below. Fill in actual pseudonymous IDs, item IDs and observations from each person's notes. This empty example cannot pass.

```json
[
  {"viewer": "", "items_viewed": [], "items_with_tip_or_ink": []},
  {"viewer": "", "items_viewed": [], "items_with_tip_or_ink": []}
]
```

A changed movie or item file invalidates the review. Preserve prior records privately and repeat the check. The form verifies consistency and coverage. The operator must establish that two distinct people actually viewed the material.

## V45 · Independent marking

Use stored frame numbers. Give the second person the movie and a list of checked frame numbers without the first annotations. Save the repeat coordinates in [marks_second.csv](DATA_SPEC.md#7-files). Both coordinate cells must be empty when a mark cannot be seen. Report all selected rows, including failed comparisons.

At least 20% of checked frames, including at least 20% of checked writing frames, must have comparable coordinates for all expected bands. For T03 only the top end is required. In T00 also repeat the tip on at least 20% of checked writing frames with a visible tip. Plan sufficient repeats to allow for obscured marks. Never select by observed agreement. The checker displays per-label medians alongside the pooled median and applies the 2 px limit to the pooled value. Log reviewer codes, selection, dates and whether this was self-repeatability or independent agreement separately. The validator cannot establish blinding or reviewer identity.
