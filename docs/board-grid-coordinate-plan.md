# Board coordinate diagram before SVG changes

This plan is compared with the supplied reference: six radial three-cell
corridors lead from six outer house regions to a compact center. The 60-cell
route occupies two adjacent columns in each five-cell-long sector; each sector
is a 2 x 5 block. The colored home lane is the third, inward-facing column and
continues six cells toward the hub. Route tiles are not duplicated to make the
corridor look wider.

## Local sector grid

`u` runs along one side of the board. `v=0` and `v=1` are the two adjacent
main-track columns. `v=2` is the inward-facing home lane. The ten route cells
snake through the 2 x 5 block; every pair of consecutive positions is edge
adjacent inside the sector.

```text
                         HOUSE SIDE
                    u=0   u=1   u=2   u=3   u=4
                  +-----+-----+-----+-----+-----+
  main track v=0  | q0  | q3  | q4  | q7  | q8  |
                  +-----+-----+-----+-----+-----+
  main track v=1  | q1  | q2  | q5  | q6  | q9  |---- gateway
                  +-----+-----+-----+-----+-----+       |
  home lane v=2   |     |     |     |     | H0  |       H1
                  +-----+-----+-----+-----+-----+       |
  inward          |     |     |     |     | H2  |       H3
                  +-----+-----+-----+-----+-----+       |
                  |     |     |     |     | H4  |       H5 / finish
                  +-----+-----+-----+-----+-----+       |
                            CENTRAL HUB  <---------------+
```

Per-sector route coordinate list, relative to the sector origin:

```text
q+0=(u0,v0)  q+1=(u0,v1)  q+2=(u1,v1)  q+3=(u1,v0)
q+4=(u2,v0)  q+5=(u2,v1)  q+6=(u3,v1)  q+7=(u3,v0)
q+8=(u4,v0)  q+9=(u4,v1)
H0=(u4,v2)   H1=(u4,v3)   H2=(u4,v4)   H3=(u4,v5)
H4=(u4,v6)   H5=(u4,v7)
```

The diagram's sector blocks are rotated by 60 degrees around the hub. To be
valid, the SVG transforms must place each sector's `q+9` next to the next
sector's `q+0`, and the `q+9` gateway next to `H0`. That is a coordinate
acceptance check, not an assumption. The sector layout must be adjusted if
either distance is not exactly one cell before it is wired into token display.

## Six-sector route and authoritative markers

```text
                     Sector 0: q00..q09
           Sector 5                         Sector 1
        q50..q59                             q10..q19
     Sector 4             [ H5 / HUB ]           Sector 2
  q40..q49                                      q20..q29
                     Sector 3: q30..q39
```

`q00..q59` are the 60 unique main-track cells. House starts remain at
`0,10,20,30,40,50`; gateways remain at `59,9,19,29,39,49`. Safe cells remain
the rules-authoritative set `0,5,10,15,20,25,30,35,40,45,50,55`; the six
non-start safe cells get star glyphs as in the reference, while safe starts
retain their start/gateway marker. Every house lane has five intermediate
cells `H0..H4` and one finish `H5`.

This is the geometry to implement only after route and gateway adjacency are
checked numerically. It replaces the previous one-cell perimeter line plus
decorative parallel rows with actual two-column grid route cells and a separate
inward lane column. It keeps the logical route indices and backend movement
contracts unchanged.
