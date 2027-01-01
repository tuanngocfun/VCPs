#include <stdint.h>
#include <stdio.h>

enum { N = 256, STRIDE = N + 2, CELLS = STRIDE * STRIDE };
static int64_t a[CELLS], b[CELLS];

static void sweep(const int64_t *restrict src, int64_t *restrict dst) {
    for (int y = 1; y <= N; ++y) {
        for (int x = 1; x <= N; ++x) {
            int i = y * STRIDE + x;
            dst[i] = (src[i] + src[i-1] + src[i+1] + src[i-STRIDE] + src[i+STRIDE]) / 5;
        }
    }
}

int main(void) {
    unsigned char row[N];
    for (int y = 1; y <= N; ++y) {
        if (fread(row, 1, N, stdin) != N) return 1;
        for (int x = 1; x <= N; ++x) a[y * STRIDE + x] = row[x-1];
    }
    if (getchar() != EOF || ferror(stdin)) return 1;

    for (int pair = 0; pair < 32; ++pair) {
        sweep(a, b);
        sweep(b, a);
    }
    for (int y = 1; y <= N; ++y) {
        for (int x = 1; x <= N; ++x) row[x-1] = (unsigned char)a[y * STRIDE + x];
        if (fwrite(row, 1, N, stdout) != N) return 1;
    }
    return fflush(stdout) != 0;
}
