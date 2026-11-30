# Articulated arm and detachable shears - design study

Base: 9ecf4c9afe8b5d8c5d7badd2cb15342758885b4e. This is a standalone visual asset study for the first manually operated FieldScope arm. The selected three-link arm and scissors in docs/ai/apps/asyra-fieldscope/references/robot-components own the visible silhouettes. The earlier whole-robot render is historical comparison material.

1. Read the two component views. Establish joint centers, a nominal 1.20 m shoulder-to-wrist chain, blade pivot, socket and asymmetric blade profiles. Treat unobserved thickness, joint travel, link-length split and all cutter dimensions as adjustable artistic assumptions.
2. Author one editable Blender assembly. Parent three links at their joint axes. Attach the cutter assembly through a separate tool mount. Rotate the moving blade about its own pin. Preserve the pivots in the App exchange asset.
3. Render the orthographic side, a mounted wrist close-up and a registered reference comparison. Inspect the images, check center distances and test motion and detachment in the saved hierarchy. Stop this visual slice at a reviewable asset.
4. After visual review, bind the same exported nodes to wrist, arm and tool controls in the App. Product integration requires review of the selected runtime and its Inspector contract. The gripper and full chassis follow the first component review.

The deliverables for steps 1-3 belong to this directory. A concept render establishes appearance only. The selected crop, physical tool interface and actuator design remain open.

## First review

The editable scene and binary glTF export use the same source meshes and named pivots. From this directory, run Blender in background mode with build.py, run compare.py with Pillow, then run Blender in background mode with verify.py. Pass --python-exit-code 1 to both Blender invocations. The verification reopens each asset and exercises elbow motion, blade motion independent of the lower jaw, and tool detachment independent of wrist motion.

The registered comparison aligns the two visible end-bearing centers in the selected view by a 2D similarity transform. The internal bearing locations and remaining outline are available for independent inspection. The top cowls and the shoulder cheek still differ from the selected view. The blade pivot, socket, and link depth are visual design assumptions. App input binding and the second tool are subsequent milestones.

## Manual operation in FieldScope

The workbench links to a session-local arm bench. The reviewed GLB supplies one metric three-link chain, wrist socket and pivoted shears. A second, three-finger concept tool uses that same socket. The app engine owns asset loading, camera, disposal and on-demand redraw. The operator owns four independent joint values, the installed tool and its stroke. Unmount is a distinct transition to an empty wrist; install is admitted only from empty. Changing equipment preserves arm pose and starts the replacement open. Sliders are disabled during loading; a missing mesh or rendering failure exposes an error. This unloaded design session has no field mission, plant interaction or hardware authority.

The bench flow owns the link, mount lifecycle and render handoff. Browser evidence must prove pose changes affect the rendered model, tool actuation changes the image, the empty wrist rejects actuation and joint values survive a round trip between both tools. The farm remains the default destination. Screenshot both mounted tools from the running app.

The implemented manual bench is reachable from the greenhouse header at `?workspace=arm`. The controls rotate the shoulder, elbow, forearm and wrist. The GLB shears and a concept three-finger gripper share the same socket. Release and attachment are explicit operator actions. The tool close-up frames the current wrist on request. The browser test retains the two screenshot states in its output; the reviewed captures are in `screenshots/`. This release supports unloaded visual operation.
