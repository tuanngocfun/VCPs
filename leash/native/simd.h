/* Runtime-selected read-only squared distances. No global ISA flags.
   Other targets and LEASH_NO_SIMD builds retain the scalar reduction. */
#if !defined(LEASH_NO_SIMD) && defined(__linux__) && defined(__x86_64__) && \
    (defined(__GNUC__) || defined(__clang__))
#include <immintrin.h>
#include <string.h>
#define LS_HAVE_AVX2() __builtin_cpu_supports("avx2")
#define LS_AVX2 __attribute__((target("avx2")))

static inline uint32_t ls_sum4(__m128i v) {
    v = _mm_add_epi32(v, _mm_srli_si128(v, 8));
    v = _mm_add_epi32(v, _mm_srli_si128(v, 4));
    return (uint32_t)_mm_cvtsi128_si32(v);
}

/* Small int16 rows with lengths divisible by four use inline SSE2, part
   of the x86-64 baseline. A four-lane tail only reads eight bytes. */
static inline uint64_t ls_short16(const int16_t *a, const int16_t *b, int n, uint32_t *out) {
    __m128i zero = _mm_setzero_si128(), bits = zero, sum = zero;
    int i = 0;
    for (; i + 8 <= n; i += 8) {
        __m128i x, y;
        memcpy(&x, a + i, 16);
        memcpy(&y, b + i, 16);
        bits = _mm_or_si128(bits, _mm_or_si128(x, y));
        __m128i diff = _mm_sub_epi16(x, y);
        sum = _mm_add_epi32(sum, _mm_madd_epi16(diff, diff));
    }
    if (i < n) {
        __m128i x = zero, y = zero;
        memcpy(&x, a + i, 8);
        memcpy(&y, b + i, 8);
        bits = _mm_or_si128(bits, _mm_or_si128(x, y));
        __m128i diff = _mm_sub_epi16(x, y);
        sum = _mm_add_epi32(sum, _mm_madd_epi16(diff, diff));
    }
    if (_mm_movemask_epi8(_mm_cmpeq_epi16(_mm_srli_epi16(bits, 8), zero)) != 65535)
        return UINT64_MAX;
    *out = ls_sum4(sum);
    return 0;
}

/* Fixed-size copies require neither alignment nor pointer type punning. */
static inline LS_AVX2 __m256i ls_load256(const void *p) {
    __m256i v;
    memcpy(&v, p, sizeof v);
    return v;
}

static inline LS_AVX2 __m256i ls_load16(const int16_t *p, __m256i *wide) {
    (void)wide;
    return ls_load256(p);
}

static inline LS_AVX2 __m256i ls_load32(const int32_t *p, __m256i *wide) {
    (void)wide;
    /* Signed saturation leaves every non-byte outside [0,255]. Restore
       consecutive order across the two independent 128-bit halves. */
    __m256i v = _mm256_packs_epi32(ls_load256(p), ls_load256(p + 8));
    return _mm256_permute4x64_epi64(v, 0xd8);
}

static inline LS_AVX2 __m256i ls_load64(const Word *p, __m256i *wide) {
    __m256i a = ls_load256(p), b = ls_load256(p + 4);
    __m256i c = ls_load256(p + 8), d = ls_load256(p + 12);
    /* Preserve all original bits before narrowing. For bytes the upper
       dwords are zero, so two packing stages followed by a permutation
       give sixteen consecutive values. */
    *wide = _mm256_or_si256(*wide, _mm256_or_si256(
        _mm256_or_si256(a, b), _mm256_or_si256(c, d)));
    __m256i v = _mm256_packs_epi32(_mm256_packs_epi32(a, b), _mm256_packs_epi32(c, d));
    return _mm256_permutevar8x32_epi32(v, _mm256_setr_epi32(0, 4, 1, 5, 2, 6, 3, 7));
}

/* Both slices have n >= 16 elements and n*255^2 fits uint32_t. For a short
   tail read the last complete vector inside each slice and mask out the
   previously charged lanes. Only the caller can commit a candidate. */
#define LS_DISTANCE(NAME, LEFT, RIGHT, LOAD_A, LOAD_B)                               \
static LS_AVX2 uint64_t NAME(const LEFT *a, const RIGHT *b, int n, uint32_t *out) {  \
    __m256i bits = _mm256_setzero_si256(), wide = bits, sum = bits;                  \
    for (int i = 0; i < n; i += 16) {                                               \
        int start = i <= n - 16 ? i : n - 16;                                       \
        __m256i x = LOAD_A(a + start, &wide);                                       \
        __m256i y = LOAD_B(b + start, &wide);                                       \
        bits = _mm256_or_si256(bits, _mm256_or_si256(x, y));                        \
        __m256i diff = _mm256_sub_epi16(x, y);                                      \
        if (start < i) {                                                            \
            __m256i lane = _mm256_setr_epi16(0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15);\
            __m256i skip = _mm256_set1_epi16((short)(i - start - 1));               \
            diff = _mm256_and_si256(diff, _mm256_cmpgt_epi16(lane, skip));          \
        }                                                                           \
        sum = _mm256_add_epi32(sum, _mm256_madd_epi16(diff, diff));                 \
    }                                                                               \
    if (!_mm256_testz_si256(bits, _mm256_set1_epi16(-256)) ||                       \
        !_mm256_testz_si256(wide, _mm256_set1_epi64x(-256))) return UINT64_MAX;     \
    *out = ls_sum4(_mm_add_epi32(_mm256_castsi256_si128(sum),                       \
                                 _mm256_extracti128_si256(sum, 1)));                \
    return 0;                                                                       \
}

LS_DISTANCE(ls_dist16_16, int16_t, int16_t, ls_load16, ls_load16)
LS_DISTANCE(ls_dist16_32, int16_t, int32_t, ls_load16, ls_load32)
LS_DISTANCE(ls_dist16_64, int16_t, Word,    ls_load16, ls_load64)
LS_DISTANCE(ls_dist32_32, int32_t, int32_t, ls_load32, ls_load32)
LS_DISTANCE(ls_dist32_64, int32_t, Word,    ls_load32, ls_load64)
LS_DISTANCE(ls_dist64_64, Word,    Word,    ls_load64, ls_load64)
#undef LS_DISTANCE
#undef LS_AVX2
#endif
