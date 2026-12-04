# Tiwaton Adventure design system

Tiwaton Adventure uses the layout discipline of ConnectAI and Lumina with hand-drawn expedition artwork for its learning world. Use warm paper for welcome, account and hub panels, cocoa for activity workspaces, clay for primary actions on light surfaces, and golden yellow for active states on dark surfaces. Use semantic colours for feedback. Preserve the full paint palette, artwork and puzzle clues where colour carries meaning.

- `styles.css` holds the palette, typography, focus, surface and spacing values. Bricolage Grotesque is the display face, with DM Sans for controls and reading.
- Use flat surfaces, two-dimensional line icons and visible keyboard focus. The studio keeps controls outside the drawing area and the shell reserves room for navigation and device safe areas.
- Prefer short sentence-case labels. Put optional explanations behind `InfoTip` and keep task instructions or errors visible when the user needs them to continue.
- Use `PaginatedItems` when a browsable list exceeds its useful visible size. It provides Previous and Next controls, announces the current page and keeps the page in range when data changes. Start from the first page when the filter or selected profile changes.
- The main text pairs meet WCAG AA for normal text. Cocoa on paper is 12.7:1, warm white on clay is 6.5:1, and warm white on the cocoa panel is 13.5:1.

## Illustrated entry

Welcome and account views share the canyon scene. On desktop the expedition crew frames an opaque paper panel. On narrow screens the artwork sits above the same panel, preserving the full width of the illustration and keeping the controls readable. The responsive image source is selected by the browser.

## Interior layout

Use tight spacing inside the app. Activity tiles use compact rows with the icon beside the title. Show the story list and roster before optional tools or secondary analytics. Open story composers and event templates on demand. Keep standard touch controls at least 44px high.

## Play screens

The game heading keeps Back, the activity name and progress in the same positions. Questions and word boards sit on paper surfaces. Answer feedback uses a label or an icon as well as colour. Round results report the score and any recorded rewards on a keyboard-accessible dialog. Returning from a quiz or planet keeps the list on the page the player was browsing.

## Expedition artwork

`assets/expedition.webp` was generated with built-in ImageGen and optimised to WebP for the hub.

> Use case: illustration-story. Create an original hand-painted children's graphic-novel key art for Tiwaton Adventure, a learning game, with no text, logo, or UI. Landscape 3:2 crop. Three joyful diverse young expedition friends on a rocky forest overlook discover a folded map: a Black British-Nigerian girl with two puff buns and rust-orange field jacket in the foreground pointing ahead; a kid with warm brown skin, a cream canvas cap and binoculars; a younger Black boy with a swirl of hair and a sage backpack carrying a sketchbook. A winding river leads to a distant ruined stone arch and rounded wooded hills. Energetic silhouettes, expressive happy faces, crisp ink lines and subtle printed gouache grain, sophisticated children's adventure book cover, bold and readable as a thumbnail. The three faces are clustered in the central third and will survive a mobile landscape crop. Palette deliberately limited to evergreen, muted sage, warm parchment and rusty golden ochre, with natural varied skin tones. Soft morning sunlight and atmospheric depth. No neon, concert, instruments, lettering, typography, watermark, borders, or empty placeholder space.

The welcome and account scene uses `assets/canyon-trail.webp` and `assets/canyon-trail-768.webp`. Built-in ImageGen used the hub artwork as a character reference.

> Use case: illustration-story. Create a NEW wide landscape illustration for the Tiwaton Adventure welcome and sign-in scene. The supplied illustration is a CHARACTER REFERENCE for the same three original children, their clothes, and the hand-drawn storytelling style. New scene: a red sandstone canyon at golden hour. A small plank footbridge crosses a winding trail toward a carved stone gateway with an understated compass symbol; dark acacia branches at the outer edges, cream sunlit sky and terracotta cliffs. Put the two-puff girl in the rust jacket at the far LEFT holding an open hand-drawn map, full upper body and face; put the canvas-cap kid with binoculars and the younger sage-backpack child with his sketchbook together at the far RIGHT, both faces visible. Each face should land in the outer 25% of the frame, vertically between 30–48%, with safe room from the side edges. The MIDDLE 40% is quiet distant landscape and trail, reserved for a real HTML title or an opaque cream form to be placed over it. No object, character, sign, lettering or focal point in that center region. Wide panoramic scene, approximately 16:9, with art continuing to all four edges. Clear hand-inked contours, flat 2D children's graphic-novel gouache with a subtle paper grain, inviting and adventurous. Restrained warm palette of terracotta, ochre, parchment and deep cocoa with subtle sage accents only. No blue or violet, no purple, no stage, no imitation of another game's assets, no logos, words, UI, borders or watermark.
