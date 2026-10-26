import type { ButtonHTMLAttributes, ReactNode } from'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
 children: ReactNode;
 variant?:'primary'|'secondary'|'danger'|'ghost'|'outline';
 size?:'sm'|'md'|'lg';
}

export const Button = ({
 children,
 variant ='primary',
 size ='md',
 className ='',
 ...props
}: ButtonProps) => {
 const baseStyles ='font-medium rounded-lg transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center';

 const variantStyles = {
 primary:'bg-[#0f766e] hover:bg-[#115e59] text-white focus:ring-[#0f766e] shadow-sm',
 secondary:'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 focus:ring-slate-500 shadow-sm',
 danger:'bg-rose-600 hover:bg-rose-700 text-white focus:ring-rose-500 shadow-sm',
 ghost:'bg-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100 focus:ring-slate-500 transition-colors',
 outline:'bg-transparent text-slate-700 hover:bg-slate-50 border border-slate-300 focus:ring-slate-500',
 };

 const sizeStyles = {
 sm:'px-3 py-1.5 text-sm',
 md:'px-4 py-2 text-sm',
 lg:'px-6 py-3 text-base',
 };

 return (
 <button
 className={`${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
 {...props}
 >
 {children}
 </button>
 );
};
