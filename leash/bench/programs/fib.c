#include <stdint.h>
#include <inttypes.h>
#include <stdio.h>

static int64_t fib(int64_t n) {
    if (n < 2) return n;
    return fib(n - 1) + fib(n - 2);
}

int main(void) {
    int n = getchar();
    if (n < 0 || n > 35 || getchar() != EOF) return 2;
    return printf("%" PRId64 "\n", fib(n)) < 0;
}
