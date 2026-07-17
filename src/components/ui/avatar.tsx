'use client';

import { forwardRef, useState, type ImgHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/* -----------------------------------------------------------------
 * Avatar Component
 * Reference: 09-UI-UX-SPECIFICATION.md Section 6.1
 * Sprint: S1.08 — Dashboard Shell
 * ----------------------------------------------------------------- */

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'size' | 'src'> {
  /** Display name — used for fallback initials */
  name?: string | null;
  /** Image source URL */
  src?: string | null;
  /** Size preset */
  size?: AvatarSize;
}

const sizeStyles: Record<AvatarSize, string> = {
  sm: 'h-8 w-8 text-caption',
  md: 'h-10 w-10 text-body-sm',
  lg: 'h-12 w-12 text-body',
};

/**
 * Extract 1–2 initials from a display name.
 *   "John Doe" → "JD", "Alice" → "A", null → "?"
 */
function getInitials(name?: string | null): string {
  if (!name?.trim()) return '?';
  const parts = name.trim().split(/\s+/);
  const first = parts[0] ?? '';
  if (parts.length === 1) return first.charAt(0).toUpperCase();
  const last = parts[parts.length - 1] ?? '';
  return (first.charAt(0) + last.charAt(0)).toUpperCase();
}

/**
 * Avatar component with image support and initial-based fallback.
 *
 * Falls back to coloured initials when the image fails to load
 * or when no `src` is provided.
 */
export const Avatar = forwardRef<HTMLDivElement, AvatarProps>(
  ({ name, src, size = 'md', className, alt, ...props }, ref) => {
    const [imgError, setImgError] = useState(false);
    const showImage = src && !imgError;
    const initials = getInitials(name);

    return (
      <div
        ref={ref}
        className={cn(
          'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full',
          'bg-primary/10 text-primary font-semibold select-none',
          sizeStyles[size],
          className,
        )}
        role="img"
        aria-label={name ?? 'User avatar'}
      >
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={alt ?? name ?? 'User avatar'}
            className="h-full w-full object-cover"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            {...props}
          />
        ) : (
          <span aria-hidden="true">{initials}</span>
        )}
      </div>
    );
  },
);

Avatar.displayName = 'Avatar';
