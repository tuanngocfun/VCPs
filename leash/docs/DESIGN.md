# Single-filter language and cost model

This document describes the candidate generator for one program. For multi-filter selection and independently checked rejections, see the [joint planner](../README.md#how-the-planner-works).

Leash 1 maps each unsigned input byte to one unsigned output byte. The same operations apply independently at every position. A host supplies raw bytes, so a grayscale batch can be flattened and reshaped without moving boundaries. Encoded PNG and JPEG files must be decoded first. No operation reads adjacent pixels, state, files, a network, or a clock. The command-line host reads the designated source and plan and handles standard input and output. It runs with the caller's privileges. Treat the tool as a research prototype for trusted local use.

## Writing a program

Use the following five headers in order and then 1 to 64 operations. This is the complete source for the tone example.

```text
leash 1
pixels 1048576
steps 5242880
table 17
effects none

add 1
quantize 16
invert
muldiv 7 8
add 8
```

Source files use up to 8,192 bytes of printable ASCII, tabs, carriage returns and line feeds. Each nonempty line has one directive or operation. LF ends a line. Spaces, tab and CR separate tokens. A `#` begins a comment. Use ordinary decimal integers with no leading zeros, plus sign or negative zero.

| Header | Meaning | Range |
| --- | --- | --- |
| `pixels` | Largest permitted input in bytes | 1 to 67,108,864 |
| `steps` | Work limit for that entire input | 0 to 10,000,000,000 |
| `table` | Logical size of lookup entries and boundary keys in bytes | 0 to 256 |
| `effects` | The only allowed value is `none` | No external operations in the language |

The budgets are part of the source. A trusted caller must set or review them. A smaller actual input cannot rescue a program that fails for its declared maximum. To request a smaller batch, lower `pixels` and regenerate the plan.

| Operation | Result for input x | Operand range |
| --- | --- | --- |
| `invert` | 255 − x | none |
| `add a` | x + a | −255 to 255 |
| `muldiv p q` | floor(x × p / q) | p from 0 to 255, q from 1 to 255 |
| `clip l h` | max(l, min(x, h)) | 0 ≤ l ≤ h ≤ 255 |
| `threshold t` | 255 if x ≥ t, otherwise 0 | 0 to 255 |
| `quantize d` | d × floor(x / d) | 1 to 255 |

Every operation saturates its result into [0,255] before the next one starts. In particular `add 1` maps 255 to 255. Ordinary integer intermediate arithmetic suffices.

## What is counted

An input read, output write, source operation, comparison on pixel data, lookup read, index add or shift each costs one abstract step. Index arithmetic for the binary search loop, instruction dispatch, branch costs and loop counters are outside this model. The model is useful for checking a contract. A division and an addition can have very different hardware costs.

| Plan | Execution | Steps per pixel | Table payload |
| --- | --- | ---: | ---: |
| direct | Run all K source operations | K + 2 | 0 |
| threshold | Compare against a single immediate | 3 | 0 |
| lut | Read the result from a full table | 3 | 256 |
| prefix | Index by `x >> s` | 4 | 256 / 2^s |
| offset | Index by `(x + b) >> s` with promoted integer arithmetic | 5 | 1 + floor((255+b) / 2^s) |
| runs | Binary search R−1 change points, read one value | 3 + 2 ceil(log₂ R) | 2R − 1 |

A binary search starts with R possible runs. Each data comparison reads one key and leaves at most half the possibilities, rounded up. The last read chooses one of R values. For a constant mapping the key list is empty.

Work is the per-pixel bound times `pixels`, using 64-bit counts. Leash keeps the admissible plan with the least modeled work, breaking ties by payload and then enum order (direct, lut, prefix, offset, runs, threshold). Rejection only concerns these families. Other rewrites may exist.

**Storage boundary.** Payload counts the exact number of elements in the selected one-byte key and value arrays. It excludes container capacity, allocator overhead, program instructions and immediates, I/O buffers, temporary compiler tables, the JSON plan and stack. The host reserves a separate in-place byte buffer of the declared pixel capacity and checks length before emitting output. This is neither a peak resident-memory bound nor a Slurm reservation estimate. Costs make no promise about elapsed time, CPU cycles, GPU time or energy.

## Why the shifted table works

Let f be the source function. The compiler evaluates f at 0 through 255. Record each input k greater than zero where f(k) differs from f(k−1). A table indexed by floor((x+b)/w) is exact if and only if every change occurs on a bucket boundary. Necessity follows because two adjacent inputs inside a bucket share an output. For sufficiency, each bucket contains no change, so its first output represents every input there.

Leash considers widths w = 2^s for s from 1 to 8. With b = 0, w must divide every change point. With b allowed, w must divide every difference between a change point and the first one. Choose b so the first change plus b is divisible by w. The compiler counts trailing zero bits to find the largest such width. For a single change it can choose width 256. Narrower widths in the same family have no smaller table and cost the same. Zero bias uses the cheaper prefix plan.

For `examples/tone.leash`, inputs 14 and 15 would share an ordinary 16-wide bucket. Their correct results are 231 and 217. A bias of one shifts the transition into place. Index 16 handles input 255, so the table has 17 entries, including a repeated final value. For `examples/mask.leash`, all inputs below 127 give 0 and all others give 255. The threshold plan recognizes this directly.

## What the independent check establishes

`check_plan.py` parses the source separately, checks the normalized operations and headers against the plan, validates the representation, recomputes the two bounds, and evaluates the mapping at every byte. The direct plan uses the source operations verbatim. The verifier accepts any matching feasible plan. It does not establish optimality. The study separately enumerates representations to check feasibility on its test grid.

For a sequence of valid length, pointwise equality implies equality at every position under this model. The C++ loop, file handling, Python verifier, compilers, OS and hardware remain trusted. Tests compare the actual C++ output to an independent interpreter as an additional check. This is finite-domain translation validation, with no end-to-end binary proof.

`leash run SOURCE PLAN` regenerates the canonical plan and compares it byte for byte before processing input. It executes that regenerated representation. For instance, reformatting JSON can pass the Python check but fail the canonical comparison. `leash run SOURCE` skips the file comparison. Neither command runs Python automatically. A plan is a reproducible description, with no assertion of authorship or authenticity.
