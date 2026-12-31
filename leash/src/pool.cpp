// Joint admission for up to six byte programs. Optimize every budget in one pass.
#include "leash.hpp"
#include <algorithm>
#include <array>
#include <charconv>
#include <fstream>
#include <iostream>
#include <limits>
#include <map>
#include <sstream>
#include <stdexcept>
#include <utility>

namespace {
using namespace leash;
using Mask = std::uint64_t;
using Programs = std::vector<Program>;

Size limit(std::string_view s, Size high) {
    Size n{};
    auto [end, ec] = std::from_chars(s.data(), s.data() + s.size(), n);
    if (ec != std::errc{} || end != s.data() + s.size() || n > high || std::to_string(n) != s)
        throw std::runtime_error("invalid pool limit");
    return n;
}

struct State {
    Mask resident{};
    Size work{};
    std::array<const Plan*, 6> choice{};
};

// A table is identified by its key and value arrays, never by a hash.
// For prefix sharing, retain only the maximal keyless arrays.
struct Tables {
    bool prefix;
    std::vector<const Plan*> entries;

    bool covers(const Plan& large, const Plan& small) const {
        if (prefix && large.keys.empty() && small.keys.empty())
            return large.values.size() >= small.values.size() &&
                   std::equal(small.values.begin(), small.values.end(), large.values.begin());
        return large.keys == small.keys && large.values == small.values;
    }

    Mask insert(Mask mask, const Plan& added) const {
        if (!added.bytes()) return mask;
        Mask own = 0;
        for (std::size_t i = 0; i < entries.size(); ++i) {
            const Mask bit = Mask{1} << i;
            if (entries[i] == &added) own = bit;
            if (!(mask & bit)) continue;
            if (covers(*entries[i], added)) return mask;
            if (covers(added, *entries[i])) mask &= ~bit;
        }
        if (!own) throw std::logic_error("unknown table");
        return mask | own;
    }

    Size bytes(Mask mask) const {
        Size total = 0;
        for (std::size_t i = 0; i < entries.size(); ++i)
            if (mask & (Mask{1} << i)) total += entries[i]->bytes();
        return total;
    }
};

struct Solution {
    std::string json;
    bool feasible{};
    std::vector<Byte> arena;
    std::vector<Kernel> kernels;
    Solution() = default;
    Solution(Solution&&) = default;
    Solution(const Solution&) = delete;

    void pack(const Tables& tables, const State& state, std::size_t count) {
        const auto size = tables.bytes(state.resident);
        arena.reserve(size);
        for (std::size_t i = 0; i < tables.entries.size(); ++i) {
            if (!(state.resident & (Mask{1} << i))) continue;
            const auto& q = *tables.entries[i];
            arena.insert(arena.end(), q.keys.begin(), q.keys.end());
            arena.insert(arena.end(), q.values.begin(), q.values.end());
        }
        if (arena.size() != size) throw std::logic_error("pool size mismatch");
        const std::span<const Byte> pool(arena);
        for (std::size_t j = 0; j < count; ++j) {
            const Plan& q = *state.choice[j];
            Size start = 0;
            if (q.bytes()) {
                for (std::size_t i = 0; i < tables.entries.size(); ++i) {
                    if (!(state.resident & (Mask{1} << i))) continue;
                    if (tables.covers(*tables.entries[i], q)) break;
                    start += tables.entries[i]->bytes();
                }
            }
            if (start + q.bytes() > size) throw std::logic_error("missing backing table");
            kernels.push_back({q.kind, q.shift, q.bias, q.threshold,
                               pool.subspan(start, q.keys.size()),
                               pool.subspan(start + q.keys.size(), q.values.size())});
        }
    }
};

Solution solve(const Programs& programs, Size bytes, Size steps, bool prefix) {
    std::vector<std::vector<Plan>> menus;
    for (const auto& p : programs) menus.push_back(candidates(p));
    Tables tables{prefix, {}};
    // Give identical payloads a single stable bit, even for different kernels.
    for (auto& menu : menus) for (auto& q : menu) {
        if (!q.bytes()) continue;
        auto same = [&](const Plan* other) {
            return other->keys == q.keys && other->values == q.values;
        };
        if (!std::any_of(tables.entries.begin(), tables.entries.end(), same))
            tables.entries.push_back(&q);
    }
    if (tables.entries.size() > 64) throw std::logic_error("table ID overflow");

    std::map<Mask, State> layer{{0, State{}}};
    for (std::size_t i = 0; i < programs.size(); ++i) {
        std::map<Mask, State> next;
        const Program& p = programs[i];
        for (const Plan& q : menus[i]) {
            if (!q.fits(p)) continue;
            const Plan* payload = &q;
            if (q.bytes()) {
                payload = *std::find_if(tables.entries.begin(), tables.entries.end(),
                    [&](const Plan* t) { return t->keys == q.keys && t->values == q.values; });
            }
            for (const auto& [mask, partial] : layer) {
                Mask joined = tables.insert(mask, *payload);
                Size work = partial.work + q.cost(p) * p.pixels;
                auto [it, fresh] = next.try_emplace(joined);
                if (fresh || work < it->second.work) {
                    it->second = partial;
                    it->second.resident = joined;
                    it->second.work = work;
                    it->second.choice[i] = &q;
                }
            }
        }
        layer.swap(next);
    }

    // Only after the final stage is it safe to collapse equal-sized pools.
    std::map<Size, const State*> by_size;
    for (const auto& [mask, s] : layer) {
        auto& best = by_size[tables.bytes(mask)];
        if (!best || s.work < best->work) best = &s;
    }
    std::ostringstream out;
    out << "{\"format\":\"" << (prefix ? "leash-pool-prefix-1" : "leash-pool-1")
        << "\",\"table\":" << bytes << ",\"steps\":" << steps << ",\"frontier\":[";
    const State* chosen = nullptr;
    Size record = std::numeric_limits<Size>::max();
    bool first = true;
    for (const auto& [size, s] : by_size) {
        if (s->work >= record) continue;
        out << (first ? "" : ",") << '[' << size << ',' << s->work << ']';
        record = s->work;
        first = false;
        if (size <= bytes && s->work <= steps) chosen = s;
    }
    Solution result;
    out << "],\"choice\":";
    if (!chosen) {
        out << "null,\"table_bytes\":null,\"worst_steps\":null}\n";
    } else {
        result.pack(tables, *chosen, programs.size());
        result.feasible = true;
        out << '[';
        for (std::size_t i = 0; i < programs.size(); ++i)
            out << (i ? "," : "") << certificate(programs[i], *chosen->choice[i]);
        out << "],\"table_bytes\":" << result.arena.size()
            << ",\"worst_steps\":" << chosen->work << "}\n";
    }
    result.json = out.str();
    return result;
}

void run(const char* path, const Programs& programs, const Solution& s) {
    std::ifstream claim(path, std::ios::binary);
    std::string text(s.json.size() + 1, '\0');
    claim.read(text.data(), text.size());
    text.resize(claim.gcount());
    if (claim.bad() || !claim.eof() || text != s.json)
        throw std::runtime_error("expected the canonical pool claim");
    Size size = 0;
    for (const auto& p : programs) size += p.pixels;
    std::vector<Byte> data(size);
    std::cin.read(reinterpret_cast<char*>(data.data()), size);
    if (!std::cin || std::cin.peek() != std::char_traits<char>::eof() || std::cin.bad())
        throw std::runtime_error("expected the exact concatenated input length");
    Size start = 0;
    for (std::size_t i = 0; i < programs.size(); ++i) {
        const auto& p = programs[i];
        apply_kernel(p, s.kernels[i], std::span(data).subspan(start, p.pixels));
        start += p.pixels;
    }
    std::cout.write(reinterpret_cast<const char*>(data.data()), size);
}
}  // namespace

int main(int argc, char** argv) try {
    int arg = 1;
    bool prefix = arg < argc && std::string_view(argv[arg]) == "--prefix-sharing";
    if (prefix) ++arg;
    const char* path = nullptr;
    if (arg + 1 < argc && std::string_view(argv[arg]) == "--run") {
        path = argv[arg + 1];
        arg += 2;
    }
    if (argc - arg < 3 || argc - arg > 8) {
        std::cerr << "usage: leash-pool [--prefix-sharing] [--run CLAIM] BYTES STEPS SRC [SRC ...]\n";
        return 2;
    }
    const Size bytes = limit(argv[arg++], 1536);
    const Size steps = limit(argv[arg++], 60000000000ULL);
    Programs programs;
    for (; arg < argc; ++arg) {
        std::ifstream source(argv[arg], std::ios::binary);
        if (!source) throw std::runtime_error("cannot open source");
        programs.push_back(parse(source));
    }
    const auto s = solve(programs, bytes, steps, prefix);
    if (!path) std::cout << s.json;
    else if (!s.feasible) return 3;
    else run(path, programs, s);
    std::cout.flush();
    if (!std::cout) throw std::runtime_error("output write failed");
    return 0;
} catch (const std::exception& e) {
    std::cerr << "leash-pool: " << e.what() << '\n';
    return 1;
}
