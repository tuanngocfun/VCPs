#include <inttypes.h>
#include <stdio.h>

enum { SMALL = 2048, LARGE = 1048576 };
static int64_t links[LARGE];

int main(void) {
    int flag = getchar();
    if (flag != 0 && flag != 1) return 1;
    int count = flag ? LARGE : SMALL;
    unsigned char bytes[3 * SMALL];
    for (int start = 0; start < count; start += SMALL) {
        if (fread(bytes, 1, sizeof bytes, stdin) != sizeof bytes) return 1;
        for (int j = 0; j < SMALL; ++j) {
            int64_t value = bytes[3*j] + 256 * bytes[3*j+1] + 65536 * bytes[3*j+2];
            if (value >= count) return 1;
            links[start + j] = value;
        }
    }
    if (getchar() != EOF || ferror(stdin)) return 1;

    int64_t node = 0, total = 0;
    for (int64_t step = 0; step < 4194304; ++step) {
        node = links[node];
        total += node * (1 + step % 256);
    }
    if (printf("%" PRId64 "\n", total) < 0) return 1;
    return fflush(stdout) != 0;
}
