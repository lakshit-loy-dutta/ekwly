import { useState, useEffect } from 'react';
import { User } from 'lucide-react';

interface Props {
  src?: string | null;
  name?: string | null;
  alt?: string;
  sizeClass?: string;
  roundedClass?: string;
  iconSize?: number;
  className?: string;
}

export default function UserAvatar({
  src,
  name,
  alt = 'Avatar',
  sizeClass = 'w-9 h-9',
  roundedClass = 'rounded-full',
  iconSize = 18,
  className = '',
}: Props) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const initial = (name || '').trim().charAt(0).toUpperCase();

  return (
    <div
      className={`${sizeClass} ${roundedClass} bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold overflow-hidden shrink-0 select-none ${className}`}
    >
      {cleanSrc && !hasError ? (
        <img
          src={cleanSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setHasError(true)}
          className="w-full h-full object-cover"
        />
      ) : initial ? (
        <span className="text-xs font-bold leading-none">{initial}</span>
      ) : (
        <User size={iconSize} />
      )}
    </div>
  );
}
