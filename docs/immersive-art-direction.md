# REMY TRAVELS — Immersive Art Direction Brief
Version 1 · 24 December 2026

## Creative direction
Build a premium, cinematic travel identity rooted in Dahab and South Sinai. The work should feel like a considered travel journal: Egyptian heritage, Sinai mountain forms, Red Sea clarity, Bedouin warmth and contemporary hospitality. Never use generic pyramids as the dominant Sinai motif, tourist clip-art, neon gradients, or excessive gold.

## Brand palette
- Deep sea / petrol: #102F30
- Red Sea teal: #1B7778
- Sinai sand: #D6BD8D
- Aged brass: #B99A62
- Warm limestone: #EEE8DA
- Charcoal: #171714

## Spline — primary hero scene
Create an elegant, low-poly-but-premium 3D landscape inspired by the Sinai coastline near Dahab: layered ochre mountain silhouettes, a narrow turquoise sea plane, a warm sun disc, subtle atmospheric haze and a few soft moving reflections. No text, no logos, no people with inaccurate anatomy. Camera movement should be slow and restrained; pointer response should be subtle. Keep a clean open area on the left for white hero copy. Export as Spline Viewer and copy the public scene URL ending in scene.splinecode.

## Unicorn Studio — ambient texture scene
Create a restrained procedural atmosphere: fine sand-grain particles drifting slowly, warm sunlight passing over a deep petrol-to-teal field, faint water caustics and a very subtle gold dust glint. Avoid dense particles and bright flashes. It is a background texture, not a focal point. Publish and copy the Project Embed ID.

## Rive — interactive brand accent
Create a compact 1:1 vector animation: a minimal sun rising between two Sinai mountain lines, with one thin Red Sea wave stroke. Use only petrol, sand and aged brass. Include a calm idle state and a gentle one-shot response to hover/tap if a state machine is authored. Transparent background; no lettering. Export a public .riv file URL and note the state machine name if used.

## LottieFiles — micro-interaction set
Create lightweight, transparent vector animations that share the same line weight and palette:
1. A small route-line drawing itself between a mountain and a sea marker.
2. A subtle compass needle settling north.
3. A short booking-confirmation flourish (no confetti).
4. A minimal loading shimmer inspired by sunlight on water.
Prefer dotLottie export. Keep loops under 3 seconds and avoid perpetual motion where it distracts.

## Production rules
- Real REMY destination photography remains the primary source of truth; motion supports it rather than replacing it.
- Preserve the existing logo, typography hierarchy, booking paths, tour prices, content and SEO.
- Every external scene must have a static image/fallback state.
- Defer external runtimes until needed; do not load Spline, Unicorn, Rive or dotLottie when no matching asset URL is configured.
- Respect prefers-reduced-motion. On narrow screens, disable heavy 3D/ambient scenes and keep the static hero photography.
- Compress and review all exported assets before production use.
