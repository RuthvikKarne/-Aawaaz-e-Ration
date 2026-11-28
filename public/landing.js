/* ═══════════════════════════════════════════════════════════════
   Aawaaz-e-Ration Landing Page Scripts
   B7: scroll reveals with IntersectionObserver
   B11: tagline word-by-word reveal on scroll
   B7: mobile menu toggle with animated icon
   ═══════════════════════════════════════════════════════════════ */

(() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── B7: Scroll reveals ──────────────────────────────────────
  // Sections rise 32px (Spacing-400) and fade in over 700ms.
  // Reveal once, never replay on scroll back up.
  const revealElements = document.querySelectorAll('.reveal-element');

  if (!prefersReducedMotion && revealElements.length > 0) {
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: '0px 0px -40px 0px' }
    );

    revealElements.forEach((el) => revealObserver.observe(el));
  } else {
    // Reduced motion: show everything immediately
    revealElements.forEach((el) => el.classList.add('visible'));
  }

  // ── B11: Tagline word-by-word reveal ────────────────────────
  // Each word transitions from 25% opacity to full color as it
  // crosses the trigger line, in reading order.
  const taglineWords = document.querySelectorAll('.tagline-word');

  if (!prefersReducedMotion && taglineWords.length > 0) {
    const wordObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('active');
            wordObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.5, rootMargin: '0px 0px -60px 0px' }
    );

    taglineWords.forEach((word) => wordObserver.observe(word));
  } else {
    taglineWords.forEach((word) => word.classList.add('active'));
  }

  // ── B7: Mobile menu toggle ──────────────────────────────────
  // Animated hamburger icon transition (B7)
  const menuToggle = document.getElementById('mobile-menu-toggle');
  const mobileMenu = document.getElementById('mobile-menu');

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => {
      const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
      menuToggle.setAttribute('aria-expanded', String(!isOpen));
      menuToggle.setAttribute('aria-label', isOpen ? 'Open menu' : 'Close menu');
      mobileMenu.classList.toggle('open', !isOpen);
      mobileMenu.setAttribute('aria-hidden', String(isOpen));
    });

    // Close on link click
    mobileMenu.querySelectorAll('.mobile-menu-link').forEach((link) => {
      link.addEventListener('click', () => {
        menuToggle.setAttribute('aria-expanded', 'false');
        menuToggle.setAttribute('aria-label', 'Open menu');
        mobileMenu.classList.remove('open');
        mobileMenu.setAttribute('aria-hidden', 'true');
      });
    });
  }

  // ── Smooth scroll for anchor links ──────────────────────────
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const target = document.querySelector(anchor.getAttribute('href'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
})();
