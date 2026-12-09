import React, { useEffect } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

import Header from './components/header/Header';
import About from './components/about/About.jsx';
import Contact from './components/contact/Contact';

gsap.registerPlugin(ScrollTrigger);

/* How far (in screen heights) scrolling may run ahead of the page. */
const MAX_REACH = 0.4;

const App = () => {
  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.8,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 0.55,
      touchMultiplier: 1.5,
      /* Speed limit: however hard the wheel or touchpad is flicked,
         the page never aims more than this far ahead of where it is,
         which caps it at roughly one and a half screens a second. */
      virtualScroll: (data) => {
        if (data.event.type !== 'wheel' || data.event.ctrlKey) return true;
        const reach = window.innerHeight * MAX_REACH;
        const ahead = lenis.targetScroll - lenis.animatedScroll;
        data.deltaY = Math.max(-reach - ahead, Math.min(reach - ahead, data.deltaY));
        return true;
      },
      // Let the horizontal work carousels handle their own gestures
      // instead of Lenis swallowing the wheel event over them.
      allowNestedScroll: true,
    });

    lenis.on('scroll', ScrollTrigger.update);

    /* Shared so sections can ask for a smooth scroll to an element. */
    window.lenis = lenis;

    const tickerFn = (time) => lenis.raf(time * 1000);
    gsap.ticker.add(tickerFn);
    gsap.ticker.lagSmoothing(0);

    return () => {
      lenis.destroy();
      delete window.lenis;
      gsap.ticker.remove(tickerFn);
    };
  }, []);

  return (
    <div style={{ background: 'var(--bg)' }}>
      <Header />
      <About />
      <Contact />
    </div>
  );
};

export default App;
