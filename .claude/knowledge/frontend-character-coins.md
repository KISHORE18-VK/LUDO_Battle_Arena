# Frontend Character Coins (2026-12-27)

Visual-only upgrade: each board token now renders a character miniature chosen
by existing `(houseId, token.index)`. No backend, token ID, movement, capture,
house, geometry, API, schema or multiplayer contract changed.

## Layout
- Registry: `frontend/src/animations/coins/characterRegistry.ts`
  - `CHARACTER_ROLES = ["fighter","wise","ruler","healer"]`; token index
    0..3 maps to that fixed order (`roleForTokenIndex`).
  - `HOUSE_CHARACTERS[houseId][role]` gives `id`, `houseId`, `houseIndex`,
    `houseName`, `houseColourName`, `houseColourHex`, `role`, `roleLabel`,
    `tokenIndex`, `gender`, `genderBasis`, `species`, `speciesId`,
    `assetPath` (`/assets/characters/<lowercase house id>/<role>.webp`),
    `displayName`, `equipment`, `animation` hints (idle/move/selected).
  - Resolvers: `characterForToken`, `characterForHouseIndex`,
    `characterForRole`, `characterForTokenView`, `characterAssetUrl`,
    `houseIdForIndex`. Derived from `HOUSES`/`HOUSE_BY_ID` in `game/board.ts`.
  - Gender/species: Valkyrie = female human-like Valkyries (name identity);
    Northwolf = male wolf-kin (brief); Drakonis = male blue Dragonborn;
    Eldergrove = female dryads; Arcanum = female High Elves; Ironclad = male
    dwarves. The latter four are `theme-default-pending-confirmation`.
- Component: `frontend/src/animations/coins/HouseCharacterCoin.tsx` (+ CSS)
  - Keeps the old token `<g>` contract: `data-testid="token"`,
    `data-token-id/team-id/token-index/token-state/cell`, `token--*` classes,
    ARIA label, halo, keyboard/click activation, unchanged `translate(x y)`
    from the Board.
  - New: `character-coin`, `character-coin--<role>`, `data-character-*`,
    `data-animation-*`, inner `.character-coin__actor--<role>` hook for future
    animations. Art `<image>` box 28x28 at (-14, -14.5) board units, halo /
    finished ring r=13.4, pedestal + small badge at (9.6, 9.6) r=4.9 -> stays
    inside one 29.5-unit cell.
  - `token__label` moved into the badge; still shows token number or `★`.
- Board integration: `frontend/src/features/game/board/Board.tsx` token loop
  only. `PlacedToken` now carries `houseIndex`; each placed token renders
  `<HouseCharacterCoin ... />`. No asset path in Board.
- Assets: `frontend/public/assets/characters/{valkyrie,drakonis,northwolf,eldergrove,arcanum,ironclad}/{fighter,wise,ruler,healer}.webp`
  - 24 unique 768x768 transparent lossy WebP (48-102 KB each, VP8X+ALPH+VP8).
- Art pipeline: `frontend/scripts/character-art/` (`core.py`, `weapons.py`,
  `items.py`, `house_*.py`, `houses.py`, `generate.py`, README). Original SVG
  illustrations -> headless Chrome 1024px PNG -> Pillow 768px WebP.
  - AI image generation failed (`Invalid credential`) and no 3D renderer was
    available, so assets are vector-shaded 2.5D illustrations, NOT true 3D
    renders. Replaceable file-for-file later; registry paths unchanged.

## Verification
- `frontend/src/tests/characterCoins.test.tsx`: 12 tests (registry 24 unique,
  gender/species/equipment, index mapping, disk asset validation WebP
  768x768 alpha unique, Board integration for all six houses, cell footprint,
  selected/movable/captured/finished hooks, no hardcoded paths in Board).
- `tsc` + `vite build` pass; build copies 24 WebP to `dist/assets/characters/`.
- Full frontend suite: 217 passed / 37 failed (baseline was 205 passed / 37
  pre-existing unrelated geometry/fixture failures; 10 failed files both).
- Preview screenshot verified base slots for all six houses plus a match state
  with stacked movable/selected tokens, home-lane token and finished star.

## Pending product confirmation
- Genders for DRAKONIS, ELDERGROVE, ARCANUM, IRONCLAD are documented defaults.
- Future animation pass can consume `data-animation-*` hints and
  `.character-coin__actor--<role>` without touching identity or registry.
