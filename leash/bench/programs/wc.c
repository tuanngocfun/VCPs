#include <inttypes.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>

/* Count LF, words delimited by ASCII whitespace, and bytes, including NUL. */
int main(void) {
    uint8_t block[65536];
    int64_t lines = 0, words = 0, bytes = 0;
    bool in_word = false;
    size_t n;
    while ((n = fread(block, 1, sizeof block, stdin)) > 0) {
        for (size_t i = 0; i < n; ++i) {
            uint8_t c = block[i];
            bool space = c == 32 || (c >= 9 && c <= 13);
            lines += c == 10;
            words += !in_word && !space;
            in_word = !space;
        }
        bytes += (int64_t)n;
    }
    if (ferror(stdin)) return 1;
    if (printf("%" PRId64 "\n%" PRId64 "\n%" PRId64 "\n", lines, words, bytes) < 0)
        return 1;
    return fflush(stdout) != 0;
}
