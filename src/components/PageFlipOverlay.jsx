import React, { useEffect, useRef } from 'react';
import { PageFlip } from 'page-flip';
import { buildPaperBackgroundStyles } from '../utils/paperStyles';

/**
 * Renders a realistic 3D page-turn animation using the PageFlip library
 * during page transitions without interfering with the live TipTap + Fabric layers.
 */
export default function PageFlipOverlay({ flipTransition, onComplete }) {
  const hostRef = useRef(null);

  useEffect(() => {
    if (!flipTransition || !hostRef.current) return;

    const host = hostRef.current;
    const { direction, fromPage, toPage, fromNumber, toNumber, width, height } =
      flipTransition;

    const pageW = Math.max(360, Math.min(820, Math.round(width || 720)));
    const pageH = Math.max(480, Math.min(920, Math.round(height || 760)));

    host.innerHTML = '';
    const bookEl = document.createElement('div');
    bookEl.className = 'pp-pageflip-book';

    const makeProxyEl = (page, num) => {
      const el = document.createElement('div');
      el.className = 'pp-flip-proxy-page';
      const bg = buildPaperBackgroundStyles(page?.style);
      Object.assign(el.style, bg);
      el.innerHTML = `
        <div class="pp-flip-proxy-inner">
          <div class="pp-flip-proxy-badge">Page ${num}</div>
          <div class="pp-flip-proxy-body">${
            page?.type === 'toc'
              ? '<h1>Table of Contents</h1><p>Notebook Index &amp; Topics</p>'
              : page?.contentHtml || '<p></p>'
          }</div>
        </div>
      `;
      return el;
    };

    if (direction === 'next') {
      bookEl.appendChild(makeProxyEl(fromPage, fromNumber));
      bookEl.appendChild(makeProxyEl(toPage, toNumber));
    } else {
      bookEl.appendChild(makeProxyEl(toPage, toNumber));
      bookEl.appendChild(makeProxyEl(fromPage, fromNumber));
    }

    host.appendChild(bookEl);

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      onComplete?.();
    };

    let pageFlip = null;
    try {
      pageFlip = new PageFlip(bookEl, {
        width: pageW,
        height: pageH,
        size: 'fixed',
        usePortrait: true,
        showCover: false,
        startPage: direction === 'next' ? 0 : 1,
        drawShadow: true,
        maxShadowOpacity: 0.25,
        flippingTime: 440,
        useMouseEvents: false,
        disableFlipByClick: true,
      });

      pageFlip.loadFromHTML(bookEl.querySelectorAll('.pp-flip-proxy-page'));

      pageFlip.on('flip', () => {
        setTimeout(finish, 40);
      });

      requestAnimationFrame(() => {
        if (!pageFlip) return;
        if (direction === 'next') {
          pageFlip.flipNext('top');
        } else {
          pageFlip.flipPrev('top');
        }
      });
    } catch {
      finish();
    }

    const safetyTimer = setTimeout(finish, 560);

    return () => {
      clearTimeout(safetyTimer);
      try {
        pageFlip?.destroy();
      } catch {
        // Ignore cleanup errors
      }
      if (host) host.innerHTML = '';
    };
  }, [flipTransition, onComplete]);

  if (!flipTransition) return null;

  return (
    <div className="pp-pageflip-overlay" aria-hidden="true">
      <div ref={hostRef} className="pp-pageflip-host" />
    </div>
  );
}
