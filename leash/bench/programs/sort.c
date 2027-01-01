#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { N = 262144 };
static int64_t keys[N], scratch[N];
static uint8_t wire[2 * N];

int main(void) {
    if (fread(wire, 1, sizeof wire, stdin) != sizeof wire ||
        getchar() != EOF || ferror(stdin)) return 2;
    for (size_t i = 0; i < N; ++i)
        keys[i] = wire[2 * i] + 256 * wire[2 * i + 1];

    for (size_t width = 1; width < N; width *= 2) {
        for (size_t start = 0; start < N; start += 2 * width) {
            size_t mid = start + width, end = mid + width;
            size_t left = start, right = mid;
            for (size_t dest = start; dest < end; ++dest) {
                if (right == end || (left < mid && keys[left] <= keys[right]))
                    scratch[dest] = keys[left++];
                else
                    scratch[dest] = keys[right++];
            }
        }
        memcpy(keys, scratch, sizeof keys);
    }
    for (size_t i = 0; i < N; ++i) {
        wire[2 * i] = (uint8_t)(keys[i] % 256);
        wire[2 * i + 1] = (uint8_t)(keys[i] / 256);
    }
    if (fwrite(wire, 1, sizeof wire, stdout) != sizeof wire) return 1;
    return fflush(stdout) != 0;
}
