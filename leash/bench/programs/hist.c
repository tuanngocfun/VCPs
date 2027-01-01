#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>

int main(void) {
    uint8_t block[65536];
    int64_t bins[256] = {0};
    size_t n;
    while ((n = fread(block, 1, sizeof block, stdin)) > 0) {
        for (size_t i = 0; i < n; ++i) {
            ++bins[block[i]];
        }
    }
    if (ferror(stdin)) return 1;
    for (int i = 0; i < 256; ++i) {
        if (printf("%" PRId64 "\n", bins[i]) < 0) return 1;
    }
    return fflush(stdout) != 0;
}
