import React, { useRef, useState, useEffect, useLayoutEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './showcase.css';

gsap.registerPlugin(ScrollTrigger);

const RoleBadge = ({ label }) => (
  <span className="role-badge">{label}</span>
);

/* ── Click-to-play video ───────────────────────────────────────
   Cross-origin video iframes swallow the wheel event, so the page
   would stop scrolling while the pointer is over one. A poster with
   a play button stands in until the visitor asks for the video.   */
const posterFor = (src) => {
  const yt = src.match(/youtube\.com\/embed\/([\w-]+)/);
  return yt ? `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg` : null;
};

/* True once the element's project is within about a screen of the
   viewport. Pictures are fetched then, not at page load. The browser's
   own loading="lazy" can't do this here: the media waits off to the
   side, clipped, so the browser would only fetch it mid slide-in. */
const useNear = (ref) => {
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || near) return undefined;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) setNear(true);
    }, { rootMargin: '100% 0px' });
    watcher.observe(el.closest('.scene') || el);
    return () => watcher.disconnect();
  }, [ref, near]);

  return near;
};

/* A screenshot that is fetched when its project comes near. With a
   known pixel size it holds its place on the page before that. */
const Shot = ({ shot, size }) => {
  const ref = useRef(null);
  const near = useNear(ref);

  return (
    <img
      ref={ref}
      src={near ? shot.src : undefined}
      alt={shot.alt}
      decoding="async"
      className={`scene__shot${size ? ' scene__shot--sized' : ''}`}
      style={size ? { '--w': size[0], '--h': size[1] } : undefined}
    />
  );
};

const withAutoplay = (src) =>
  `${src}${src.includes('?') ? '&' : '?'}autoplay=1`;

const EmbedBox = ({ src, title, poster }) => {
  const [playing, setPlaying] = useState(false);
  const facadeRef = useRef(null);
  const near = useNear(facadeRef);
  const posterUrl = poster || posterFor(src);

  if (playing) {
    return (
      <iframe
        className="scene__embed"
        src={withAutoplay(src)}
        title={title}
        allow="autoplay; fullscreen; encrypted-media"
        allowFullScreen
      />
    );
  }

  return (
    <button
      ref={facadeRef}
      type="button"
      className="embed-box__facade"
      onClick={() => setPlaying(true)}
      aria-label={`Play video: ${title}`}
      style={posterUrl && near ? { backgroundImage: `url(${posterUrl})` } : undefined}
    >
      <span className="embed-box__play" aria-hidden="true">
        <svg viewBox="0 0 68 48" width="68" height="48">
          <path
            className="embed-box__play-bg"
            d="M66.52 7.74c-.78-2.93-2.49-5.41-5.42-6.19C55.79.13 34 0 34 0S12.21.13 6.9 1.55c-2.93.78-4.63 3.26-5.42 6.19C.06 13.05 0 24 0 24s.06 10.95 1.48 16.26c.78 2.93 2.49 5.41 5.42 6.19C12.21 47.87 34 48 34 48s21.79-.13 27.1-1.55c2.93-.78 4.64-3.26 5.42-6.19C67.94 34.95 68 24 68 24s-.06-10.95-1.48-16.26z"
          />
          <path d="M45 24 27 14v20z" fill="#fff" />
        </svg>
      </span>
    </button>
  );
};

const SceneMedia = ({ project, sizes }) => {
  if (project.embed) {
    return (
      <div className="scene__frame scene__frame--video">
        <EmbedBox src={project.embed.src} poster={project.embed.poster} title={project.title} />
      </div>
    );
  }

  const shots = project.images
    || (project.image ? [{ src: project.image, alt: project.title }] : []);
  const phone = project.imageStyle === 'phone';

  return (
    <div
      className={`scene__shots${phone ? ' scene__shots--phone' : ''}`}
      style={{ '--shots': shots.length }}
    >
      {shots.map(shot => (
        <Shot key={shot.src} shot={shot} size={sizes && sizes.get(shot.src)} />
      ))}
    </div>
  );
};

const pad = (n) => String(n).padStart(2, '0');

/* ── Showcase ──────────────────────────────────────────────────
   Wide screens: one tall row per project. The text is ordinary page
   content and scrolls at the speed of the page. The media is pinned
   (CSS sticky) for as long as its text is passing: it slides in from
   its side, holds its position while the text scrolls by, and slides
   back out the same way. Sides swap with every project.

   Narrow screens, where media and text no longer fit side by side:
   nothing is pinned or animated. Media sits above its text and both
   scroll with the page.

   With reduced motion the media is pinned but does not slide.     */
const Showcase = ({ projects, label, id, sizes }) => {
  const rootRef = useRef(null);
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const count = projects.length;

  useLayoutEffect(() => {
    /* Mounting this changes the page height; have the scroll triggers
       and the smooth scroller (its scroll limit is cached) re-measure. */
    const remeasure = () => {
      ScrollTrigger.refresh();
      if (window.lenis) window.lenis.resize();
    };

    /* Rows grow as their images load, which moves every trigger below. */
    let settle;
    const onLoad = () => {
      clearTimeout(settle);
      settle = setTimeout(remeasure, 150);
    };
    const pending = [...rootRef.current.querySelectorAll('img')].filter(img => !img.complete);
    pending.forEach(img => img.addEventListener('load', onLoad));
    const stopWatching = () => {
      clearTimeout(settle);
      pending.forEach(img => img.removeEventListener('load', onLoad));
    };

    if (reduced) {
      remeasure();
      return () => {
        stopWatching();
        remeasure();
      };
    }

    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      /* Wide screens. The slides are timed off the media's own edges:
         it finishes sliding in at the moment the top of the text draws
         level with the media's top edge (having started a quarter of a
         screen earlier), and starts sliding out when the bottom of the
         text reaches the media's bottom edge (finishing a quarter of a
         screen later).

         Each project has ONE scroll trigger spanning slide-in, hold and
         slide-out, and the media's position is worked out from where the
         scroll is inside that span. (Two separate scrubbed tweens on the
         same element fight over it: after a refresh — images loading, a
         resize — the slide-out tween would show the media long before
         its slide-in had begun.) */
      mm.add('(min-width: 900px)', () => {
        const travel = () => window.innerHeight * 0.25;
        const topOf  = (media) => Math.max(0, (window.innerHeight - media.offsetHeight) / 2);
        const baseOf = (media) => topOf(media) + media.offsetHeight;
        const scenes = gsap.utils.toArray('.scene');

        /* The next project's text shares a column with this project's
           media, so it must not arrive before the media has slid out.
           Tall media beside a short text needs more room for that than
           the standard gap: hold + slide-out is half a screen of scroll,
           the standard gap covers 40vh of it. Re-measured on every
           refresh, since images load late and windows resize. */
        const space = () => {
          scenes.forEach((scene) => {
            const media = scene.querySelector('.scene__media-inner');
            const text  = scene.querySelector('.scene__text');
            const extra = media.offsetHeight - text.offsetHeight + window.innerHeight * 0.1;
            text.style.setProperty('--gap-extra', `${Math.max(0, Math.round(extra))}px`);
          });
        };
        space();
        ScrollTrigger.addEventListener('refreshInit', space);

        const easeOut = gsap.parseEase('power2.out');
        const easeIn  = gsap.parseEase('power2.in');

        scenes.forEach((scene, i) => {
          const media = scene.querySelector('.scene__media-inner');
          const text  = scene.querySelector('.scene__text');
          const side  = i % 2 === 0 ? -1 : 1;   /* media: left first, then right */

          /* Text-top position (px from the top of the screen) at which the
             slide-in starts. Never before the media is pinned — that is
             when the text's top sits at its own offset inside the row —
             or it would drift up the screen while sliding in. */
          const inFrom = () => Math.min(topOf(media) + travel(), text.offsetTop - 2);

          /* Text-bottom position at which the slide-out starts. A text
             shorter than its media has its bottom above the media's bottom
             from the start, so there the slide-out waits until the text has
             travelled a further quarter of a screen instead. */
          const outFrom = () => Math.min(
            baseOf(media),
            topOf(media) + text.offsetHeight - travel()
          );

          gsap.set(media, { xPercent: side * 130, autoAlpha: 0 });

          /* 0 = parked off-screen, 1 = in place. */
          const shownAt = (self) => {
            const span = self.end - self.start;
            const y    = self.progress * span;
            const into = Math.max(1, inFrom() - topOf(media));
            const out  = Math.max(1, travel());

            if (y <= 0 || y >= span) return 0;
            if (y < into)            return easeOut(y / into);
            if (y > span - out)      return 1 - easeIn((y - (span - out)) / out);
            return 1;
          };

          const render = (self) => {
            const shown = shownAt(self);
            gsap.to(media, {
              xPercent: side * 130 * (1 - shown),
              autoAlpha: shown,
              duration: 0.35,
              ease: 'power2.out',
              overwrite: true,
            });
          };

          ScrollTrigger.create({
            trigger: text,
            start: () => `top ${Math.round(inFrom())}px`,
            end:   () => `bottom ${Math.round(outFrom() - travel())}px`,
            invalidateOnRefresh: true,
            onUpdate: render,
            onRefresh: render,
          });
        });

        return () => {
          ScrollTrigger.removeEventListener('refreshInit', space);
          scenes.forEach((scene) => {
            scene.querySelector('.scene__text').style.removeProperty('--gap-extra');
          });
        };
      });

      /* Narrow screens get no animation at all: media and text are
         stacked and simply scroll with the page (see showcase.css). */
    }, rootRef);

    remeasure();

    return () => {
      stopWatching();
      ctx.revert();
      remeasure();
    };
  }, [reduced, count]);

  return (
    <div
      id={id}
      ref={rootRef}
      className={`showcase${reduced ? ' showcase--still' : ''}`}
      role="region"
      aria-label={`${label} projects`}
    >
      {projects.map((project, i) => (
        <article
          key={project.id}
          className={`scene${i % 2 ? ' scene--flip' : ''}`}
        >
          <div className="scene__media">
            <div className="scene__media-inner">
              <SceneMedia project={project} sizes={sizes} />
            </div>
          </div>

          <div className="scene__text">
            <span className="scene__index" aria-hidden="true">{pad(i + 1)}</span>

            <div className="scene__roles">
              {project.roles.map(r => <RoleBadge key={r} label={r} />)}
            </div>

            <h3 className="scene__title">{project.title}</h3>

            <p className="scene__meta">
              {project.year && <span>{project.year}</span>}
              {project.year && <span className="scene__meta-rule" aria-hidden="true" />}
              <span>{project.category}</span>
            </p>

            {[].concat(project.description).map((line, n) => (
              <p key={n} className="scene__description">{line}</p>
            ))}

            {project.awards && (
              <ul className="scene__awards" aria-label="Awards">
                {project.awards.map(award => (
                  <li key={award.name}>
                    {award.name} <span className="scene__award-year">{award.year}</span>
                  </li>
                ))}
              </ul>
            )}

            {project.link && (
              <a
                href={project.link}
                target="_blank"
                rel="noopener noreferrer"
                className="scene__link"
              >
                Try the App <span aria-hidden="true">→</span>
              </a>
            )}
          </div>
        </article>
      ))}
    </div>
  );
};

export default Showcase;
