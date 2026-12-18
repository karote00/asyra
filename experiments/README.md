# Experiments

Each experiment explores a technical question. Its README describes the setup,
trade-offs and checks so you can reproduce the results. For examples of production
architecture, see the [maintained apps](../docs/ai/apps/README.md).

## Relief

[Asyra Relief](asyra-relief/README.md) explores how a map, timeline and four
simulated camera views share a clock across six Asyra Core instances. Compare
the single-camera and wall layouts to see how many views receive updates.
The frames share the browser main thread and GPU, so each extra view can
affect the others.
