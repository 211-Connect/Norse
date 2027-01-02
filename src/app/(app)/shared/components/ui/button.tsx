import { Slot } from '@radix-ui/react-slot';
import { type VariantProps, cva } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { forwardRef } from 'react';

import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'relative cursor-pointer inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 hover:shadow',
        destructive:
          'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
        outline:
          'border border-input bg-background shadow-xs hover:border-primary/40 hover:bg-primary/5 hover:text-accent-foreground',
        highlight:
          'border border-input border-primary bg-background shadow-sm hover:bg-primary/5 hover:text-accent-foreground text-primary',
        secondary:
          'bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-8 py-1 rounded-md px-3 text-xs',
        sm: 'h-8 py-1 rounded-md px-3 text-xs',
        lg: 'h-10 rounded-md px-8',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading,
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    const buttonClass = cn(buttonVariants({ variant, size, className }));

    if (asChild) {
      return (
        <Slot className={buttonClass} ref={ref} {...{ disabled }} {...props}>
          {children}
        </Slot>
      );
    }

    return (
      <button
        className={buttonClass}
        ref={ref}
        disabled={loading || disabled}
        {...props}
      >
        {children}
        {loading && (
          <div
            className={cn(
              buttonClass,
              'absolute m-0 flex h-full w-full items-center justify-center border-0 p-0 shadow-none',
            )}
          >
            <LoaderCircle className="size-4 animate-spin" />
          </div>
        )}
      </button>
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
