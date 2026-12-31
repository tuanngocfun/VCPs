#include "leash.hpp"

#include <algorithm>
#include <array>
#include <bit>
#include <charconv>
#include <istream>
#include <sstream>
#include <stdexcept>
#include <tuple>
#include <utility>

namespace leash {
namespace {
struct Signature {
    std::string_view word;
    int arity;
    Code code;
};
constexpr Signature signatures[] = {
    {"invert", 0, Code::Invert}, {"add", 1, Code::Add},
    {"muldiv", 2, Code::MulDiv}, {"clip", 2, Code::Clip},
    {"threshold", 1, Code::Threshold}, {"quantize", 1, Code::Quantize}
};
constexpr std::array<std::string_view, 5> header = {
    "leash", "pixels", "steps", "table", "effects"
};

[[noreturn]] void reject(unsigned line, std::string why) {
    throw std::runtime_error("line " + std::to_string(line) + ": " + why);
}

long long number(const std::string& token, long long lo, long long hi, unsigned line) {
    long long n = 0;
    const auto* end = token.data() + token.size();
    auto [pos, err] = std::from_chars(token.data(), end, n);
    if (err != std::errc{} || pos != end || std::to_string(n) != token || n < lo || n > hi)
        reject(line, "expected a decimal integer in [" + std::to_string(lo) + ", " +
                     std::to_string(hi) + "]");
    return n;
}

Op operation(const std::vector<std::string>& t, unsigned line) {
    for (auto [word, arity, code] : signatures) {
        if (word != t[0]) continue;
        if (t.size() != static_cast<unsigned>(arity + 1)) reject(line, "wrong operand count");
        Op op{code};
        if (arity > 0) {
            const int minimum = code == Code::Add ? -255 : (code == Code::Quantize ? 1 : 0);
            op.a = static_cast<int>(number(t[1], minimum, 255, line));
        }
        if (arity > 1) {
            const int minimum = code == Code::Clip ? op.a : 1;
            op.b = static_cast<int>(number(t[2], minimum, 255, line));
        }
        return op;
    }
    reject(line, "unknown operation (only pointwise byte transforms are permitted)");
}

Byte search_runs(const Kernel& plan, Byte x) {
    // Each key is the first x in a new run. Each iteration reads one key
    // and makes one data comparison. R runs take at most ceil(log2 R) tests.
    std::size_t lo = 0, hi = plan.keys.size();
    while (lo < hi) {
        auto mid = (lo + hi) / 2;
        if (x < plan.keys[mid]) hi = mid;
        else lo = mid + 1;
    }
    return plan.values[lo];
}

void write_bytes(std::ostream& out, const std::vector<Byte>& data) {
    out << '[';
    for (std::size_t i = 0; i < data.size(); ++i)
        out << (i ? "," : "") << unsigned(data[i]);
    out << ']';
}
}  // namespace

Program parse(std::istream& input) {
    // Bound reads before tokenizing, including for an unterminated line.
    std::array<char, 8193> buffer;
    input.read(buffer.data(), buffer.size());
    if (input.bad() || (input.fail() && !input.eof())) throw std::runtime_error("source read failed");
    if (input.gcount() > 8192) throw std::runtime_error("source exceeds 8192 bytes");
    std::istringstream source(std::string(buffer.data(), input.gcount()));
    Program p{};
    unsigned line = 0, field = 0;
    for (std::string row; std::getline(source, row); ) {
        ++line;
        for (unsigned char ch : row)
            if (ch != '\t' && ch != '\r' && (ch < 32 || ch > 126))
                reject(line, "use printable ASCII, tab, CR or LF");
        row = row.substr(0, row.find('#'));
        std::istringstream words(row);
        std::vector<std::string> t;
        for (std::string word; words >> word; ) t.push_back(word);
        if (t.empty()) continue;
        if (field < header.size()) {
            if (t.size() != 2 || t[0] != header[field])
                reject(line, "expected " + std::string(header[field]) + " and one value");
            switch (field++) {
            case 0: if (t[1] != "1") reject(line, "expected leash 1"); break;
            case 1: p.pixels = number(t[1], 1, 67108864, line); break;
            case 2: p.steps = number(t[1], 0, 10000000000LL, line); break;
            case 3: p.table = number(t[1], 0, 256, line); break;
            case 4: if (t[1] != "none") reject(line, "expected effects none"); break;
            }
        } else {
            if (p.ops.size() >= 64) reject(line, "at most 64 operations");
            p.ops.push_back(operation(t, line));
        }
    }
    if (p.ops.empty()) throw std::runtime_error("need all five headers and at least one operation");
    return p;
}

Byte apply(Op op, Byte x) {
    switch (op.code) {
    case Code::Invert:    return Byte(255 - x);
    case Code::Add:       return Byte(std::clamp(x + op.a, 0, 255));
    case Code::MulDiv:    return Byte(std::min(x * op.a / op.b, 255));
    case Code::Clip:      return Byte(std::clamp<int>(x, op.a, op.b));
    case Code::Threshold: return x >= op.a ? 255 : 0;
    case Code::Quantize:  return Byte(x / op.a * op.a);
    }
    throw std::logic_error("invalid operator");
}

Byte interpret(const Program& program, Byte x) {
    for (Op op : program.ops) x = apply(op, x);
    return x;
}

std::string_view name(Kind k) {
    switch (k) {
    case Kind::Direct: return "direct";
    case Kind::Lut:    return "lut";
    case Kind::Prefix: return "prefix";
    case Kind::Offset: return "offset";
    case Kind::Runs:   return "runs";
    case Kind::Threshold: return "threshold";
    }
    throw std::logic_error("invalid plan");
}

Size Plan::cost(const Program& p) const {
    switch (kind) {
    case Kind::Direct: return 2 + p.ops.size();
    case Kind::Lut:    return 3;
    case Kind::Prefix: return 4;
    case Kind::Offset: return 5;
    case Kind::Runs:   return 3 + 2 * std::bit_width(keys.size());
    case Kind::Threshold: return 3;
    }
    throw std::logic_error("invalid plan");
}

bool Plan::fits(const Program& p) const {
    return bytes() <= p.table && cost(p) * p.pixels <= p.steps;
}

std::vector<Plan> candidates(const Program& p) {
    // The domain is finite. Compute the truth table using source semantics.
    Plan lut{Kind::Lut, 0, {}, {}}, runs{Kind::Runs, 0, {}, {}};
    for (unsigned x = 0; x < 256; ++x) {
        Byte y = interpret(p, Byte(x));
        lut.values.push_back(y);
        if (!x || runs.values.back() != y) {
            if (x) runs.keys.push_back(Byte(x));
            runs.values.push_back(y);
        }
    }

    std::vector<Plan> options;
    options.push_back({Kind::Direct, 0, {}, {}});
    // Exactly two runs, black then white, are a single comparison.
    if (runs.keys.size() == 1 && runs.values[0] == 0 && runs.values[1] == 255)
        options.push_back({Kind::Threshold, 0, {}, {}, 0, runs.keys[0]});
    // A shift by s is exact iff every change occurs on a multiple of 2^s.
    // Smaller shifts cost the same work and store at least as many bytes.
    unsigned shift = 8;
    for (Byte key : runs.keys)
        shift = std::min(shift, unsigned(std::countr_zero(unsigned(key))));
    if (shift) {
        Plan prefix{Kind::Prefix, shift, {}, {}};
        for (unsigned x = 0; x < 256; x += 1u << shift)
            prefix.values.push_back(lut.values[x]);
        options.push_back(std::move(prefix));
    }
    // For shifted buckets, all transition positions must have the same
    // residue modulo the bucket width. Keep the widest exact partition.
    // Promote before adding: index 256 must never wrap back to index 0.
    if (!runs.keys.empty()) {
        const unsigned first = runs.keys.front();
        unsigned bits = 8;
        for (unsigned key : runs.keys)
            bits = std::min(bits, unsigned(std::countr_zero(key - first)));
        if (bits > shift) {
            const unsigned width = 1u << bits;
            const unsigned bias = width - first % width;
            Plan offset{Kind::Offset, bits, {}, {}, bias};
            for (unsigned x = 0; x < 256; ++x)
                if (((x + bias) >> bits) == offset.values.size())
                    offset.values.push_back(lut.values[x]);
            options.push_back(std::move(offset));
        }
    }
    options.push_back(std::move(lut));
    options.push_back(std::move(runs));
    return options;
}

const Plan* select(const Program& p, std::span<const Plan> options) {
    auto score = [&](const Plan& q) { return std::tuple{q.cost(p), q.bytes(), q.kind}; };
    const Plan* winner = nullptr;
    for (const Plan& q : options)
        if (q.fits(p) && (!winner || score(q) < score(*winner))) winner = &q;
    return winner;
}

std::string certificate(const Program& p, const Plan& q) {
    std::ostringstream out;
    out << "{\n  \"format\":\"leash-1\",\n  \"pixels\":" << p.pixels
        << ",\"steps\":" << p.steps << ",\"table\":" << p.table
        << ",\"effects\":\"none\",\n  \"ops\":[";
    for (std::size_t i = 0; i < p.ops.size(); ++i) {
        auto op = p.ops[i];
        for (auto [word, arity, code] : signatures) {
            if (code != op.code) continue;
            out << (i ? "," : "") << "[\"" << word << '"';
            if (arity >= 1) out << ',' << op.a;
            if (arity >= 2) out << ',' << op.b;
            out << ']';
        }
    }
    out << "],\n  \"kind\":\"" << name(q.kind) << "\",\"shift\":" << q.shift
        << ",\"bias\":" << q.bias << ",\"threshold\":" << q.threshold
        << ",\"keys\":";
    write_bytes(out, q.keys);
    out << ",\"values\":";
    write_bytes(out, q.values);
    out << ",\n  \"steps_per_pixel\":" << q.cost(p)
        << ",\"worst_steps\":" << q.cost(p) * p.pixels
        << ",\"table_bytes\":" << q.bytes() << "\n}\n";
    return out.str();
}

void execute(const Program& p, const Plan& q, std::span<Byte> data) {
    if (!q.fits(p) || data.size() > p.pixels) throw std::runtime_error("execution exceeds contract");
    apply_kernel(p, {q.kind, q.shift, q.bias, q.threshold, q.keys, q.values}, data);
}

void apply_kernel(const Program& p, const Kernel& q, std::span<Byte> data) {
    switch (q.kind) {
    case Kind::Direct:
        for (auto& x : data) x = interpret(p, x);
        break;
    case Kind::Lut:
        for (auto& x : data) x = q.values[x];
        break;
    case Kind::Prefix:
        for (auto& x : data) x = q.values[x >> q.shift];
        break;
    case Kind::Offset:
        for (auto& x : data) x = q.values[(unsigned(x) + q.bias) >> q.shift];
        break;
    case Kind::Runs:
        for (auto& x : data) x = search_runs(q, x);
        break;
    case Kind::Threshold:
        for (auto& x : data) x = x >= q.threshold ? 255 : 0;
        break;
    }
}
}  // namespace leash
