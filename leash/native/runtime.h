/* Leash 2 runtime, included directly in each generated C translation unit.
   Compilation targets GCC or Clang with 64-bit checked arithmetic builtins. */
/* The standalone runtime owns its standard streams and has no threads.
   Keep stdio buffering and EOF/error semantics while avoiding per-byte locks. */
#if defined(__linux__) && !defined(LEASH_LOCKED_IO)
# ifndef _POSIX_C_SOURCE
#  define _POSIX_C_SOURCE 200809L
# endif
# define LS_FAST_IO 1
#endif
#include <stdint.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#if defined(LEASH_INIT_STREAM) && !defined(__linux__)
# error "The init stream target requires Linux"
#endif
#if defined(_WIN32)
# include <io.h>
# include <fcntl.h>
# include <process.h>
#else
# include <unistd.h>
#endif

typedef int64_t Word;
static Word ls_budget;
static unsigned ls_depth;

static void ls_fail(int line, const char *what) {
    fprintf(stderr, "Leash line %d: %s\n", line, what);
    exit(70);
}

static inline void ls_tick(Word count, int line) {
    if (ls_budget < count) ls_fail(line, "work budget exhausted");
    ls_budget -= count;
}

static inline Word ls_index(Word i, Word n, int line) {
    if (i < 0 || i >= n) ls_fail(line, "index out of bounds");
    return i;
}

#define LS_CHECKED(NAME, OP)                                     \
    static inline Word NAME(Word x, Word y, int line) {           \
        Word z;                                                   \
        if (OP(x, y, &z)) ls_fail(line, "signed overflow");       \
        return z;                                                 \
    }
LS_CHECKED(ls_add, __builtin_add_overflow)
LS_CHECKED(ls_sub, __builtin_sub_overflow)
LS_CHECKED(ls_mul, __builtin_mul_overflow)

static inline Word ls_divrem(Word x, Word y, int line, int remainder) {
    if (y == 0) ls_fail(line, "division by zero");
    if (x == INT64_MIN && y == -1) ls_fail(line, "signed overflow");
    return remainder ? x % y : x / y;
}

static Word ls_read(int line) {
#ifdef LS_FAST_IO
    int c = getchar_unlocked();
#else
    int c = getchar();
#endif
    if (c == EOF && ferror(stdin)) ls_fail(line, "input failed");
    return c == EOF ? -1 : c;
}

static Word ls_write(int line, Word value) {
    if (value < 0 || value > 255) ls_fail(line, "expected output byte");
#ifdef LEASH_INIT_STREAM
    if (printf("%02x", (unsigned)value) < 0) ls_fail(line, "serial output failed");
#elif defined(LS_FAST_IO)
    if (putchar_unlocked((int)value) == EOF) ls_fail(line, "output failed");
#else
    if (putchar((int)value) == EOF) ls_fail(line, "output failed");
#endif
    return value;
}

static Word ls_print(int line, Word value) {
    char buf[32];
    int size = snprintf(buf, sizeof buf, "%" PRId64 "\n", value);
    if (size < 0 || (size_t)size >= sizeof buf) ls_fail(line, "number output failed");
    for (int i = 0; i < size; ++i) ls_write(line, buf[i]);
    if (fflush(stdout)) ls_fail(line, "number output failed");
    return value;
}

static Word ls_say(int line, const char *s) {
    while (*s) ls_write(line, *s++);
    ls_write(line, '\n');
    if (fflush(stdout)) ls_fail(line, "text output failed");
    return 0;
}

static Word ls_pid(int line) {
    (void)line;
#ifdef _WIN32
    return _getpid();
#else
    return getpid();
#endif
}

static Word ls_wait(int line) {
    (void)line;
#if defined(__linux__)
    if (getpid() == 1) for (;;) pause();
#endif
    return -1;
}

static void ls_init(void) {
#ifdef LEASH_INIT_STREAM
    if (getpid() != 1) ls_fail(0, "expected PID 1 in a Linux guest");
    if (!freopen("/input.u8", "rb", stdin)) ls_fail(0, "missing guest input");
    printf("LEASH_PID\n%d\nLEASH_HEX\n", (int)getpid());
    fflush(stdout);
#endif
#ifdef _WIN32
    if (_setmode(_fileno(stdin), _O_BINARY) < 0 ||
        _setmode(_fileno(stdout), _O_BINARY) < 0) ls_fail(0, "binary streams unavailable");
#endif
}

static int ls_finish(int code) {
#ifdef LEASH_METER_BUDGET
    fprintf(stderr, "LEASH_WORK=%" PRId64 "\n", (Word)LEASH_METER_BUDGET - ls_budget);
#endif
#ifdef LEASH_INIT_STREAM
    printf("\nLEASH_STATUS\n%d\nLEASH_DONE\n", code);
    fflush(stdout);
    ls_wait(0);
#endif
    return code;
}
