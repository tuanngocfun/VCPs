# Exploratory pen robustness experiment

The plain video TCN generalized poorly on v0 and the first fresh test while a projection of the training mean onto the paper-line constraint reached 8.21 mm RMSE on the latter. This motivated a separate 2×2 comparison of added geometry features and training sensor randomization. The settings below were chosen after inspecting those results. The main protocol remains unchanged.

Evaluate one new holdout using 500 unseen random draws of the existing sharp glyph generator (seed 631907, 10 dB). Compare each variant with the original supervised video TCN at the same training seeds, with the same train-only clock and unlearned geometry controls. The planned contrast is the combined variant minus the original TCN in global tip RMSE. Also score the already observed tests for context. This cannot demonstrate generalization beyond these simulators.

Replace the four unused audio channels with the closest point on the estimated paper line to the origin and its centered version. The augmentation arms rerender training keypoints from the original training trajectories under the ideal camera with independent smooth tilt variation, variable pen length and increased jitter. The arms use the same architecture and training schedule as the original TCN. Fit the scaler on training data and clip normalized features to ±4 in the new arms. Include a clipped-only arm to separate that change from the two factors of interest. No evaluation simulator is used in training. Evaluate the new holdout after freezing the settings.

### Secondary check after the 500-clip result

The large reduction for the randomized TCN motivated the same change to video-only FMPE. Reuse the two augmented training views in alternating epochs, with the corresponding new angle targets and no active audio input. Keep its 18-epoch schedule and evaluate the same splits, also evaluating all four frozen primary neural models on the extra set. This is an exploratory comparison on reused synthetic data. It is intended to separate the effect of training variation from the choice of objective. It does not introduce a new independent confirmatory test.
