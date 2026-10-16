import type { ReactNode } from'react';

interface StatusBadgeProps {
 /** Tailwind color classes, e.g. from STATUS_COLORS / RESULT_FLAG_COLORS. */
 colorClass?: string;
 children: ReactNode;
}

/**
 * Modern pill-shaped status badge with soft styling.
 */
export const StatusBadge = ({
 colorClass ='bg-gray-100 text-gray-700 border-gray-300',
 children,
}: StatusBadgeProps) => (
 <span
 className={`inline-flex items-center rounded-full border border-transparent px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide shadow-sm ${colorClass}`}
 >
 {children}
 </span>
);
