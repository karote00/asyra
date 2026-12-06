# Landmark reconstruction sources

These are original, editable procedural reconstructions in metres, not survey
models, as-built BIM, structural analysis or fabrication documents. No downloaded
third-party drawings, photographs, meshes or textures are distributed. Source
publication is not asserted to grant redistribution rights to its illustrations.
Colours and inferred dimensions are authored estimates. Lighting is out of scope.

## Taipei 101

Primary: <a href="https://ws.moi.gov.tw/001/Upload/OldFile_Abri_Gov/research/68/14479297661.pdf" target="_blank" rel="noopener noreferrer">Architecture and Building Research Institute - Taipei 101 structural planning and design record</a>,
Figure 3.3c, printed page 48 / PDF page 63. The dimensioned structural elevation
was visually inspected at full resolution, including its floor interval chain.

- Level 1: 0 m; level 2: 4.2 m; level 3: 12.6 m.
- Four 6.3 m intervals bring level 7 to 37.8 m.
- 84 intervals of 4.2 m bring level 91 to 390.6 m.
- Five intervals of 3.45 m bring level 96 to 407.85 m.
- Four intervals of 5.75 m bring level 100 to 430.85 m.
- Level 101: 438 m; roof: 448 m; tip: 508 m.
- The eight principal modules start at level 26 (117.6 m) and finish at
  level 90 (386.4 m), each eight floors / 33.6 m. They do not shrink in
  successive 42 m steps as the superseded demo did.

Estimated: 60.8-to-45.6 m lower envelope, 45.6-to-53.8 m flared modules,
24 facade bays, mullion/transom sections, cornice offsets, corner cloud brackets,
smooth annular coin ornaments, crown envelopes and mast sections. The 116 by 94 m podium is an
exterior massing estimate; mall interiors, basement and structural connections
are not reconstructed. The user's detailed illustration is a detail-density
reference, not measurement evidence. Floor bands, fine transoms, corner piers,
ornaments, podium windows, entrance stairs and roof lanterns remain separate
editable members. Continuous envelopes are exterior visualization solids, not
net structural quantities.

## Danjiang Bridge

Primary: <a href="https://www.thb.gov.tw/FileResource.axd?path=html%2Fdoc%2F%E5%87%BA%E7%89%88%E5%93%81-%E5%8F%B0%E7%81%A3%E5%85%AC%E8%B7%AF%E5%B7%A5%E7%A8%8B%2F4711-12WEB.pdf" target="_blank" rel="noopener noreferrer">Taiwan Highway Engineering 47(11-12), December 2021 - Danjiang Bridge structural system and seismic isolation arrangement</a>,
printed pages 2-4 / PDF pages 4-6. Dimensioned elevation, plan and transverse
sections were visually inspected. Authors include the Highway Bureau, Sinotech
and Leonhardt, Andra und Partner.

- Total main bridge: 920 m, spans 75 + 75 + 450 + 175 + 75 + 70 m.
- P130 local X = 0; Bali is negative X. Support stations are -600, -525,
  -450, 0, 175, 250, 320 m.
- Tower: EL -11.4 m at pile-cap top to +200 m tip, total 211.4 m. The 200 m
  reference is not height above the road deck.
- Split road plan: chainages 6049-6550, corresponding to local X -331 to 170 m.

Supplement: <a href="https://www.ciche.org.tw/wordpress/wp-content/uploads/2024/08/DB5103-P005-%E5%B0%88%E8%BC%AF-%E4%BB%A5%E6%B7%A1%E6%B1%9F%E5%A4%A7%E6%A9%8B.pdf" target="_blank" rel="noopener noreferrer">Civil and Hydraulic Engineering 51(3), June 2024 - digital construction supervision</a>,
Figures 2-4, printed pages 6-7 / PDF pages 2-3. This later cross-section states
44.7-55.3 m merged deck widths, approximately 26.5 m for each separated half,
and a maximum 18 m gap / 71 m overall width. It supersedes the earlier article's
24.1 m half-width for this visual reconstruction. Beam depth is 4.1 m; the tower
has longitudinal bifurcated legs, and river piers have Y-shaped arms. Figure 2
labels the tower transition at EL 72 m.

Stay counts: <a href="https://www.tpti.com.tw/upload/202603/177365405410024.pdf" target="_blank" rel="noopener noreferrer">Danjiang Bridge maintenance management system planning</a> reports 94 stays,
27 pairs on Bali and 20 pairs on Tamsui. Anchor elevations and stations remain
estimates, not surveyed cable coordinates.

Foundation plan: <a href="https://www.thb.gov.tw/News_Content.aspx?n=87&amp;s=195611&amp;sms=13235" target="_blank" rel="noopener noreferrer">Highway Bureau P130 foundation report</a> gives a 77 by 44 m elliptical pile cap,
5 m thick. The model aligns its top to the tower elevation -11.4 m; this is a
chosen consistent datum, not a claim resolving every construction report's
water-level rounding.

Estimated: smooth cubic tower section controls and elliptical contours; two
continuous overlapping branch solids join visually at EL 72 m. Their summed
volumes are not a Boolean-unioned concrete quantity. Section contours, internal
voids, reinforcement and anchor chambers are not engineering-certified. Deck
width/gap use cosine interpolation between the published stations and extrema;
road grade is an explicitly estimated parabolic vertical alignment with tangent
straight approaches. The steel girder has an estimated 4 m inward soffit bevel on each edge.
Skew-prism end offsets keep neighbouring cross-sections coincident.
Four-metre section stations bound
centreline and width interpolation error below 1 cm against that authored curve,
not against as-built geometry. Stay diameters, anchor sleeves/plinths, piers,
bearings, lane markings, curbs, railings and light fixtures are reconstructed.
The inner lanes depict the current bus reservation, not a claimed installed rail
system. Luminaires are geometry only, without added lighting effects.

## Precision and ownership

Dimensions are double-precision canonical member data. Procedural geometry
parameters are authored to 12 decimal places in metres so translated copies
share identical parameters instead of accumulating floating-point tail noise.
This sub-nanometre arithmetic convention is not a source-accuracy claim. Straight members use
exact endpoints; circular parts declare at most 3 mm chord error, with close-up cloud-scroll
rings at 0.2 mm. Tower and pier
lofts declare a conservative 20 mm surface interpolation bound; their analytic
normals are smooth. These are tessellation bounds, not source accuracy. All
members use the same admission, shape preparation, commands, selection, Undo,
autosave and reopening paths as authored objects. Geometry is shared by exact
immutable parameters. No asset-specific renderer, mesh replacement, hidden
level-of-detail downgrade or raised document budget is used.

Repeated members are authored in a deterministic family schedule (Fill,
geometry, stable original order within a family). This keeps identical sections
adjacent and lets the existing opaque batching contract consume them without
App-specific engine code. Members retain independent names, IDs, poses and edit
history. No scene mutation or geometry computation occurs during camera motion.

## Close-detail correction - 2026-12-06

The previous four-cone pinnacle and elliptical bridge tower did not match the
available exterior evidence. They are superseded by the following reconstruction.

- ABRI's <a href="https://ws.moi.gov.tw/001/Upload/OldFile_Abri_Gov/research/68/14479297661.pdf" target="_blank" rel="noopener noreferrer">structural design record</a>,
  printed p.167 / PDF p.182, Figure 9.1, shows the tower and detailed pinnacle
  elevation, roof EL448 and summit EL508, including the wider intermediate dish.
  This is a structural drawing; it does not independently define finished cladding.
- Finished photographs show the square louvered housing, circular maintenance
  gallery, slender finned shaft and closely spaced upper collars. Reviewed views:
  <a href="https://www.mobile01.com/topicdetail.php?f=248&t=2981114" target="_blank" rel="noopener noreferrer">telephoto crown photograph</a>
  and <a href="https://snarkynomad.com/why-taipei-101-is-the-coolest-skyscraper-on-the-planet/" target="_blank" rel="noopener noreferrer">double-step corner photograph</a>.
  Housing/galleries at EL448-460.7, shaft stations 489.8/505.8/508, widths,
  frame spacing, six reconstructed mall facade levels and cloud-scroll proportions
  are exterior estimates. The 508 m summit remains dimension-backed. Recessed
  corners are actual missing section volume; facade framing follows those folds.
- Highway Engineering Vol.47 No.11-12 (2021), printed p.13 / PDF p.15,
  Figure 4.8, provides side/front tower elevations and a stack of shaped sections.
  The design text on printed p.12 establishes separation below EL72 and a joined
  upper mast to EL200. Rounded triangular lower sections and the recessed upper
  section replace the prior ellipses. Cubic controls, section widths and rounding
  are proportional reconstruction estimates, not digitized construction dimensions.
  A <a href="https://newatlas.com/architecture/danjiang-bridge-zaha-hadid-architects/" target="_blank" rel="noopener noreferrer">finished-form construction photograph credited to Paddy Chao / ZHA</a>
  corroborates the broad faces and tapered upper mast.
- Anchor sockets, base bolts, rail balusters and entrance frame details are authored
  interpretations of visible assemblies. Bolt sizes and fittings are not a
  fabrication specification. No referenced photographs or drawings are shipped
  as model textures or redistributed app assets.
