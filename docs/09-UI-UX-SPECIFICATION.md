# 09 — UI/UX Specification

> **Document ID:** VOXORA-UIUX-001  
> **Version:** 2.0.0  
> **Status:** Active  
> **Owner:** Design / Engineering  
> **Last Updated:** 2026-04-06
> **Scope:** TTS-only production UI

---

## 1. Design Principles

| # | Principle | Description |
|---|-----------|-------------|
| 1 | **Clarity First** | Every screen serves one primary task; no cognitive overload |
| 2 | **Progressive Disclosure** | Advanced TTS options (format, quality hints) revealed on demand |
| 3 | **Instant Feedback** | Loading states, progress indicators, and toast notifications for every action |
| 4 | **Accessible** | WCAG 2.1 AA compliance; keyboard navigable; screen-reader friendly |
| 5 | **Mobile-Ready** | Responsive from 320px to 2560px; touch-friendly controls |

---

## 2. Color System

### 2.1 Primary Palette

| Token | Hex | Usage |
|-------|-----|-------|
| `--color-primary` | `#6366F1` (Indigo 500) | CTAs, active states, primary buttons |
| `--color-primary-light` | `#818CF8` (Indigo 400) | Hover states |
| `--color-primary-dark` | `#4F46E5` (Indigo 600) | Active/pressed states |
| `--color-accent` | `#8B5CF6` (Violet 500) | Highlights, badges, premium features |
| `--color-accent-light` | `#A78BFA` (Violet 400) | Accent hover |
| `--color-secondary` | `#14B8A6` (Teal 500) | Success states, positive metrics |
| `--color-secondary-light` | `#2DD4BF` (Teal 400) | Secondary hover |

### 2.2 Neutral Palette

| Token | Hex | Usage |
|-------|-----|-------|
| `--color-bg-primary` | `#F5F3FF` (Violet 50) | Page backgrounds |
| `--color-bg-card` | `#FFFFFF` | Card/panel backgrounds |
| `--color-bg-elevated` | `#EDE9FE` (Violet 100) | Elevated surfaces, modals |
| `--color-text-primary` | `#1E1B4B` (Indigo 950) | Headings, body text |
| `--color-text-secondary` | `#4338CA` (Indigo 700) | Secondary text, labels |
| `--color-text-muted` | `#6B7280` (Gray 500) | Timestamps, meta text |
| `--color-border` | `#E5E7EB` (Gray 200) | Borders, dividers |

**Rule:** No pure `#000000` or `#FFFFFF` in the design. Use Indigo 950 for darkest text, Violet 50 for lightest background.

### 2.3 Semantic Colors

| Token | Hex | Usage |
|-------|-----|-------|
| `--color-success` | `#14B8A6` (Teal 500) | Success messages, completed states |
| `--color-warning` | `#F59E0B` (Amber 500) | Warnings, low token alerts |
| `--color-error` | `#EF4444` (Red 500) | Errors, failed states |
| `--color-info` | `#6366F1` (Indigo 500) | Informational notices |

### 2.4 Dark Mode

Phase 1 ships light mode only. Dark mode variables deferred to Phase 6 Sprint S6.03.

---

## 3. Typography

### 3.1 Font Stack

| Role | Family | Fallback |
|------|--------|----------|
| Headings | **Plus Jakarta Sans** (700, 600) | system-ui, sans-serif |
| Body | **Inter** (400, 500, 600) | system-ui, sans-serif |
| Mono | **JetBrains Mono** (400) | ui-monospace, monospace |

Both loaded via `next/font/google` with `display: swap`.

### 3.2 Type Scale

| Token | Size | Weight | Line Height | Usage |
|-------|------|--------|-------------|-------|
| `--text-h1` | 32px / 2rem | 700 | 1.2 | Page titles |
| `--text-h2` | 24px / 1.5rem | 700 | 1.3 | Section headings |
| `--text-h3` | 20px / 1.25rem | 600 | 1.4 | Card titles, sub-sections |
| `--text-h4` | 16px / 1rem | 600 | 1.4 | Form labels, captions |
| `--text-body` | 16px / 1rem | 400 | 1.6 | Body text |
| `--text-body-sm` | 14px / 0.875rem | 400 | 1.5 | Secondary text, table cells |
| `--text-caption` | 12px / 0.75rem | 500 | 1.4 | Timestamps, badges, meta |

---

## 4. Spacing & Layout

### 4.1 Spacing Scale (4px base)

| Token | Value | Usage |
|-------|-------|-------|
| `--space-1` | 4px | Tight gaps (icon-to-text) |
| `--space-2` | 8px | Input padding, small gaps |
| `--space-3` | 12px | Card padding (compact) |
| `--space-4` | 16px | Standard padding, section gaps |
| `--space-6` | 24px | Card padding (standard) |
| `--space-8` | 32px | Section spacing |
| `--space-12` | 48px | Page section separation |
| `--space-16` | 64px | Major section gaps |

### 4.2 Border Radius

| Token | Value | Usage |
|-------|-------|-------|
| `--radius-sm` | 6px | Badges, small elements |
| `--radius-md` | 8px | Inputs, buttons |
| `--radius-lg` | 12px | Cards, panels |
| `--radius-xl` | 16px | Modals, feature cards |
| `--radius-pill` | 999px | Tags, status pills, toggles |

### 4.3 Breakpoints

| Name | Width | Layout Behavior |
|------|-------|-----------------|
| `xs` | 0-639px | Single column, stacked nav |
| `sm` | 640-767px | Single column, expanded spacing |
| `md` | 768-1023px | Two-column, sidebar collapses |
| `lg` | 1024-1279px | Full layout, sidebar visible |
| `xl` | 1280-1535px | Wide layout |
| `2xl` | 1536px+ | Max-width constraint (1440px content) |

---

## 5. Component Library

### 5.1 Buttons

| Variant | Background | Text | Border | Usage |
|---------|-----------|------|--------|-------|
| Primary | `--color-primary` | White | None | CTAs: "Generate", "Subscribe" |
| Secondary | Transparent | `--color-primary` | `--color-primary` | "Cancel", "Back" |
| Ghost | Transparent | `--color-text-secondary` | None | Toolbar actions, inline links |
| Danger | `--color-error` | White | None | "Delete", destructive actions |
| Disabled | Gray 200 | Gray 400 | None | Insufficient tokens, loading |

**States:** hover (lighten 10%), active (darken 5%), focus (2px ring `--color-primary` 50% opacity)  
**Sizes:** `sm` (32px h), `md` (40px h), `lg` (48px h)

### 5.2 Input Fields

| Property | Value |
|----------|-------|
| Height | 40px (md), 48px (lg for text area) |
| Border | 1px `--color-border` |
| Border (focus) | 2px `--color-primary` |
| Border Radius | `--radius-md` (8px) |
| Padding | 8px 12px |
| Font | Inter 400, 16px |
| Error | Border `--color-error`, helper text below |

### 5.3 Cards

| Property | Value |
|----------|-------|
| Background | `--color-bg-card` |
| Border | 1px `--color-border` |
| Border Radius | `--radius-lg` (12px) |
| Shadow | `0 1px 3px rgba(0,0,0,0.05)` |
| Padding | `--space-6` (24px) |
| Hover (if clickable) | Shadow `0 4px 12px rgba(99,102,241,0.1)` |

### 5.4 Toast Notifications

| Type | Icon | Border Left | Duration |
|------|------|------------|----------|
| Success | Check | `--color-success` | 3s auto-dismiss |
| Error | X Circle | `--color-error` | Manual dismiss |
| Warning | Alert | `--color-warning` | 5s auto-dismiss |
| Info | Info | `--color-info` | 3s auto-dismiss |

### 5.5 Token Balance Indicator

| Balance % | Color | Display |
|-----------|-------|---------|
| 75-100% | `--color-success` | Green bar |
| 25-74% | `--color-warning` | Amber bar |
| 0-24% | `--color-error` | Red bar + "Low tokens" alert |
| 0% | `--color-error` | Red + "No tokens" blocking state |

---

## 6. Page Structure

### 6.1 Layout Shell

```
┌──────────────────────────────────────────────────────┐
│  Top Bar (64px)                                      │
│  ┌──────┐  Voxora    [Token: 8,500] [Avatar ▼]      │
│  │ Logo │                                             │
│  └──────┘                                             │
├────────────┬─────────────────────────────────────────┤
│ Sidebar    │  Main Content Area                       │
│ (240px)    │                                          │
│            │  ┌──────────────────────────────────┐    │
│ Dashboard  │  │  Page Title                      │    │
│ Generate   │  │  ────────────────────────         │    │
│ Audio Jobs │  │                                   │    │
│ History    │  │  Content...                       │    │
│ Settings   │  │                                   │    │
│            │  │                                   │    │
│ ─────────  │  │                                   │    │
│ Admin ▼    │  │                                   │    │
│  Users     │  │                                   │    │
│  Providers │  │                                   │    │
│  Analytics │  └──────────────────────────────────┘    │
│            │                                          │
└────────────┴─────────────────────────────────────────┘
```

- **Top Bar:** Fixed, 64px height, white bg, bottom border
- **Sidebar:** Fixed left, 240px width, collapses to icon-only (56px) on `md`, hidden on `xs/sm` (hamburger trigger)
- **Main Content:** Scrollable, max-width 1200px, centered with auto margins

### 6.2 Mobile Layout (< 768px)

- Sidebar becomes bottom sheet (triggered by hamburger in top bar)
- Cards stack vertically
- Text input area: full width
- Audio player: full width

---

## 7. Page Specifications

### 7.1 Login Page (`/login`)

| Element | Detail |
|---------|--------|
| Layout | Centered card on Violet 50 background |
| Logo | Voxora wordmark, Indigo 500, 48px |
| Headline | "Transform Text into Natural Speech" |
| CTA | "Continue with Google" (Google-branded button) |
| Footer | Terms of Service link, Privacy Policy link |
| Illustration | Abstract audio wave pattern (SVG), Indigo/Violet gradient |

### 7.2 Dashboard (`/dashboard`)

| Section | Content |
|---------|---------|
| Welcome | "Hello, {name}" + subscription plan badge |
| Token Bar | Horizontal progress bar with {used}/{total} tokens |
| Quick Generate | Text input (4 lines visible), "Generate" button |
| Recent Activity | Last 5 generations (type, date, status, play button) |
| Plan Upgrade | CTA card (if Basic) promoting Premium |

### 7.3 Generate Page (`/generate`)

| Section | Content |
|---------|---------|
| Text Input | Full-width textarea, max 5000 chars, character counter |
| Token Preview | "This will cost ~{n} tokens" (live calculation) |
| Quality Select | Standard or High (based on plan entitlements) |
| Provider Hint | Optional selector for provider preference when available |
| Retry Policy | Toggle for fallback retry behavior |
| Format Select | Radio: MP3 (default) / WAV |
| Generate Button | Primary CTA with token cost display |
| Result Area | Audio player, download button, file details |
| Progress | Animated progress bar during generation |

### 7.4 Audio Jobs Page (`/audio-jobs`)

| Section | Content |
|---------|---------|
| Job Cards | Grid/list of recent TTS jobs with status and created date |
| Status Count | Summary chips for pending, processing, completed, failed |
| Job Detail Panel | Text preview, provider used, latency, and token usage |
| Retry Action | Retry button for failed jobs when eligible |
| Download Action | Direct access to signed audio URL when completed |

### 7.5 History Page (`/history`)

| Section | Content |
|---------|---------|
| Filter Bar | Type filter (All/TTS), date range, search |
| Table/List | Columns: Date, Type, Text (truncated), Tokens, Status, Actions |
| Actions | Play, Download, Delete |
| Pagination | Bottom pagination with page size selector |
| Empty State | Illustration + "No generations yet" message |

### 7.6 Settings Page (`/settings`)

| Section | Content |
|---------|---------|
| Profile | Edit display name, view email (read-only), avatar |
| Subscription | Current plan card, usage stats, "Change Plan" button |
| Billing History | Token transaction log (table) |
| Preferences | Default audio format, notification preferences |
| Account | "Sign Out" button |

### 7.7 Admin Dashboard (`/admin`)

| Section | Content |
|---------|---------|
| Stats Cards | Total Users, Active Subscriptions, Tokens Used, Generations Today |
| Charts | 30-day generation trend (line chart), usage by type (donut chart) |
| Provider Status | Provider cards with health indicator dots |
| Recent Events | Activity feed (new signups, failed generations, provider alerts) |

### 7.8 Admin Users (`/admin/users`)

| Section | Content |
|---------|---------|
| Search/Filter | Search by email/name, filter by role/status/plan |
| User Table | Email, Name, Role, Plan, Tokens, Status, Actions |
| Actions | View Details, Toggle Role, Disable, Adjust Tokens |
| User Detail | Slide-over panel with full user info + activity |

### 7.9 Admin Providers (`/admin/providers`)

| Section | Content |
|---------|---------|
| Provider Cards | Name, status dot, weight, priority, capabilities |
| Health Panel | Latency graph, success rate, failure count, circuit state |
| Actions | Enable/Disable toggle, weight slider, reset circuit, health check |

---

## 8. Interaction Patterns

### 8.1 TTS Generation Flow

```
[User types text]
    ↓
[Token cost appears in real-time]
    ↓
[User reviews quality and format options]
    ↓
[User clicks "Generate"]
    ↓
[Button → loading spinner, text input disabled]
    ↓
[Progress bar appears (poll or Realtime updates)]
    ↓
[On complete: audio player slides in with download button]
    ↓
[Toast: "Audio generated successfully"]
```

### 8.2 Error Handling UI

| Scenario | UI Response |
|----------|-------------|
| Insufficient tokens | Modal: "Not enough tokens" with plan upgrade CTA |
| Provider error | Toast error + auto-retry indicator (if retrying) |
| All providers down | Full-screen message: "Service temporarily unavailable" |
| Network error | Toast: "Connection lost" with retry button |
| Session expired | Redirect to login with "Session expired" message |

### 8.3 Loading States

| Page | Skeleton |
|------|----------|
| Dashboard | Shimmer rectangles for stats, token bar, activity list |
| Generate | Text area ready, quality/format controls ready, result area hidden |
| History | Shimmer table rows (5 placeholder rows) |
| Admin | Shimmer stat cards + chart placeholder |

---

## 9. Accessibility Requirements

| Requirement | Target |
|-------------|--------|
| Color contrast | ≥ 4.5:1 for normal text, ≥ 3:1 for large text |
| Keyboard navigation | All interactive elements focusable via Tab |
| Focus indicators | 2px ring, Indigo 500, 50% opacity |
| Screen reader | ARIA labels on icons, live regions for toast/progress |
| Motion | `prefers-reduced-motion` respected; no auto-playing animations |
| Text scaling | Layouts intact up to 200% browser zoom |
| Error identification | Error messages associated with inputs via `aria-describedby` |

---

## 10. Animation & Motion

| Element | Animation | Duration | Easing |
|---------|-----------|----------|--------|
| Page transitions | Fade in | 200ms | ease-out |
| Modal open | Scale 0.95→1.0 + fade | 200ms | ease-out |
| Modal close | Scale 1.0→0.95 + fade | 150ms | ease-in |
| Toast enter | Slide from right | 300ms | spring |
| Toast exit | Fade out + slide right | 200ms | ease-in |
| Progress bar | Width transition | 300ms | linear |
| Skeleton shimmer | Left→right gradient sweep | 1.5s | linear, infinite |
| Button hover | Background color | 150ms | ease |

---

## 11. Document References

| Document | Relevance |
|----------|-----------|
| [04 — Functional Requirements](./04-FUNCTIONAL-REQUIREMENTS.md) | Features these screens implement |
| [05 — Non-Functional Requirements](./05-NON-FUNCTIONAL-REQUIREMENTS.md) | Performance & accessibility targets |
| [08 — API Specification](./08-API-SPECIFICATION.md) | Data contracts for each screen |
| [11 — Security Design](./11-SECURITY-DESIGN.md) | Auth UI flows |
