import React, { useRef, useState, useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { motion, useInView } from 'framer-motion';
import SP  from '../../assets/SPOStill.png';
import SPL from '../../assets/stageplanner-screenshot.png';
import WC    from '../../assets/wordcardsScreenshot.png';
import CT1   from '../../assets/cuetap-list.png';
import CT2   from '../../assets/cuetap-pads.png';
import EM1   from '../../assets/emendo-write.png';
import EM2   from '../../assets/emendo-flashcard.png';
import EM3   from '../../assets/emendo-assessment.png';
import TT1   from '../../assets/timetrail-walk.png';
import TT2   from '../../assets/timetrail-place.png';
import MOBI  from '../../assets/MobiGlobe5-1600x1000.jpg';
import SASSO from '../../assets/sasso-poster.jpg';
import VB from '../../assets/voicebook-listen.png'

/* Pixel size of each screenshot, so its place on the page is reserved
   before the (lazily loaded) file arrives. */
const IMAGE_SIZES = new Map([
  [SP,   [331, 689]],
  [SPL,  [1200, 819]],
  [WC,   [640, 891]],
  [CT1,  [360, 781]],
  [CT2,  [360, 781]],
  [EM1,  [292, 634]],
  [EM2,  [295, 631]],
  [EM3,  [292, 624]],
  [TT1,  [295, 633]],
  [TT2,  [297, 634]],
  [MOBI, [1600, 1000]],
  [VB,   [296, 636]],
]);
import { getAboutVariant, getWorkOrder } from './aboutVariants';
import Showcase from './Showcase';
import './about.css';

/* ── Diagonal divider ──────────────────────────────────────────
   `from` / `to` are hex colours — must stay as inline since they
   are prop-driven values, not static CSS.                        */
const Diagonal = ({ from = '#111111', to = '#080808', dir = 'up' }) => {
  const clipPath = dir === 'up'
    ? 'polygon(0 100%, 100% 0, 100% 100%)'
    : 'polygon(0 0, 0 100%, 100% 100%)';
  const line = dir === 'up'
    ? { x1: 0, y1: 60, x2: 1440, y2: 0 }
    : { x1: 0, y1: 0,  x2: 1440, y2: 60 };
  return (
    <div className="diagonal" style={{ background: from }}>
      <div className="diagonal__fill" style={{ background: to, clipPath }} />
      <svg className="diagonal__svg" viewBox="0 0 1440 60" preserveAspectRatio="none">
        <line {...line} stroke="rgba(212,168,75,0.22)" strokeWidth="1.2" />
      </svg>
    </div>
  );
};

/* ── Project data ───────────────────────────────────────────
   `group` places a project in one of the two work carousels.
   `roles` draws from one shared tag vocabulary: Coding, Product
   Design, AI Integration, Project Management, Sound Design, Sound
   Branding, Composition, Spatial Audio, AV Installation.        */
const PROJECTS = [
/*   {
    id: '00',
    group: 'code',
    title: 'WordCards',
    year: '2025',
    category: 'Web App · Learning',
    roles: ['Coding', 'Product Design'],
    description:
      'A flashcard app for memorising vocabulary and definitions — build a deck, flip through it, and drill until it sticks. I built it to learn Norwegian, then kept it general enough for any subject.',
    link: 'https://mywordcards.netlify.app/',
    image: WC,
    imageStyle: 'phone',
  }, */
  {
    id: '01',
    group: 'code',
    title: 'Showpony',
    year: '2022',
    category: 'Web App · Theater',
    roles: ['Coding', 'Product Design'],
    description:
      'Built and designed a real-time stage management system for live performances and events. It synchronizes actor calls, page navigation, and timing across all devices, with global countdowns, action timing, and the ability to log precise notes during performance.',
    link: 'https://stagepony.netlify.app/',
    image: SP,
    imageStyle: 'phone',
  },
  {
    id: '02',
    group: 'code',
    title: 'Stageplanner',
    year: '2022',
    category: 'Web App · Theater',
    roles: ['Coding', 'Product Design'],
    description:
      'Built a drag-and-drop stage planning tool for sound engineers and production teams. Standardises speaker-position diagrams, cable layouts and stage maps across productions — no more whiteboard photos.',
    link: 'https://stageplanner.netlify.app/',
    image: SPL,
  },
  {
    id: '03',
    group: 'code',
    title: 'CueTap',
    year: '2025',
    category: 'Web App · Theater',
    roles: ['Coding', 'Product Design'],
    description:
      'Built for directors who want to control the live sound during rehearsals, small independent theater productions or events.',
    link: 'https://cuetap.netlify.app/',
    images: [
      { src: CT1, alt: 'CueTap list view: the cues of a show in order, one looping, with a large GO button for the next cue' },
      { src: CT2, alt: 'CueTap pad view: the same cues as a grid of pads to tap and fire' },
    ],
    imageStyle: 'phone',
  },
  {
    id: '03.5',
    group: 'code',
    title: 'Voicebook',
    year: '2026',
    category: 'Social Media · Voice Database',
    roles: ['Concept', 'Vibe Coding', 'UX Design'],
    description:
      'A voice-first social network where people discover singers, voice actors and broadcasters without visual distractions. Listen and rate anonymous recordings, then unlock the creator’s profile and connect.',
    link: 'https://thevoicebook.netlify.app/',
    image: VB,
    imageStyle: 'phone',
  },    
  {
    id: '04',
    group: 'code',
    title: 'Emendo',
    year: '2026',
    category: 'Web App · Language Learning',
    roles: ['Coding', 'Product Design', 'AI Integration'],
    description:
      'Write in the language you\'re learning and an AI teacher marks it up — grammar, vocabulary and spelling, with an estimated CEFR level. Every correction becomes a flashcard, so you drill the mistakes you actually make instead of a generic word list.',
    link: 'https://emendo.netlify.app/',
    images: [
      { src: EM1, alt: 'Emendo writing view: a Norwegian text being drafted, with a word count and a get-feedback action' },
      { src: EM2, alt: 'Emendo flashcard generated from a grammar mistake, showing the correction and the reason' },
      { src: EM3, alt: 'Emendo assessment: an estimated CEFR level with feedback split by content, grammar, vocabulary and spelling' },
    ],
    imageStyle: 'phone',
  },
  {
    id: '05',
    group: 'code',
    title: 'TimeTrail',
    year: '2026',
    category: 'Web App · Local History',
    roles: ['Coding', 'Product Design'],
    description:
      'A walking guide to Oslo\'s history: drag a timeline to filter the city by period, or follow a curated walk that strings places into a story, narrated as you go. It draws on live OpenStreetMap and Wikipedia data, and lets you wander off the route without losing your place.',
    link: 'https://citytimetrail.netlify.app/',
    images: [
      { src: TT1, alt: 'TimeTrail walk view: a mapped route across Oslo with the numbered stops, distances and walking times listed below' },
      { src: TT2, alt: 'TimeTrail place view: the Oslo Opera House as stop 3 of 11, with a photo, period tags and a listen action' },
    ],
    imageStyle: 'phone',
  },
  {
    id: '10',
    group: 'installation',
    title: 'Amusement Park Installations',
    year: '2019',
    category: 'Installation Project Management',
    roles: ['Project Management', 'AV Installation'],
    /* A list of lines: each one is shown on its own line. */
    description: [
      <>
        As a project manager at{' '}
        <a href="https://attraktion.com/" target="_blank" rel="noopener noreferrer">Attraktion</a>,
        I was part of creating unforgettable experiences for amusement parks around the world.
      </>,
      'Blue Cube in Denmark has rooms for different themes: an ice room, a volcano room, a submarine story, and a room where a globe seems to float on a water fountain. All of them use light, sound and projection to captivate the visitor and tell a story.',
      'CineSplash 5D takes that storytelling to a new level by combining moving seats, water fountains, LEDs, lasers and smoke, and has been installed in several parks in China, Indonesia and Saudi Arabia.',
      'Other installations featured 360° video walls, with the visitors standing on a moving platform. I was also able to take part in the development of a Cirque du Soleil-themed adaptation of the interactive dance installation Playoke for their headquarters in Toronto.',
    ],
    embed: { src: 'https://www.youtube.com/embed/8eZfYiCGXQc?rel=0&modestbranding=1' },
  },
  {
    id: '08',
    group: 'installation',
    title: 'Sasso San Gottardo',
    year: '2013',
    category: 'Museum Sound Design',
    roles: ['Sound Design', 'AV Installation'],
    description:
      'Sasso San Gottardo is a former mountain fortress on the Gotthard Pass in the Swiss Alps, its tunnels and caverns now open as a museum. I designed and installed the immersive audio for seven multimedia exhibits deep inside the rock, each built around its own theme: energy, water, internet security and climate change among them.',
    embed: { src: 'https://player.vimeo.com/video/126129405?h=dbfddfd934', poster: SASSO },
  },
  {
    id: '06',
    group: 'installation',
    title: 'Eye to Ear',
    year: '2015',
    category: 'iOS App · AV Installation',
    roles: ['Project Management', 'Product Design', 'Composition', 'Sound Design'],
    description:
      'Conceptualized, managed and composed the interactive soundscape for this award-winning iPad app — designed to let visually impaired visitors experience visual art through sound. Showcased at Kunstforum Wien during the Georgia O\'Keeffe exhibition and recognised with multiple innovation and social-impact awards.',
    awards: [
      { name: 'Digital Business Trends Award', year: '2016' },
      { name: 'IIID Award',                    year: '2017' },
      { name: 'CCA Golden Venus',              year: '2017' },
      { name: 'Red Dot Junior Award',          year: '2017' },
    ],
    embed: { src: 'https://www.youtube.com/embed/6ApGMwgCt_w?rel=0&modestbranding=1' },
  },
  {
    id: '07',
    group: 'installation',
    title: 'VW Mobiglobe',
    year: '2014',
    category: 'Interactive Installation',
    roles: ['Composition', 'Spatial Audio', 'Sound Design'],
    description:
      'Composed an eight-channel interactive soundscape for the gesture-driven knowledge encyclopedia at Volkswagen\'s global headquarters in Wolfsburg. Sound responds in real time to visitor gestures across the installation.',
    image: MOBI,
  },
  {
    id: '09',
    group: 'installation',
    title: 'MEDEL Triformance',
    year: '2015',
    category: 'Live Event · Sound',
    roles: ['Sound Design', 'Sound Branding'],
    description:
      'Sound design and sound branding for MEDEL\'s flagship hearing-technology showcase — bridging clinical precision with an immersive, emotional experience for the audience.',
    embed: { src: 'https://www.youtube.com/embed/ydQzgO29ehM?rel=0&modestbranding=1' },
  },
];

/* The two work groups. Their order on the page is set by the link:
   /first:apps puts Apps on top (see aboutVariants.js). */
const GROUPS = {
  installation: { title: 'Installation & Sound', label: 'Installation and sound' },
  code:         { title: 'Apps',                 label: 'App' },
};

/* ── About section ─────────────────────────────────────────── */
const About = () => {
  const introRef    = useRef(null);
  const introInView = useInView(introRef, { once: true, margin: '-60px 0px' });
  const [intro]     = useState(getAboutVariant);
  const [order]     = useState(getWorkOrder);

  /* The last group's sticky heading fades out just before the diagonal
     that opens the contact section scrolls into view, so the two are
     never on screen together. */
  const lastHeadRef = useRef(null);
  useEffect(() => {
    const head = lastHeadRef.current;
    const divider = document.querySelector('.contact-diagonal');
    if (!head || !divider) return undefined;

    const apply = (self) => gsap.set(head, { autoAlpha: 1 - self.progress });
    const trigger = ScrollTrigger.create({
      trigger: divider,
      start: 'top 125%',
      end: 'top 104%',
      onUpdate: apply,
      onRefresh: apply,
    });
    return () => {
      trigger.kill();
      gsap.set(head, { clearProps: 'opacity,visibility' });
    };
  }, [order]);

  return (
    <>
      {/* About intro — text chosen by the /about=<key> link (see aboutVariants.js) */}
      {intro && (
      <section ref={introRef} className="about-section">
        <div className="about-section__content">
          <motion.p
            className="section-label"
            style={{ marginBottom: '2rem' }}
            initial={{ opacity: 0, y: 16 }}
            animate={introInView ? { opacity: 1, y: 0 } : {}}
            transition={{ duration: 0.6 }}
          >
            About
          </motion.p>

          {intro.heading && (
            <motion.h2
              className="about-section__heading"
              initial={{ opacity: 0, y: 24 }}
              animate={introInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.85, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            >
              {intro.heading}
            </motion.h2>
          )}

          {intro.subheading && (
            <motion.p
              className="about-section__subheading"
              initial={{ opacity: 0, y: 20 }}
              animate={introInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.8, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {intro.subheading}
            </motion.p>
          )}

          {intro.body.length > 0 && (
            <motion.div
              className="about-section__body"
              initial={{ opacity: 0, y: 20 }}
              animate={introInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.8, delay: 0.22 }}
            >
              {intro.body.map((para, i) => (
                <p key={i} style={i > 0 ? { marginTop: '1.5em' } : undefined}>{para}</p>
              ))}
            </motion.div>
          )}
        </div>

        <Diagonal from="#111111" to="#080808" dir="up" />
      </section>
      )}

      {/* Work — one tall row per project, grouped. Each group wraps its
          heading and projects, so the sticky heading lets go exactly
          where the group ends. */}
      <section id="work" className="work-section">
        {order.map((group, i) => (
          <div key={group} className="work-section__group">
            <div
              ref={i === order.length - 1 ? lastHeadRef : undefined}
              className="work-section__head work-section__head--sticky"
            >
              <h2 className="work-section__group-title">{GROUPS[group].title}</h2>
            </div>
            <Showcase sizes={IMAGE_SIZES}
              projects={PROJECTS.filter(p => p.group === group)}
              label={GROUPS[group].label}
            />
          </div>
        ))}
      </section>
    </>
  );
};

export default About;
