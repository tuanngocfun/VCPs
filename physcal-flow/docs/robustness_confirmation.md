# Frozen acoustic comparison

This is a follow-up to the [primary video study](robustness_protocol.md). On those same 900 development trajectories the exploratory audio study showed two effects. The video-only TCN gave the lowest XY error. Giving a matched TCN the log RMS energy channel alongside video produced much better contact predictions than giving it all four acoustic descriptors. This motivated a separate test on 900 new trajectories.

Before generating the new data, fix the following decisions.

* Use the variable-timing generator and the tracked mask, seed 9127417. Generate 300 independent cases at each of 20, 10 and 0 dB. There is one acoustic draw per trajectory. Pool all 900 cases for the primary comparison. The original nine template glyphs and rich acoustic simulator remain fixed.
* Use the five frozen video-only fits for XY and the five matched video plus energy fits for contact. No weight updates, rejection rules or threshold selection on evaluation cases. This is a two-model system. Report its extra inference cost in parameter counts. Its XY is identical by construction to the video comparator.
* The primary endpoint is pooled lift F1 of this two-model estimator minus video alone, averaged over five matched seeds. Report paired 95% percentile intervals by resampling clips and seeds. Also report transition F1 at a tolerance of two frames, contact F1 and radial RMSE.
* Secondary checks use the full four-channel audiovisual model, a six-frame delay in the energy input with repeated first frame, and a single energy threshold chosen by training balanced accuracy on both retimed training views. These check whether the result depends on synchronization and whether it can be explained by a scalar decision.
* This is a within-simulator check. The contact state participates in sound synthesis. Neither UJI nor OnHW supplies paired microphone evidence for real masked-tip tracking.
