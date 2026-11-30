Feature: Operating the articulated harvester in the greenhouse

  Scenario: Open the greenhouse
    Given the default planted greenhouse
    When the operator opens the ordinary App entrance
    Then the inside camera shows the articulated harvester beside the crop
    And the farm editor and crop layers remain available

  Scenario: Harvest a supported fruit
    Given a ripe tomato on its source plant
    When the operator grips the fruit and closes the other arm's shears at its pedicel
    Then the fruit separates and remains held until the operator releases it

  @M1
  Scenario: The existing water drain is not a robot road
    Given the default 0.30 metre soil drain and a 0.55 metre chassis
    When the drain is selected as a patrol lane
    Then the lane is blocked even if the ground is marked prepared

  @M1
  Scenario: A shared passage contains columns
    Given 0.35 metre side margins and a 0.076 metre central column
    When a 0.55 metre chassis requests the shared passage
    Then the straight lane uses only one side of the column
    And the lane is blocked for insufficient width

  @M1
  Scenario: Unknown soil is not approved by geometry
    Given a geometrically wide soil lane with unknown ground bearing
    When feasibility is evaluated
    Then its result is unverified
    And no actuator permission is produced

  @M1
  Scenario: Exact-width screening with measured entrance and headland
    Given usable width equals chassis width plus both clearance margins
    And prepared ground and measured entrance and headlands
    When the stowed straight route fits
    Then the result is screened
    And full swept-path and physical validation remain unresolved

  @M1
  Scenario: End plant setback is too short for the base
    Given the center route starts at 0.25 metres and the base is 0.90 metres long
    And no usable external headland exists
    When the route is assessed
    Then the footprint crossing the entrance is reported

  @M1
  Scenario: The next cucumber would overload the crate
    Given a retained crate below its mass limit
    When the next fruit would exceed that limit
    Then exchange is requested before picking the fruit

  @M1
  Scenario: A light tomato tray is spatially full
    Given payload is below its permitted mass
    And measured fill reaches the operational return threshold
    Then exchange is requested

  @M1
  Scenario: Sinkage takes priority over saving produce
    Given the crate is full and the base loses support
    When the advisory policy runs
    Then travel and cutting are inhibited
    And no crate release or blind arm swing is commanded

  @M1
  Scenario: A person takes priority over every machine task
    Given a person enters while the platform is unstable and the box is full
    Then the advisory action protects people first

  @M3
  Scenario: Occluded fruit requires another view
    Given a fruit is partly behind a leaf
    When stem identity or cut clearance is uncertain
    Then reobservation or deferral is recorded
    And the blade stays inhibited

  @M3
  Scenario: Fruit is behind the climbing net
    Given a ripe fruit and a strand crossing the extraction corridor
    Then use a verified alternative approach or defer
    And never pull the fruit through the strand

  @M3 @M4
  Scenario: A row with no visible fruit is not known empty
    Given dense leaves conceal part of a row
    And leaf manipulation has not passed physical qualification
    Then the scan records unknown coverage
    And no blind leaf probing occurs

  @M4
  Scenario: Qualified leaf displacement meets unexpected resistance
    Given a compliant leaf tool with measured crop-specific limits
    When force or displacement exceeds its validated envelope
    Then contact motion stops
    And retreat occurs only along a verified free path

  @M3
  Scenario: A cut command is not harvest confirmation
    Given the tool supports a cucumber
    When cut confirmation or fruit retention is missing
    Then it is not counted as boxed
    And the plant model does not lose the fruit

  @M3
  Scenario: Sensor or link loss invalidates a planned action
    Given a valid approach with an older observation
    When sensing becomes stale or communication is lost
    Then stop and await current evidence without automatic fault restart

  @M5
  Scenario: Power loss does not drop a loaded axis
    Given the arm holds a fruit above the retained crate
    When power is removed during a supervised test
    Then independent brakes and mechanical retention satisfy the reviewed stop design
    And software does not claim a safe stop without the test evidence

  @M1
  Scenario: Work must preserve loaded return and charging reserve
    Given enough battery for return but not another harvest segment and reserve
    Then return to charge is requested before starting that segment

  @M1
  Scenario: Battery cannot support the requested mission even when full
    Given mission energy and estimation uncertainty exceed usable pack capacity
    Then the report identifies insufficient capacity without clamping required SOC

  @M3
  Scenario: Cucumber source spines follow their fruit without implying damage quality
    Given a cucumber with its original near-view fine spine geometry
    When its source partitions are prepared for a synthetic harvest
    Then all spine triangles and attributes belong to that fruit
    And the unchanged distant representation is not recorded as spine loss
    And soft textile contact alone does not prove intact physical quality

  @M3
  Scenario: Tomato calyx and retained pedicel have one target owner
    Given a tomato with calyx and a synthetic source cut boundary on its pedicel
    When its source triangles are partitioned
    Then the calyx and distal pedicel belong to that fruit
    And proximal pedicel and neighboring plant geometry remain plant-owned
    And the synthetic boundary is not reported as a measured abscission zone

  @M3
  Scenario: Dynamic queries reuse completed source-local bounds
    Given a current source with exact original shape and primitive region bounds
    When bounded synthetic rays and robot poses change without a source change
    Then queries preserve the uncached source hit, miss and unknown results
    And no source position or region index is rescanned to prepare bounds
    When a successor source replaces it
    Then the successor prepares its own bounds and rejects retired output

  @M3
  Scenario: A ray miss does not turn unknown scene state into empty coverage
    Given a synthetic ray with missing leaf state or retired geometry
    When its query is requested
    Then it cannot produce a valid within-range miss
    And no row is declared empty or safe to traverse

  @M3
  Scenario: Thin greenhouse film encloses air without making that air material
    Given the original film triangles are declared as source sheet regions
    When a ray starts in the greenhouse air and reaches the film
    Then the film remains an obstruction surface
    And its enclosed air is not classified as occupied film material

  @M3
  Scenario: Mixed source construction preserves each material region
    Given a source combines closed boxes, open tube shells and thin sheets
    When its canonical material provenance is prepared
    Then every original triangle belongs to exactly one declared source region
    And unverified closure is not promoted to a watertight solid
    And original fruit spines, calyx and geometry remain unchanged

  @M3
  Scenario: Arithmetic ambiguity cannot erase a possible nearest obstruction
    Given a bounded ray close to a source edge, parallel plane or range endpoint
    When finite arithmetic cannot prove the candidate lies outside
    Then the query returns a supported hit or unknown instead of a false miss
    And ordinary non-axis interior hits and clearly outside misses remain supported

  @M3
  Scenario: An unresolved open shell does not invent material occupancy
    Given an origin that cannot be excluded from an original open-shell region
    When the source provides no supported interior or outside proof
    Then origin occupancy remains unknown instead of declaring material or clear air
    And a farther forward surface cannot hide that origin uncertainty

  @M3
  Scenario: Synthetic quality evidence does not certify harvested fruit
    Given an admitted tomato reading with intact calyx and lost distal pedicel
    When its declared preservation requirements are assessed
    Then the pedicel requirement is not satisfied independently of calyx integrity
    And physical fruit integrity remains unverified
    And the result grants no cut, retention or placement confirmation

  @M3
  Scenario: Unknown preservation evidence remains explicit
    Given a cucumber reading with intact spines and unknown contact damage
    When its declared preservation requirements are assessed
    Then the overall synthetic quality requirements remain unknown
    And missing pedicel fields in a transient reading are rejected rather than inferred
