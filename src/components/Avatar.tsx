import { useState } from 'react';
import { AVATAR_URL } from '../data/defaults';

interface AvatarProps {
  src?: string | null;
  alt?: string;
  size?: 'sm' | 'md';
  initials?: string;
}

export function Avatar({
  src,
  alt = 'Profile photo',
  size = 'md',
  initials = 'LV',
}: AvatarProps) {
  const [errored, setErrored] = useState(false);
  const dim = size === 'sm' ? 'w-9 h-9 text-[12px]' : 'w-10 h-10 text-[13px]';
  const resolvedSrc = src || AVATAR_URL;

  if (errored || !resolvedSrc) {
    return (
      <span
        aria-label={alt}
        className={`${dim} rounded-full bg-light-secondary-container text-light-on-secondary-container border-2 border-light-surface-container-lowest shadow-sm inline-flex items-center justify-center font-headline font-bold select-none shrink-0`}
      >
        {initials}
      </span>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={`${dim} rounded-full object-cover border-2 border-light-surface-container-lowest shadow-sm shrink-0`}
    />
  );
}
