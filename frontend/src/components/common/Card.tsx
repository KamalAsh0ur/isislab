import React, { type ReactNode } from 'react';

export interface CardProps {
  children: ReactNode;
  title?: string;
  className?: string;
  noPadding?: boolean;
}

export interface CardHeaderProps {
  children: ReactNode;
  className?: string;
}

export interface CardTitleProps {
  children: ReactNode;
  className?: string;
}

export interface CardDescriptionProps {
  children: ReactNode;
  className?: string;
}

export interface CardContentProps {
  children: ReactNode;
  className?: string;
}

export interface CardFooterProps {
  children: ReactNode;
  className?: string;
}

export const CardHeader = ({ children, className = '' }: CardHeaderProps) => {
  return (
    <div className={`px-6 py-4 border-b border-slate-200 ${className}`}>
      {children}
    </div>
  );
};
CardHeader.displayName = 'CardHeader';

export const CardTitle = ({ children, className = '' }: CardTitleProps) => {
  return (
    <h3 className={`text-lg font-semibold text-slate-800 ${className}`}>
      {children}
    </h3>
  );
};
CardTitle.displayName = 'CardTitle';

export const CardDescription = ({ children, className = '' }: CardDescriptionProps) => {
  return (
    <p className={`text-xs text-slate-500 mt-1 ${className}`}>
      {children}
    </p>
  );
};
CardDescription.displayName = 'CardDescription';

export const CardContent = ({ children, className = '' }: CardContentProps) => {
  return <div className={className}>{children}</div>;
};
CardContent.displayName = 'CardContent';

export const CardFooter = ({ children, className = '' }: CardFooterProps) => {
  return (
    <div className={`px-6 py-4 border-t border-slate-200 ${className}`}>
      {children}
    </div>
  );
};
CardFooter.displayName = 'CardFooter';

export const Card = ({ children, title, className = '', noPadding = false }: CardProps) => {
  // Check if children already use structured subcomponents (CardHeader, CardContent, CardFooter)
  const childArray = React.Children.toArray(children);
  const hasSubcomponents = childArray.some(
    (child) =>
      React.isValidElement(child) &&
      (child.type === CardContent ||
        child.type === CardHeader ||
        child.type === CardFooter)
  );

  const singleChildHasPadding =
    childArray.length === 1 &&
    React.isValidElement(childArray[0]) &&
    typeof (childArray[0].props as { className?: string })?.className === 'string' &&
    /\bp-[0-9]+\b/.test((childArray[0].props as { className?: string }).className || '');

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden transition-all duration-300 ${className}`}
    >
      {title && (
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-lg font-semibold text-slate-800">
            {title}
          </h3>
        </div>
      )}
      {hasSubcomponents || noPadding || singleChildHasPadding ? children : <div className="p-6">{children}</div>}
    </div>
  );
};

