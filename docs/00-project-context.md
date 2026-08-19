# FocusForge — Project Context

## Overview

FocusForge is an AI-powered productivity system that converts a user's unstructured task list into an adaptive daily work plan, guides focused work sessions, records outcomes, and learns the user's work patterns over time.

## Core Problem

People often know what they need to do but struggle to decide:
- What should I work on first?
- How much time should I allocate?
- How difficult is this task?
- Am I actually productive during the time I think I am?
- Why do I repeatedly delay certain types of work?

FocusForge aims to answer these questions using a combination of user activity data and generative AI.

## Core Concept

The central learning loop is:

**Task Input → AI Prediction → Focus Session → Outcome → Learning → Better Prediction**

The system should reduce manual planning rather than become another task-management burden.

## Core User Input

For a task, the user primarily provides:

- Task description
- Deadline

Other attributes should be inferred by FocusForge where possible:

- Estimated effort
- Difficulty
- Task type
- Priority
- Recommended focus duration
- Recommended scheduling

Users must be able to correct AI-generated values.

## Core User Outcome

After working on a task/session, the user records whether the task was:

- Completed
- Delayed
- Incomplete

FocusForge also records objective session data such as:

- Planned duration
- Actual focused duration
- Session start/end
- Reflection

## Personalization

Over time, FocusForge should identify patterns such as:

- Productive time windows
- Estimation accuracy
- Task-type performance
- Recurring delays
- Completion behavior
- Focus-session behavior

The system should use these observations to improve future recommendations.

FocusForge should describe these as **observed patterns and estimates**, not scientifically proven measurements of a user's capability.

## Product Metaphor

The challenge word is **Furnace**.

The metaphor is used throughout the product:

- Raw tasks → Raw material
- Daily planning → Preparing the material
- Focus Chambers → Forging
- Completed work → Forged output
- End-of-day analysis → Slag Report

## Visual Identity

FocusForge uses the **Forged Copper** visual identity.

### Color Palette

| Name | Hex | Usage |
|---|---|---|
| Forge Black | `#171717` | Main background |
| Iron | `#292929` | Cards and panels |
| Molten Copper | `#C76B32` | Primary actions and active states |
| Ember Gold | `#E0A458` | Highlights and progress |
| Forged Steel | `#A7A9AC` | Secondary text |
| Ash White | `#F2EFEA` | Primary text |
| Coal Gray | `#3A3A3A` | Borders and muted surfaces |
| Success Green | `#6FA36F` | Completed states |

### Visual Direction

**Dark workshop + forged metal + warm firelight**

The UI must have its own identity and must not visually imitate AWS branding.

## Guiding Principle

FocusForge is the product.

AWS is the infrastructure that enables the product.

## Challenge Constraint

The project is being built within a 48-hour challenge.

A working MVP is more important than implementing every advanced feature perfectly.

**Working product > architectural perfection > feature count.**