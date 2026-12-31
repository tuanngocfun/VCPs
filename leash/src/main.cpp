#include "leash.hpp"

#include <algorithm>
#include <fstream>
#include <iostream>
#include <stdexcept>

using namespace leash;

namespace {
void report(std::ostream& out, const Program& p, const std::vector<Plan>& options,
            const Plan* winner) {
    out << "limits: " << p.pixels << " pixels, " << p.steps
        << " steps, " << p.table << " table bytes\n";
    for (const Plan& q : options) {
        out << name(q.kind) << ": " << q.cost(p) << " steps/pixel, "
            << q.cost(p) * p.pixels << " steps, " << q.bytes() << " table bytes";
        if (q.shift) out << ", shift " << q.shift;
        if (q.bias) out << ", bias " << q.bias;
        if (q.threshold) out << ", threshold " << q.threshold;
        if (&q == winner) out << " [selected]";
        else if (q.fits(p)) out << " [fits]";
        else {
            if (q.bytes() > p.table) out << " [table over by " << q.bytes() - p.table << ']';
            if (q.cost(p) * p.pixels > p.steps)
                out << " [work over by " << q.cost(p) * p.pixels - p.steps << ']';
        }
        out << '\n';
    }
    if (!winner) {
        Size largest = 0;
        for (const Plan& q : options)
            if (q.bytes() <= p.table) largest = std::max(largest, p.steps / q.cost(p));
        out << "REJECT: for these plans the largest admissible batch is "
            << largest << " pixels\n";
    }
}

void match_file(const char* path, const std::string& expected) {
    std::ifstream file(path, std::ios::binary);
    if (!file) throw std::runtime_error("cannot open plan");
    std::string got(expected.size() + 1, '\0');
    file.read(got.data(), got.size());
    got.resize(file.gcount());
    if (file.bad() || !file.eof() || got != expected)
        throw std::runtime_error("plan differs from the canonical plan for this source");
}

void run(const Program& p, const Plan& plan) {
    // The host reserves one input/output buffer. Reject overflow before
    // transforming a single pixel or writing anything to stdout.
    std::vector<Byte> data(p.pixels);
    std::cin.read(reinterpret_cast<char*>(data.data()), data.size());
    const auto count = std::cin.gcount();
    if (std::cin.bad() || (std::cin.fail() && !std::cin.eof()))
        throw std::runtime_error("input read failed");
    if (!std::cin.eof() && std::cin.peek() != std::char_traits<char>::eof())
        throw std::runtime_error("input exceeds pixel limit");
    if (std::cin.bad()) throw std::runtime_error("input read failed");
    data.resize(count);
    execute(p, plan, data);
    std::cout.write(reinterpret_cast<const char*>(data.data()), count);
}
}  // namespace

int main(int argc, char** argv) try {
    std::ios::sync_with_stdio(false);
    const std::string_view action = argc > 1 ? argv[1] : "";
    if ((argc != 3 && !(argc == 4 && action == "run")) ||
        (action != "plan" && action != "run" && action != "explain")) {
        std::cerr << "usage: leash {plan|explain} SOURCE\n"
                     "       leash run SOURCE [PLAN.json] < input.u8 > output.u8\n";
        return 2;
    }
    std::ifstream file(argv[2], std::ios::binary);
    if (!file) throw std::runtime_error("cannot open source");
    const Program p = parse(file);
    auto options = candidates(p);
    const Plan* winner = select(p, options);
    if (action == "explain") report(std::cout, p, options, winner);
    else if (!winner) report(std::cerr, p, options, nullptr);
    if (!winner) return 3;
    if (action == "plan") std::cout << certificate(p, *winner);
    if (action == "run") {
        if (argc == 4) match_file(argv[3], certificate(p, *winner));
        // Discard scratch from planning, including unselected tables.
        Plan chosen = std::move(options[static_cast<std::size_t>(winner - options.data())]);
        options.clear();
        run(p, chosen);
    }
    std::cout.flush();
    if (!std::cout) throw std::runtime_error("output write failed");
    return 0;
} catch (const std::exception& e) {
    std::cerr << "leash: " << e.what() << '\n';
    return 1;
}
