# The Bore: visual style mockups

These are first-person mockups for a block breaker that grows into a mining tycoon. All 5 styles render the same 3D scene from `scene.js` with three.js.

- Styles: `toon` (cel-shaded), `voxel`, `low` (low-poly faceted), `neon` (wireframe and bloom), `ps1` (pixelated retro)
- Views: `bore` (inside the tunnel) and `base` (base camp)

To render:

    npm install
    python3 -m http.server 8765 &
    DSF=2 node shoot.js toon voxel:base neon ...

Biomes: add a third part, e.g. `voxel:bore:magma` or `low:bore:crystal`. Late-game overview: `ps1:auto`.

You can also open `index.html?style=voxel&view=bore` in a browser.

`renders/` holds the final images. `canvas/` holds the generator for the design-canvas boards and the game design board.
