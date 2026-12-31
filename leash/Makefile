CXX ?= g++
CXXFLAGS ?= -O3 -std=c++20 -Wall -Wextra -Wpedantic -Werror
CPPFLAGS += -Isrc
.PHONY: all check study report native native-test native-mnist native-guest native-scale native-opt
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
	python3 -B tools/replay.py
	cmp evidence/study/pools.json results/pools.json
	cmp evidence/study/claims.json results/claims.json
	cmp evidence/study/grid.json results/grid.json
NATIVE_APPS := wc rle_encode rle_decode route square
native: $(addprefix build/,$(NATIVE_APPS))
build/%: native/apps/%.lsh native/leashc.py native/backend.py native/frontend.py native/bounds.py native/runtime.h | build
	python3 -B native/leashc.py build $< -o $@
native-test: native build/leash
	python3 -B native/tests/run.py --out build/portable
	python3 -B native/tests/call_bounds.py
	python3 -B native/tests/filters.py --out build/mnist
native-scale:
	OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 python3 -B -u native/scale/experiment.py
	python3 -B -u native/scale/prune.py
	python3 -B -u native/limits/test_budget.py
native-opt:
	OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 python3 -B -u native/optimizer/study.py
native-mnist: build/leash
	python3 -B native/mnist/run.py --out build/mnist
	python3 -B native/mnist/combined.py --out build/mnist
	python3 -B native/tests/cost.py --out build/mnist
native-guest: native-mnist
	python3 -B native/boot/run.py --out build/boot
	python3 -B native/boot/digits.py --mnist build/mnist --out build/guest
report: | build
	lualatex -no-shell-escape -halt-on-error -interaction=nonstopmode -output-directory=build report/leash.tex
	lualatex -no-shell-escape -halt-on-error -interaction=nonstopmode -output-directory=build report/leash.tex
