# Synchronization and writer generalization

This follow-up to the [tracking study](../results/ROBUSTNESS.md) separates three kinds of evidence. Only synthetic data supply hidden-tip microphone, video and contact together. OnHW measures one writer with a visible pen and inertial sensors. The multiple-writer tasks use digital pen coordinates with artificial gaps. Do not pool these endpoints.

## Timing experiment

Generate 900 new synthetic trajectories with the existing variable-timing simulator, seed 7259103. Render each once, 300 per 20, 10 and 0 dB, with the interrupted tracker mask. At 60 Hz apply a paired independent integer audio delay drawn uniformly from −12 to +12 frames per clip, seed 7259104. Positive delays mean late sound. Use nearest-endpoint padding. Score all 64 frames. The same cases support the lag curve, aligned inputs and controls. Sound cannot affect observed video positions. All methods are offline.

1. Primary synchronization endpoint is lift F1 after blind alignment minus uncorrected lift F1 on randomly shifted inputs for the previously frozen video plus energy contact models. Use the training model’s video-only predictions as a second comparator. Check whether the estimator introduces errors on synchronized clips. A known-offset reference can shift the received signal back but cannot recover cropped samples.
2. Independently compare one shared TCN against separate position and contact TCNs at close to the same total parameter budget. Use the same two fixed training views as in the previous acoustic experiment. Only contact receives energy in the separate model. Factor ordinary training versus training with uniform random delay. Five matched seeds 911–915, final epoch 18, AdamW .003 with cosine decay, batch 256 and identical permutations. Primary architecture contrast is separate minus shared tip RMSE under random delays with jitter training. Report lift F1 and boundary scores alongside it. Compare with the previous frozen two-model system at its higher parameter cost.
3. Use 4,000 paired whole-case and seed bootstrap draws. All comparisons are descriptive and unadjusted. Do not select a peak from the lag curve as the primary result.

## Measured data

Test a known time offset, a blind estimate and no correction on existing OnHW validation recordings. Apply artificial pen-sensor offsets on the normalized 100-sample time axis. Use a trained joint kernel and the supplied training data. Keep camera views of each recording together. Do not infer physical latency from normalized time.

For additional tablet datasets, keep writers disjoint and fit preprocessing on training writers. Report how often a learned approach beats interpolation and whether contact can be inferred without pressure. Distinguish any derived samples, missing metadata or pressure-based proxies. No clinical or biometric inference.
