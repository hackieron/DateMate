---
name: datemate-design
description: DateMate's visual design rules for the Expo / React Native app. Use for any UI work in mobile/, including new screens, components, styling, colors, layout, icons, empty states and UI copy, or when asked to make something look better or less generic.
---

# DateMate design

A planning tool two people use together. It should feel calm, specific and useful, with the places and the schedule as the focus, not decoration.

## Source of truth

- Tokens: `mobile/src/constants/theme.ts` (`Colors`, `Spacing`, `Radius`).
- Shared components: `mobile/src/components/ui.tsx`. Reuse or extend these before writing new styles.
- Get colors from `useTheme()`. Don't put hex values in screens. If a color is missing, add a token with light and dark values.
- Map category colors in `mobile/src/lib/map.ts` and `plan-map.ts` are the exception, because map styles can't use the hook.

## Color

- Surfaces are neutral. The single accent, `primary` (mulberry), is for primary actions, selection and links.
- `success` and `danger` show state only. Never rely on color alone; pair it with text.
- Text must reach 4.5:1 contrast against its surface in both light and dark.

## Shape and layout

- Radius: `sm` chips, `md` buttons and inputs, `lg` cards. Use `pill` only for circles, bars and floating search or map controls.
- Space with `Spacing` steps. Use more space between groups than within them.
- One primary button per screen. Other actions are secondary or links.
- Use a card only to group things that belong together. Don't wrap every section in one, and don't nest cards. Prefer headings, spacing and dividers.
- Left-align content. Center only short empty or welcome states.

## Type

- Build hierarchy with size, weight and spacing, using few sizes.
- Reserve weight 800 for screen titles and key numbers such as times and totals.

## Avoid

- Emoji as interface icons (tabs, buttons, headers). Use one consistent icon set. Existing emoji from place categories and interests are data; don't add more as decoration. Existing emoji icons can be replaced when a task covers them.
- Gradients, glows, glass effects and decorative shadows.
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
2. Check changed screens at phone width in light and dark.
3. Say what wasn't checked, especially Android.
