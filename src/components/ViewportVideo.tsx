import React, { useEffect, useRef, useState } from 'react';

/** Keep the original media; attach it only near the viewport, releasing offscreen decoders/network. */
export default function ViewportVideo({ src, autoPlay, preload = 'metadata', onLoadedMetadata, ...props }: React.VideoHTMLAttributes<HTMLVideoElement>) {
  const ref = useRef<HTMLVideoElement>(null);
  const position = useRef(0);
  useEffect(() => { position.current = 0; }, [src]);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      const active = entries[0].isIntersecting;
      if (!active) { position.current = video.currentTime || position.current; video.pause(); }
      setVisible(active);
    }, { rootMargin: '160px' });
    observer.observe(video);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!visible) { video.pause(); video.removeAttribute('src'); video.load(); }
    else if (autoPlay) void video.play().catch(() => {});
  }, [visible, src, autoPlay]);
  return <video {...props} ref={ref} src={visible ? src : undefined} preload={visible ? preload : 'none'} autoPlay={Boolean(autoPlay && visible)} onLoadedMetadata={event => {
    const video = event.currentTarget;
    if (position.current > 0 && Number.isFinite(video.duration)) video.currentTime = Math.min(position.current, Math.max(0, video.duration - .01));
    onLoadedMetadata?.(event);
  }} />;
}
