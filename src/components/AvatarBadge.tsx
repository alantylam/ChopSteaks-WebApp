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
        className={`${sizeClass} rounded-full object-cover ring-2 ring-[#FFFFFF] dark:ring-[#1D1B18] shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      title={name}
      className={`${sizeClass} ${token.bg} ${token.text} rounded-full inline-flex items-center justify-center font-semibold tracking-tight ring-2 ring-[#FFFFFF] dark:ring-[#1D1B18] shrink-0 select-none ${className}`}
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
          } rounded-full bg-[#EFECE6] dark:bg-[#2C2924] text-[#57534E] dark:text-[#D6D3CD] font-semibold inline-flex items-center justify-center ring-2 ring-[#FFFFFF] dark:ring-[#1D1B18] shrink-0`}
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
      bg: 'bg-[#EEF2F7] dark:bg-sky-950/50',
      fg: 'text-[#3B6B9B] dark:text-sky-300',
    },
    Dining: {
      icon: Utensils,
      bg: 'bg-[#F8EAE3] dark:bg-[#D96B52]/20',
      fg: 'text-[#B8543B] dark:text-[#F09A84]',
    },
    Home: {
      icon: HomeIcon,
      bg: 'bg-[#F6EFE2] dark:bg-amber-950/50',
      fg: 'text-[#A67128] dark:text-amber-300',
    },
    Groceries: {
      icon: ShoppingCart,
      bg: 'bg-[#E9F1EC] dark:bg-emerald-950/50',
      fg: 'text-[#2D7A5E] dark:text-emerald-300',
    },
    Event: {
      icon: Calendar,
      bg: 'bg-[#F6E9EC] dark:bg-rose-950/50',
      fg: 'text-[#B84A62] dark:text-rose-300',
    },
    Other: {
      icon: Tag,
      bg: 'bg-[#F1EFEA] dark:bg-[#2C2924]',
      fg: 'text-[#57534E] dark:text-[#D6D3CD]',
    },
  };

  const { icon: Icon, bg, fg } = config[category] || config.Other;
  const boxSize =
    size === 'sm'
      ? 'w-9 h-9 rounded-full'
      : size === 'lg'
        ? 'w-12 h-12 rounded-2xl'
        : 'w-10 h-10 rounded-full';
  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-[18px] h-[18px]';

  return (
    <span className={`${boxSize} ${bg} ${fg} inline-flex items-center justify-center shrink-0`}>
      <Icon className={iconSize} />
    </span>
  );
}
