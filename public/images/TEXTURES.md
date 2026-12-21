# Earth textures — source and attribution

Used by the Findle Living Earth avatar (`app/components/voice/LivingEarthAvatar.tsx`),
loaded lazily only when the flagged voice experience mounts.

| File | Content | Source |
|---|---|---|
| `earth-day.jpg` | Blue Marble with Shaded Relief & Bathymetry (1024 × 512, equirectangular) | NASA Earth Observatory, via NASA GIBS WMS (`BlueMarble_ShadedRelief_Bathymetry` layer), downloaded 2026-11-12 |
| `earth-night.jpg` | Earth at Night / VIIRS CityLights 2012 (1024 × 512, equirectangular) | NASA Earth Observatory, via NASA GIBS WMS (`VIIRS_CityLights_2012` layer), downloaded 2026-11-12 |

Download URLs (NASA GIBS, `gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi`):
`SERVICE=WMS&REQUEST=GetMap&WIDTH=1024&HEIGHT=512&BBOX=-90,-180,90,180&CRS=EPSG:4326&VERSION=1.3.0&FORMAT=image/jpeg`
with `LAYERS=BlueMarble_ShadedRelief_Bathymetry` (day) and `LAYERS=VIIRS_CityLights_2012` (night).

Day-texture note (2026-11-12, Living Earth parity pass): the day texture was
originally Blue Marble Next Generation (`BlueMarble_NextGeneration`). A
side-by-side parity check against Sam's approved visual reference showed
BMNG renders materially darker and less blue through the reference's render
math (texture mean RGB ≈ 47/48/51 vs the reference product's ≈ 58/68/84),
making the globe read as night. The reference's imagery is the classic
Blue Marble family; the GIBS `BlueMarble_ShadedRelief_Bathymetry` layer is
that same NASA product family served first-party by NASA (mean RGB
≈ 52/62/77 at 1024 × 512), so the day texture now uses it. Still NASA-direct;
the reference HTML's embedded derivatives were not used.

## Terms

NASA imagery is not protected by copyright unless noted (NASA Media Usage
Guidelines). Conditions honoured here: NASA is acknowledged as the source,
no NASA endorsement is implied, and no NASA insignia or logo is used.

**Credit line (also shown in the assistant surface):**
"Earth imagery: NASA Earth Observatory."

Provenance detail: `~/workspace/findle-voice/LIVING-EARTH-STEP1.md` §2.
These files were downloaded directly from NASA — they are NOT the
downscaled derivatives embedded in the design-reference HTML.
