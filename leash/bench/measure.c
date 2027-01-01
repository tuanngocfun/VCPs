// Linux one-shot process measurement. Fork from a small C process, never
// from the Python fixture generator, to avoid inheriting its peak RSS.
#define _GNU_SOURCE
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static long long now(void) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC, &t)) { perror("clock_gettime"); exit(125); }
    return 1000000000LL * t.tv_sec + t.tv_nsec;
}
static long long us(struct timeval t) {
    return 1000000LL * t.tv_sec + t.tv_usec;
}

int main(int argc, char **argv) {
    if (argc < 3) return 125;
    struct rusage u;
    int status;
    long long start = now();
    pid_t pid = fork();
    if (!pid) {
        execvp(argv[2], argv + 2);
        perror("execvp");
        _exit(127);
    }
    if (pid < 0) { perror("fork"); return 125; }
    while (wait4(pid, &status, 0, &u) < 0) {
        if (errno != EINTR) { perror("wait4"); return 125; }
    }
    long long elapsed = now() - start;
    FILE *out = fopen(argv[1], "w");
    if (!out) return 125;
    fprintf(out, "%lld %lld %lld %ld %ld %ld %ld %ld %d\n", elapsed,
            us(u.ru_utime), us(u.ru_stime), u.ru_maxrss, u.ru_minflt, u.ru_majflt,
            u.ru_nvcsw, u.ru_nivcsw, WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status));
    return fclose(out) ? 125 : 0;
}
