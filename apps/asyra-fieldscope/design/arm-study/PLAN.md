# Articulated arm and detachable shears - design study

Use the [FieldScope roadmap](../../../../docs/ai/apps/asyra-fieldscope/PLANS.md)
to select new work and the [installed robot contract](../../../../docs/ai/apps/asyra-fieldscope/specs/harvest-robot.md#installed-robot)
to check mechanical assumptions. The following chronological record preserves
intermediate failures alongside later results. The [fixed-stance stage record](../../../../docs/ai/apps/asyra-fieldscope/plans/completed/fixed-stance-harvest/plan.md)
summarizes the accepted operating scope through PR #418.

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

## Retire the wheeled greenhouse installation

The normal greenhouse entrance and the operating console must show the same articulated machine beside the planted rows. Remove the wheeled chassis, mast, interchangeable crate, dock platform, charging contacts and exchange table, their selection/editor, dedicated geometry/export and obsolete hardware consumers. Keep the farm editor, authored crop geometry, navigation, independent mathematical research and the articulated tool bench. The farm owns the placement and camera. The shared assembly owns four leg chains, four arm pivots and their tools. Console controls own the live actuator pose. Test the ordinary entrance before editing, verify the absence of retired equipment and the installed rig, inspect its first frame at desktop and mobile sizes, and exercise the operating and farm routes. The same PR carries the Flow Inspector evidence, local quality gates and CI result.

The software-rendered entrance exceeded the farm's existing startup deadline.
At rest, batch repeated geometry and materials from the admitted assembly once,
preserving every visible part transform. Keep the active joint hierarchy in
the console. Verify shape, material and transform equivalence before repeating
the unchanged startup and navigation gates.

The farm and machine have independent readiness. A slow or failed arm asset leaves the original greenhouse editable and reports the machine loading state. Batched material streams retain the complete transformed source triangles, with a regression for geometry equality and camera coverage.

The entrance review found that the long aisle filled the first frame with nearly the entire planting behind the machine. A software GPU profile attributed most startup time to the first shader readback during that draw. Face the entrance from inside the planted aisle and verify that the machine, the harvest crop and the near rows stay in frame. Keep the full site, camera travel and the existing startup deadlines.

The desktop and phone captures exposed a greenhouse upright in front of the chassis. Select the harvest station near the middle of the first post span and keep the entrance camera in the same span. Check the actual upright positions against the sightline in the rig test and repeat the operating and visual proofs.

## Correct the harvesting lane

The operation step uses one station from the active farm for the parked machine, camera, target and console. Inter-bay margins are structural zones along the steel columns. Select a straight working line inside a soil strip between its planted rows, from the configured layout and support positions. Keep the gait footprint on soil throughout bounded forward and reverse travel. If the edited layout has no fitting soil interval, show that state and withhold field operation. Prove the former placement fails against the soil footprint, test real rig geometry and lane ends, and replay the entrance and harvest cases. This simulation checks ground footprint placement, without certifying soil bearing capacity or full crop collision clearance.

The history replay must observe an actual chassis draw before editing, a greenhouse without the machine when blocked, and a fresh chassis draw after restored configuration. The renderer owns the presence signal for each visible installation. Exercise both transitions in an isolated history case with the normal per-assertion deadline.

The Linux failure capture showed the machine rendered on the correct soil strip after the startup assertion expired. Farm and lane status retain their ordinary UI assertions. Await the actual canvas draw at entry and reattachment under the same 30-second WebGL startup limit used by the arm and whole-machine fixtures, inside the 60-second isolated history case.

## Operate and harvest in the greenhouse viewport

The operation step keeps the greenhouse canvas, camera navigation and configured planting alive when controls open. The source plant owns the attached fruit; only the retained fruit partitions travel after cutting. Installed tools stay parented to their wrist through carry, release and withdrawal. Separate the gripping approach below the fruit from the blade approach at its pedicel. Admit joint motion, tool stroke, transport and gait against the occupied field and other tools; reject an obstructed path before committing the action. A blocked fruit may require another pose or a different target. Preserve manual joint commissioning, interchangeable equipment, component inspection, farm edits and the soil lane limits. Validate in the real rig, with a thin obstacle between endpoints, blade clearance, retained socket and released load, then replay and inspect the greenhouse sequence. This is a kinematic simulation; contact forces and stem fracture require physical validation.

Initial real-mesh trials exposed occupied space beside the original side mounts and multiple occluded fruit approaches. Keep the planting fixed. Validate the carrier mount and receiving basket against the reviewed wrist-mounted tools. Screen the complete approach, closing stroke, withdrawal and delivery independently. A geometric reach result alone must never enable a successful cut. Preserve a clear-site harvest case and an obstructed-site rejection case, and report the actual result for the default planting.

The integrated viewport and clearance interlock are implemented locally. Before restoring the reviewed tool dimensions, the clear-envelope rig case verified separate tool poses, a supported cut, carried fruit, release onto the basket floor and the retained gripper mount. A crossed net, a blade occupying the gripper, and the obstructed default tomato are rejection cases. The ordinary planted greenhouse still blocks the default gripper approach. A paired pose at the far end of the planted row admitted a closing stroke from that pose, but the tested entry paths intersected tomato geometry. Keep the original full greenhouse harvest acceptance case open and its Inspector observation failed until the complete trajectory passes. The current tool envelope treats crop surfaces as rigid and does not model leaf deflection.


## Restore the reviewed greenhouse tools

The three curved fingers with green pads and the articulated shears retain the reviewed 0.52 field scale and attach directly to each wrist socket. Correct the carrier installation, reach, contact points and clearance bounds together. Test every wrist against the reviewed transforms and compare the rendered socket to forward kinematics. Keep the existing greenhouse, arm controls, basket and collision interlocks. A blocked harvest is reported with the original equipment installed.

The overall [harvest robot plan](../../../../docs/ai/apps/asyra-fieldscope/plans/harvest-robot/plan.md#active-operating-runtime-sequence) assigns stowed-envelope transit screening to W3a and detailed local motion and plant-contact classification to subsequent W3 work. This tool correction preserves the reviewed equipment and verifies its existing manual controls. The greenhouse demo is not acceptance evidence for that later motion work.

With the reviewed tools installed, the direct socket and scale checks pass on all four wrists. The clear-work-envelope case currently stops at cutter alignment. The planted greenhouse acceptance case still stops at the approach. Both remain open under the original acceptance criteria.

## Deliver manual operation with blocked motion

The approved greenhouse milestone displays the blocked approach with the reviewed tools installed. Keep the default tomato attached through attempted grasp, shear actuation and basket commands. Preserve the positive grip, supported cut, transfer and release regression in a controlled clear envelope, plus the distinct refusal when the reviewed blades cannot enter the short-stem fixture. Detailed local avoidance and crop-contact classification remain downstream W3 work. Deliver the greenhouse controls, source fidelity and both outcomes on the existing pull request.

The planted greenhouse browser case exercises the rejected approach and tool controls on the original canvas. A separate rig test holds a fruit beside the basket with 100 mm between its center and the cut site, cuts it, and carries it over the tray. Opening at the rim is blocked. Raising the elbow four degrees clears the fingers for release with the gripper still mounted. The short-stem case keeps the cutting corridor blocked. These fixtures cover manual operation while the default planted tomato remains attached.

This manual-operation milestone closed on 2026-12-01. The [stage closeout](../../../../docs/ai/apps/asyra-fieldscope/plans/completed/greenhouse-manual-operation/plan.md) records the accepted implementation, passing evidence and remaining W3 work.

## W3 - Fixed-stance fruit approach

Use the installed gripper, the original planted greenhouse and one stationary chassis pose. Select two individually identifiable tomatoes in the same planting. Validate the entire path from the current arm pose to an open supporting position approached from below. Leave the pedicel intact. One fruit must admit the motion and one must reject it. An exhausted search holds the affected arm and identifies the moving part, obstructing source and location on the greenhouse canvas. A bounded search with no witnessed contact must report that limitation. Camera changes only affect the view.

The field owner supplies fruit identity and geometry in the station frame. The clearance owner evaluates installed geometry and obstacles, including the other tools, across the full movement. Its result supplies accepted waypoints or the observed obstruction to the operating console. The runtime projects that result once per command into the existing greenhouse; invalidate the indication on target or pose changes. Preserve walking, exchange, supported cutting and the blocked default fruit. Hardware control and cutting trajectories remain separate milestones.

Verify the two cases against the real GLB and planted geometry, including fixed base, source identity, maintained wrist attachment and intermediate clearance. Replay both through the normal operator controls; retain close-up screenshots of the admitted approach and the source-located obstruction.

The operator starts the fixed-stance exercise at the entrance of the current in-bay soil lane. Its initial longitudinal position is the gait footprint's front clearance. Both targets use this station throughout. In the default planting, select `plant-2-7-left-0/fruit-2` for obstruction, then `plant-2-7-left-0/fruit-6` for approach. The blocked preview shows the proposed link in blue and the source intersection in orange; the live joints hold position. The successful approach leaves the open gripper under the attached fruit. The clearance owner checks geometry afresh for whichever target the operator selects.

The live console captures show the [open gripper beneath the attached fruit](screenshots/fixed-stance-reached.png) and [rejected elbow path at the tomato stem](screenshots/fixed-stance-contact.png). Both captures use the same original soil-lane station.

### Fixed-stance recovery and reversible foliage contact

1. At the original station, try a direct approach with the open gripper. A rejected sweep pauses the commanded arm at its last admitted pose. Keep the camera and other arm joints operable. Resume the same request automatically when a checked alternative exists. Exhaust the bounded alternatives before reporting a terminal obstruction. Changing another arm invalidates any route that depends on its pose.
2. Admit lateral contact with one identified leaf blade through its open tool only. Preserve the anchored base and original placement, bound simulated tip displacement to 30 mm, move the corresponding surface geometry and check rigid obstacles throughout. Release the leaf and show its return to its original geometry. Stems, net, fruit and other arms remain obstacles.
3. Run the mounted-geometry tests and repeat the reachable, exhausted and leaf release cases in the original greenhouse console. Capture the visible target, tool, contact and recovery state there. Preserve ordinary walking, manual joint controls and harvest interlocks.

The planted regression found that aiming the middle of the open gripper at a leaf can bring the wrist or forearm into foliage first. The clearance owner aims a distal finger cell at a source blade, stages it below the blade and checks the short sweep independently of the approach. The same mounted-geometry and console cases must still exclude rigid contact, keep the root fixed and verify return. A failed candidate remains blocked.

The mounted regression uses the source leaflet and all its vein ribbons from the same tomato plant. It checks the contact against the open finger, holds the basal region fixed and measures the projected tip at full displacement and during return. The other arms retain manual joint control throughout fixed-stance approach recovery. The [recovered approach](screenshots/fixed-stance-recovery.png), [exhausted approach](screenshots/fixed-stance-contact.png), [held leaf](screenshots/fixed-stance-leaf-held.png) and [released leaf](screenshots/fixed-stance-leaf-restored.png) show these states in the original greenhouse. The leaf travel limit is a simulation assumption.

Operator review covers changing the selected arm after an obstruction and moving an independent wrist after release. The console retains the witnessed contact when only the inspected control changes. The next accepted pose edit retires the old contact or release annotation together with its marker. Changing the target or resetting the scene retires both.

## Supported harvest of one planted tomato

The fixed-stance recovery and leaf-release stage shipped in PR #386. The next operating stage starts with the selected ripe Yu-Nu tomato in the configured greenhouse and ends with that same fruit resting in the installed basket and the mounted support arm withdrawn. The chassis remains parked on a fitting in-bay soil lane. The operator can inspect support, severing of the source pedicel, loaded transport and release separately.

1. The clearance owner takes the current assembly pose and source partitions. Find an approach and a supporting grip with room for the same-side cutter. Validate both installed tools together against the plant, net, chassis and each other. Preserve the last accepted pose on an obstructed sweep.
2. The session owns fruit attachment and the supported cut. Keep the measured grasp offset through the cutter stroke and transport. Withdraw the shears before carrying the fruit. Permit deposit over the real basket, then open the fingers and retract the still-mounted support.
3. The console presents the checked stages for the selected source. Use the normal greenhouse navigation, camera and existing controls. Re-evaluate on target or pose changes. Verify the complete motion and an obstructed alternative with the installed geometry, the operating UI and live screenshots.

Keep the planted triangles, arm lengths, reviewed tool dimensions and fixed-stance recovery cases. Changes are confined to the planted harvest owners and their direct controls, tests, flow and plan. A positive case requires clearance along every segment and source continuity through the cut. Independent endpoint reach leaves the case open. Manufacturing loads and physical crop damage require separate prototype measurements.

At the entrance tomato `plant-2-7-left-0/fruit-6`, the distal shear opening can enclose the authored cut site with the other arm parked. A proposed supported pose puts the fixed jaw panel through finger 3. The mounted mesh regression intersects the panel edge with the actual finger surface and requires the command to be rejected. The session now retains the grasp offset when severed. This initial stance left the transfer to the basket unresolved.

### Supported pedicel bending

The operator may translate a supported tomato before cutting. The plant junction stays fixed and the two original plant-side tube segments retain their measured mesh lengths. Use the nearest continuous bend at their intermediate ring. The fruit, calyx, retained stem and cut ring move together. Only the selected instance deforms. The collision query consumes the same ring offsets as the rendered triangles. Check the loaded fruit, neighbouring crop, both mounted tools and the moving stem before accepting each segment. Return to the unloaded pose before releasing an uncut fruit. For the cutting rehearsal retain the compressed plant-side pose at severing until a separate recoil model is available.

The first rehearsal bounds translation to 15 mm and link deflection to 35 degrees. These are simulation parameters pending Yu-Nu calibration. Three-point bending experiments on early firm-ripening tomatoes document bending and fracture at the abscission zone. The experiment measured other specimens and does not establish a safe Yu-Nu travel limit. <a href="https://www.mdpi.com/2073-4395/14/10/2274" target="_blank" rel="noopener noreferrer">Tomato pedicel characterization study</a>

Verify the anchored junction, length preservation, continuous tool attachment, moved cut location, return and rejection beyond the envelope. Then operate the paired tools in the greenhouse and verify each actual segment from initial approach to basket.

The three installed contact pads support the entrance tomato at 52% closure on the centre line. A mounted-rig test and an operating-console replay drive a 1 mm displacement and return. Repeated elbow and cutter searches on that line encountered the opposite upper arm. The next route search therefore varies the parked location inside the same soil lane. At 80 mm lateral offset and 200 mm longitudinal offset both tools fit the source together, but straight interpolation to the cutting pose crosses crop. Verify the resting footprint and all four mounted arms, search joint-space approach and withdrawal, and require continuous clearance through deposit before accepting this stance.

The 80 mm candidate puts the supporting upper link through the chassis. Reject centreline penetration of the primary chassis shell. A parked stance 140 mm away from the working row and 200 mm inside the entrance provides a different, upright support solution. Validate the footprint against the available soil interval for the active configuration. A complete replay from the neutral joints verified the same planted fruit in the basket with both wrists still equipped.

For this first fixed-station rehearsal use taught joint-space waypoints for the two approach corridors. Resolve the working endpoints from the selected source and installed tools, then check every joint segment and stroke against the live scene before playback. Present separate operator steps for blade staging, measured support, cutting, blade withdrawal, loaded transport and deposit with mounted withdrawal. The robot does not start in a fabricated contact pose. Modified farms or poses must pass the same checks. Keep the centre-line recovery and reversible leaf rehearsal available.

The operator can now preflight and step the complete sequence in the greenhouse. At the commissioned paired stance the three pads stop at 45% closure on the selected ripe source. The moving blade severs its ring at 16% travel, opens and withdraws 120 mm. The original mounted gripper extracts the retained crop, brings it over the basket, opens and retracts. A second source at the same stance reports the moving shear and the planted contact location before any motion. The separate centre-line rehearsal proves reversible source bending and refuses opening before return. Review the operating screenshots under `screenshots/planted-*.png`. This is a kinematic rehearsal with a nominal upright fruit, bounded pad compliance and no calibrated force, slip or crop-damage model.

The software-rendered browser exposed frame delays during loaded transport. Play each admitted stage against one elapsed-time clock, preserving the checked route, grasp offset, terminal pose and operator boundary between stages. Verify a frame that crosses multiple waypoints, arrival after a missed final frame, and the live cut-to-deposit sequence under software rendering. Verify the return from the arm bench against the same planted-robot readiness signal used on first entry.

Run the full software-rendered browser suite within its existing 15-minute budget. The greenhouse tests operate every control and retain pixel comparisons where the outcome depends on a visual change. Capture supplementary review stills in the desktop renderer; taking the same stills on the software renderer consumed time needed for the final greenhouse cases.

### Greenhouse operator entry and guided controls

Open the robot workspace on the original greenhouse canvas with one primary action to start a tomato harvest. While the greenhouse initializes, show the loading state in the control area. Once the real model is ready, show the start action in the initial desktop and phone viewport. On a site with no admissible lane, the greenhouse workspace already owns the station result. Render its width adjustment immediately, before requesting any operation module. Exercise cold startup with both GPU and software rendering before checking first-screen visibility. Enter the paired stance with its selected tomato, explain the route check, then show the next admitted action and progress through deposit. A rejected check identifies the obstruction and lets the operator select another fruit. Use readable local fruit labels while retaining the source identity for selection and collision evidence. Offer the row-entrance fruit support and pedicel experiment separately. Both entry stances preselect from the same source envelope, then check from their actual positions. Keep walking, joint, attachment, leaf and component controls available through an initially closed manual panel. Prove both entries and the existing manual controls in the live greenhouse. Review desktop and phone captures before submitting.

### Route verification, operator framing and basket contact

Before the first route sample, paint a busy state. Identify the stage being checked, allow one search per session and yield during swept clearance and finger contact checks. Keep camera inputs available. A cancel or exit must retire the check and restore the real pose. In the paired harvest, only an operator view command frames the robot, mounted arms, fruit or collision. Playback and completion preserve free navigation. After the pads open above the basket, gravity brings the original tomato onto the flat liner. Its elongated body tips onto its side and stays there through arm withdrawal. Use the source skin dimensions for rolling contact. Stop tipping at the first contact of the retained calyx or cut stem with the liner. Check the lowest rendered vertices through settling and withdrawal. This is a kinematic landing model without force or bruise calibration. Verify the actual stages, camera preservation and visible landing in the planted greenhouse.

The hosted route check reached deposit before its 60-second admission deadline expired. A browser profile placed source-leaf traversal, vertex reads and transforms above rehearsal scheduling. In the planted-harvest clearance step, retain each visited source leaf's per-face bounds with its immutable shape tree. Reject disjoint faces in source coordinates against the existing deformation-expanded query before reconstructing triangles. Preserve source order, triangle identity, exact overlap tests, mounted geometry and all stage and suite deadlines. Verify zero narrow-phase calls and zero repeat vertex reads for a separated pair of source faces, plus actual net, bending and source-to-basket cases. Compare the same live route on the software renderer before running the complete gates.

### Coordinated same-side harvest

At the commissioned stance, the mounted hand and open shears may approach together. The hand supports the selected fruit before cutting. After separation, schedule loaded extraction and transport while the shears clear the shared space. Returning either arm to its initial pose is not a prerequisite for the other arm to move. A shared waypoint contains both arm poses and the attached load. The clearance owner checks the full synchronized interpolation against the four installed arms, crop, net, chassis and basket. Only admitted samples reach the ordinary six-step console. Preserve an obstructed adjacent source, reversible foliage contact, stable operator framing and the settled fruit. Verify visible simultaneous displacement before support and after cutting, then record the final withdrawal and five seconds of rest. This slice covers the parked simulator.
