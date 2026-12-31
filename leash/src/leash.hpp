#pragma once
#include <cstdint>
#include <iosfwd>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace leash {
using Byte = std::uint8_t;
using Size = std::uint64_t;

enum class Code { Invert, Add, MulDiv, Clip, Threshold, Quantize };
struct Op {
    Code code;
    int a = 0, b = 0;
};

struct Program {
    Size pixels, steps, table;
    std::vector<Op> ops;
};

enum class Kind { Direct, Lut, Prefix, Offset, Runs, Threshold };
struct Plan {
    Kind kind;
    unsigned shift = 0;
    std::vector<Byte> keys, values;
    unsigned bias = 0;
    unsigned threshold = 0;

    Size bytes() const { return keys.size() + values.size(); }
    Size cost(const Program&) const;  // abstract steps per pixel
    bool fits(const Program&) const;
};

Program parse(std::istream&);
std::string_view name(Kind);
Byte apply(Op, Byte);
Byte interpret(const Program&, Byte);
std::vector<Plan> candidates(const Program&);
const Plan* select(const Program&, std::span<const Plan>);
std::string certificate(const Program&, const Plan&);

// Supply a plan from candidates(program). Does not allocate pixel buffers.
void execute(const Program&, const Plan&, std::span<Byte>);

// Non-owning kernel. Callers retain the checked key/value storage for the
// duration of execution, either in a Plan or a single shared byte array.
struct Kernel {
    Kind kind;
    unsigned shift, bias, threshold;
    std::span<const Byte> keys, values;
};
void apply_kernel(const Program&, const Kernel&, std::span<Byte>);
}  // namespace leash
