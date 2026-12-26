# Assets pipeline: Blender to GLB

Sources live in `assets/src/`. Exported models are served from `public/models/`. The renderer, the GLB loader and the `public/` folder are planned and do not exist yet. This document describes the intended pipeline. Once the loader lands, a missing GLB for an id will fall back to a procedural placeholder, so assets can be added one at a time.

Values marked "proposed" are starting points chosen by the author, not spec requirements. Confirm or change them when `src/render/models.ts` lands.

## Folder layout

```
assets/
  src/<id>.blend          Blender source, one file per unit or structure
  README.md               this file
public/models/            planned
  units/<id>.glb          exported unit models
  structures/<id>.glb     exported structure models
```

## Naming convention

Proposed: the GLB file name is the definition id from the data files, in lowercase kebab-case. For example `public/models/units/medium-tank.glb` would replace the placeholder for the unit with id `medium-tank`. Structures use the same rule under `structures/`. Faction variants are not separate files; the game applies the faction colour.

## Blender export settings

Export with File, Export, glTF 2.0 (`.glb`):

- Format: glTF Binary (`.glb`).
- Axes: `+Y Up` enabled. Proposed: model facing `-Y` in Blender (front view) so the unit faces forward in game.
- Scale: proposed 1 Blender unit equals 1 game tile. Apply all transforms (Ctrl+A, All Transforms) with scale 1.0, origin at the base centre.
- Modifiers: enable Apply Modifiers.
- Textures: embedded in the GLB. Proposed: a single material with one small texture (512 px or less) where possible.
- Exclude cameras and lights. Include only the mesh.
- Animation: infantry use baked vertex animation (constitution Principle VII). Do not export armatures or skeletal rigs for per-unit use.

## Polygon budget

The game must hold 60 fps with 300 units on screen on a mid-range laptop (FR-030). Proposed budget: about 1,500 triangles per unit and 5,000 per structure, with one material each so instancing works. Check counts in Blender statistics or MeshLab before export, and decimate if over budget.

## Fallback rule

Planned: a missing or unloadable GLB is never an error. The renderer falls back to the procedural placeholder for that id. The GLB loader (`src/render/models.ts`) and the placeholder meshes are not yet implemented.

## Licence note

Only original work or assets under a licence that permits redistribution may be committed. Do not import, trace or adapt models, textures or audio from existing games, films or books (constitution Principle I, FR-023). Record the author and licence of any third-party asset next to its source file.
