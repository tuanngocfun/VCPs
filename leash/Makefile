CXX ?= g++
CXXFLAGS ?= -O3 -std=c++20 -Wall -Wextra -Wpedantic -Werror
CPPFLAGS += -Isrc
.PHONY: all check study report
all: build/leash build/leash-pool
build:
	mkdir -p build
build/leash.o: src/leash.cpp src/leash.hpp | build
	$(CXX) $(CPPFLAGS) $(CXXFLAGS) -c $< -o $@
build/leash: src/main.cpp build/leash.o src/leash.hpp
	$(CXX) $(CPPFLAGS) $(CXXFLAGS) $< build/leash.o -o $@
build/bench: benchmarks/bench.cpp build/leash.o src/leash.hpp
	$(CXX) $(CPPFLAGS) $(CXXFLAGS) $< build/leash.o -o $@
build/leash-pool: src/pool.cpp build/leash.o src/leash.hpp
	$(CXX) $(CPPFLAGS) $(CXXFLAGS) $< build/leash.o -o $@
check: all
	python3 -B -m unittest discover -s tests -v
study: check build/bench
	mkdir -p results
	build/bench > results/timing.json
	python3 -B benchmarks/study.py
	python3 -B tools/check_plan.py examples/tone.leash results/tone.json
	python3 -B benchmarks/pools.py
report: | build
	lualatex -no-shell-escape -halt-on-error -interaction=nonstopmode -output-directory=build report/leash.tex
	lualatex -no-shell-escape -halt-on-error -interaction=nonstopmode -output-directory=build report/leash.tex
