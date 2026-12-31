# When the last row decides the winner

The [experiment](test_budget.py) asks whether the fastest of the original three MNIST distance programs can finish on other valid inputs at a fixed cost. Use `make native-scale` from `leash/` or rerun just this last stage with `python3 -B native/limits/test_budget.py` after training and pruning. Results go to `build/scale/budget.json`. Each program and case runs once in this stage. The elapsed times here are diagnostics. Use the repeated trials in [the prior stage](../scale/) for timing comparisons.

## A fixed limit

The limit of 12,500,000,000 ticks was chosen after seeing the compiler bounds. It separates complete evaluation from the two row-based implementations. It is a test of the decision, independent of an actual hardware deadline. The compiler checks each program using `bound` and `build --require-bound`. On refusal the harness also compiles an ordinary executable, keeping the same runtime limit. A static exit of 3 means the upper bound exceeds the cap. A process exit of 70 accompanied by a budget diagnostic means that execution exhausted it.

## A pair of controlled inputs

Both streams have the same layout as the three-pass MNIST stream. Each includes 6,000 training images per digit, repeated for seeding and two updates. Every pixel is zero except the last column of one row. That coordinate is zero for the first 16 training images per digit, 255 for the other 5,984, and 128 in every test image. Use row 13 in one stream and row 27 in the other, counting from zero. The middle-first search visits these rows first and last.

All 16 seeds are zero for every digit. In the first update all assignments tie. The first slot wins, giving a mean of 254.32 rounded to 254. In the second update, the images with 255 go to slot zero. The others select slot one. Slot zero now has value 255 and every other slot has value zero. The test value of 128 is closer to 255. All digits tie, so every prediction must be zero. These inputs isolate control flow. They supply no evidence about recognition accuracy.

When the varying pixel comes last, many losing candidates tie a positive score or exceed it only at the end. Both row orders have to visit all 28 rows for those candidates. The harness compares success outputs with the analytic model and all predictions. For an expected failure it checks the exit, diagnostic and exact prefix, including any complete model already produced.

## Process four columns per iteration

The fourth version replaces the inner loop of the middle-first program with [seven groups of four](four.lsh.in). For group g and offset j, the column is 4g + j. These pairs cover 0 through 27 once, in order, preserving every intermediate squared sum and row test. The per-row loop cost falls from 28 × 4 to 7 × 11 ticks plus the same fixed charges. With at most 3,520,000 candidate calls and 28 rows, the maximum saving in the compiler's count is 3,449,600,000 ticks. This is a statement-count model. It does not price individual arithmetic expressions, generated code size or processor instructions.
