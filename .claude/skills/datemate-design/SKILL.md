---
name: datemate-design
description: DateMate's visual design rules for the Expo / React Native app. Use for any UI work in mobile/, including new screens, components, styling, colors, layout, icons, empty states and UI copy, or when asked to make something look better or less generic.
---

# DateMate design

A planning tool for one person, a partner, or circles (named groups of up to 10, like Life360 circles; a person can be in many). Each plan says who it's for. Copy follows the plan's audience (or `user.mode` where there is no plan): "date" and "you both" only for couples, neutral words ("plan", "outing", "everyone") for solo and circles, and totals say who they cover (`partyLabel()`). A circle's emoji is its own data, like a category's. It should feel calm, specific and useful, with the places and the schedule as the focus, not decoration. The whole app uses a frosted glass (glassmorphism) look, at the user's request.

## Source of truth

- Tokens: `mobile/src/constants/theme.ts` (`Colors`, `Spacing`, `Radius`).
- Shared components: `mobile/src/components/ui.tsx`. Reuse or extend these before writing new styles.
- Get colors from `useTheme()`. Don't put hex values in screens. If a color is missing, add a token with light and dark values.
- Map styles can't use the hook. Place pins are fixed-color images (`assets/pins`) with an icon per place type (`lib/category-icons.ts`), never hearts. Explore and spot cards follow the user's mockup. Show pictures with `components/place-photo.tsx` (falls back to the type's icon and keeps the Wikimedia credit visible). No ratings exist.

## Glass

Every panel is frosted glass: a blurred, see-through fill with a light rim over a colorful background. The recipe lives in `mobile/src/components/glass.tsx`. Change how glass looks there, not in screens.

**A new panel** needs these. `Card` and `SectionCard` already do all of it, so use them when they fit.

```tsx
<View style={{ overflow: 'hidden', borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge }}>
  <GlassFill />            {/* first child, and no backgroundColor on the panel */}
  <GlassNest>{children}</GlassNest>   {/* only if the content has panels of its own */}
</View>
```

- `<GlassFill live />` is for panels floating over scrolling content or the map: the bottom bar, Explore's panels and the place preview.
- `color` tints the glass with a solid theme color, such as `c.backgroundSelected` for a selected card. A border that means something (`primary` selected, `danger` warning) replaces `glassEdge`.
- Controls (inputs, chips, secondary buttons) need no `GlassFill`: `c.backgroundElement` is already see-through.
- Use `c.surfaceSolid` for anything that must stay readable over a photo, such as save hearts.
- Never use `BlurView` or `expo-blur` outside `glass.tsx`, and never hardcode see-through colors. Don't use `expo-glass-effect` (iOS 26 only).
- Don't blur twice: `GlassNest` gives inner panels the tint only.
- Don't stack see-through layers to build a shape. They darken where they overlap and show each other's edges.
- Only color behind glass makes it look like glass, so a new screen uses `Screen` (or `GlassBackdrop`).
- Android blurs only what's inside a blur target, from Android 12. `GlassBackdrop` marks a screen's still background. For `live` panels, wrap what moves behind them in `GlassLiveBackdrop` (as Explore does with its map). Without a target, and on older phones, panels get a more solid tint with no blur. Keep those fallbacks. The bottom bar has no target yet, and Explore's map blur still has to be confirmed on a real device.
- A map under a blur needs `androidView="texture"`.
- Text must still reach 4.5:1 over the tint with the strongest background shape behind it. Recheck after changing the tint, the background or a theme.

## App background

- Signed-in screens sit on `components/app-background.tsx`: color waves, small hearts and sparkles, from the user's mockup. `Screen` already draws it, so build new screens with `Screen`.
- A screen that can't use `Screen` uses `<GlassBackdrop color={c.background} art={<AppBackground />}>` as its root. Don't put a solid full-screen fill over it.
- It takes every color from the active theme (`backgroundSelected` and soft `primary`), so it follows the theme picker. Never add fixed colors or per-screen background art. Change the shared component instead.
- It's decoration only: no touches, hidden from screen readers. Put text and controls on cards or directly on it, using theme text colors.
- Exceptions: Explore (the map is its background) and the signed-out screens (their own fixed `Brand` shapes in `components/auth-ui.tsx`).
- Check a changed background in a light theme and a dark theme.

## Forms

Setup screens follow the user's "New date plan" mockup (`app/(app)/plan/new.tsx`). Reuse these from `components/ui.tsx`:

- `SectionCard`: one card per question, with an icon circle, heading and optional hint (`Radius.xl`).
- `ChoiceTile`: pick-one options. Wrap them in a view with `accessibilityRole="radiogroup"`. The check mark shows the pick.
- `ArrowAction`: the screen's one main button.

Mockups can contain placeholder or garbled text. Keep copy accurate to what the app does, and don't promise features that don't exist.

## Errors and toasts

Errors are never printed inside the page. This covers connection failures, server errors and form validation.

- Render `<ErrorText>{message}</ErrorText>` (`AuthError` on signed-out screens). It draws nothing and shows a glass toast each time the message changes. Outside components, call `toast(message, tone)` from `stores/toast.ts`.
- `ToastHost` (`components/toast.tsx`) is mounted once in the root layout. Don't mount another, and don't build other pop-up messages or use `alert`.
- Tones are `error`, `success` and `info`, each with its own icon, so they don't rely on color. A toast closes after 6 seconds or on tap. The same message shows once.
- A field with an error also keeps its red border (`<Field error={…}>`), so people can see which one to fix after the toast closes.
- Content that fails to load uses `LoadFailed` (toast plus "Try again"). Never leave a blank space.
- Failed saves are also caught globally (`lib/query-client.ts`), except validation errors, which the screen must report.
- Plan checks ("1 thing to check") and empty states are page content, not errors. Keep them in the page.

## Waiting and loading

A tap must never look ignored or stuck.

- `ToastHost` shows a "Saving…" pill for any React Query mutation that takes more than a moment, and says the server is slow after 8 seconds. Send changes through a mutation to get this.
- Also put a spinner on the control that was tapped: `Button` and `Chip` have `loading`. With a shared mutation, compare its `variables` so only that control spins.
- Block a second tap while the first is running.
- Work that isn't a mutation (sign-in, location, checking a server) shows its own loading state.
- `api()` gives up after 90 seconds with a readable message.

## Plan page

`app/(app)/plan/[id].tsx` follows Explore, at the user's request: the route map is the whole screen, and everything else floats over it on `live` glass and can be hidden. Don't add content that sits on the map permanently.

- Top: a one-line bar (back, title, day, progress) that opens to the summary (date, time, transport, budget) with Edit. While your location is on, a one-line status sits under it ("You're at…" or "Not there yet. Head to…") that opens to directions and "Stop sharing my location". Only one of the two is open at a time.
- Bottom: one panel with Schedule, Route and Checklist tabs. Tapping the open tab, or the arrow, hides it down to the tabs. Hidden content stays mounted. Put new content in a tab, or add a tab. Edit shows plan details in this panel, which is taller for it and for the AI planner.
- Between them: "Show the whole route" and "My location" buttons and the partner badge. The panels are one column, so they can't overlap. From 900 px wide they become a left column and the buttons move to the map's side.
- The route line, chosen by the user from previews, is flat tinted glass: see-through `primary`, a thin white edge, and one soft shine passing toward the destination. No glow, shadow or raised highlight. Walking stays dotted.
- The camera frames the route in the uncovered area (`PlanMap` `padding`) and moves only when what it frames changes or on request. Keep the map credits above the bottom panel (`creditsBottom`).
- Schedule: checks in one card, then the stops along a line with travel between them. A collapsed stop shows only its time, name, type and cost, plus a round done button. Opening it (one stop at a time) shows, in order: why it was picked; **Replace** (`ActionRow`, you choose the place); DateMate's suggestions as icon tiles (`ActionTile`); start, length and cost, each under an icon (`StopField`); then tiles to move it, see the place and remove it (two taps). These are in `components/stop-tools.tsx`. A finished stop has no Replace or suggestions.
- One primary button ("Add a stop"). The AI planner replaces the schedule while re-planning.
- While the partner has the same plan open, `components/partner-viewing.tsx` shows their picture, a green dot and "Checking this plan too" among the map buttons; tapping shrinks it to the picture. It comes from the live presence channel, so it needs Reverb running.

Use `Segmented` (`components/ui.tsx`) for view tabs and for short pick-one settings of up to four choices.

## Home and plans calendar

Home follows the user's mockup (`components/plan-calendar.tsx`, `components/plan-card.tsx`).
The bottom navigation is the floating bar in `components/floating-tab-bar.tsx`: Home, Explore, a raised "New plan" button, Saved, People. At the user's request it shows icons only, so every button keeps its `accessibilityLabel`. "New plan" is the user's pick from drafts: a flat rounded square in the bar's own color with the idle tabs' icon color, bigger, standing partly above the bar with a ring of screen color around it. Don't make it shiny, 3D or accent-filled. It takes a faint `primary` tint while pressed. No button or highlight in the bar has an outline. Settings opens from the avatar on Home. The open tab sits on a faint, borderless drop of `primary` tint that blends into the bar (a shape as well as color) that stretches to the next tab. The bar is bouncy at the user's request: icons and the button squash like jelly on every press, and "New plan" splashes droplets. The moving parts are in `components/tab-bar-jelly.tsx`, move only in response to a tap or tab change, and stay still with reduced motion. Keep tab screens clear of the bar with `Screen` or `useTabBarSpace()`, and don't add another floating add button.

- Marks use shape as well as color: planned is a solid dot, done a check, past an empty ring. Keep the legend, and use `planKind()` from `lib/plans.ts` so lists and calendar agree.
- The picked day is a filled `primary` circle. Today has an outline.
- Plan pictures come only from the plan's spots through `PlacePhoto`, with the type's icon when there's no photo. Never use stock pictures.
- Never load every plan. Ask for the range on screen with `usePlansInRange` (a year at most), or the short `usePlans` preview.

## People map

The People tab leads with a mind map (`components/people-map.tsx`, from the user's reference): one node in the middle, solid round nodes around it, one `primary` accent (no color per branch). The usual audience has a star badge and a solid line, so it doesn't rely on color. Empty spots (invite, add) have dashed rings. Node fills are `surfaceSolid`, so lines stop at the edge. At most 8 nodes, with the rest folded into "+N", and everything on the map is also reachable from the list or the sections under it. A picked circle shows everything about it under the map (`components/circle-view.tsx`), at the user's request, so don't add a separate circle page. Fold secondary sections (`FoldCard`) to keep it short. Nodes spread from the middle on change, except with reduced motion.

## Interest bubbles

A circle's shared interests (`components/interest-bubbles.tsx`) are soft, squishy 3D balls, at the user's request: a draggable, zoomable cluster, bigger the more people picked it. They flatten where they push into each other (the user's pick from drafts: clear flat contacts, soft corners), small blank balls fill the gaps, each has its own brightness and saturation, and they stay still until one is poked or dragged. Their gradients and shadows are the one exception to "no gradients, glows or decorative shadows". Don't copy that shading elsewhere. Get colors from `lib/bubble-shades.ts`, which keeps text at 4.5:1 in every theme.

## Color

- Surfaces are glass over the theme's own colors. The single accent, `primary` (mulberry), is for primary actions, selection and links.
- `success` and `danger` show state only. Never rely on color alone; pair it with text.
- Text must reach 4.5:1 contrast against its surface in both light and dark.

**Exception: the signed-out screens** (`app/(auth)`) follow the user's pink mockup. They use the fixed `Brand` tokens and `components/auth-ui.tsx`, with soft background shapes, larger corners, centered headings and a pink glass form sheet (`<GlassFill color={Brand.sheet} dark={false} />`). Keep that look there, and don't carry it into signed-in screens unless asked.

The default theme is `blush` (pink), also from the user's mockup. It overrides the "no blush or purple-tinted backgrounds" rule below for that theme and for Home. Home follows the mockup (larger corners, grouped panels, three quick actions, two spot cards side by side) using theme colors, so other themes still work. Photos come only from couple uploads and Wikimedia, and ratings don't exist, so don't fake either.

## Shape and layout

- Radius: `sm` chips, `md` buttons and inputs, `lg` cards, `xl` form section cards. Use `pill` only for circles, bars, floating search or map controls and `ArrowAction`.
- Space with `Spacing` steps. Use more space between groups than within them.
- One primary button per screen. Other actions are secondary or links.
- Use a card only to group things that belong together (a form's `SectionCard` counts). Don't wrap every section in one, and don't nest cards. Prefer headings, spacing and dividers.
- Left-align content. Center only short empty or welcome states.

## Type

- Build hierarchy with size, weight and spacing, using few sizes.
- Reserve weight 800 for screen titles and key numbers such as times and totals.

## Avoid

- Emoji as interface icons (tabs, buttons, headers). Use one consistent icon set. Existing emoji from place categories and interests are data; don't add more as decoration. Existing emoji icons can be replaced when a task covers them.
- Gradients, glows and decorative shadows. Glass comes only from `components/glass.tsx` (see Glass).
- Blush-pink or purple-tinted backgrounds.
- Generic copy ("Ready when you are", "Let's get started"). Say what the screen does or what to do next, in plain words.
- Showing estimates as facts. Estimated prices keep their `~`.

## React Native

- A horizontal `ScrollView` needs `style={{ flexGrow: 0 }}` and `alignItems: 'center'` in `contentContainerStyle`, or its chips can stretch vertically.
- Touch targets are at least 44x44 (use `hitSlop` for small controls).
- Give controls an `accessibilityRole`, and icon-only controls an `accessibilityLabel`.
- The app runs on web and Android. Follow `mobile/AGENTS.md` for Expo APIs, and add packages with `npx expo install`. New native code needs a new build.

## Before finishing

1. From `mobile/`: `npx tsc --noEmit && npx expo lint`.
2. Check changed screens at phone width in light and dark. For glass, check that text is readable and that scrolled content under the bottom bar doesn't compete with it.
3. Say what wasn't checked, especially Android.
