# Assets pipeline: Blender to GLB

Sources live in `assets/`. Exported models are served from `public/models/`. Until a GLB exists for an id, the game draws a procedural placeholder, so assets can be added one at a time.

## Folder layout

```
assets/
  blender/<id>.blend      Blender source, one file per unit or structure
  README.md               this file
public/models/
  units/<id>.glb          exported unit models
  structures/<id>.glb     exported structure models
```

## Naming convention

The GLB file name is the definition id from the data files, in lowercase kebab-case: `public/models/units/medium-tank.glb` replaces the placeholder for the unit with id `medium-tank`. Structures use the same rule under `structures/`. Faction variants are not separate files; the game applies the faction colour.

## Blender export settings

Export with File, Export, glTF 2.0 (`.glb`):

- Format: glTF Binary (`.glb`).
- Axes: `+Y Up` enabled. Model facing `-Y` in Blender (front view) so the unit faces forward in game.
- Scale: 1 Blender unit equals 1 game tile. Apply all transforms (Ctrl+A, All Transforms) with scale 1.0, origin at the base centre.
- Modifiers: enable Apply Modifiers.
- Textures: embedded in the GLB. Use a single material with one small texture (512 px or less) where possible.
- Exclude cameras and lights. Include only the mesh and, for animated models, its animation.

## Polygon budget

The game must hold 60 fps with 300 units on screen on a mid-range laptop (FR-030). Budget about 1,500 triangles per unit and 5,000 per structure, with one material each so instancing works. Check counts in Blender statistics or MeshLab before export, and decimate if over budget.

## Fallback rule

A missing or unloadable GLB is never an error. The renderer falls back to the procedural placeholder for that id. The GLB loader (`src/render/models.ts`) is planned and not yet implemented.

## Licence note

Only original work or assets under a licence that permits redistribution may be committed. Do not import, trace or adapt models, textures or audio from existing games, films or books (constitution Principle I, FR-023). Record the author and licence of any third-party asset next to its source file.
