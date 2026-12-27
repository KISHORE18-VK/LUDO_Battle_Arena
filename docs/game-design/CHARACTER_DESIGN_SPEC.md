# Character-Based Coin System — Design Specification (Stage A)

Status: implemented (Stage A design + Stage B integration complete).
Scope: visual only. House IDs, house names, token IDs, rules, board geometry,
engine, API, database and multiplayer behaviour are unchanged.

Implementation map:
- Registry: `frontend/src/animations/coins/characterRegistry.ts`
- Coin component: `frontend/src/animations/coins/HouseCharacterCoin.tsx`
- Board wiring: `frontend/src/features/game/board/Board.tsx` (only the token
  rendering loop changed; geometry, markers and inputs are untouched)
- Assets: `frontend/public/assets/characters/<house>/<role>.webp` (24 files,
  768x768 transparent WebP)
- Art pipeline: `frontend/scripts/character-art/` (original layered SVG
  drawings rendered through headless Chrome + Pillow)
- Tests: `frontend/src/tests/characterCoins.test.tsx` (12 tests)

Source of truth inspected before design:

- `frontend/src/game/board.ts` — authoritative `HOUSES` catalogue, IDs, names,
  colour names, hex values, start cells, gateway cells, balanced house subsets.
- `backend/app/game_engine/six_house/board.py` — backend `HOUSES` catalogue and
  G-2 board baseline.
- `frontend/src/features/game/board/boardPalette.ts` — board artwork palette
  (`BOARD_HOUSE_COLOURS`).
- `frontend/src/types/index.ts` — `HouseId` union (`VALKYRIE`, `DRAKONIS`,
  `NORTHWOLF`, `ELDERGROVE`, `ARCANUM`, `IRONCLAD`) and `TokenView` contract.
- `docs/game-design/PHASE_3_PRODUCT_DECISION_REGISTER.md` — P-01 house
  pairing/IDs (`PRODUCT_DEFAULT_ADOPTED`).

No existing house descriptions, faction lore, species metadata, gender metadata
or character themes were present in the repository. The only established
identity data is the house name, colour, order and ID. The design below uses
those facts; theme-derived interpretations are documented explicitly.

## 1. Existing houses (unchanged)

| Index | House name | House ID | Colour | Logical hex (authoritative) | Board artwork hex | Start | Gateway |
|---|---|---|---|---|---|---|---|
| 0 | Valkyrie | `VALKYRIE` | Red | `#e63946` | `#f30e1f` | 0 | 74 |
| 1 | Drakonis | `DRAKONIS` | Blue | `#2f6fed` | `#0070fe` | 13 | 9 |
| 2 | Northwolf | `NORTHWOLF` | Green | `#2e9e5b` | `#04ae3f` | 26 | 22 |
| 3 | Eldergrove | `ELDERGROVE` | Yellow | `#e0b414` | `#fed506` | 39 | 35 |
| 4 | Arcanum | `ARCANUM` | Purple | `#8e44ad` | `#8f31c7` | 52 | 48 |
| 5 | Ironclad | `IRONCLAD` | Orange | `#ef7d1a` | `#fd7d03` | 65 | 61 |

House names, IDs, order, colour names and colour hex values are used exactly as
they exist. No house is added, renamed or recoloured.

Existing role/team/player configuration (also unchanged):

- Each house owns four tokens per match (`TokenView.index` 0..3), rendered on
  four base slots, the shared track, private home lane or the finish.
- Balanced active-house subsets: 2 → `[VALKYRIE, ELDERGROVE]`;
  3 → `[VALKYRIE, NORTHWOLF, ARCANUM]`;
  4 → `[VALKYRIE, DRAKONIS, ELDERGROVE, ARCANUM]`;
  5 → `[VALKYRIE, DRAKONIS, NORTHWOLF, ELDERGROVE, ARCANUM]`;
  6 → all houses.
- Players own teams, teams own a house (`house_index` / `house_id`); token IDs
  (`<team>:token:<index>`) are issued by the backend/engine and are never
  changed by this visual layer.

## 2. Gender, species and theme decisions

| House | Gender | Basis | Character species | House theme | Colour used |
|---|---|---|---|---|---|
| Valkyrie | Female | Name identity: Norse *valkyrja* = female choosers of the slain. Confirmed by name and task example. | Human-like Valkyries (Norse shieldmaidens) | Valhalla, ravens, runes, winged helms, crimson/gold Norse war gear | Red `#f30e1f` (logical `#e63946`) |
| Drakonis | Male | **Theme-derived default; name is gender-neutral.** "Drakon" = dragon; aggressive blue dragonflight/dragon-knight identity. Product confirmation requested (see §7). | Blue Dragonborn (draconic humanoid: horns, blue scales, tail, slit pupils) | Azure dragonflight, storm lightning, dragon fire, blue steel and gold | Blue `#0070fe` (logical `#2f6fed`) |
| Northwolf | Male | Masculine wolf faction, explicitly cited in the task brief; northern pack/warrior identity. | Wolf-kin (anthropomorphic wolf warriors: fur, muzzle, fangs, clawed hands, tail) | Northern winter pack, pine forests, bronze/iron armour, green war-paint | Green `#04ae3f` (logical `#2e9e5b`) |
| Eldergrove | Female | **Theme-derived default; name is gender-neutral.** Ancient living grove / dryad / life-giving nature guardian. Product confirmation requested (see §7). | Dryads (forest spirits: bark-textured skin accents, leafy hair, antler/branch crown, golden autumn foliage) | Sunlit ancient grove, golden autumn leaves, living wood, druidic nature magic | Yellow `#fed506` (logical `#e0b414`) |
| Arcanum | Female | **Theme-derived default; name is gender-neutral.** Arcane academy / sorceress / celestial mystery identity. Product confirmation requested (see §7). | High Elves (pointed ears, luminous arcane eyes, slender silhouettes) | Arcane academy, constellations, floating crystals, purple/violet robes and silver | Purple `#8f31c7` (logical `#8e44ad`) |
| Ironclad | Male | **Theme-derived default; name is gender-neutral.** "Ironclad" = iron-armoured, forge and heavy-plate warrior identity. Product confirmation requested (see §7). | Dwarves (forge-kin: stout broad build, braided beards, heavy gauntlets) | Forge-fire, iron plate, rune-smithing, bronze/orange metalwork | Orange `#fd7d03` (logical `#ef7d1a`) |

Result: three female houses (Valkyrie, Eldergrove, Arcanum) and three male
houses (Drakonis, Northwolf, Ironclad). Gender is consistent across all four
characters within a house. Species differ for every house, so houses are not
recoloured copies of the same human.

## 3. Four fixed roles (consistent across all six houses)

| Token index | Role key | Role label | Required equipment | Visual identity |
|---|---|---|---|---|
| 0 | `fighter` | Fighter | Sword, combat armour, optional shield | Brave, powerful, combat-ready stance |
| 1 | `wise` | Wise | Ancient book, optional magical/scholar accessories | Intelligent, thoughtful scholar/strategist, calm confident stance |
| 2 | `ruler` | Ruler | Crown + royal scepter/staff, royal clothing | Commanding royal posture; king for male houses, queen for female houses |
| 3 | `healer` | Healer | Healing potion + medicine container/vials/satchel | Supportive confident healing specialist in house-appropriate clothing |

Token index → role mapping is fixed for every house. Token IDs and indexes are
not modified; the registry maps `houseId` + token `index` → character metadata.

## 4. Character specifications (24 unique characters)

Role index order: 0 Fighter, 1 Wise, 2 Ruler, 3 Healer.

### Valkyrie — female human-like Valkyries — Red

| Role | Display name | Equipment | Appearance / clothing |
|---|---|---|---|
| Fighter | Sigrún Shieldmaiden | Rune-etched broadsword, round red/silver shield, winged helm | Crimson-and-silver Norse battle armour, fur mantle, braided blonde hair, confident battle stance |
| Wise | Runa Rune-Sage | Ancient rune tome, raven-feather quill, small rune stones | Deep red hooded scholar mantle over pale linen, braided hair, calm thoughtful pose |
| Ruler | Queen Astrid Stormqueen | Gold winged crown, royal scepter with raven gem | Royal crimson cloak with fur trim, silver breastplate, commanding upright posture |
| Healer | Eir of Valhalla | Glowing red-gold healing potion, medicine satchel with vials | White-and-crimson healer robes, feathered shoulder mantle, warm supportive expression |

### Drakonis — male blue Dragonborn — Blue

| Role | Display name | Equipment | Appearance / clothing |
|---|---|---|---|
| Fighter | Kaelix Flamebrand | Blue-flaming broadsword, dragon-scale round shield | Azure dragonborn with horns and tail, blue scale plate armour, aggressive warrior stance |
| Wise | Tharion Stormscale | Ancient dragon tome, crystal monocle/lens, scroll case | Blue dragonborn scholar robes with scale pauldrons, thoughtful pose |
| Ruler | Drakonar Azure King | Gold-and-blue crown, royal scepter with lightning crystal | Dragon king in royal blue mantle, gold-trimmed scale armour, commanding posture |
| Healer | Drakthar the Mender | Glowing cyan healing potion, medicine satchel with vials | Blue dragonborn healer in pale-blue/white robes with scale mantle, caring expression |

### Northwolf — male wolf-kin — Green

| Role | Display name | Equipment | Appearance / clothing |
|---|---|---|---|
| Fighter | Fenrik Ironfang | Broadsword, round shield with wolf crest | Grey/brown wolf-kin warrior, green-and-bronze armour, fur mantle, wartime stance |
| Wise | Kaldor Runemane | Ancient rune tome, bone talismans, herb pouch | Wolf-kin shaman in dark-green hooded robes, glowing green runes, calm scholar pose |
| Ruler | Grimmar Wolvenking | Antler-and-iron crown, wolf-head royal scepter | Wolf-kin king in green royal cloak with fur, bronze plate, commanding posture |
| Healer | Hakon Mossheart | Glowing green-gold healing potion, medicine satchel with vials and herbs | Wolf-kin healer in moss-green/cream robes, herb satchel, supportive expression |

### Eldergrove — female dryads — Yellow

| Role | Display name | Equipment | Appearance / clothing |
|---|---|---|---|
| Fighter | Sylva Thornblade | Golden leaf-shaped sword, living-bark shield | Dryad warrior with bark-and-leaf armour, golden autumn hair/foliage, green-gold accents, brave stance |
| Wise | Aurelia Mossbook | Ancient vine-wrapped tome, wooden wand/quill | Dryad scholar in leaf-layered yellow/green robes, calm thoughtful pose |
| Ruler | Queen Solana of the Grove | Crown of golden branches/antlers, royal scepter with sunseed orb | Dryad queen in golden leaf mantle and flowing yellow gown, radiant commanding posture |
| Healer | Marigold Dewsong | Glowing golden healing potion, gourd medicine flasks, leaf satchel | Dryad healer in cream-and-gold petal robes, kind supportive expression |

### Arcanum — female High Elves — Purple

| Role | Display name | Equipment | Appearance / clothing |
|---|---|---|---|
| Fighter | Vesper Spellblade | Amethyst crystal sword, arcane round shield | High elf spellblade in purple-and-silver armour, braided silver hair, poised battle stance |
| Wise | Lyra Starscribe | Floating ancient tome, glowing star quill | High elf scholar in violet robes with celestial motifs, circlet, calm confident pose |
| Ruler | Queen Nyx Arcana | Amethyst crystal crown, royal scepter with crystal orb | High elf queen in royal purple mantle with silver constellation embroidery, commanding posture |
| Healer | Elowen Aethermender | Glowing violet elixir, medicine satchel with crystal vials | High elf healer in lavender-and-white robes, silver circlet, warm supportive expression |

### Ironclad — male dwarves (forge-kin) — Orange

| Role | Display name | Equipment | Appearance / clothing |
|---|---|---|---|
| Fighter | Brakk Ironjaw | Forge-steel broadsword, orange tower shield | Stout dwarf with braided beard, orange-and-iron heavy plate armour, powerful battle stance |
| Wise | Thrain Runequill | Ancient metal-clasped tome, rune goggles | Dwarf runesmith in orange scholar apron/robes with iron shoulders, calm thoughtful pose |
| Ruler | King Morgrim Emberforge | Iron crown with ember gem, royal scepter with ember crystal | Dwarf king in orange royal cloak and forged plate, braided beard, commanding posture |
| Healer | Dorin Emberflask | Glowing orange healing potion, medicine satchel with vials | Dwarf field healer in orange-and-cream medical robes over forge-mail, supportive expression |

## 5. Visual art direction

- Premium stylized 3D fantasy tabletop board-game miniatures, matching a single
  high-end fantasy game collection.
- Full body, heroic slightly exaggerated proportions (larger head/hands/gear for
  readability at board scale), readable silhouettes, expressive faces, detailed
  but clean equipment.
- Consistent camera: front three-quarter view, eye-level, full figure centered.
- Consistent soft studio lighting with warm rim light, vivid saturated house
  colour accents, shared rendering finish and level of detail.
- Assets are isolated with transparent backgrounds, full character in frame,
  nothing cropped (weapons, crowns, books, potions and accessories included).
- No emojis, flat tokens, coloured discs, text, UI frames, logos, watermarks or
  unrelated styles.

Art pipeline note (honest delivery status): the target direction above is the
premium 3D fantasy tabletop miniature look. Image generation was unavailable in
the build environment (`Invalid credential` from the image tool) and no
offline 3D renderer was installed, so the 24 shipped assets are original
layered vector-shaded character illustrations (gradient shading, rim light,
drop shadows, transparent background) rather than true 3D renders. They are
unique, full-body and not placeholders, and each can be replaced file-for-file
with a true 3D render later because only the registry holds asset paths.

## 6. Asset layout and naming

Actual existing house identifiers are used (lowercase):

```
frontend/public/assets/characters/
  valkyrie/   fighter.webp wise.webp ruler.webp healer.webp
  drakonis/   fighter.webp wise.webp ruler.webp healer.webp
  northwolf/  fighter.webp wise.webp ruler.webp healer.webp
  eldergrove/ fighter.webp wise.webp ruler.webp healer.webp
  arcanum/    fighter.webp wise.webp ruler.webp healer.webp
  ironclad/   fighter.webp wise.webp ruler.webp healer.webp
```

All assets are transparent WebP, square canvas, same camera scale and margin,
optimized for web/mobile delivery.

## 7. Ambiguity register (product confirmation requested)

The repository contains no gender or faction-lore data beyond house names and
colours. The following names are gender-neutral, so their gender cannot be
confirmed from existing facts:

| House | Ambiguity | Documented theme-derived default adopted for prototype | Confirmation needed |
|---|---|---|---|
| Drakonis | "Drakon" (dragon) is gender-neutral; no faction lore exists | Male dragonborn (blue dragonflight) | Confirm male or specify otherwise |
| Eldergrove | "Elder" + "grove" are gender-neutral; no faction lore exists | Female dryads (living grove) | Confirm female or specify otherwise |
| Arcanum | "Arcanum" is gender-neutral; no faction lore exists | Female High Elves (arcane academy) | Confirm female or specify otherwise |
| Ironclad | "Ironclad" is gender-neutral; no faction lore exists | Male dwarves (iron forge-clan) | Confirm male or specify otherwise |

Valkyrie (female, by name) and Northwolf (male wolf faction, stated in brief)
are not ambiguous. The defaults above were chosen to keep a 3/3 gender balance
and distinct species per house; they are recorded in the character registry
(`genderBasis: "theme-default-pending-confirmation"`) so product can change
them without touching engine or board code.

## 8. Compatibility boundaries

Visual upgrade only. Not modified:

- Backend token IDs, match tokens, engine logic, dice, movement, captures,
  safe cells, home entry, turn scheduling, placements, WebSocket/realtime sync,
  API contracts and database schemas.
- Frontend token model, token IDs, legal-move selection, board geometry,
  house order/IDs/colours, active-house dimming and move-target markers.

The registry and `HouseCharacterCoin` only choose which character image is
drawn for an existing token, based on its existing house and token index.
Static character rendering is implemented now; the registry carries
`animation` metadata (idle/move hints per role) and the component carries role
classes so future idle/run/capture/homecoming animations can be added without
changing token identity or registry layout.

## 9. Implementation notes

- The token wrapper keeps `data-testid="token"`, `data-token-id`,
  `data-team-id`, `data-token-index`, `data-token-state`, `data-cell`, all
  `token--*` classes, the existing ARIA label format, the halo/selected hooks,
  keyboard activation and the exact stacked transform values. New
  `data-character-*` attributes expose the resolved character for tests/tools.
- Art box is 28x28 board units inside a 29.5-unit cell (halo radius 13.4,
  badge within the same footprint), so characters do not cover neighbouring
  cells.
- The token number (or `★` when finished) moved into a small house-coloured
  badge on the character pedestal; `.token__label` text still contains the
  number/star for existing tests.
- `HouseCharacterCoin` accepts an optional `character` override, but `Board`
  always resolves through the registry from `team.house_index` and
  `token.index`; no board component hardcodes an asset path.
- Art generation: `frontend/scripts/character-art/README.md`.
