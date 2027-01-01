#include <stdint.h>
#include <stdio.h>

/* Pending packets carry over to the next input chunk. At most one packet
 * is flushed per input byte, so two output bytes per byte suffice. */
int main(void) {
    uint8_t block[65536], packets[2 * sizeof block];
    uint8_t value = 0;
    int64_t count = 0;
    size_t n;
    while ((n = fread(block, 1, sizeof block, stdin)) > 0) {
        size_t used = 0;
        for (size_t i = 0; i < n; ++i) {
            uint8_t c = block[i];
            if (c != value || count == 255) {
                if (count > 0) {
                    packets[used++] = (uint8_t)count;
                    packets[used++] = value;
                }
                value = c;
                count = 0;
            }
            ++count;
        }
        if (fwrite(packets, 1, used, stdout) != used) return 1;
    }
    if (ferror(stdin)) return 1;
    if (count > 0 && (putchar((int)count) == EOF || putchar(value) == EOF))
        return 1;
    return fflush(stdout) != 0;
}
