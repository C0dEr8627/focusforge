# FocusForge — UI/UX Specification

## Design Direction

FocusForge uses the **Forged Copper** visual identity.

The interface should feel like:

> A modern productivity system forged in a dark workshop.

The visual language combines:

- Industrial minimalism
- Dark metal surfaces
- Warm copper accents
- Subtle fire/ember effects
- Strong typography
- Clean information hierarchy

Avoid excessive "gaming" aesthetics.

Avoid making the interface look like AWS Console.

---

## Color Palette

| Color | Hex | Primary Usage |
|---|---|---|
| Forge Black | `#171717` | Main background |
| Iron | `#292929` | Cards/panels |
| Molten Copper | `#C76B32` | Primary CTA / active states |
| Ember Gold | `#E0A458` | Highlights / progress |
| Forged Steel | `#A7A9AC` | Secondary text |
| Ash White | `#F2EFEA` | Primary text |
| Coal Gray | `#3A3A3A` | Borders / muted surfaces |
| Success Green | `#6FA36F` | Completed states |

## Color Usage Rules

- Forge Black should dominate the interface.
- Iron should define content surfaces.
- Molten Copper should be used selectively.
- Ember Gold should highlight progress and important insights.
- Do not use copper for every interactive element.
- Success Green should be reserved for successful/completed states.
- Maintain strong contrast between text and background.

---

## Typography

Use a clean modern sans-serif font.

Recommended:

- Inter
- Geist
- System sans-serif fallback

Typography should prioritize readability over decorative styling.

---

# Core Screens

## 1. Landing / Authentication

Purpose:

Introduce FocusForge and allow authentication.

Should contain:

- FocusForge logo/name
- Short tagline
- Short explanation
- Sign in
- Sign up

Suggested tagline:

> **Forge your focus. Finish what matters.**

---

## 2. Dashboard

The dashboard is the primary application screen.

Main sections:

### Today's Forge

Shows:

- Today's planned tasks
- Priority
- Estimated time
- Completion state

### Quick Add

Allow the user to quickly create a task.

### Current Focus

If a Focus Chamber is active:

- Current task
- Remaining time
- Session progress
- Resume/open chamber action

### Daily Progress

Show:

- Tasks completed
- Focus minutes
- Completion percentage

---

## 3. Task Creation

The user should primarily provide:

- Task description
- Deadline

Optional:

- Additional notes

After submission, FocusForge analyzes the task.

Display AI-generated:

- Type
- Difficulty
- Priority
- Estimated time

Allow the user to modify these values.

---

## 4. Daily Forge

The Daily Forge is the AI-generated plan for the day.

Each task card should display:

- Task name
- Priority
- Difficulty
- Estimated duration
- Recommended start/session
- Status

The screen should also show a short AI planning explanation.

Example:

> "Your research paper is scheduled first because it has the nearest deadline and requires high concentration."

---

## 5. Focus Chamber

This is one of the most important screens.

It should be intentionally distraction-free.

Display:

```text
FOCUS CHAMBER

Research Paper

Complete methodology section

24:37

[ Pause ]     [ Finish ]