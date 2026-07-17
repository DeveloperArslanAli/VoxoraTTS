import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

import { InteractiveInputDemo } from './input-demo';

/* -----------------------------------------------------------------
 * Style Guide — Design Token Preview (dev-only)
 * Reference: 09-UI-UX-SPECIFICATION.md
 * Sprint: S1.02 — Design System Foundation
 * ----------------------------------------------------------------- */

const COLOR_TOKENS = [
  // Primary
  { label: 'Primary', hex: '#6366F1', cssVar: '--color-primary' },
  { label: 'Primary Light', hex: '#818CF8', cssVar: '--color-primary-light' },
  { label: 'Primary Dark', hex: '#4F46E5', cssVar: '--color-primary-dark' },
  // Accent
  { label: 'Accent', hex: '#8B5CF6', cssVar: '--color-accent' },
  { label: 'Accent Light', hex: '#A78BFA', cssVar: '--color-accent-light' },
  // Secondary
  { label: 'Secondary', hex: '#14B8A6', cssVar: '--color-secondary' },
  { label: 'Secondary Light', hex: '#2DD4BF', cssVar: '--color-secondary-light' },
  // Surfaces
  { label: 'Surface', hex: '#F5F3FF', cssVar: '--color-surface' },
  { label: 'Surface Card', hex: '#FEFEFE', cssVar: '--color-surface-card' },
  { label: 'Surface Elevated', hex: '#EDE9FE', cssVar: '--color-surface-elevated' },
  // Foreground
  { label: 'Foreground', hex: '#1E1B4B', cssVar: '--color-foreground' },
  { label: 'Foreground Sec.', hex: '#4338CA', cssVar: '--color-foreground-secondary' },
  { label: 'Foreground Muted', hex: '#6B7280', cssVar: '--color-foreground-muted' },
  // Border
  { label: 'Border', hex: '#E5E7EB', cssVar: '--color-border' },
  // Semantic
  { label: 'Success', hex: '#14B8A6', cssVar: '--color-success' },
  { label: 'Warning', hex: '#F59E0B', cssVar: '--color-warning' },
  { label: 'Error', hex: '#EF4444', cssVar: '--color-error' },
  { label: 'Info', hex: '#6366F1', cssVar: '--color-info' },
  // State
  { label: 'Disabled', hex: '#E5E7EB', cssVar: '--color-disabled' },
  { label: 'Disabled FG', hex: '#9CA3AF', cssVar: '--color-disabled-foreground' },
  { label: 'On Primary', hex: '#FAFAFE', cssVar: '--color-on-primary' },
  { label: 'On Danger', hex: '#FAFAFE', cssVar: '--color-on-danger' },
] as const;

const RADIUS_TOKENS = [
  { label: 'sm', value: '6px', cssVar: '--radius-sm' },
  { label: 'md', value: '8px', cssVar: '--radius-md' },
  { label: 'lg', value: '12px', cssVar: '--radius-lg' },
  { label: 'xl', value: '16px', cssVar: '--radius-xl' },
  { label: 'pill', value: '999px', cssVar: '--radius-pill' },
] as const;

const SPACING_TOKENS = [
  { label: '1', value: '4px' },
  { label: '2', value: '8px' },
  { label: '3', value: '12px' },
  { label: '4', value: '16px' },
  { label: '6', value: '24px' },
  { label: '8', value: '32px' },
  { label: '12', value: '48px' },
  { label: '16', value: '64px' },
] as const;

export default function StyleGuidePage() {
  return (
    <div className="mx-auto max-w-5xl space-y-16 px-6 py-12">
      {/* ── Header ── */}
      <header>
        <h1 className="text-h1">Voxora Design System</h1>
        <p className="text-body text-foreground-muted mt-2">
          Complete token reference and component showcase — Sprint S1.02
        </p>
      </header>

      {/* ── 1. Colors ── */}
      <section className="space-y-6">
        <h2 className="text-h2">1. Color Palette</h2>
        <p className="text-body-sm text-foreground-muted">
          Rule: No pure #000000 or #FFFFFF in design. Use Indigo 950 for darkest, Violet 50 for
          lightest.
        </p>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {COLOR_TOKENS.map((token) => (
            <div key={token.cssVar} className="space-y-1.5">
              <div
                className="border-border h-16 rounded-lg border"
                style={{ backgroundColor: `var(${token.cssVar})` }}
              />
              <p className="text-body-sm font-semibold">{token.label}</p>
              <p className="text-caption text-foreground-muted font-mono">{token.hex}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── 2. Typography ── */}
      <section className="space-y-6">
        <h2 className="text-h2">2. Typography</h2>
        <Card>
          <div className="space-y-6">
            <div>
              <p className="text-caption text-foreground-muted">
                font-heading · Plus Jakarta Sans · text-h1 (32px/700)
              </p>
              <h1 className="text-h1">The quick brown fox jumps</h1>
            </div>
            <div>
              <p className="text-caption text-foreground-muted">
                font-heading · Plus Jakarta Sans · text-h2 (24px/700)
              </p>
              <h2 className="text-h2">The quick brown fox jumps over the lazy dog</h2>
            </div>
            <div>
              <p className="text-caption text-foreground-muted">
                font-heading · Plus Jakarta Sans · text-h3 (20px/600)
              </p>
              <h3 className="text-h3">The quick brown fox jumps over the lazy dog</h3>
            </div>
            <div>
              <p className="text-caption text-foreground-muted">
                font-heading · Plus Jakarta Sans · text-h4 (16px/600)
              </p>
              <h4 className="text-h4">The quick brown fox jumps over the lazy dog</h4>
            </div>
            <hr className="border-border" />
            <div>
              <p className="text-caption text-foreground-muted">
                font-body · Inter · text-body (16px/400)
              </p>
              <p className="text-body">
                The quick brown fox jumps over the lazy dog. This is standard body text used for
                paragraphs and general content throughout the application.
              </p>
            </div>
            <div>
              <p className="text-caption text-foreground-muted">
                font-body · Inter · text-body-sm (14px/400)
              </p>
              <p className="text-body-sm">
                The quick brown fox jumps over the lazy dog. Secondary text for table cells, labels,
                and compact areas.
              </p>
            </div>
            <div>
              <p className="text-caption text-foreground-muted">
                font-body · Inter · text-caption (12px/500)
              </p>
              <p className="text-caption">
                The quick brown fox jumps over the lazy dog. Caption text for timestamps, badges,
                and metadata.
              </p>
            </div>
            <hr className="border-border" />
            <div>
              <p className="text-caption text-foreground-muted">
                font-mono · JetBrains Mono · (16px/400)
              </p>
              <p className="text-body font-mono">const greeting = &quot;Hello, Voxora!&quot;;</p>
            </div>
          </div>
        </Card>
      </section>

      {/* ── 3. Spacing ── */}
      <section className="space-y-6">
        <h2 className="text-h2">3. Spacing Scale (4px base)</h2>
        <Card>
          <div className="space-y-3">
            {SPACING_TOKENS.map((token) => (
              <div key={token.label} className="flex items-center gap-4">
                <span className="text-body-sm w-12 font-semibold">sp-{token.label}</span>
                <div className="bg-primary/20 h-4 rounded-sm" style={{ width: token.value }} />
                <span className="text-caption text-foreground-muted">{token.value}</span>
              </div>
            ))}
          </div>
        </Card>
      </section>

      {/* ── 4. Border Radius ── */}
      <section className="space-y-6">
        <h2 className="text-h2">4. Border Radius</h2>
        <Card>
          <div className="flex flex-wrap items-end gap-6">
            {RADIUS_TOKENS.map((token) => (
              <div key={token.label} className="flex flex-col items-center gap-2">
                <div
                  className="border-primary bg-primary/10 h-16 w-16 border-2"
                  style={{ borderRadius: `var(${token.cssVar})` }}
                />
                <p className="text-body-sm font-semibold">{token.label}</p>
                <p className="text-caption text-foreground-muted">{token.value}</p>
              </div>
            ))}
          </div>
        </Card>
      </section>

      {/* ── 5. Shadows ── */}
      <section className="space-y-6">
        <h2 className="text-h2">5. Shadows</h2>
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          <div className="space-y-2 text-center">
            <div className="bg-surface-card shadow-card mx-auto h-20 w-20 rounded-lg" />
            <p className="text-body-sm font-semibold">card</p>
          </div>
          <div className="space-y-2 text-center">
            <div className="bg-surface-card shadow-card-hover mx-auto h-20 w-20 rounded-lg" />
            <p className="text-body-sm font-semibold">card-hover</p>
          </div>
          <div className="space-y-2 text-center">
            <div className="bg-surface-card shadow-button mx-auto h-20 w-20 rounded-lg" />
            <p className="text-body-sm font-semibold">button</p>
          </div>
          <div className="space-y-2 text-center">
            <div className="bg-surface-card shadow-elevated mx-auto h-20 w-20 rounded-lg" />
            <p className="text-body-sm font-semibold">elevated</p>
          </div>
        </div>
      </section>

      {/* ── 6. Buttons ── */}
      <section className="space-y-6">
        <h2 className="text-h2">6. Buttons</h2>

        {/* Variants */}
        <Card>
          <h3 className="text-h3">Variants</h3>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button disabled>Disabled</Button>
          </div>
        </Card>

        {/* Sizes */}
        <Card>
          <h3 className="text-h3">Sizes</h3>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Button size="sm">Small (32px)</Button>
            <Button size="md">Medium (40px)</Button>
            <Button size="lg">Large (48px)</Button>
          </div>
        </Card>

        {/* All Variants × Sizes */}
        <Card>
          <h3 className="text-h3">Variant × Size Matrix</h3>
          <div className="mt-4 space-y-4">
            {(['primary', 'secondary', 'ghost', 'danger'] as const).map((variant) => (
              <div key={variant} className="flex flex-wrap items-center gap-3">
                <span className="text-body-sm w-24 font-semibold capitalize">{variant}</span>
                <Button variant={variant} size="sm">
                  sm
                </Button>
                <Button variant={variant} size="md">
                  md
                </Button>
                <Button variant={variant} size="lg">
                  lg
                </Button>
              </div>
            ))}
          </div>
        </Card>
      </section>

      {/* ── 7. Inputs ── */}
      <section className="space-y-6">
        <h2 className="text-h2">7. Input Fields</h2>
        <InteractiveInputDemo />
      </section>

      {/* ── 8. Cards ── */}
      <section className="space-y-6">
        <h2 className="text-h2">8. Cards</h2>
        <div className="grid gap-6 md:grid-cols-3">
          <Card>
            <h3 className="text-h3">Standard Card</h3>
            <p className="text-body-sm text-foreground-muted mt-2">
              Default card with standard padding (24px), border, and subtle shadow.
            </p>
          </Card>
          <Card padding="compact">
            <h3 className="text-h4">Compact Card</h3>
            <p className="text-body-sm text-foreground-muted mt-1">
              Compact padding (12px) for tight layouts.
            </p>
          </Card>
          <Card clickable>
            <h3 className="text-h3">Clickable Card</h3>
            <p className="text-body-sm text-foreground-muted mt-2">
              Hover to see the elevated shadow effect. Cursor changes to pointer.
            </p>
          </Card>
        </div>
      </section>

      {/* ── 9. Breakpoints Reference ── */}
      <section className="space-y-6">
        <h2 className="text-h2">9. Breakpoints</h2>
        <Card>
          <div className="space-y-2">
            {[
              { name: 'xs', min: '0px', max: '639px' },
              { name: 'sm', min: '640px', max: '767px' },
              { name: 'md', min: '768px', max: '1023px' },
              { name: 'lg', min: '1024px', max: '1279px' },
              { name: 'xl', min: '1280px', max: '1535px' },
              { name: '2xl', min: '1536px', max: '—' },
            ].map((bp) => (
              <div key={bp.name} className="text-body-sm flex items-center gap-4">
                <span className="w-10 font-semibold">{bp.name}</span>
                <span className="text-foreground-muted font-mono">
                  {bp.min} — {bp.max}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </section>

      {/* ── Footer ── */}
      <footer className="border-border border-t pt-8 text-center">
        <p className="text-caption text-foreground-muted">
          Voxora Design System v0.1.0 — Sprint S1.02
        </p>
      </footer>
    </div>
  );
}
