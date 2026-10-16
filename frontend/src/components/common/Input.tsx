import { forwardRef, useId } from'react';
import type { InputHTMLAttributes } from'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
 label?: string;
 error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
 ({ label, error, className ='', id, required, ...props }, ref) => {
 const generatedId = useId();
 const inputId = id ?? generatedId;
 const errorId = `${inputId}-error`;
 return (
 <div className="w-full">
 {label && (
 <label
 htmlFor={inputId}
 className="block text-sm font-medium text-slate-700 mb-1"
 >
 {label}
 {required && (
 <span className="text-red-600 ml-0.5"aria-hidden="true">
 *
 </span>
 )}
 </label>
 )}
 <input
 ref={ref}
 id={inputId}
 required={required}
 aria-required={required || undefined}
 aria-invalid={error ? true : undefined}
 aria-describedby={error ? errorId : undefined}
 className={`w-full px-4 py-2 border rounded-xl bg-white/50 backdrop-blur-sm text-slate-900 transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 shadow-inner ${
 error ?'border-red-500':'border-slate-200 hover:border-slate-300'
 } ${className}`}
 {...props}
 />
 {error && (
 <p id={errorId} className="mt-1 text-sm text-red-600"role="alert">
 {error}
 </p>
 )}
 </div>
 );
 }
);

Input.displayName ='Input';
