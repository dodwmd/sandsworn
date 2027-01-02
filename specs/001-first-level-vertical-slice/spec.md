# Feature Specification: First Level Vertical Slice

**Feature Branch**: `001-first-level-vertical-slice`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "An original 3D real-time strategy game inspired by a desert-planet glint world, with Red Alert-style gameplay. Vertical slice: one complete campaign level plus house selection between 2 houses (architecture must allow 4 later)."

## Setting & Naming *(original IP)*

The game is original. Working names (all placeholders, changeable through data):

- **Planet**: Karzeth, a desert world whose dry seabeds grow *glint*, a crystalline mineral that powers everything.
- **The Meridian Combine**: industrial faction with slow, heavily armoured vehicles and mass-and-discipline play.
- **The Tessarine Clans**: nomads with fast, cheap, lightly armoured units and mobile, guerrilla play.
- **Sandwyrms**: giant creatures that roam the open sand.
- **Lifters**: carrier aircraft that pick up and move ground vehicles.
- **Glass storms**: storm fronts that cross the map and damage units caught in the open.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Play a complete level from base start to victory or defeat (Priority: P1)

The player starts a battle with a construction yard on a patch of rock. They build a base, harvest glint, convert it to supplies, train troops, defend against sandwyrms and an enemy house, and either destroy the enemy base or are destroyed.

**Why this priority**: This is the core game loop. Without it there is no game.

**Independent Test**: Start the level directly with a default house. Win by destroying the enemy base, and separately lose by losing all player structures. Both outcomes show a result screen.

**Acceptance Scenarios**:

1. **Given** a new battle, **When** it begins, **Then** the player owns one construction yard, a small starting stock of supplies, and sees a base on rock surrounded by sand with visible glint fields.
2. **Given** the player has enough supplies and power, **When** they choose a structure from the build menu, **Then** it is produced over time and placed by the player.
3. **Given** a harvester and a refinery, **When** the harvester is sent to a glint field, **Then** it mines, returns to the refinery, and supplies increase.
4. **Given** the player's last structure is destroyed, **When** it falls, **Then** the player loses and sees a defeat screen.
5. **Given** all enemy structures are destroyed, **When** the last one falls, **Then** the player wins and sees a victory screen.

---

### User Story 2 - Expand the base on concrete, only on rock (Priority: P1)

Structures can only be placed on concrete slabs, and slabs can only be laid on rock. The player expands outward from the starting rock, and defensive turrets follow the same rule.

**Why this priority**: This is a defining mechanic and creates the base-layout decisions.

**Independent Test**: Try placing a structure on sand, on bare rock, and on a slab. Only the slab is accepted.

**Acceptance Scenarios**:

1. **Given** bare rock, **When** the player lays a concrete slab, **Then** it is accepted and costs supplies.
2. **Given** sand, **When** the player tries to lay a slab or place a structure, **Then** it is rejected with visible feedback.
3. **Given** a slab area, **When** the player places a structure or turret, **Then** the placement is accepted only if the structure's footprint is entirely covered by slabs.
4. **Given** a structure under construction, **When** the player hovers a position, **Then** valid and invalid positions are visibly distinguished.

---

### User Story 3 - Survive sandwyrms (Priority: P1)

Sandwyrms roam the open sand, are drawn to vibration from moving units and harvesting, and devour anything on sand. Units on rock are safe, and a lifter can pick up a vehicle to save it.

**Why this priority**: Sandwyrms are the signature hazard and drive harvesting decisions.

**Independent Test**: Park a harvester on sand near a sandwyrm and watch it get devoured. Repeat on rock, where the harvester survives. Repeat with a lifter, which carries the harvester away.

**Acceptance Scenarios**:

1. **Given** a unit on sand within a sandwyrm's range, **When** the sandwyrm reaches it, **Then** the unit is destroyed.
2. **Given** a unit on rock, **When** a sandwyrm is adjacent, **Then** the unit is not harmed.
3. **Given** a harvester in danger, **When** the player orders a lifter to pick it up, **Then** the lifter carries it to a chosen safe location.
4. **Given** a sandwyrm approaching, **When** it nears the player's units, **Then** the player gets a visible and audible warning in time to react.

---

### User Story 4 - Choose between two distinct factions (Priority: P2)

The player picks the Meridian Combine or the Tessarine Clans before the battle. Each house has its own buildings, troops, and play style.

**Why this priority**: House choice gives replay value and is the foundation for later expansion to four houses.

**Independent Test**: Complete the level with each house. Each offers different build options and units.

**Acceptance Scenarios**:

1. **Given** the house screen, **When** the player views each house, **Then** they see its description, play style summary, and unique units and structures.
2. **Given** the player chose a house, **When** the battle starts, **Then** only that house's buildings and units are buildable.
3. **Given** either house, **When** the level is played, **Then** it is winnable.

---

### User Story 5 - Story briefing and debrief (Priority: P2)

Before the battle, the player reads a briefing that introduces their character and the situation. After the battle, a debrief advances the story depending on the outcome.

**Why this priority**: The campaign story is a core goal, but the battle must work first.

**Independent Test**: Start a campaign, read the briefing, win, and read a debrief that sets up the next chapter. Lose, and read a retry prompt.

**Acceptance Scenarios**:

1. **Given** a house was chosen, **When** the player continues, **Then** the briefing shows original story text from that house's point of view.
2. **Given** a victory, **When** the debrief shows, **Then** it advances the character's story and marks the level complete.
3. **Given** a defeat, **When** the debrief shows, **Then** the player may retry.

---

### User Story 6 - Command units with standard RTS controls (Priority: P1)

The player selects units by click or box, issues move and attack orders, uses a build sidebar, and navigates a minimap and camera.

**Why this priority**: The game is not usable without them.

**Independent Test**: Box-select several units, order them to move, then attack an enemy.

**Acceptance Scenarios**:

1. **Given** units on screen, **When** the player drags a box, **Then** all of the player's units inside are selected.
2. **Given** selected units, **When** the player right-clicks ground or an enemy, **Then** they move or attack.
3. **Given** the minimap, **When** the player clicks it, **Then** the camera jumps there.
4. **Given** the camera, **When** the player pans, zooms, or rotates, **Then** it moves smoothly and stays within the map.

---

### User Story 7 - Fight an enemy house controlled by the computer (Priority: P2)

An enemy house builds a base, harvests glint, and sends attack groups at the player at increasing strength.

**Why this priority**: It provides the opposition for the level.

**Independent Test**: Leave the player idle and observe the enemy build and attack within a set time.

**Acceptance Scenarios**:

1. **Given** the battle starts, **When** time passes, **Then** the enemy builds structures and units.
2. **Given** the enemy has enough units, **When** an attack wave is ready, **Then** it moves against the player's base.
3. **Given** the enemy's units are on sand, **When** a sandwyrm reaches them, **Then** they can be devoured too.

---

### User Story 8 - Weather the glass storms (Priority: P2)

A storm front crosses the map on a visible warning timer and damages units in the open. Units next to structures or on rocky terrain are sheltered.

**Why this priority**: It adds timing pressure alongside sandworms.

**Independent Test**: Start a storm in a test scenario, then compare damage to an exposed unit, a unit beside a structure, and a unit on rock.

**Acceptance Scenarios**:

1. **Given** a storm is scheduled, **When** the warning timer runs, **Then** the player sees a countdown and the front's approach direction.
2. **Given** the front crosses a unit in the open, **When** it passes, **Then** the unit takes damage.
3. **Given** a unit beside a structure or on rock, **When** the front passes, **Then** it takes no damage.

---

### User Story 9 - See only what you have explored (Priority: P2)

Unexplored areas are hidden, and explored areas outside unit vision are dimmed (fog of war).

**Why this priority**: It adds scouting and tension and is part of the standard RTS feel.

**Independent Test**: Start a battle: only the area near the base is visible. Send a scout out and the area stays revealed but dimmed after it leaves.

**Acceptance Scenarios**:

1. **Given** a new battle, **When** it starts, **Then** only tiles near the player's units and structures are visible.
2. **Given** a unit that explored a region and left, **When** the player looks there, **Then** terrain is shown dimmed and enemy units there are not shown.
3. **Given** a sandwyrm outside the sight of every unit and structure the player owns, **When** the player's view is built, **Then** the wyrm is absent from it, and it appears only while inside that sight.
4. **Given** the player's units, **When** their sight ranges are compared, **Then** a flier sees further, in whole tiles, than any other unit the player can build.
5. **Given** an enemy unit the player cannot see, **When** it is destroyed or devoured, **Then** the player is not told; and **Given** a sandwyrm that threatens a player's asset while outside that player's sight, **When** the warning is raised, **Then** the player is told which asset is threatened but not where the sandwyrm is, until it is inside that sight.

---

### Edge Cases

- A harvester is devoured while loaded: the carried glint is lost.
- The only refinery is destroyed: harvesters wait, and the player is told why supplies stop.
- A structure that supports others, such as the power source, is destroyed: dependent production slows or stops with clear feedback.
- A slab is destroyed under a structure: the structure is not removed automatically.
- Supplies fall below the cost of a queued item: production pauses and resumes when affordable.
- Two sandwyrms target the same unit: the unit is devoured once.
- A lifter is destroyed while carrying a unit: the unit is lost.
- The player tries to place a structure where units are standing: placement is blocked or units move aside.
- All glint in a field is exhausted: harvesters seek another field, or report none left.
- The player closes or reloads the page mid-battle: the battle restarts from the briefing, and campaign progress is kept.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The game MUST offer a flow of title screen, house selection, briefing, battle, and debrief.
- **FR-002**: The game MUST offer exactly two playable houses with different structures, units, and play styles, and MUST allow more to be added through data alone.
- **FR-003**: The battle MUST start with the player owning a construction yard on rock, with starting supplies.
- **FR-004**: The player MUST be able to construct structures, including at least: power, refinery, barracks, vehicle factory, and a defensive turret, plus a house-specific structure per house.
- **FR-005**: Structures and turrets MUST be placeable only where the entire footprint is on concrete slabs, and slabs MUST be placeable only on rock (and, pending an owner decision, only on a tile the player can currently see, #588).
- **FR-006**: The game MUST show valid and invalid placement while the player positions a structure or slab.
- **FR-007**: Harvesters MUST mine glint on sand, carry it to a refinery, and unload it, converting it to supplies.
- **FR-008**: Glint fields MUST deplete as they are mined.
- **FR-009**: Supplies MUST be spent on structures, slabs, and unit training, and the player MUST see their supplies at all times.
- **FR-010**: Training and construction MUST take time and MUST pause when the player cannot afford them.
- **FR-011**: Sandwyrms MUST roam open sand, be attracted by vibration from units and harvesting, and destroy units on sand.
- **FR-012**: Units on rock or concrete MUST be safe from sandwyrms.
- **FR-013**: Sandwyrms MUST give the player advance warning of an approach.
- **FR-014**: Lifters MUST be able to pick up a ground vehicle and set it down at a chosen location.
- **FR-015**: The player MUST be able to select units by click and by box, and issue move, attack, attack-move, stop and hold-position orders. Units path around obstacles and each other.
- **FR-016**: The game MUST provide a build sidebar, a supplies display, a minimap, and camera pan and zoom.
- **FR-017**: An enemy house controlled by the computer MUST build a base, harvest glint, train units, and launch attacks on the player.
- **FR-018**: The battle MUST end in victory when all enemy structures are destroyed, and in defeat when all player structures are destroyed.
- **FR-019**: The game MUST show original story text in a briefing before and a debrief after the battle, reflecting the chosen house and the outcome.
- **FR-020**: The game MUST remember which levels the player has completed between sessions.
- **FR-021**: All houses, units, structures, levels, and story text MUST be defined in data files separate from game logic.
- **FR-022**: Until real models exist, the game MUST display every unit, structure, and terrain feature with generated placeholder 3D shapes that are distinguishable by type and by owner.
- **FR-023**: The game MUST use no copyrighted names, text, art, or audio from existing works.
- **FR-025**: The game MUST support attack-move, stop and hold-position orders in addition to move and attack.
- **FR-026**: Structures MUST require power, and production MUST slow when power is low.
- **FR-027**: The game MUST include glass storms with a visible warning timer that damage units in the open and spare units beside structures or on rock.
- **FR-028**: The game MUST hide unexplored areas and dim explored areas outside unit vision.
- **FR-029**: The game MUST include unit types: rifle infantry, scout buggy, medium tank and artillery vehicle, with rock-paper-scissors strengths defined in data, for the Meridian Combine; the Tessarine Clans have their own distinct roster.
- **FR-030**: Rendering MUST keep 60 frames per second with 300 units on screen on a mid-range laptop.
- **FR-024**: The game MUST produce the same battle outcome for the same random seed and the same sequence of player commands.
- **FR-031**: Events sent to a player MUST be limited to those about the player's own assets or about something the player can currently see (the rule per event type is in `contracts/sim-api.md`), and a slab laid by another player on a tile the player cannot see MUST reach the player only through the snapshot slab layer once the tile is seen, and a sandwyrm warning MUST NOT carry the sandwyrm's position while it is outside the player's sight.

### Key Entities

- **House**: A playable or enemy faction with a name, description, play style, and list of available structures and units.
- **Structure**: A building with a footprint, cost, build time, power use, health, and function (production, refining, defense, and so on).
- **Unit**: A mobile entity such as a harvester, infantry, vehicle, or lifter, with cost, speed, health, weapon, and movement rules.
- **Storm**: A timed front with a path, warning period, and damage rule.
- **Terrain Tile**: Sand, rock, or glint-bearing sand, with a flag for a concrete slab.
- **Glint Field**: An amount of glint on sand that depletes when mined.
- **Sandwyrm**: A hazard with roaming, attraction, and devouring behavior.
- **Level**: A map, starting setup, enemy configuration, win and lose conditions, and story beats.
- **Story Beat**: A briefing or debrief text block tied to a level, a house, and an outcome.
- **Campaign Progress**: The levels completed and houses played.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new player can go from the title screen to issuing their first command in under 2 minutes.
- **SC-002**: A complete level can be finished in 20 to 40 minutes of play.
- **SC-003**: In a test with each house, a player of average RTS skill can win the level at least once in 3 attempts.
- **SC-004**: The two houses differ visibly: at least 3 structures or units unique to each house, and each house's play style is described accurately by testers.
- **SC-005**: In at least 90% of cases, a sandwyrm approach is noticed by the player before they lose a unit, in playtests.
- **SC-006**: The game stays smooth (at least 60 frames per second) on a mid-range laptop with 300 units on screen.
- **SC-007**: A new level or house can be added by editing data files only, with no changes to game logic, demonstrated by adding a test level.
- **SC-008**: Replaying a recorded battle with the same seed gives an identical outcome in 100% of runs.

## Assumptions

- Single-player only, played in a desktop web browser with mouse and keyboard. Mobile, touch, and multiplayer are out of scope.
- One enemy house, one difficulty level.
- No multiplayer, accounts, backend, map editor, air or naval combat beyond the lifter, or mid-battle saves.
- Placeholder art and sound are generated, and real Blender-made models and audio come later.
- Story text is original and short for this slice, with the player character introduced at the start of their rise.
- Saving covers campaign progress only, not mid-battle saves.
- The game is released only after a legal check of names and assets.
