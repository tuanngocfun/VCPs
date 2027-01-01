#include <stdint.h>
#include <stdio.h>

enum { N = 256 };
static int64_t a[N][N], b[N][N], product[N][N];

static int load(int64_t matrix[N][N]) {
    unsigned char row[N];
    for (int i = 0; i < N; ++i) {
        if (fread(row, 1, N, stdin) != N) return 0;
        for (int j = 0; j < N; ++j) matrix[i][j] = row[j];
    }
    return 1;
}

int main(void) {
    if (!load(a) || !load(b) || getchar() != EOF || ferror(stdin)) return 1;
    for (int i = 0; i < N; ++i) {
        for (int k = 0; k < N; ++k) {
            int64_t scale = a[i][k];
            for (int j = 0; j < N; ++j) product[i][j] += scale * b[k][j];
        }
    }
    for (int i = 0; i < N; ++i) {
        unsigned char out[3 * N];
        for (int j = 0; j < N; ++j) {
            int64_t value = product[i][j];
            out[3 * j] = (unsigned char)value;
            out[3 * j + 1] = (unsigned char)(value >> 8);
            out[3 * j + 2] = (unsigned char)(value >> 16);
        }
        if (fwrite(out, 1, sizeof out, stdout) != sizeof out) return 1;
    }
    return fflush(stdout) != 0;
}
