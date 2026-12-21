import {
  Calendar,
  Home as HomeIcon,
  Plane,
  ShoppingCart,
  Tag,
  Utensils,
} from 'lucide-react';
import { getAvatarColor, type GroupCategory } from '../types/chopsteaks';
import { getInitials } from '../lib/math';

export function AvatarBadge({
  name,
  colorIndex,
  size = 'md',
  photoURL,
  className = '',
}: {
  name: string;
  colorIndex: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  photoURL?: string;
  className?: string;
}) {
  const token = getAvatarColor(colorIndex);
  const sizeClass =
    size === 'xs'
      ? 'w-6 h-6 text-[10px]'
      : size === 'sm'
        ? 'w-8 h-8 text-xs'
        : size === 'lg'
          ? 'w-12 h-12 text-base'
          : 'w-9 h-9 text-xs';

  if (photoURL) {
    return (
      <img
        src={photoURL}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover ring-2 ring-white dark:ring-[#151E1B] shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      title={name}
      className={`${sizeClass} ${token.bg} ${token.text} rounded-full inline-flex items-center justify-center font-semibold tracking-tight ring-2 ring-white dark:ring-[#151E1B] shrink-0 select-none ${className}`}
    >
      {getInitials(name)}
    </span>
  );
}

export function AvatarStack({
  people,
  maxVisible = 4,
  size = 'xs',
}: {
  people: { id: string; name: string; colorIndex: number }[];
  maxVisible?: number;
  size?: 'xs' | 'sm';
}) {
  const visible = people.slice(0, maxVisible);
  const extra = people.length - visible.length;

  return (
    <div className="flex items-center -space-x-1.5">
      {visible.map((p) => (
        <AvatarBadge
          key={p.id}
          name={p.name}
          colorIndex={p.colorIndex}
          size={size}
        />
      ))}
      {extra > 0 && (
        <span
          className={`${
            size === 'xs' ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs'
          } rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center justify-center ring-2 ring-white dark:ring-[#151E1B] shrink-0`}
        >
          +{extra}
        </span>
      )}
    </div>
  );
}

export function GroupCategoryBadge({
  category,
  size = 'md',
}: {
  category: GroupCategory;
  size?: 'sm' | 'md' | 'lg';
}) {
  const config: Record<
    GroupCategory,
    { icon: typeof Plane; bg: string; fg: string }
  > = {
    Trip: {
      icon: Plane,
      bg: 'bg-blue-100/90 dark:bg-blue-950/70',
      fg: 'text-blue-600 dark:text-blue-400',
    },
    Dining: {
      icon: Utensils,
      bg: 'bg-emerald-100/90 dark:bg-emerald-950/70',
      fg: 'text-emerald-600 dark:text-emerald-400',
    },
    Home: {
      icon: HomeIcon,
      bg: 'bg-amber-100/90 dark:bg-amber-950/70',
      fg: 'text-amber-600 dark:text-amber-400',
    },
    Groceries: {
      icon: ShoppingCart,
      bg: 'bg-teal-100/90 dark:bg-teal-950/70',
      fg: 'text-teal-600 dark:text-teal-400',
    },
    Event: {
      icon: Calendar,
      bg: 'bg-rose-100/90 dark:bg-rose-950/70',
      fg: 'text-[#E85D4A] dark:text-rose-400',
    },
    Other: {
      icon: Tag,
      bg: 'bg-violet-100/90 dark:bg-violet-950/70',
      fg: 'text-violet-600 dark:text-violet-400',
    },
  };

  const { icon: Icon, bg, fg } = config[category] || config.Other;
  const boxSize =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl'
      : size === 'lg'
        ? 'w-12 h-12 rounded-2xl'
        : 'w-10 h-10 rounded-2xl';
  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  return (
    <span className={`${boxSize} ${bg} ${fg} inline-flex items-center justify-center shrink-0`}>
      <Icon className={iconSize} />
    </span>
  );
}
