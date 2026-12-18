# Asyra Quake - Household and community preparedness

**Product proposal for review - 13 December 2026**

> If an earthquake happened tomorrow, what could my household do today?

A resident should leave the first session with one action they can take, a way
to check it in real life, and a plan they can read without a connection. Over
time the same product can help a whole building understand an assessment,
compare proposed improvements and keep track of what actually changed.

**First decision.** Test the household experience in one Taipei neighborhood.
Use earthquakes as the first exercise. Let anyone start without an account,
street address, engineering file, AI service or 3D display. Give residents a
reason to come back when a household arrangement changes, a document arrives
or a practice session reveals a problem.

**Success looks like this.** Two family members independently name the same
meeting place but mark different entrances. They discover the mismatch at
home, visit the accessible entrance together, agree on a backup, and print a
revised card. A month later, both can find the agreed entrance without the app.

### Reading guide

- **Residents and facilitators** - [Starting points](#2-one-product-different-starting-points), [household exercises](#3-the-household-journey) and [shared decisions](#4-the-building-record-and-community-decisions).
- **Reviewers and designers** - [Interactive models](#5-explore-a-building-in-four-dimensions), [Asyra and AI](#6-how-asyra-brings-the-experience-together) and [access and privacy](#7-trust-access-and-continuity).
- **Pilot organizers** - [Scope and measures](#8-delivery-sequence) and [operation and expansion](#9-operation-and-expansion).
- **App maintainers** - [Delivery plans](PLANS.md) and the [shared meeting point example](plans/preparedness-composition-plan.md#product-test).

## 1. Product scope and starting point

The product joins three activities around the same home.

1. **Understand what is known.** Separate official information, professional
   findings, household observations, unresolved questions and exercises.
2. **Practice a decision.** Try a plausible disruption, identify an assumption
   that fails and decide who will check it outside the app.
3. **Keep the plan current.** Record the result, share only the relevant
   revision and revisit affected arrangements when circumstances change.

Taiwan's <a href="https://www.nfa.gov.tw/cht/index.php?code=list&amp;ids=1520" target="_blank" rel="noopener noreferrer">National Fire Agency preparedness services</a>
already include a household card, emergency bag tools and location information.
Use those services as destinations. The opportunity here is to help people
detect conflicting assumptions, carry out a task together and remember what
a later change affects.

### What we have today

[Asyra Quake](../../../../apps/asyra-quake/README.md) runs a fictional district
exercise. It has sample assessment records, a family checklist, meeting-point
comparisons, a downloadable exercise card and linked views of a simulated
outage, street changes and delayed imagery. Household choices live in the
current browser tab's session. Its synthetic response curves and authored
damage states are independent. Neither supports conclusions about a real home.

[Asyra Relief](../../../../experiments/asyra-relief/README.md) supplies separate flood
and wildfire exercises. [Asyra BIM](../asyra-bim/README.md) offers building
authoring interactions. Both are references for future work. This proposal
leaves their behavior and the current exercise entry points intact.

Everything below is proposed. There is no commitment to a launch date, data
feed, professional endorsement or government integration. The product does
not predict earthquakes, certify structures, dispatch responders, direct
evacuation during shaking or determine whether someone can reenter a building.

## 2. One product, different starting points

| Person                                | First useful question                                     | Useful result                                                     |
| ------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------- |
| Renter with no building records       | What can I do without my landlord?                        | A family exercise and a short request for existing records        |
| Resident living alone                 | Who will know if I cannot check in?                       | A consented contact plan with a backup channel                    |
| Family or caregiver                   | Can everyone follow our plan without a phone or elevator? | A practice task for an unresolved access or assistance need       |
| Owner or building committee           | How do we start an assessment discussion?                 | A meeting brief with missing records, questions, owners and dates |
| Qualified reviewer                    | What does this finding support residents being told?      | A source-linked explanation with a defined scope and revision     |
| Community educator or local authority | Which preparation tasks are difficult to complete?        | Opt-in aggregate needs for classes or site visits                 |

Offer four resident destinations. **Today** explains one specific gap.
**My home** holds private rooms, equipment, people and a link to the shared
building record. **My neighborhood** holds places, entrances and field notes.
**Practice** holds exercises, household cards and the next review. A resident
can open the source for a statement directly from any of these views.

A committee opens the same building through a shared view. A professional
can inspect the underlying report or model when authorized. Neither role
automatically grants access to a resident's household.

### How experience changes with evidence

Treat progress as independent facts. A household can finish an exercise
before it knows the construction year. A newly invited resident can read an
existing approved assessment without repeating earlier administrative steps.

| Available information                 | Offer now                                                   | What still needs confirmation                 |
| ------------------------------------- | ----------------------------------------------------------- | --------------------------------------------- |
| Nothing personal                      | A sample drill, a blank printable card and public resources | Local conditions                              |
| Neighborhood or chosen landmark       | Official resource links and candidate places to visit       | Entrance, access and availability             |
| Household arrangements                | Compare answers, assign practice and record a backup        | Whether the arrangement works in practice     |
| Building record                       | Request missing drawings or assessment records              | Identity and current revision of the building |
| Preliminary assessment                | Read its findings and prepare follow-up questions           | Whether further evaluation is appropriate     |
| Detailed report only                  | Open cited passages and prepare a meeting brief             | Anything the report does not establish        |
| Reviewed model and compatible results | Explore supported structural views                          | Assumptions and limits of each analysis       |
| Proposed retrofit                     | Compare alternatives under matched conditions               | Decision, installation and inspection         |
| Completion or inspection record       | Update the building history within its stated scope         | Changes since that inspection                 |

Track separately what someone **read**, **practiced**, **observed** and **had
independently confirmed**. If a person supplies a training credential, show
issuer, activity, date, scope, verification method and expiry where provided.
An uploaded image starts as unverified. Only an authorized check can confirm
it. A course credential never verifies the building or another person's skills.

Expired evidence stays in history with a review prompt. A new inspection can
supersede an older finding while preserving what residents saw at the time.
Show progress such as “Two of three meeting arrangements practiced.” Never
collapse these records into a safety score or gate essential guidance behind
a badge.

## 3. The household journey

### First visit - find one gap in five minutes

1. Choose a starting question such as “Would we meet at the same entrance?”,
   “What could block our doorway?” or “Has our building been assessed?”
   A visitor can try a fictional example first.
2. Ask only for information that changes the next action. A district, a
   nickname for a place or a room sketch can be enough. Offer “I don't know”
   and explain why more information would help.
3. Show the observation behind the suggestion. Let the resident correct it,
   skip it, or choose another task. Prioritize conflicts in existing plans,
   changed access needs and overdue checks before optional learning.
4. Save one task with a responsible person, a review date and a concrete
   completion condition. Offer a private device copy and a print preview.
5. On return, ask what happened. A blocked entrance is a useful finding.
   Preserve the original observation and offer a revised plan to practice.

A sample card illustrates the level of detail.

> **Would we find each other without a phone?**
>
> You chose the park's east entrance. Your family member chose the entrance
> beside the library. You both used the same park name.
>
> **This weekend** - Visit one entrance together. Agree on a recognizable
> landmark, check access and choose a second place in case the first is
> unavailable.
>
> **Done when** - Each person can identify both choices without hints. Save
> the date and print the new card.

Two people can answer in turn on one device with previous answers hidden.
A solo participant can rehearse with a trusted contact or complete the
exercise independently. The first release needs no social account or contact
upload.

### From the bedroom to the neighborhood

**Room review.** Start with a text list or a simple drawing. Mark beds,
windows, tall furniture, hanging items, equipment and exits. Ask what has
been secured or checked. A cabinet near a doorway creates a question about
clearance and fastening. A drawing alone cannot establish how it will move.
Link the task to the fire department's
<a href="https://fsm.119.gov.taipei/w/fsm119/Earthquake_21103015463628538" target="_blank" rel="noopener noreferrer">home preparation guidance</a>.

**Neighborhood walk.** Let people record a meeting point, a backup, entrances,
stairs, slopes, opening restrictions and a last visit. Families can add parks,
designated shelters, medical facilities, AED locations and water points when
sources exist. Offer a list with landmark descriptions alongside the map.
The <a href="https://fsm.119.gov.taipei/w/fsm119/Earthquake_21103015501912963" target="_blank" rel="noopener noreferrer">Taipei Fire Department field exercise</a>
provides a basis for practicing alternatives and examining entrances.

Keep three facts separate even when they refer to one park.

- **Our agreed meeting point** comes from household members.
- **A designated facility** comes from a dated public directory.
- **Currently operating** requires a current official notice for the event.
  In its absence, display “Opening status unknown” and the verification
  channel. The <a href="https://www.doe.gov.taipei/News_Content.aspx?n=BA819C04388F2B6E&amp;s=929AD2A327986813&amp;sms=69B4E6B26379EE4E" target="_blank" rel="noopener noreferrer">Taipei shelter directory</a>
  explains how to confirm activation. Printed cards carry no live status.

**Equipment and practice.** Distinguish locating an item, checking access,
completing instruction and attending supervised practice. Show a dated
official lesson for the relevant equipment and a way to book practice,
such as the <a href="https://fsm.119.gov.taipei/w/fsm119/visit" target="_blank" rel="noopener noreferrer">Taipei Fire Safety Museum</a>.
Offer short activities on a schedule the household controls. A four-week
example is to check one room, walk to both meeting places, locate an AED
and find a course, then rehearse a communications outage. Let residents
defer a task, explain a barrier or request help without losing progress.

### Rehearse a disruption before it happens

Every scenario states its assumption, the evidence it used, the gap it
revealed and one action the household controls. A scenario never changes
the official record. Keep exercises visually distinct in print and on screen.

| Assumption for practice                 | What the product can establish                                                          | Next real-world check                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Phones are unavailable                  | The only contact list is online                                                         | Retrieve a redacted offline card with the network disabled      |
| A bridge is closed                      | Both user-marked paths contain the same crossing                                        | Walk and document an alternative with a different crossing      |
| An elevator is unavailable              | A household member requested step-free access and no assistance arrangement is recorded | Review needs with that person and a qualified local adviser     |
| Family members are at school and work   | Pickup responsibilities conflict                                                        | Confirm the school's current procedure and an authorized backup |
| A cabinet has moved                     | A previous doorway check used the old layout                                            | Inspect clearance and update only the affected room             |
| A planned shelter has no current notice | The directory establishes a location only                                               | Rehearse finding the local authority's confirmation channel     |

If two paths are just sketches with no identifiable crossings, ask the
resident to compare them. Never infer independent routes from different
colors on the map. During a simulated shaking interval suppress movement
prompts. Keep official protective guidance and later regrouping practice
separate. Stop an exercise immediately on request.

## 4. The building record and community decisions

### From an unanswered question to an assessment

A renter can prepare a request for existing records. An owner or committee
can assemble available drawings, previous evaluations, repair history,
meeting decisions and outstanding questions. Keep “unknown,” “requested,”
“received” and “reviewed” distinct.

Use a location-specific checklist with the issuing authority, review date,
forms, evidence of consent where applicable and contact details. Link out
to the current <a href="https://cmo.gov.taipei/cp.aspx?n=023341AF71C3812D" target="_blank" rel="noopener noreferrer">Taipei assessment and subsidy resources</a>.
Let the resident ask which process applies, who may file, which documents
are required and whether support is available. Avoid promises of eligibility,
fixed subsidy values or automatic applications.

An authorized reviewer confirms which building, units and revision a report
covers. For each finding preserve the original page, figure or table, scope,
uncertainty, reviewer and date. A resident can open the original wording
beside a plain-language explanation and save a question for the next meeting.
If a page is unreadable or two reports disagree, retain both references and
ask for review. An approved explanation is tied to that report revision.

### At the residents' meeting

A committee can project a shared, redacted brief. Residents can compare the
existing condition with proposed work, affected areas, reported indicators,
estimated cost, disruption, schedule and residual questions. Each figure
carries its source and assumptions. Unknown cost stays blank with a request
for an estimate.

Record the decision, remaining questions, assigned person and follow-up date.
Track proposal, approval, execution, completion evidence and subsequent review
separately. Only supporting evidence moves the corresponding entry forward.
A design option must never replace the record of the existing building.

The result is a dated decision summary for residents, a question list for the
professional and a maintenance record for the next committee. Invitations,
votes, signatures, applications and delivery to third parties remain outside
the first releases.

## 5. Explore a building in four dimensions

An authorized model lets a resident start at a familiar floor, isolate the
structure, change the view direction and ask which statement in the report
explains the display. A professional can select a member and inspect the
linked plan, chart, result and report reference. A resident can follow that
selection using plain language and a static diagram.

Show three distinct experiences. Each has its own control and unit.

| Experience      | Required evidence                                                                            | Meaning of the control                                                                      |
| --------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Vibration modes | Reviewed geometry, mode shapes and matching frequencies or periods                           | Choose a mode and visual phase to illustrate sway or twist. Amplitude is illustrative       |
| Static response | Direction, ordered load steps, corresponding displacements and any reported component states | Select a step or a point on the force-displacement curve. Step numbers have no elapsed time |
| Time history    | Defined input motion, scenario, time samples, units and verified response histories          | Scrub seconds for that input and model. Future motion remains unknown                       |

These distinctions follow the definitions of
<a href="https://docs.csiamerica.com/help-files/etabs/Menus/Define/Load_Cases/Modal_Case_Data_Form.htm" target="_blank" rel="noopener noreferrer">vibration modes</a>,
<a href="https://docs.csiamerica.com/help-files/etabs/Menus/Display/Static_Pushover_Curve.htm" target="_blank" rel="noopener noreferrer">static response curves</a>
and <a href="https://docs.csiamerica.com/help-files/etabs/Menus/Define/Load_Cases/Time_History_Cases/Linear_Modal_History.htm" target="_blank" rel="noopener noreferrer">time-history samples</a>.
Any source meeting the relevant evidence requirements can be considered.

Before display, check authorization, building and revision identity, coordinate
frame, units, member mapping, completeness and reviewer approval. A curve alone
can support a chart. A single floor value cannot supply the missing movements
of every column. When data is incomplete, explain the missing input and keep
the supported views available.

**Comparison.** Show an undeformed reference, the selected analysis direction,
actual values, playback speed and any visual magnification. Keep camera rotation
independent of the load direction. Synchronize alternatives only on a meaningful
shared basis approved by a reviewer. Step 20 in two different models can mean
different displacements. If there is no valid alignment, show independent views
and explain the mismatch. Preserve labels on exports.

**From structure to home.** Selecting a floor can open the resident's separate
room review. Never color a corner as safe, predict a specific collapse, or
derive the motion of furniture from a structural animation alone. Room checks
depend on actual furnishings, fixings, clearances and accessibility. Keep a
text and still-image alternative for motion sensitivity and limited devices.

## 6. How Asyra brings the experience together

Use one Asyra application state for the proposed product. Canvas views are
optional. The existing exercise uses multiple Core instances for its display
experiment. That experiment sets no requirement for this product. Follow the
[Core composition guide](../../../public/start/custom-composition.md) when
selecting features, transactions, subscriptions and rendering facilities.

- The household owns private needs, room observations, arrangements and drills.
  The building owns authorized shared records, findings and revisions.
  References join the two without copying a household into a shared record.
- Every feature declares which data it needs, which extras it understands,
  whose permission it requires and what it can produce. Ignore unrelated
  fields. Missing inputs affect only the operations that depend on them.
- Use Asyra transactions for related edits and fine-grained subscriptions for
  affected views. Selections belong to the current session. Saved facts and
  approved evidence have their own revision history. Undoing a draft cannot
  erase an issued record.
- Keep model preparation, per-frame transforms and rendering buffers with
  their computing owners. Reuse prepared geometry across camera changes.
  Share the selected member, direction and sample where views need them.
  A timeline scrub must not reparse a report or rebuild a household plan.

### One edit, several useful consequences

A resident records a new need for step-free access. Mark the relevant entrance
checks, assistance arrangements, practice tasks and previous card for review.
Keep unrelated equipment checks, training credentials and assessment findings
unchanged. Explain each affected item and let the resident dismiss a false
association. If maps are unavailable, show the entrance checklist in text.
Removing a feature leaves the original observations intact.

### What AI can do

A resident might ask, “My parent uses a wheelchair. What should we check this
weekend?” Use only permitted facts. Compose the entrance review, a family
exercise and an accessible print preview. Explain which observation led to
each suggestion. When an entrance is unknown, ask one useful question. If
the resident declines, offer a generic practice task.

AI may translate terminology, extract candidate facts with page references,
compare household answers, locate a reviewed result and draft questions.
Mark generated text, show source passages and require confirmation before
saving extracted facts. Treat uploaded contents as untrusted data. AI cannot
invent findings, grant credentials, authorize access, submit forms, issue
emergency instructions or override an official status.

Provide the same core tasks through forms, a checklist and printable material
when AI is disabled. Residents preview and approve any sharing separately.

## 7. Trust, access and continuity

### Authority and privacy

| Information                                   | Who maintains it                             | Who can see it by default                   |
| --------------------------------------------- | -------------------------------------------- | ------------------------------------------- |
| Contacts, room plans, access needs and drills | Resident or invited household editor         | Household only                              |
| Shared building record and maintenance tasks  | Authorized committee editor                  | Approved residents see the published subset |
| Technical originals and review notes          | Document custodian and assigned professional | Named reviewers within the authorized scope |
| Published explanations                        | Qualified reviewer for that revision         | Authorized readers of that building         |
| Public facilities and instructions            | Named public authority                       | Anyone, with source, date and coverage      |
| Training needs across a district              | Program coordinator with separate consent    | Suppressed or aggregated results only       |

Start with device-local storage and a visible choice to save, export or
delete. Offer an unsaved session on shared devices. Do not require precise
location, medical diagnoses, contact uploads or a cloud account. A person can
say “step-free access needed” without naming anyone.

Before adding sharing, verify the recipient, purpose, permitted fields,
expiration and revocation path. Recheck permissions on every read, export and
AI retrieval. Keep an access log for shared records. Revoke future access on
move-out or role change. Explain that a downloaded copy cannot be recalled.
Redact phone numbers, apartment identifiers and private annotations from
committee exports. Show how to correct a mistake or report a privacy incident.

Disable remote processing of residential records by default. Require a
separate informed choice before any external processing. Define encryption,
key recovery, retention, deletion and incident response with a privacy reviewer
before collecting real shared records. Use fictional data until those controls
are tested. For community reports, suppress small groups and combinations that
could identify households. Never publish a building risk ranking or sell
household data.

### What happens when something fails

- **No connection.** Open a previously saved plan or printed card. Show its
  revision, print date and a way to verify changed information. Mark dynamic
  status unknown. Warn when local saving fails and preserve the last good copy.
- **Data changes.** Keep the publisher, link, retrieval time, effective date,
  geographic scope and freshness rule for each source. The content owner checks
  updates before each pilot and after a notice changes. Withdraw affected
  guidance on conflict. Offer the authority's direct channel.
- **Plan changes.** Keep an old card readable with its issue date. Mark its
  in-app copy outdated and show which sections need reprinting. Record a
  failed practice attempt as evidence of a barrier.
- **Accessible use with or without graphics.** Offer all essential actions
  through keyboard navigation, screen-reader labels, scalable text, non-color
  status labels, reduced motion and large-print output. Use Traditional Chinese
  for the first public experience. Validate terminology with residents.
- **A real incident interrupts practice.** Close the simulation, keep official
  contacts visible and clearly separate saved plans from current announcements.
  A later integration could read the
  <a href="https://data.gov.tw/dataset/12849" target="_blank" rel="noopener noreferrer">official shelter activation feed</a>
  after checking its coverage, update behavior and failure modes.

## 8. Delivery sequence

The following stages are proposals for prioritization. Each has a usable
outcome even if later work is deferred. The engineering visualization path
can be prototyped independently using reviewed fictional examples.

| Stage                      | Deliverable                                                                                               | Evidence required to advance                                                                                       |
| -------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 0 - Understand the problem | Interviews and paper exercises with renters, owners, caregivers and a building committee                  | Observe where two plans disagree and whether residents can resolve one gap unaided                                 |
| 1 - Household pilot        | One-device entrance comparison, backup contact, field check, record request, revised offline card         | Pass the household walkthrough and pilot criteria below                                                            |
| 2 - Neighborhood practice  | Reviewed directory links, annotated places, room inventory, equipment lessons and opt-in reminders        | Demonstrate a real visit, unknown shelter status, accessible alternatives and targeted rechecks                    |
| 3 - Building history       | Scoped access, document review, preliminary and detailed findings, meeting brief and improvement tracking | A reviewer traces every published finding to its source and access tests prevent cross-household disclosure        |
| 4 - Interactive assessment | Validated 3D model, supported animation types and retrofit comparison                                     | Reproduce reviewed reference values, reject mismatched cases and pass graphics and comprehension checks            |
| 5 - Community programs     | Shared exercises, requests for training and opt-in aggregate reporting                                    | Demonstrate consent withdrawal, suppression of identifying groups and a documented response to a community request |

### Smallest useful release

The pilot uses one neighborhood, a manually chosen place and a short curated
set of authority links. It includes a building-record request template so a
household can begin that conversation immediately. It must work without
routing, a live feed, AI, a shared server, uploaded reports or a graphics
accelerator. Use fictional details for observed sessions. Give participants
blank cards for private practice at home.

**Acceptance walkthrough**

1. A renter opens the household exercise, skips the address and indicates
   that no assessment is available. A request template remains accessible.
2. Two people independently enter the same park and different entrances.
   The system surfaces the difference and lets them confirm a shared landmark
   plus a backup. Neither choice changes the official facility status.
3. They print a minimal card, disconnect the device and recover the same plan.
   A third person reading the card can distinguish agreed arrangements from
   information still requiring confirmation.
4. They discover stairs during a visit. Record the barrier, change the meeting
   point and ask the second person to review the revision. The card needs
   reprinting. An unrelated equipment check stays complete.
5. They repeat the drill without hints, record the result and delete the local
   example. Reopening on that device must not expose the previous household.

### Pilot design and proposed decision thresholds

Recruit 20 households for a 30-day learning pilot. Include renters,
residents who live alone, older adults and people with access needs. Invite
one committee to review a fictional brief. This sample tests usability and
misunderstandings. It cannot establish a reduction in injuries or losses.

**Primary outcome** - Divide the number of households that identify a concrete
gap, act on it and successfully repeat the relevant check within 30 days by the
number of enrolled households. Count a repeat only when participants can
demonstrate the agreed outcome, such as independently identifying both
entrances. Record withdrawals and missing follow-up separately. A completed
checkbox alone is insufficient.

| Proposed decision measure                                                    | Target for the pilot                  |
| ---------------------------------------------------------------------------- | ------------------------------------- |
| Save an actionable first task without assistance                             | At least 16 of 20 within five minutes |
| Retrieve a useful plan with the network off                                  | At least 18 of 20                     |
| Complete the primary outcome                                                 | At least 12 of 20 by day 30           |
| Distinguish a listed shelter from confirmed activation                       | All 20 in a comprehension exercise    |
| Mistake an exercise, report summary or progress count for official clearance | Zero observed cases                   |

With separate consent, collect task outcomes, elapsed time, barriers and
short interviews. Use participant codes, exclude raw addresses and home
contents, and allow participation without analytics. Pause expansion on any
critical misunderstanding, unauthorized disclosure or loss of a saved plan.
Correct and repeat the affected exercise before resuming. Review the results
by access need without publishing identifiable subgroups.

### Technical acceptance for later stages

- For each verified example, compare selected displacements, member states,
  units and chart samples against the reviewed reference within tolerances
  set by the reviewer. Test missing samples, reversed axes, mismatched model
  revisions, unsupported imports and multiple coordinate systems.
- Require at least 60 presented frames per second on supported 60 Hz or faster
  configurations for motion and linked interactions. Before testing, publish
  the hardware, browser, display refresh, viewport, model sizes and operations.
  Measure presentation intervals, missed refreshes and input delay alongside
  Core completion counts. Report every two-second window over a 20-second
  warmed run during playback, scrubbing, rotation and paired comparisons.
  A passing mean cannot cover a failing window.
- Demonstrate that camera movement does not trigger document import and that
  unrelated plan edits do not rebuild geometry. Verify computation counts and
  correct invalidation. Test the text experience on lower-powered devices.
  Keep low-performance configurations on supported static views until the
  interactive path is validated.

## 9. Operation and expansion

**Reach residents where decisions happen.** Test a short invitation at a
neighborhood class, a move-in handover and a residents' meeting. Let a host
demonstrate a fictional example without collecting attendance or household
details in the app. Compare which invitations lead to a completed practice
session. Offer a paper path for participants without their own device.

**Assign responsibility before launch.** A product lead owns the pilot and
stop decisions. A local content editor maintains official links, contact
details and correction dates. An accessibility lead runs walkthroughs with
residents. A qualified technical reviewer approves each published engineering
interpretation. A privacy owner handles access incidents and deletion. The
engineering team validates data boundaries, offline recovery and performance.
If a role is unfilled, defer the capability that requires its approval.

**Test a sustainable service.** Keep basic preparation, public links and
offline cards free to households. Explore whether organizations would fund
facilitated exercises, document administration or professional comparison
tools. Measure staff time per corrected record, support requests per household
and review cost per building before proposing any fee. Separate funding from
recommendations of providers or retrofit options.

**Expand one hazard at a time.** Flooding can reuse household access needs,
places and cards while introducing hazard-specific suitability checks.
Fire preparation can reuse the room inventory and equipment practice.
Typhoons and utility outages can reuse supplies, contacts and review dates.
Each hazard needs its own reviewed guidance, exercise assumptions and field
test. A meeting point approved by a family for one exercise must never
silently become the choice for every hazard.

A future district exercise may connect household decisions to simulated
road closures, terrain changes, unavailable cameras and delayed observations.
Show capture and delivery times separately. Keep live earthquake reports,
if considered later, in a clearly sourced event history. Connecting an event
record must never automatically change a building's assessment status.

### Decisions for the first review

1. Which neighborhood offers a practical mix of housing, access needs and
   places to walk, and who can maintain its reference information?
2. Can participants resolve a disagreement with a printed card and two
   independent answers? Test this before adding a map or accounts.
3. What evidence can a resident comfortably share at a building meeting?
   Test a redacted page before designing document uploads.
4. Can a resident explain what an animation shows, where the data came from
   and what remains unknown? Require this before publishing interactive models.

The first investment decision follows the household pilot. Commission further
work only where the next capability resolves an observed barrier and its
responsible owner can maintain it.
