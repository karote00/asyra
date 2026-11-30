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

## Whole robot manual simulator

Deliver a separate whole-robot workspace alongside the fixed bench. The target is a one-metre by 0.60 m body with four articulated legs and two independent three-link arms per side. Retain the reviewed arm GLB and shared tool geometry. Each arm exposes base yaw, shoulder, elbow, forearm, wrist and installed tool travel; each leg exposes its actual joint inputs. Commands have stable part and joint names, units and bounded ranges. Manual inputs and assisted targeting drive the same transforms. Walking uses ground-referenced stance feet and alternating swing feet. Stop holds motion. Joint travel, flat terrain, support and contact are kinematic design assumptions.

The first crop fixture is a single tomato with an explicit fruit body, hanging pedicel segment and supported plant. Grip and cut are separate contact decisions evaluated in tool-local coordinates. Closing in free space, cutting an unsupported fruit or cutting away from its pedicel cannot detach it. Successful cutting separates the pedicel, retains the fruit on the gripper and permits release into the basket. Controls expose the observed fruit state. Preserve the existing bench and farm routes.

The whole robot flow covers stable commands, articulated motion, geometric tool evidence and one user-operated harvest. Gates are permanent focused geometry and browser cases, prior bench operation, app build/type/lint/naming, dependency audit, visual inspection of the live UI, then exact-head PR CI. Physical balance, measured cutting loads, crop damage and hardware drivers require later validation.

## Component reference and planted greenhouse revision

The open greenhouse runtime supplies the current prepared site, visible layers, planting transforms, cultivar mesh partitions and selected ripe tomato. Entering and leaving manual operation must retain the farm session. Split that specific fruit from its instanced plant at its source pedicel. Walking and arm movement must not regenerate the site. Use the selected five component views in docs/ai/apps/asyra-fieldscope/references/robot-components as the appearance authority. Model the chamfered ivory chassis, segmented graphite deck and end lights, eight long-side interfaces, three armored leg links, ring bearings, layered foot, three shaped arm links, wrist, asymmetric shears and padded enveloping fingers. The integrated deck receives the first fruit. Preserve the existing independent controls and supported-cut sequence. Verify farm identity, source partitions, interface order and leg geometry, then inspect live whole-body and close-up screenshots. Manufacturing dimensions remain provisional.

The field review uses the interior aisle camera to keep foreground foliage and the end film out of the default sightline. Isolated component review uses clones of the installed meshes in a neutral pose. Inspect the panel seams, both sides of the shoulder and shear drive, ring-to-link overlap, proximal leg pitch and sole footprint against the five source views before capturing the revised evidence.

Remote software rendering exposed two startup costs. Direct console entry should prepare the default site once without booting a second GPU view. Entry from a running farm must continue to use its current prepared scene. The robot and bench renderers share the small prefilter resolution on software devices. Preserve the independent startup, operating and group deadlines while verifying the actual navigation, asset and rendered motion.
