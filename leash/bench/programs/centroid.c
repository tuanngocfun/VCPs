// Match the Leash centroid protocol: one 28x28 mean per digit, then predictions.
#include <stdint.h>
#include <stdio.h>

enum { DIGITS = 10, PIXELS = 784, TRAIN = 60000, TEST = 10000 };
static int64_t centers[DIGITS][PIXELS];

static int classify(const unsigned char image[PIXELS]) {
    int winner = 0;
    int64_t minimum = PIXELS * 255 * 255 + 1;
    for (int digit = 0; digit < DIGITS; ++digit) {
        int64_t distance = 0;
        for (int p = 0; p < PIXELS; ++p) {
            int64_t delta = image[p] - centers[digit][p];
            distance += delta * delta;
        }
        if (distance < minimum) {
            winner = digit;
            minimum = distance;
        }
    }
    return winner;
}

int main(void) {
    int64_t counts[DIGITS] = {0};
    unsigned char image[PIXELS];
    for (int row = 0; row < TRAIN; ++row) {
        int digit = fgetc(stdin);
        if (digit < 0 || digit >= DIGITS) return 10;
        if (fread(image, 1, PIXELS, stdin) != PIXELS) return 11;
        ++counts[digit];
        for (int p = 0; p < PIXELS; ++p) centers[digit][p] += image[p];
    }
    for (int digit = 0; digit < DIGITS; ++digit) {
        int64_t n = counts[digit];
        if (n == 0) return 12;
        for (int p = 0; p < PIXELS; ++p) {
            centers[digit][p] = (centers[digit][p] + n / 2) / n;
        }
    }
    for (int digit = 0; digit < DIGITS; ++digit) {
        for (int p = 0; p < PIXELS; ++p) image[p] = (unsigned char)centers[digit][p];
        if (fwrite(image, 1, PIXELS, stdout) != PIXELS) return 15;
    }
    for (int row = 0; row < TEST; ++row) {
        if (fread(image, 1, PIXELS, stdin) != PIXELS) return 13;
        if (fputc(classify(image), stdout) == EOF) return 15;
    }
    if (fgetc(stdin) != EOF || ferror(stdin)) return 14;
    return fflush(stdout) == 0 ? 0 : 15;
}
