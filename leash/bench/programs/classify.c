// Inference only. Compare 160 templates in digit order, visiting the middle rows first.
#include <stdint.h>
#include <stdio.h>

enum { SIDE = 28, PIXELS = SIDE * SIDE, TEMPLATES = 160, PER_DIGIT = 16 };
static int64_t centers[TEMPLATES][PIXELS];

static int64_t candidate_distance(const unsigned char image[PIXELS],
                                  const int64_t center[PIXELS], int64_t minimum) {
    int64_t distance = 0;
    for (int row = 0; row < SIDE; ++row) {
        int first = (13 + (row % 2) * row - row / 2) * SIDE;
        for (int col = 0; col < SIDE; ++col) {
            int64_t delta = image[first + col] - center[first + col];
            distance += delta * delta;
        }
        if (distance >= minimum) return distance;
    }
    return distance;
}

int main(void) {
    unsigned char image[PIXELS];
    for (int id = 0; id < TEMPLATES; ++id) {
        if (fread(image, 1, PIXELS, stdin) != PIXELS) return 11;
        for (int p = 0; p < PIXELS; ++p) centers[id][p] = image[p];
    }
    for (int query = 0; query < 1000; ++query) {
        if (fread(image, 1, PIXELS, stdin) != PIXELS) return 13;
        int winner = 0;
        int64_t minimum = PIXELS * 255 * 255 + 1;
        for (int id = 0; id < TEMPLATES; ++id) {
            int64_t distance = candidate_distance(image, centers[id], minimum);
            if (distance < minimum) {
                winner = id;
                minimum = distance;
            }
        }
        if (fputc(winner / PER_DIGIT, stdout) == EOF) return 15;
    }
    if (fgetc(stdin) != EOF || ferror(stdin)) return 14;
    return fflush(stdout) == 0 ? 0 : 15;
}
