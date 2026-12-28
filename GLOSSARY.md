# LeaffishPool

A 3D billiards simulation domain covering table physics, cue handling, sighting cameras, and single-player or local match progression modeled on Virtual Pool 4 standards.

## Language

### Table & Pocket Physics

**Pocket Acceptance**:
The physical behavior governing whether an object ball drops into a pocket based on slate shelf geometry, entry angle, jaw bounce, and speed.
_Avoid_: Pocket hitbox, drop trigger

**Lip Hang**:
A state where a ball comes to rest poised on the edge of the slate shelf overhanging the pocket opening without dropping.
_Avoid_: Pocket edge stall, frozen pocket ball

**Spit-Out**:
A high-velocity rejection where a ball enters the pocket jaws, rebounds off the back liner or opposing jaw, and exits back onto the playing bed.
_Avoid_: Pocket bounce-out bug, jaw rejection glitch

**Table Condition**:
The physical playing characteristics of a table surface and pockets, including cloth speed, cushion liveliness, and pocket tightness.
_Avoid_: Difficulty physics, table presets

**Double-Hit**:
A foul occurring when the cue tip makes a second contact with the cue ball during the same stroke, typically when cue ball and object ball are nearly frozen.
_Avoid_: Push foul, sticky strike

**Frozen Ball**:
A state in Chinese 8-Ball or American 9-Ball where the cue ball rests directly against an object ball (`gap <= 0.5 mm`), permitting a legal stroke into or away from that ball without triggering a Double-Hit foul.
_Avoid_: Glued ball, zero-gap ball

**Touching Ball**:
A Snooker-specific state where the cue ball rests against an object ball (`gap <= 0.5 mm`); if that ball is on, the player must play away without moving it and is automatically credited with legal first contact.
_Avoid_: Snooker frozen ball, contact ball

**Bank Shortening**:
The speed-dependent narrowing of a ball's rebound angle off a cushion as higher impact force compresses the rubber nose deeper.
_Avoid_: Fast rail bounce, cushion angle bug

**Cloth Nap**:
The directional fiber grain of traditional woolen billiard cloth running from the baulk end toward the top cushion, altering rolling resistance and gently drifting slow-moving balls along the grain.
_Avoid_: Directional friction hack, table tilt drift

### Controls, Equipment & Sighting

**Realism Preset**:
A bundled configuration profile (Club, Pro Sim, VP4 Hardcore) governing optional execution-error mechanics and aiming aid limits.
_Avoid_: Difficulty level, assist preset

**Stroke Straightness**:
The lateral accuracy of the player's push-pull stroke path; off-axis lateral movement during the forward delivery introduces directional error in higher Realism Presets.
_Avoid_: Aim wobble, mouse jitter penalty

**Cue Kit**:
The player's selectable set of specialized cue slots — Play Cue, Break Cue, and Jump Cue — carried into a match.
_Avoid_: Weapon loadout, cue skins

**Cue Model**:
A specific playable cue design equipped into a compatible Cue Kit slot, pairing a crafted physical appearance with authentic shaft, tip, and deflection characteristics.
_Avoid_: Cue skin, cosmetic stick

**Chalk Wear**:
The gradual depletion of tip friction across off-center strikes, raising miscue probability until the player re-chalks the cue tip.
_Avoid_: Tip durability, chalk stamina

**Target-Ball Sighting**:
A temporary inspection viewpoint positioned behind an object ball looking down the potting line toward the target pocket to judge cut angle and clearance.
_Avoid_: Object cam, pocket preview

**Shot Replay**:
Deterministic playback of the most recently completed shot from selectable camera angles and playback speeds.
_Avoid_: Killcam, instant video

**Trajectory Parity**:
Exact physical agreement between the pre-shot aiming preview path and the live shot outcome for an identical strike.
_Avoid_: Preview accuracy, ghost-ball sync

**Follow-Through**:
The continuous forward travel, tip-contact dwell, and smooth withdrawal of the cue stick after striking the cue ball.
_Avoid_: Hit animation, post-shot stick hide

### Play Loops & Progression

**Practice Sandbox**:
A freeform training mode allowing manual placement of any ball, saved table layouts, and instant Undo/Retry of the previous shot.
_Avoid_: Training room, free play

**Drills**:
Curated practice scenarios with fixed starting layouts and repeatable objectives (such as stun, draw position, thin cuts, and snooker escapes).
_Avoid_: Challenges, tutorial levels

**Race Match**:
A multi-frame match won by the first player to reach a target frame count (such as Race to 3, 5, or 7).
_Avoid_: Series, best-of tournament

**Career Ladder**:
A progressive tour of named AI opponents with distinct playing styles and tournament brackets that unlock Cue Kit equipment and table themes.
_Avoid_: Story mode, campaign

**Shot Clock**:
An optional per-shot countdown timer enforcing tournament pace with time-extension allowances.
_Avoid_: Turn timer, rush mode

**Break & Run**:
Clearing an entire rack from the opening break shot in a single unbroken inning without relinquishing the table.
_Avoid_: Perfect game, one-visit sweep

### Venues & Atmosphere

**Venue**:
A complete billiard hall environment pairing room architecture, overhead lighting, scenic backdrop, and ambient acoustics, while allowing independent cloth color selection.
_Avoid_: Skybox, room skin, background theme

**Cloth Burnish**:
Visible chalk smudges, skid streaks, and friction marks accumulated on the playing cloth over the course of a match.
_Avoid_: Table decals, dirty felt overlay

**Room Presence**:
The subtle continuous visual motion and spatial acoustic life of a Venue during and between shots, including drifting dust motes under table lamps, scenic micro-motion, and stereo room tone.
_Avoid_: Background animation, ambient noise loop
