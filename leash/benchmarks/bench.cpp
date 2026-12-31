// A fixed, reproducible comparison for examples/tone.leash on one CPU.
#include "leash.hpp"
#include <algorithm>
#include <array>
#include <chrono>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <random>
#include <stdexcept>
#include <string>

namespace {
using namespace leash;
using Clock = std::chrono::steady_clock;
using Sample = std::chrono::duration<double, std::micro>;

Byte hand_tone(Byte x) {
    const int raised = std::min(255, int(x) + 1);
    const int level = (raised / 16) * 16;
    return Byte(((255 - level) * 7) / 8 + 8);
}

void samples(std::span<const double> times) {
    std::cout << '[';
    for (std::size_t i = 0; i < times.size(); ++i)
        std::cout << (i ? "," : "") << times[i];
    std::cout << ']';
}
}  // namespace

int main() try {
    std::ifstream stream("examples/tone.leash");
    const Program p = parse(stream);
    const auto options = candidates(p);
    const auto* chosen = select(p, options);
    if (!chosen || chosen->kind != Kind::Offset || p.pixels != 1048576 ||
        p.ops.size() != 5 || chosen->bytes() != 17)
        throw std::runtime_error("expected the original tone example");
    for (unsigned x = 0; x <= 255; ++x)
        if (hand_tone(Byte(x)) != interpret(p, Byte(x)))
            throw std::runtime_error("hand-coded baseline differs from the source");

    // Control arms need relaxed budgets. They implement the same point function.
    Program relaxed = p;
    relaxed.table = 256;
    relaxed.steps = p.pixels * 7;
    const auto full = std::find_if(options.begin(), options.end(),
                                   [](auto& q) { return q.kind == Kind::Lut; });
    const auto direct = std::find_if(options.begin(), options.end(),
                                     [](auto& q) { return q.kind == Kind::Direct; });
    if (direct == options.end() || full == options.end()) throw std::logic_error("missing controls");

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "{\n\"unit\":\"microseconds per call\",\"seed\":271828,\"prepare\":[";
    // Time planning from an already parsed source, including JSON production.
    for (int rep = -1; rep < 13; ++rep) {
        auto begin = Clock::now();
        Size length = 0;
        for (int j = 0; j < 100; ++j) {
            auto plans = candidates(p);
            length += certificate(p, *select(p, plans)).size();
        }
        auto elapsed = Sample(Clock::now() - begin).count();
        if (length == 0) throw std::logic_error("empty certificate");
        if (rep >= 0) std::cout << (rep ? "," : "") << elapsed / 100;
    }

    std::mt19937 rng(271828);
    std::cout << "],\n\"batches\":[";
    for (std::size_t n : {256, 16384, 1048576}) {
        // Amortize clock overhead for tiny calls by timing successive chunks.
        const auto size = std::max<std::size_t>(65536, n);
        std::vector<Byte> input(size), expected(size), data(size);
        for (auto& x : input) x = Byte(rng() % 256);
        std::transform(input.begin(), input.end(), expected.begin(), hand_tone);
        std::array<std::vector<double>, 4> times;
        const char* names[] = {"direct", "lut", "offset", "hand"};
        for (int rep = -1; rep < 13; ++rep) {
            // Rotate the first kernel and keep copying and checking outside timing.
            for (int slot = 0; slot < 4; ++slot) {
                int arm = (slot + rep + 1) % 4;
                data = input;
                auto begin = Clock::now();
                for (std::size_t start = 0; start < size; start += n) {
                    auto chunk = std::span(data).subspan(start, n);
                    switch (arm) {
                    case 0: execute(relaxed, *direct, chunk); break;
                    case 1: execute(relaxed, *full, chunk); break;
                    case 2: execute(p, *chosen, chunk); break;
                    case 3: for (auto& x : chunk) x = hand_tone(x); break;
                    }
                }
                auto elapsed = Sample(Clock::now() - begin).count();
                if (data != expected) throw std::runtime_error("batch output mismatch");
                if (rep >= 0) times[arm].push_back(elapsed / (size / n));
            }
        }
        std::cout << (n == 256 ? "" : ",") << "\n{\"pixels\":" << n;
        for (int i = 0; i < 4; ++i) {
            std::cout << ",\"" << names[i] << "\":";
            samples(times[i]);
        }
        std::cout << '}';
    }
    std::cout << "\n]}\n";
    return 0;
} catch (const std::exception& e) {
    std::cerr << e.what() << '\n';
    return 1;
}
