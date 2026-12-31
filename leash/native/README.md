# Leash 2 native language

Leash 2 compiles a typed `.lsh` file into a standalone executable. You write the algorithm in Leash, including its loops, functions and array accesses. The compiler checks the source, emits C11 with an embedded runtime and invokes GCC or Clang. The resulting program reads and writes ordinary OS streams without a Python interpreter.

## Build a command and inspect its output

Run from the repository's `leash/` directory. Use Python 3.10+ and a C compiler with checked integer arithmetic builtins. The compiler itself uses the Python standard library. The examples below use a POSIX shell. On Windows, use `python` if appropriate, select Clang and give executable paths an `.exe` suffix.

```sh
python3 native/leashc.py check native/apps/wc.lsh
python3 native/leashc.py emit native/apps/wc.lsh -o build/wc.c
python3 native/leashc.py build native/apps/wc.lsh -o build/wc
printf 'one two\nthree' | ./build/wc
```

The last command prints the number of LF bytes, then words, then bytes. The last line has no terminator.

```text
1
3
13
```

[wc.lsh](apps/wc.lsh) treats bytes 9–13 and 32 as whitespace. It processes one byte at a time. Compare the implementation with [the emitted C generator](backend.py) and [the runtime](runtime.h).

| Command or option | Behavior |
| --- | --- |
| `check SOURCE` | Parse, type-check, validate capabilities and verify any imported filters. Print the function count, array bytes, work limit and filter count. |
| `bound SOURCE` | Report conservative work, filter calls, `read()` calls and `write()` calls for the counted-loop subset. |
| `--require-bound` | Stop before emitting or compiling if that analysis cannot establish the limits. |
| `--meter` | After a normal return, report consumed work as `LEASH_WORK=…` on stderr. Program output stays on stdout. |
| `emit SOURCE [-o PATH]` | Perform the same checks and write a self-contained C translation unit to stdout or PATH. |
| `build SOURCE -o PATH` | Perform the checks and build with `-std=c11 -O2 -Werror=return-type`. The output directory is created if needed. |
| `--cc COMPILER` | Select a compiler executable. The fallback is `CC`, then `cc` on POSIX or `clang` on Windows. |
| `--static` | Request static linking for a Linux build. This requires static system libraries. |
| `--linux-init-stream` | For a guest PID 1 executable with input and output. Read `/input.u8` from the initramfs and frame the program's output as hexadecimal on the serial console. [Run the guest classifier](boot/digits.md). |
| `--filter NAME SOURCE PLAN` | Bind one filter name to a Leash 1 source and its JSON plan. Repeat once per declared filter for any action. |

## A complete program

This program counts input bytes that represent ASCII digits. For `a1b23` it prints `3`.

```text
budget 1000000;
use input;
use output;
array counts[256];

fn digit(c: int) -> bool {
    return c >= 48 && c <= 57;
}

fn main() -> int {
    let total: int = 0;
    let c: int = read();
    while (c != -1) {
        counts[c] = counts[c] + 1;
        if (digit(c)) {
            total = total + 1;
        }
        c = read();
    }
    print(total);
    return 0;
}
```

### Source rules

- Start with `budget N;`. Use a positive decimal literal from 1 through 1,000,000,000,000. After that, declare capabilities, global arrays, imported filters and functions in any order. Each global array, filter or function needs a distinct name. Identifiers are case sensitive, start with an ASCII letter or underscore and may also contain digits. A `//` comment ends at the newline.
- Every program defines `fn main() -> int` without arguments. Parameters and results have type `int` or `bool`. A function can call a later function or recurse. Every function must return an expression of its declared type on all paths. The checker accepts a return in both branches of an `if` and does not infer that a loop always returns.
- A local `let x: int = 0;` requires an initializer. Locals and parameters are mutable. Braces define lexical scope. A nested block may use outer variables but cannot redeclare a visible local or parameter.
- A global `array a[256];` holds zero-initialized signed integers. Array sizes are positive decimal constants. The combined maximum is 16,777,216 elements, or 128 MiB of array payload. Indexing starts at zero. Arrays are accessed by name and cannot be passed as values.
- Write `if (condition) { ... } else { ... }` or `while (condition) { ... }`. Conditions must be Boolean. The `else` block is optional. A statement may assign to a local or array element, call a function, or return a value. End simple statements with `;`. There are no implicit conversions between integer and Boolean values.

### Expressions and evaluation order

`int` holds signed 64-bit values from −9,223,372,036,854,775,808 through 9,223,372,036,854,775,807. Integer literals use decimal notation. Boolean literals are `true` and `false`. Double-quoted strings are accepted only by `say`. They use JSON escape syntax and must decode to ASCII without NUL.

Operators in descending precedence follow. Binary operators associate to the left. Parentheses override precedence.

| Operators | Type and result |
| --- | --- |
| Unary `-`, `!` | Integer negation or Boolean negation |
| `*`, `/`, `%` | Integer multiplication, division toward zero, remainder with the dividend's sign |
| `+`, `-` | Integer addition and subtraction |
| `<`, `<=`, `>`, `>=` | Integer comparison returning a Boolean |
| `==`, `!=` | Equality or inequality between two integers or two Booleans |
| `&&` | Boolean AND, skips the right operand when the left is false |
| `\|\|` | Boolean OR, skips the right operand when the left is true |

The compiler evaluates operands and arguments from left to right. For an array assignment it checks the destination index before evaluating the right-hand side. This order matters when expressions read input or a function modifies an array.

### Capabilities and builtins

Declare each required capability once at file scope. The checker enforces the declarations throughout the file. All builtins return `int`.

| Declaration | Builtin | Result and effect |
| --- | --- | --- |
| `use input;` | `read()` | Read one raw byte from stdin. Return 0–255 or −1 at end of input. |
| `use output;` | `write(n)` | Write one raw byte from 0 through 255 and return that byte. |
| `use output;` | `print(n)` | Write a signed decimal integer and LF, flush stdout and return the integer. |
| `use output;` | `say("text")` | Write text and LF, flush stdout and return zero. |
| `use system;` | `pid()` | Return the process ID reported by the operating system. |
| `use system;` | `wait()` | In a Linux PID 1 process, keep waiting for signals. Return −1 elsewhere. |

The runtime selects binary stdin and stdout on Windows. It flushes stdout before returning the status from `main`. A pipeline can already have produced output when a subsequent operation fails.

### Work limits and failure behavior

The runtime charges one unit before each simple statement and `if` test, and one unit before **each** `while` condition, including the terminating test. Called functions spend from the same budget. The runtime permits up to 128 active Leash function calls including `main`. An imported filter also consumes its certified per-pixel work.

These limits count language operations and declared arrays. They exclude compiler work, stack sizes, I/O latency, other process memory and CPU time. Input may block. The capability declarations govern builtin use within the language. They provide no OS sandbox. The generated C, compiler and system libraries remain part of the trusted execution path.

| Status | Interpretation |
| --- | --- |
| Compiler 1 | Source, import, file or native compiler error. Check stderr for the diagnostic. |
| Compiler 2 | Invalid command-line usage. |
| Compiler 3 | A computed upper bound exceeds a declared cap. Some inputs may still finish within budget. |
| Compiler 4 | The program is outside the static analysis subset. |
| Program 0–255 | The value returned by `main`. Each application defines its own success and error codes. |
| Runtime 70 | A checked failure with a diagnostic on stderr. Look for `Leash line` to distinguish a trap from an explicit `return 70;`. |

Checked failures include out-of-range indices or bytes, signed overflow, division or remainder by zero, minimum integer divided by −1 or reduced modulo −1, excessive depth, exhausted budget or filter calls, detected stream errors and status values outside 0–255.

## Check a loop before execution

```sh
python3 -B native/leashc.py bound native/mnist/transform.lsh \
  --filter tone evidence/native/mnist/mnist_offset.leash evidence/native/mnist/mnist_offset.json
```

The `bound` command uses the typed syntax tree and follows calls from `main`. Every reachable function must use loops shaped like `let i: int = 0; while (i < 784) { ... i = i + 1; }`. The limit must be a nonnegative integer literal. No other write to the index is allowed. Loops can nest. With `--require-bound` the build stops before emitting code if the check fails. Runtime metering remains active.

The checker counts each function body once. In caller-first order it multiplies the number of times a caller can run by its local call counts. It sums contributions from all callers before analyzing a shared callee's totals. Return statements cost one tick per invocation. The longest call chain includes `main` and must fit 128 active functions. A reachable cycle produces `UNKNOWN`. An unused recursive helper has no effect. Input-dependent calls can make these bounds loose. Each function's counts are available in the `functions` field.

```sh
python3 -B native/leashc.py bound native/apps/square.lsh
python3 -B native/leashc.py build --meter --require-bound native/apps/square.lsh -o build/square
./build/square
python3 -B native/leashc.py bound native/mnist/centroid.lsh
```

For each loop the analysis counts one condition per iteration and a final condition, plus at most one increment per iteration. It multiplies body counts by the number of index combinations. An `if` comparing an active index with a constant using `<` partitions that range. Other branches conservatively charge both arms. This matters when the cheaper arm changes from iteration to iteration. Both operands of short-circuit expressions count. At most one `return` statement executes, but the expressions at all return sites count. The calculated total includes per-call filter work. The two I/O counters count `read` and `write` calls only, excluding text output and runtime diagnostics.

For the MNIST stream the checker derives 165,170,004 ordinary ticks and 54,880,000 filter calls. The offset implementation spends another 274,400,000 ticks, giving 439,570,004. One additional read tests for trailing data. An upper bound alone cannot establish that execution finishes, gives a correct answer, or takes a particular amount of time.

## Attach a checked Leash 1 filter

A `filter tone;` declaration introduces an integer function. The compiler validates the supplied [Leash 1](../docs/DESIGN.md) program and its plan with the [independent checker](../tools/check_plan.py), then embeds the chosen implementation in the executable. Each call accepts a single byte, returns a byte and consumes one of the plan's allowed pixels. The limit is shared across all calls to that filter in the process.

The following demonstration also needs GNU Make and a C++20 compiler to produce the Leash 1 plan.

```sh
make build/leash
build/leash plan examples/tone.leash > build/tone.json
cat > build/pipe.lsh <<'EOF'
budget 1000000;
use input;
use output;
filter tone;

fn main() -> int {
    let b: int = read();
    while (b != -1) {
        write(tone(b));
        b = read();
    }
    return 0;
}
EOF
python3 native/leashc.py build build/pipe.lsh -o build/pipe \
  --filter tone examples/tone.leash build/tone.json
python3 -c 'import sys; sys.stdout.buffer.write(bytes([0, 14, 15, 16, 254, 255]))' \
  | ./build/pipe | od -An -tu1
```

The six output bytes are `231 231 217 217 21 21`. The exhaustive byte check covers the imported mapping and modeled costs. The surrounding Leash 2 loop still needs its own tests.

## Run the applications and collect evidence

```sh
python3 native/leashc.py build native/apps/route.lsh -o build/route
printf 'S.\n.G\n' | ./build/route
python3 native/leashc.py build native/apps/rle_encode.lsh -o build/encode
python3 native/leashc.py build native/apps/rle_decode.lsh -o build/decode
printf 'AAABB' | ./build/encode > build/packets.bin
od -An -tu1 build/packets.bin
./build/decode < build/packets.bin
```

[Route](apps/route.lsh) prints `2` and `RD` on separate lines. It uses breadth-first search on an ASCII maze up to 128 rows by 128 columns. It returns 2 for malformed input and 3 for an unreachable goal. The [encoder](apps/rle_encode.lsh) produces count/value pairs `3 65 2 66`. The [decoder](apps/rle_decode.lsh) recovers `AAABB` and returns 2 for a zero count or incomplete pair.

Run the [portable suite](tests/run.py) with `python3 native/tests/run.py --out build/portable`. It builds the applications and limit tests in a temporary directory, runs them as OS processes and compares actual outputs with independent references. The test directory retains the following evidence after the executables are removed.

| Files under `build/portable/` | What to inspect |
| --- | --- |
| `summary.json`, `transcript.txt` | Platform, per-case exit codes, hashes and build/run outcomes |
| `wc-input.txt`, `wc-output.txt` | Source corpus with normalized line endings and observed counts |
| `maze-input.txt`, `maze-output.txt` | Maze, shortest distance and actual route |
| `rle-sample.txt`, `diagnostics.txt` | Binary round trip in hex and expected compiler/runtime failures |

## Larger experiments

The [MNIST experiment](mnist/README.md) needs NumPy and access to the public dataset or a verified local cache. The first run trains and classifies in Leash. The combined run also uses the Leash 1 planner and a filter binding. Run these steps in order.

```sh
make build/leash
python3 native/mnist/run.py --out build/mnist
python3 native/mnist/combined.py --out build/mnist
```

Inspect `mnist.json`, `mnist_predictions.csv` and `mnist_confusion.csv` under `build/mnist/`. For the combined run, `mnist_combined.json` gives per-plan timings and `mnist_paired.csv` shows which individual predictions changed after [filtering](mnist/transform.lsh). Compare agreement with the independent implementation separately from accuracy on held-out labels. Keep the `work/` directory for the next experiment.

The [Linux guest experiment](boot/README.md) needs Linux x86-64, QEMU, static libc and a suitable kernel. Follow the setup there, then run `python3 native/boot/run.py --out build/boot`. The guest kernel starts [init.lsh](boot/init.lsh) as PID 1. Inspect `build/boot/serial.log` for actual console output and `build/boot/boot.json` for the independent checks. The harness stops its own guest after the final marker.

With the baseline MNIST files still present, run `python3 native/boot/digits.py --mnist build/mnist --out build/guest`. This time the kernel starts the [classifier](mnist/centroid.lsh) itself as PID 1. The harness uses `--static --linux-init-stream` and packages the host input in the guest's initial filesystem. Check `build/guest/serial.log` for the hex output and `build/guest/guest.json` for byte-by-byte comparisons of the model and predictions with the host run.
