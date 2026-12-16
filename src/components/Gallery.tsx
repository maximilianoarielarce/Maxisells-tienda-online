'use client';

import { useState } from 'react';

export default function Gallery({ images, name }: { images: string[]; name: string }) {
  const [active, setActive] = useState(0);
  if (images.length === 0) return <div className="gallery-main no-img">Sin foto</div>;
  return (
    <div className="gallery">
      <div className="gallery-main">
        <img src={images[active]} alt={name} />
      </div>
      {images.length > 1 && (
        <div className="gallery-thumbs">
          {images.map((src, i) => (
            <button key={src} type="button" className={i === active ? 'active' : ''} onClick={() => setActive(i)} aria-label={`Foto ${i + 1}`}>
              <img src={src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
