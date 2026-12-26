import React, { useState } from 'react';
import { ManaCost, ColorIdentityPips } from './ManaSymbols.jsx';

const PALETTE_STOPS = {
  W: ['#f5eed6', '#d8c593', '#7f6730'],
  U: ['#d6e4f2', '#7ba4d0', '#1d4575'],
  B: ['#dcd5e3', '#8b7a99', '#2b2236'],
  R: ['#f2d6d0', '#cf7b6a', '#6f2419'],
  G: ['#d3e6dc', '#6d9f85', '#1d4a35'],
  C: ['#e5e5e3', '#b8b8b3', '#494b4f'],
};

function getFallbackGradient(colors = []) {
  if (!colors || colors.length === 0) {
    const [a, b, c] = PALETTE_STOPS.C;
    return `linear-gradient(155deg, ${a} 0%, ${b} 58%, ${c} 100%)`;
  }
  if (colors.length === 1) {
    const [a, b, c] = PALETTE_STOPS[colors[0]] || PALETTE_STOPS.C;
    return `linear-gradient(155deg, ${a} 0%, ${b} 55%, ${c} 100%)`;
  }
  const c1 = (PALETTE_STOPS[colors[0]] || PALETTE_STOPS.C)[1];
  const c2 = (PALETTE_STOPS[colors[1]] || PALETTE_STOPS.C)[2];
  return `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`;
}

export function CardArtwork({
  card,
  variant = 'normal', // 'normal' | 'art_crop' | 'thumb'
  foil = false,
  tilt = false,
  overlay = null,
  className = '',
  alt,
  loading = 'lazy',
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = React.useRef(null);

  const src =
    variant === 'art_crop'
      ? card?.imageArtCrop || card?.imageNormal
      : variant === 'thumb'
      ? card?.imageSmall || card?.imageNormal
      : card?.imageNormal || card?.imageArtCrop;

  // Use layout effect + complete/naturalWidth check so browser-cached images
  // (like CardHoverPreview reusing an artwork already loaded in hand) render
  // immediately instead of getting reset to opacity-0 after onLoad fired!
  React.useLayoutEffect(() => {
    setImgFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  const enableTilt = tilt && variant === 'normal';

  const handleMove = (e) => {
    if (!enableTilt && !foil) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    e.currentTarget.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    e.currentTarget.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    if (enableTilt) {
      const rx = ((0.5 - py) * 11).toFixed(2);
      const ry = ((px - 0.5) * 11).toFixed(2);
      e.currentTarget.style.setProperty('--rx', `${rx}deg`);
      e.currentTarget.style.setProperty('--ry', `${ry}deg`);
    }
  };

  const handleLeave = (e) => {
    e.currentTarget.style.setProperty('--rx', '0deg');
    e.currentTarget.style.setProperty('--ry', '0deg');
    e.currentTarget.style.setProperty('--mx', '50%');
    e.currentTarget.style.setProperty('--my', '50%');
  };

  const colors = card?.colorIdentity?.length ? card.colorIdentity : card?.colors || [];

  const isFullCard = variant === 'normal';
  const cardRadiusStyle = isFullCard ? { borderRadius: '4.8% / 3.45%' } : undefined;

  if (!src || imgFailed) {
    return (
      <div
        className={`relative overflow-hidden select-none flex flex-col justify-between p-3 text-white ${className}`}
        style={{ background: getFallbackGradient(colors), ...cardRadiusStyle }}
        aria-label={alt || card?.name || 'Card artwork'}
      >
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 80% 18%, rgba(255,255,255,0.65), transparent 55%)',
          }}
        />
        <div className="relative z-10 flex items-start justify-between gap-2">
          {variant !== 'art_crop' && (
            <span className="font-mono-num text-[10px] tracking-[0.12em] uppercase opacity-80">
              {card?.set || 'MTG'}
            </span>
          )}
          <div className="ml-auto">
            {card?.manaCost ? (
              <ManaCost cost={card.manaCost} size="xs" />
            ) : (
              <ColorIdentityPips colors={colors} size="xs" />
            )}
          </div>
        </div>
        <div className="relative z-10 mt-auto">
          <div
            className={`font-semibold leading-tight tracking-[-0.02em] drop-shadow-sm ${
              variant === 'thumb' ? 'text-[10px] line-clamp-2' : 'text-[14px]'
            }`}
          >
            {card?.name || 'Unknown Card'}
          </div>
          {variant !== 'thumb' && variant !== 'art_crop' && (
            <div className="text-[11px] opacity-80 mt-0.5 line-clamp-1">
              {card?.typeLine}
            </div>
          )}
        </div>
        {foil && <div className="foil-overlay" />}
        {overlay}
      </div>
    );
  }

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`relative bg-transparent ${
        enableTilt ? 'card-tilt-wrap' : 'overflow-hidden'
      } ${className}`}
      style={cardRadiusStyle}
    >
      <div
        className={`relative w-full h-full overflow-hidden ${
          enableTilt ? 'card-tilt-inner' : ''
        } ${loaded ? 'bg-transparent' : 'bg-[var(--surface-subtle)]'}`}
        style={cardRadiusStyle}
      >
        {!loaded && (
          <div
            className="absolute inset-0 animate-pulse"
            style={{ background: getFallbackGradient(colors), opacity: 0.4 }}
          />
        )}
        <img
          ref={imgRef}
          src={src}
          alt={alt || card?.name || 'Magic card'}
          loading={loading}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            isFullCard ? 'scale-[1.012]' : ''
          } ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
        {variant !== 'thumb' && <div className="card-glare" />}
        {foil && <div className="foil-overlay" />}
        {overlay}
      </div>
    </div>
  );
}
