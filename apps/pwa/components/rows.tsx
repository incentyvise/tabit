import type { ComponentProps, ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { Link } from "@/lib/navigation";
import { Switch } from "@/components/ui/switch";
import { formatAmount } from "@/lib/format-amount";
import { cn } from "@/lib/utils";

/** "+€12.00" in green, "−€12.00" in orange, "Settled" when there's nothing. */
export function SignedAmount({
  amount,
  currency,
  className,
  settledLabel = "Settled",
}: {
  amount: number;
  currency?: string | null;
  className?: string;
  settledLabel?: string;
}) {
  if (Math.abs(amount) < 0.005) {
    return (
      <span className={cn("whitespace-nowrap text-muted-foreground", className)}>
        {settledLabel}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "whitespace-nowrap font-semibold",
        amount > 0 ? "text-positive-text" : "text-negative-text",
        className,
      )}
    >
      {amount > 0 ? "+" : "−"}
      {formatAmount(Math.abs(amount), currency)}
    </span>
  );
}

export function IconBubble({
  icon: Icon,
  tone = "quiet",
  size = 40,
  className,
}: {
  icon: LucideIcon;
  tone?: "quiet" | "positive" | "danger";
  size?: number;
  className?: string;
}) {
  return (
    <span
      style={{ width: size, height: size }}
      className={cn(
        "grid shrink-0 place-items-center rounded-full",
        tone === "quiet" && "bg-quiet text-quiet-foreground",
        tone === "positive" && "bg-positive-panel text-[#6fd3a2]",
        tone === "danger" && "bg-danger-panel text-danger-text",
        className,
      )}
    >
      <Icon size={size * 0.48} />
    </span>
  );
}

type RowProps = {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  chevron?: boolean;
  /** Link target; a button when only `onClick` is set. */
  to?: string;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  /** Wraps the subtitle instead of cutting it off. */
  wrap?: boolean;
} & Pick<ComponentProps<"button">, "aria-label" | "aria-pressed" | "id">;

/** One line of a list: picture, two lines of text, something on the right. */
export function Row({
  icon,
  title,
  subtitle,
  right,
  chevron,
  to,
  onClick,
  disabled,
  className,
  wrap,
  ...rest
}: RowProps) {
  const content = (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-medium leading-snug">
          {title}
        </span>
        {subtitle && (
          <span
            className={cn(
              "block text-sm leading-snug text-muted-foreground",
              !wrap && "truncate",
            )}
          >
            {subtitle}
          </span>
        )}
      </span>
      {right}
      {chevron && (
        <ChevronRight size={18} className="shrink-0 text-muted-foreground" />
      )}
    </>
  );
  const classes = cn(
    "flex min-h-[62px] w-full items-center gap-3 px-5 py-[7px] text-left",
    (to || onClick) &&
      "transition-colors hover:bg-white/3 active:bg-white/8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link disabled:opacity-50",
    className,
  );
  if (to) {
    return (
      <Link to={to} className={classes} {...(rest as object)}>
        {content}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={classes}
        {...rest}
      >
        {content}
      </button>
    );
  }
  return (
    <div className={classes} id={rest.id}>
      {content}
    </div>
  );
}

/** Rounded block that groups settings or form fields. */
export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("mt-3 rounded-3xl bg-card p-4 first:mt-0", className)}
      {...props}
    />
  );
}

/** Card of rows with hairlines between them. */
export function RowCard({ className, ...props }: ComponentProps<"div">) {
  return (
    <Card
      className={cn("divide-y divide-white/8 px-3.5 py-2", className)}
      {...props}
    />
  );
}

/** A line in a RowCard: icon, label, current value, chevron. */
export function SettingRow({
  icon,
  label,
  description,
  value,
  chevron = true,
  className,
  ...props
}: {
  icon?: LucideIcon | ReactNode;
  label: ReactNode;
  description?: ReactNode;
  value?: ReactNode;
  chevron?: boolean;
  className?: string;
  to?: string;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const { to, href, onClick, disabled } = props;
  const Icon =
    icon && (typeof icon === "function" || (typeof icon === "object" && "render" in icon))
      ? (icon as LucideIcon)
      : null;
  const interactive = !!(to || href || onClick);
  const content = (
    <>
      {Icon ? <IconBubble icon={Icon} /> : (icon as ReactNode)}
      <span className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {description && (
          <span className="block text-sm leading-snug text-muted-foreground">
            {description}
          </span>
        )}
      </span>
      {value != null && (
        <span className="max-w-[55%] shrink-0 truncate text-muted-foreground">
          {value}
        </span>
      )}
      {chevron && interactive && (
        <ChevronRight size={18} className="shrink-0 text-muted-foreground" />
      )}
    </>
  );
  const classes = cn(
    "flex min-h-14 w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left",
    interactive &&
      "transition-colors active:bg-white/6 focus-visible:outline-2 focus-visible:outline-link disabled:opacity-50",
    className,
  );
  if (to) return <Link to={to} className={classes}>{content}</Link>;
  if (href)
    return (
      <a href={href} target="_blank" rel="noreferrer" className={classes}>
        {content}
      </a>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={classes}>
        {content}
      </button>
    );
  return <div className={classes}>{content}</div>;
}

export function SwitchRow({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
}: {
  label: string;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-14 w-full items-center gap-3 px-1 py-1.5">
      <span className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {description && (
          <span className="block text-sm leading-snug text-muted-foreground">
            {description}
          </span>
        )}
      </span>
      <Switch
        aria-label={label}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
      />
    </label>
  );
}

/** Coloured message block: something to know, or something that went wrong. */
export function Notice({
  icon: Icon,
  title,
  children,
  tone = "info",
  action,
  className,
}: {
  icon: LucideIcon;
  title?: ReactNode;
  children?: ReactNode;
  tone?: "info" | "warning" | "danger";
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex min-h-[58px] items-center gap-3 rounded-[20px] px-4 py-2.5",
        tone === "info" && "bg-secondary text-link",
        tone === "warning" && "bg-negative-panel text-negative-label",
        tone === "danger" && "bg-danger-panel text-[#ffb0b0]",
        className,
      )}
    >
      <Icon size={20} className="shrink-0" />
      <div className="min-w-0 flex-1 leading-snug">
        {title && <p className="font-semibold text-white">{title}</p>}
        {children && (
          <div className={cn("text-sm", tone === "info" && "text-soft")}>{children}</div>
        )}
      </div>
      {action}
    </div>
  );
}
