# Harvester hardware concept

The selected components are the [chassis, arm, scissors, enveloping gripper and leg](../references/robot-components/README.md). The App assembles four articulated legs and four articulated arms around the long sides of the chassis. Each wrist accepts a removable tool. The gripper closes around the fruit. A second arm positions the scissors at the pedicel. A supported cut leaves the fruit in the gripper until release into the mounted basket. The [installed robot contract](harvest-robot.md#installed-robot) governs transfer of research assumptions.

The dimensions, joint limits and tool travel in the [manual simulator](../../../../../apps/asyra-fieldscope/design/arm-study/PLAN.md) are kinematic design inputs. Joint torque, tool loads, retention, stability and crop damage require physical measurements.

## Observation and crop handling

Scan from several base/wrist viewpoints with explicit greenhouse-film, weather,
time-of-day, illumination, shadow and glare assumptions before touching foliage.
No visible fruit means unknown coverage if canopy occludes the row.
Retain observation age, pose/calibration, fruit identity, crop, ripeness, depth,
uncertainty, stem/calyx evidence and approach corridor; avoid double-picking from
multiple views. Detect ripe fruit and the correct peduncle independently. Net
crossings and a fruit behind a strand need a verified alternate approach; never
pull the fruit through the net or mistake the main stem for a cutting target.

Ordinary authored foliage contact may use the combined foliage-opening and
fruit-holding arm when geometry and current evidence exclude foot placement,
pinch, hook/entanglement, drag/tug and excessive stem displacement. The initial
0.03 m displacement demand is a visible adjustable synthetic assumption, not a
force or damage threshold. Missing compliance/contact-history/release evidence
remains unknown. Do not use the cutting jaw to search blindly. Low confidence,
uncertain depth/stem, glare, occlusion or blocked view requires another admitted
viewpoint or deferral. Never infer harvest success solely from a gripper command,
one clear image or simulated fruit disappearance, and never treat net cutting as
an ordinary quality defect.

Cucumber: support its body, isolate the peduncle, cut with an enclosed mechanism,
confirm separation/retention, then place with low drop height. Tomato: support
one fruit with pressure-limited pads and a verified individual pedicel tool;
retain neighboring fruit/truss. Do not assume the same jaws, gripping force,
ripeness model or cutter motion work for both crops. Clean contact parts and
cutters with an approved crop/food sanitation process between required batches.

## Measurements required before procurement and actuation

- Smallest actual lane profile, gate width/height, external headland dimensions,
  column/brace locations, drainage/flood level and emergency access.
- Wet/dry bearing, friction and foot-contact tests; slope, rut depth, per-foot
  loading, sinkage, stopping distance and stability through fully extended arm poses.
- Fruit size/mass distribution by stage, reach distribution, peduncle geometry,
  permissible gripping/leaf forces, cut force, drop height and storage bruising.
- Crate dimensions/tare/load/fill/cleaning limits; full/empty logistics and return
  energy reserve; access for manual recovery and lifting a disabled robot.
- Sensor detection limits in sun/shadow, condensation and occlusion; calibration,
  fault injection and independent stop/watchdog validation.
- Budget, component availability, maintainability and a reviewed bill of materials,
  drawings, tolerances, wiring, guards and risk assessment before manufacture.

## Primary references and their limits

- <a href="https://arxiv.org/html/2603.13987v1" target="_blank" rel="noopener noreferrer">VADER collaborative harvesting system</a>: supports separating fruit-holding and stem-cutting roles and localizing the cut target. Its wheeled Warthog base and sweet-pepper trials are not adopted as walking-base or Yu-Nu tomato evidence; the paper says data and code will be released after acceptance, so they are not treated as currently downloadable evidence.
- <a href="https://arxiv.org/html/2112.10206" target="_blank" rel="noopener noreferrer">Six-legged contact-feedback locomotion research</a>: supports treating foot contact, load feedback and terrain adaptation as a closed-loop problem. Its small prototype does not supply agricultural payload, soil, foot-size or stability numbers for this robot.
- <a href="https://www.wur.nl/upload_mm/5/5/7/c221711e-98da-4865-805a-8fc8531aa624_flyer_cucumber%20harvesting_robot_uk.pdf" target="_blank" rel="noopener noreferrer">Wageningen autonomous cucumber harvester</a>: integrated vehicle, sensing and gripping/cutting; not a fit proof for this farm.
- <a href="https://doi.org/10.1002/rob.21937" target="_blank" rel="noopener noreferrer">SWEEPER field study</a>: occlusion and crop conditions constrain actual harvest success; logistics is part of the cycle.
- <a href="https://arxiv.org/abs/2409.17389" target="_blank" rel="noopener noreferrer">Safe Leaf Manipulation for Accurate Shape and Pose Estimation of Occluded Fruits</a>: research into planned leaf displacement; no cultivar-independent force guarantee.
- <a href="https://www.bogaertsgl.com/index.php/qii-drive-l" target="_blank" rel="noopener noreferrer">Bogaerts Qii-Drive L</a>: examples of powered greenhouse crate logistics on prepared pipe rails; no claim that this farm already has such rails.
- <a href="https://www.universal-robots.com/products/ur3e/" target="_blank" rel="noopener noreferrer">UR3e manufacturer specifications</a>: reference reach/payload scale; final selection and payload/CoG checks remain open.
- <a href="https://www.iso.org/standard/62659.html" target="_blank" rel="noopener noreferrer">ISO agricultural machinery safety catalogue</a>: the 2018 edition points to the newer 18497 series. Applicable current parts and local requirements must be reviewed by the hardware safety owner; citing a standard is not compliance.
